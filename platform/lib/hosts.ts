// The chat model hosts, both OpenAI-compatible. A model's upstream id picks one: "nvidia:<id>" goes to NVIDIA,
// anything else to Vikey. Requests leave under one pooled key per host with no client IP, user agent or wallet attached.
const HOSTS = {
  vikey: { base: "https://api.vikey.ai/v1", key: () => process.env.VIKEY_API_KEY },
  // NVIDIA_BASE_URL only for local tests against a stand-in host; unset = NVIDIA
  nvidia: { base: process.env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1", key: () => process.env.NVIDIA_API_KEY },
};
export type Host = keyof typeof HOSTS;

const headers = (h: Host) => ({
  Authorization: `Bearer ${HOSTS[h].key()}`,
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": "smark",
});

/** Which host serves an upstream id, and the id that host knows it by. */
export function route(upstream: string): { host: Host; model: string } {
  return upstream.startsWith("nvidia:") ? { host: "nvidia", model: upstream.slice("nvidia:".length) } : { host: "vikey", model: upstream };
}

/** The exact request a chat call sends upstream. Used by the real call and by the public preview (/v1/outgoing). */
export function chatRequest(body: Record<string, unknown>) {
  const { host, model } = route(String(body.model));
  return { url: `${HOSTS[host].base}/chat/completions`, method: "POST", headers: headers(host), body: { ...body, model } };
}

export function upstreamChat(body: Record<string, unknown>, signal?: AbortSignal) {
  const r = chatRequest(body);
  return fetch(r.url, { method: r.method, headers: r.headers, body: JSON.stringify(r.body), signal });
}

export async function upstreamOk(host: Host) {
  try {
    const r = await fetch(`${HOSTS[host].base}/models`, { headers: headers(host), signal: AbortSignal.timeout(5000) });
    return r.ok;
  } catch {
    return false;
  }
}
