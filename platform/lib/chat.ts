import { getModel, type Model } from "./models";
import { err } from "./auth";
import { upstreamChat } from "./hosts";
import { buildUpstreamBody, maxOutOf, type Msg } from "./upstream";

// Chat call: only allow-listed fields go to the host (lib/upstream.ts), under
// one pooled key with a fixed user agent and no client IP, cookie or wallet (lib/hosts.ts); host-specific fields are
// stripped from replies. Nothing about the call or the prompt is stored.

export const chatReady = () => !!process.env.NVIDIA_API_KEY;
const MAX_MESSAGES = 60, MAX_CHARS = 120_000;

/** Checks the body before a free prompt is spent. Returns an error Response, or the model and messages. */
export function checkChat(body: Record<string, unknown>): Response | { m: Model; messages: Msg[] } {
  if (!chatReady()) return err(503, "Chat is not switched on yet: the server has no NVIDIA_API_KEY.", "not_configured");
  const m = getModel(String(body.model || ""));
  if (!m) return err(404, `Unknown model ${body.model}`, "model_not_found");
  const messages = body.messages as Msg[] | undefined;
  if (!Array.isArray(messages) || !messages.length) return err(400, "messages is required");
  if (messages.length > MAX_MESSAGES) return err(400, `At most ${MAX_MESSAGES} messages per request. Start a new chat.`);
  let chars = 0;
  for (const x of messages) {
    if (!x || !["system", "user", "assistant"].includes(x.role) || typeof x.content !== "string") return err(400, "Each message needs a role (system, user, assistant) and text content");
    chars += x.content.length;
  }
  if (chars > MAX_CHARS) return err(400, "This chat is too long. Start a new chat.");
  return { m, messages: messages.map((x) => ({ role: x.role, content: x.content })) };
}

/** Streams the reply as OpenAI-style SSE. `refund` gives the free prompt back when the host fails before any output. */
export async function streamChat(req: Request, m: Model, messages: Msg[], body: Record<string, unknown>, refund: () => void): Promise<Response> {
  const upstreamBody = buildUpstreamBody(m, { ...body, stream: true }, messages, maxOutOf(body));
  let up: Response;
  try {
    up = await upstreamChat(upstreamBody, req.signal);
  } catch {
    refund();
    return err(502, "The model host did not answer. Your free prompt was not used.", "upstream_error");
  }
  if (!up.ok || !up.body) {
    refund();
    await up.text().catch(() => "");
    return err(up.status === 429 ? 429 : 502, up.status === 429 ? "The model host is busy. Try again in a moment, or pick another model." : `The model host refused the call (${up.status}). Your free prompt was not used.`, "upstream_error");
  }

  const dec = new TextDecoder(), enc = new TextEncoder();
  let buf = "", outChars = 0, finished = false;
  const end = () => { if (!finished) { finished = true; if (outChars === 0) refund(); } };
  const out = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const reader = up.body!.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (data === "[DONE]") continue;
            try {
              const j = JSON.parse(data);
              for (const c of j.choices ?? []) outChars += (c.delta?.content?.length ?? 0) + (c.delta?.reasoning_content?.length ?? 0);
              ctrl.enqueue(enc.encode(`data: ${JSON.stringify(clean(j, m))}\n\n`));
            } catch {
              /* skip malformed chunk */
            }
          }
        }
        end();
        ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
        ctrl.close();
      } catch {
        end();
        try { ctrl.close(); } catch {}
      }
    },
    cancel() { end(); },
  });
  return new Response(out, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}

/** Only what a client needs from a chunk; host fields (id, fingerprint, provider extras) are dropped and the model is ours. */
function clean(j: Record<string, unknown>, m: Model) {
  const choices = ((j.choices as { index?: number; delta?: Record<string, unknown>; finish_reason?: unknown }[]) ?? []).map((c) => ({
    index: c.index ?? 0,
    delta: { ...(c.delta?.content != null ? { content: c.delta.content } : {}), ...(c.delta?.reasoning_content != null ? { reasoning_content: c.delta.reasoning_content } : {}) },
    finish_reason: c.finish_reason ?? null,
  }));
  return { object: "chat.completion.chunk", model: m.id, choices };
}
