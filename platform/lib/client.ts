"use client";
// Browser-side helpers: API calls and wallet sign-in (SIWE with an injected wallet).
import { createSiweMessage } from "viem/siwe";

export async function api<T = unknown>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const r = await fetch(path, {
    ...init,
    headers: { ...(init?.json !== undefined ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `Request failed (${r.status})`);
  return j as T;
}

type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID || 4663);

/** Connect an injected wallet (MetaMask, Rabby …), sign one SIWE message; the server sets an httpOnly session cookie. */
export async function signIn() {
  const e = (window as unknown as { ethereum?: Eth }).ethereum;
  if (!e) throw new Error("Connect a browser wallet such as MetaMask or Rabby to sign in.");
  const [address] = (await e.request({ method: "eth_requestAccounts" })) as `0x${string}`[];
  const { nonce } = await api<{ nonce: string }>("/api/auth/nonce");
  const message = createSiweMessage({
    domain: location.host, address, uri: location.origin, version: "1", chainId: CHAIN_ID, nonce,
    statement: "Sign in to SMARK. This costs nothing and sends no transaction.",
    expirationTime: new Date(Date.now() + 10 * 60_000),
  });
  const signature = await e.request({ method: "personal_sign", params: [message, address] });
  return api<{ address: string }>("/api/auth/verify", { method: "POST", json: { message, signature } });
}

export const signOut = () => api("/api/auth/logout", { method: "POST" });
