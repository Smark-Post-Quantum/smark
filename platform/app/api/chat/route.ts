import { err } from "@/lib/auth";
import { checkChat, streamChat } from "@/lib/chat";
import { useTrial } from "@/lib/trial";
export const dynamic = "force-dynamic";

/** Free-trial chat: {model, messages, temperature?, max_tokens?} -> streamed reply. One request spends one free prompt. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err(400, "Body must be JSON");
  const ok = checkChat(body);
  if (ok instanceof Response) return ok;
  const t = await useTrial();
  if (t.result === "used_up") return err(402, "Your free prompts are used up.", "trial_exhausted");
  if (t.result === "daily_cap") return err(429, "Today's free prompts are all used. Come back tomorrow (UTC).", "trial_daily_cap");
  return streamChat(req, ok.m, ok.messages, body, t.refund);
}
