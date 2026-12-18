"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/Logo";
import { api } from "@/lib/client";
import type { Token } from "@/lib/settings";

const box: React.CSSProperties = { width: "100%", maxWidth: 520, padding: "clamp(20px, 4vw, 32px)", border: "1px solid var(--edge-2)", background: "var(--bg-1)" };
const h1: React.CSSProperties = { margin: "0 0 6px", fontSize: 24, fontWeight: 500, letterSpacing: "-0.02em" };
const ADDR = /^0x[0-9a-fA-F]{40}$/;

export function AdminPanel({ signedIn, token }: { signedIn: boolean; token: Token }) {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [ca, setCa] = useState(token.contract);
  const [symbol, setSymbol] = useState(token.symbol);
  const [buy, setBuy] = useState(token.buy);
  const [saved, setSaved] = useState(token);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const login = () => run(async () => { await api("/api/admin/login", { method: "POST", json: { password: pw } }); setPw(""); router.refresh(); });
  const logout = () => run(async () => { await api("/api/admin/logout", { method: "POST" }); router.refresh(); });
  const save = (t: Token) => run(async () => {
    const r = await api<Token>("/api/admin/contract", { method: "PUT", json: t });
    const next = { contract: r.contract, symbol: r.symbol, buy: r.buy };
    setCa(next.contract); setSymbol(next.symbol); setBuy(next.buy); setSaved(next);
    setMsg({ ok: true, text: next.contract ? "Saved. The CA chip at the top of the site now shows this address." : "Cleared. The site shows \"Coming soon\" again." });
  });

  const c = ca.trim();
  const valid = !c || ADDR.test(c);
  const changed = c !== saved.contract || symbol.trim().replace(/^\$/, "").toUpperCase() !== saved.symbol || buy.trim() !== saved.buy;

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "32px 16px" }}>
      <div style={box}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <Logo suffix=" admin" />
          {signedIn && <button className="btn btn-sm" onClick={logout} disabled={busy}>Sign out</button>}
        </div>

        {!signedIn ? (
          <form onSubmit={(e) => { e.preventDefault(); login(); }}>
            <h1 style={h1}>Admin sign-in</h1>
            <p className="muted" style={{ margin: "0 0 20px", fontSize: 14 }}>Only the site owner can change the contract address.</p>
            <label className="label" htmlFor="pw">Password</label>
            <input id="pw" className="field" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
            <button className="btn btn-primary" style={{ width: "100%", marginTop: 16 }} disabled={busy || !pw}>{busy ? "Checking…" : "Sign in"}</button>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (valid) save({ contract: c, symbol: symbol.trim(), buy: buy.trim() }); }}>
            <h1 style={h1}>Token contract address</h1>
            <p className="muted" style={{ margin: "0 0 20px", fontSize: 14 }}>Shown in the CA chip at the top of the site. Leave it empty to show &ldquo;Coming soon&rdquo;.</p>

            <label className="label" htmlFor="ca">CA on Robinhood Chain</label>
            <input id="ca" className="field mono" placeholder="0x…" spellCheck={false} autoComplete="off" value={ca} onChange={(e) => setCa(e.target.value)}
              aria-invalid={!valid} style={!valid ? { borderColor: "var(--down)" } : undefined} />
            {!valid && <p className="down" style={{ margin: "8px 0 0", fontSize: 13 }}>Needs 0x followed by 40 hex characters.</p>}

            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 12, marginTop: 14 }}>
              <div>
                <label className="label" htmlFor="sym">Ticker</label>
                <input id="sym" className="field mono" placeholder="SMARK" maxLength={13} spellCheck={false} autoComplete="off" value={symbol} onChange={(e) => setSymbol(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="buy">Buy link (optional)</label>
                <input id="buy" className="field" type="url" placeholder="https://…" spellCheck={false} autoComplete="off" value={buy} onChange={(e) => setBuy(e.target.value)} />
              </div>
            </div>

            <p className="faint mono" style={{ margin: "12px 0 0", fontSize: 12 }}>Live now: {saved.contract || "Coming soon (no address)"}</p>
            <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
              <button className="btn btn-primary" disabled={busy || !valid || !changed}>{busy ? "Saving…" : "Save"}</button>
              {saved.contract && <button type="button" className="btn" disabled={busy} onClick={() => { if (confirm("Clear the contract address? The site will show \"Coming soon\".")) save({ contract: "", symbol: saved.symbol, buy: "" }); }}>Clear</button>}
              <a href="/" className="btn btn-ghost" target="_blank" rel="noopener noreferrer">View site ↗</a>
            </div>
          </form>
        )}

        {msg && <p role="status" className={msg.ok ? "up" : "down"} style={{ margin: "16px 0 0", fontSize: 14 }}>{msg.text}</p>}
      </div>
    </main>
  );
}
