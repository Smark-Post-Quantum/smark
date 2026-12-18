import { isAddress, getAddress } from "viem";
import { isAdmin } from "@/lib/admin";
import { err } from "@/lib/auth";
import { getToken, setToken } from "@/lib/settings";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return err(401, "Not signed in as admin");
  return Response.json(getToken());
}

/** Body {contract, symbol, buy}. contract "" clears it: the site shows "Coming soon" again. */
export async function PUT(req: Request) {
  if (!(await isAdmin())) return err(401, "Not signed in as admin");
  const b = (await req.json().catch(() => ({}))) as { contract?: string; symbol?: string; buy?: string };
  const c = String(b.contract ?? "").trim();
  const symbol = String(b.symbol ?? "").trim().replace(/^\$/, "").toUpperCase();
  const buy = String(b.buy ?? "").trim();
  if (c && !isAddress(c, { strict: false })) return err(400, "That is not a valid contract address (0x followed by 40 hex characters).");
  if (symbol && !/^[A-Z0-9]{1,12}$/.test(symbol)) return err(400, "Ticker: 1 to 12 letters or digits.");
  if (buy) {
    let ok = false;
    try { ok = new URL(buy).protocol === "https:"; } catch {}
    if (!ok) return err(400, "Buy link must start with https://");
  }
  const t = { contract: c ? getAddress(c) : "", symbol, buy: c ? buy : "" };
  setToken(t);
  return Response.json({ ok: true, ...t });
}
