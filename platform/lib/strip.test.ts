import { test } from "node:test";
import assert from "node:assert/strict";

process.env.VIKEY_API_KEY = "test-key";
process.env.NVIDIA_API_KEY = "nv-key";
const { buildUpstreamBody } = await import("./upstream.ts");
const { chatRequest } = await import("./hosts.ts");
const { MODELS } = await import("./models.ts");

test("only allow-listed fields reach the model host; identifying ones are dropped", () => {
  const m = MODELS[0];
  const messages = [{ role: "user" as const, content: "hi" }];
  const sent = { model: m.id, messages, temperature: 0.2, user: "0xWALLET", metadata: { ip: "203.0.113.9" }, wallet: "0xabc", ip: "198.51.100.7" };
  const body = buildUpstreamBody(m, sent, messages, 100) as Record<string, unknown>;
  assert.deepEqual(Object.keys(body).sort(), ["max_tokens", "messages", "model", "stream", "temperature"]);
  assert.equal(body.model, m.upstream);
  assert.ok(!JSON.stringify(body).includes("0xWALLET") && !JSON.stringify(body).includes("203.0.113.9"));
});

test("the upstream request carries only the pooled key and a fixed user agent", () => {
  const r = chatRequest({ model: "x", messages: [] });
  assert.deepEqual(Object.keys(r.headers).sort(), ["Accept", "Authorization", "Content-Type", "User-Agent"]);
  assert.equal(r.headers["User-Agent"], "smark");
  assert.equal(r.headers.Authorization, "Bearer test-key");
  assert.equal(r.url, "https://api.vikey.ai/v1/chat/completions");
});

test("an nvidia: model goes to NVIDIA with NVIDIA's key, and the prefix never leaves", () => {
  const r = chatRequest({ model: "nvidia:nvidia/nemotron-3.5-lightning-30b-a3b", messages: [] });
  assert.equal(r.url, "https://integrate.api.nvidia.com/v1/chat/completions");
  assert.equal(r.headers.Authorization, "Bearer nv-key");
  assert.equal(r.body.model, "nvidia/nemotron-3.5-lightning-30b-a3b");
});

test("a model without a prefix stays on Vikey, body untouched", () => {
  const body = { model: "anthropic/haiku-5.5", messages: [] };
  const r = chatRequest(body);
  assert.equal(r.url, "https://api.vikey.ai/v1/chat/completions");
  assert.equal(r.body.model, "anthropic/haiku-5.5");
});
