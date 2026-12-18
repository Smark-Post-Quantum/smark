(() => {
  const SITE = window.SITE || {};
  const API = (SITE.api || "").replace(/\/$/, "");
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (v, d = 2) => Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v, d = 2) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}%`;
  const bps = (v) => (v / 100).toFixed(2) + "%";
  const usd = (v) => (v < 0 ? "−$" : "$") + fmt(Math.abs(v));
  const short = (a) => (a ? a.slice(0, 6) + "…" + a.slice(-4) : "–");
  const ny = (t) => new Date(t * 1000).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " NY";
  const dur = (s, secs) => {
    s = Math.max(0, Math.floor(s));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return d ? `${d}d ${h}h ${m}m` : h ? `${h}h ${m}m${secs ? ` ${x}s` : ""}` : `${m}m ${x}s`;
  };
  const get = (p) => fetch(API + p, { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });

  // ---------- brand + theme ----------
  if (SITE.name) {
    $$("[data-brand]").forEach((el) => (el.textContent = SITE.name));
    document.title = document.title.replace(/^[^·]+/, SITE.name + " ");
  }
  if (SITE.tagline) $$("[data-tagline]").forEach((el) => (el.textContent = SITE.tagline));
  $$("[data-link]").forEach((a) => {
    const href = SITE.links?.[a.dataset.link];
    if (!href || href === "#") a.remove(); else { a.href = href; a.target = "_blank"; a.rel = "noopener"; }
  });
  $("#year").textContent = new Date().getFullYear();
  $("#theme").addEventListener("click", () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("theme", t); } catch {}
  });

  window.Illos?.render();

  // ---------- live ----------
  let LIVE = null, SEL = 0;
  const NAMES = { OPEN: "open", OVERNIGHT: "overnight", WEEKEND: "weekend" };

  let PQ = null, PQR = [];
  function tick() {
    const now = Date.now() / 1000;
    if (LIVE) {
      const c = LIVE.clock, el = $("#desk-clock");
      if (c.state === "OPEN") el.textContent = `NYSE is open, closes in ${dur(c.close - now)} (${ny(c.close)}).`;
      else if (c.state in NAMES) el.textContent = `NYSE ${NAMES[c.state]}, shut for ${dur(now - c.lastClose)}, opens in ${dur(c.nextOpen - now)} (${ny(c.nextOpen)}).`;
      else el.textContent = "The NYSE calendar needs updating (npm run sessions).";
    }
    if (PQ) {
      const L = PQ.latest, led = $(".status .led");
      if (!L) { $("#hero-state").textContent = "No seal yet"; $("#hero-cd").textContent = PQ.signing ? `First seal within ${dur(PQ.sealEverySec)}` : `Sealing paused: ${PQ.locked || "locked"}`; return; }
      const at = Date.parse(L.sealedAt) / 1000, next = at + PQ.sealEverySec;
      $("#hero-state").textContent = `Seal #${L.seq} · ${L.receipts} receipts signed ${dur(now - at)} ago`;
      $("#hero-cd").textContent = PQ.signing
        ? (next > now ? `Next seal in ${dur(next - now, true)} · ${PQ.alg}` : `Sealing the next batch… · ${PQ.alg}`)
        : `Sealing paused: ${PQ.locked || "locked"}`;
      led.classList.toggle("off", !PQ.signing);
    }
  }
  setInterval(tick, 1000);

  function spark(m) {
    const pts = (m.path || []).map((p) => p.px);
    if (pts.length < 2 || !m.lastClose) return `<div class="spark"></div>`;
    const all = [...pts, m.lastClose], lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.18 || 1;
    const X = (i) => (i / (pts.length - 1)) * 300, Y = (v) => 100 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 96;
    const line = pts.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    return `<svg class="spark" viewBox="0 0 300 104" preserveAspectRatio="none" role="img" aria-label="Anchor since the last close against the closing price">
      <polygon class="a" points="0,104 ${line} 300,104"/>
      <line class="c" x1="0" x2="300" y1="${Y(m.lastClose)}" y2="${Y(m.lastClose)}"/>
      <polyline class="l" points="${line}"/></svg>`;
  }

  function desk() {
    const ms = LIVE.markets;
    const tabs = $("#tabs");
    if (tabs.children.length !== ms.length) {
      tabs.innerHTML = ms.map((m, i) => `<button type="button" role="tab" data-i="${i}">${esc(m.sym)}</button>`).join("");
      tabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { SEL = +b.dataset.i; desk(); } });
    }
    $$("button", tabs).forEach((b, i) => b.setAttribute("aria-selected", i === SEL));
    const m = ms[SEL], closed = LIVE.clock.state !== "OPEN";
    $("#desk-upd").textContent = `Updated ${new Date(LIVE.now * 1000).toLocaleTimeString()}${LIVE.stale ? " · source slow, showing last good prices" : ""}`;
    if (m.error) { $("#desk-body").innerHTML = `<p class="empty">No price for ${esc(m.sym)} right now: ${esc(m.error)}</p>`; return; }
    const dir = m.gapPct >= 0 ? "up" : "down";
    $("#desk-body").innerHTML = `
      <div class="desk-l">
        <p class="tag">Market ${SEL + 1} of ${ms.length} · ${esc(m.perp)}</p>
        <h3>${esc(m.sym)} <span>${esc(m.name)}</span></h3>
        <p>${closed
          ? `The exchange is shut. The perp says ${esc(m.sym)} is <b class="${dir}">${pct(m.gapPct)}</b> from the last close, so a trade that closes that gap pays for it.`
          : `The exchange is trading. The pool tracks the live market and pays the base fee.`}</p>
        <ul class="kv">
          <li><span>Anchor</span><b>${fmt(m.anchor)}</b></li>
          <li><span>Last close</span><b>${fmt(m.lastClose)}</b></li>
          <li><span>Gap</span><b class="${dir}">${pct(m.gapPct)}</b></li>
          <li><span>Perp mid</span><b>${fmt(m.mid, m.mid > 1000 ? 1 : 2)}</b></li>
          <li><span>Basis</span><b>${Number(m.basis).toFixed(4)}</b></li>
          <li><span>σ hourly</span><b>${Number(m.sigmaPct).toFixed(2)}%</b></li>
          <li><span>Band</span><b>${bps(m.bandBps)}</b></li>
          <li><span>Token</span><b>${short(m.token)}</b></li>
        </ul>
      </div>
      <div class="desk-r">
        <div>
          <div class="big">${bps(m.feeBps)}</div>
          <p class="big-cap">${closed ? "Fee to close the gap right now" : "Fee in session"}</p>
        </div>
        ${spark(m)}
        <div class="feecmp">
          <div>Flat pool fee<b>${bps(m.flatFeeBps)}</b></div>
          <div class="k">Anchored fee<b>${bps(m.feeBps)}</b></div>
        </div>
      </div>`;
  }

  async function loadLive() {
    try { LIVE = await get("/api/live"); tick(); desk(); }
    catch { if (!LIVE) $("#desk-body").innerHTML = `<p class="empty">The API is not answering. Is the backend running?</p>`; }
  }

  // ---------- chain ----------
  async function loadChain() {
    let c;
    try { c = await get("/api/chain"); } catch { $("#chain-list").innerHTML = "<li>The chain could not be read right now.</li>"; return; }
    if (!c.deployed) { $("#chain-list").innerHTML = `<li>Not deployed yet. No SMARK contract is live on any chain.${c.error ? " " + esc(c.error) : ""}</li>`; return; }
    const ex = c.explorer, link = (a) => (ex ? `<a href="${esc(ex)}/address/${esc(a)}" target="_blank" rel="noopener">${short(a)}</a>` : short(a));
    const age = Math.max(0, Date.now() / 1000 - c.oracle.observedAt);
    Illos.set("block", `BLOCK ${c.block.number}`);
    $("#chain-net").textContent = `${c.network} · block ${c.block.number}${c.stale ? " · last good read" : ""}`;
    $("#chain-list").innerHTML = [
      ["Anchor on chain", c.oracle.observedAt ? `${fmt(c.oracle.anchor)} <span class="dim">· ${dur(age)} ago</span>` : `<span class="dim">waiting for the first report</span>`],
      ["Network", `${esc(c.network)}`],
      ["Pool price", `${fmt(c.pool.price)}`],
      ["Fee, selling stock", bps(c.pool.sellFee.feeBps)],
      ["Fee, buying stock", bps(c.pool.buyFee.feeBps)],
      ["Hourly σ of anchors", `${Number(c.oracle.sigmaPct).toFixed(2)}%`],
      ["Challenge window", `${Math.round(c.oracle.window / 60)} min`],
      ["Pool", link(c.addresses.pool)],
      ["Oracle", link(c.addresses.oracle)],
      ["Clock", link(c.addresses.clock)],
    ].map(([k, v]) => `<li>${k}<b>${v}</b></li>`).join("");
    $("#rounds tbody").innerHTML = c.oracle.rounds.length
      ? c.oracle.rounds.map((r) => `<tr><td class="m">#${r.id}</td><td class="m">${fmt(r.price)}</td><td class="m">${r.amount.toFixed(3)}</td><td class="m">${link(r.reporter)}</td><td class="m">${r.challenges}</td><td><span class="pill${r.settled ? "" : " wait"}">${r.settled ? "settled" : "in window"}</span></td></tr>`).join("")
      : `<tr><td colspan="6" class="empty">No rounds yet.</td></tr>`;
  }

  // ---------- post-quantum receipts ----------
  async function loadPq() {
    let st, rs;
    try { [st, rs] = await Promise.all([get("/api/pq"), get("/api/pq/receipts?limit=12")]); }
    catch { $("#pq-list").innerHTML = "<li>The receipt ledger could not be read right now.</li>"; return; }
    PQ = st; PQR = rs; tick();
    const L = st.latest, base = API;
    $("#pq-key").href = $("#cta-key").href = base + "/api/pq/key";
    if (L) { Illos.set("seal", `SEAL #${L.seq} · SLH-DSA`); Illos.set("root", `ROOT ${L.root.slice(0, 10)}…`); }
    const r0 = rs.find((r) => r.seal != null) || rs[0];
    if (r0) {
      Illos.set("receipt", `RECEIPT ${r0.id.slice(0, 11)}…`);
      $("#cta-quote").innerHTML = `<p>${esc(r0.sym)} anchor <b>${fmt(r0.anchor)}</b> at ${esc(new Date(r0.t * 1000).toISOString().slice(11, 16))} UTC, ${esc(String(r0.session).toLowerCase())}. ${r0.seal == null ? "Waiting for the next seal." : `Sealed in <b>#${r0.seal}</b>, signed with ${esc(st.alg)}.`}</p>
        <footer><i>${esc(r0.sym.slice(0, 2))}</i><span class="mono">${esc(r0.id)}${r0.seal == null ? "" : ` · <a href="${esc(base)}/api/pq/proof/${esc(r0.id)}" download="${esc(r0.id)}.proof.json">proof</a>`}</span></footer>`;
    }
    $("#pq-net").textContent = `${st.receipts} receipts · ${st.seals} seals`;
    $("#pq-list").innerHTML = [
      ["Signature", esc(st.alg)],
      ["Backup encryption", st.kem ? esc(st.kem) : `<span class="dim">none</span>`],
      ["Signing key", st.key ? `<span class="mono">${esc(st.key)}</span>` : `<span class="dim">no key yet</span>`],
      ["Sealing", st.signing ? `every ${dur(st.sealEverySec)}` : `<span class="dim">paused: ${esc(st.locked || "locked")}</span>`],
      ["Latest seal", L ? `#${L.seq} <span class="dim">· ${L.receipts} receipts · ${dur(Math.max(0, Date.now() / 1000 - Date.parse(L.sealedAt) / 1000))} ago</span>` : `<span class="dim">none yet</span>`],
      ["Merkle root", L ? `<span class="mono">${esc(L.root.slice(0, 16))}…</span>` : "—"],
      ["Waiting for the next seal", String(st.pending)],
    ].map(([k, v]) => `<li>${k}<b>${v}</b></li>`).join("");
    $("#pq-receipts tbody").innerHTML = rs.length
      ? rs.map((r) => `<tr><td class="m">${esc(new Date(r.t * 1000).toISOString().slice(5, 16).replace("T", " "))}</td><td>${esc(r.sym)}</td><td class="m">${esc(String(r.session).toLowerCase())}</td><td class="m">${fmt(r.anchor)}</td><td class="m">${bps(r.feeBps)}</td><td class="m">${esc(r.id)}</td><td>${r.seal == null ? `<span class="pill wait">pending</span>` : `<a class="pill" href="${esc(base)}/api/pq/proof/${esc(r.id)}" download="${esc(r.id)}.proof.json">#${r.seal} · proof</a>`}</td></tr>`).join("")
      : `<tr><td colspan="7" class="empty">No receipts yet.</td></tr>`;
  }

  // ---------- backtest ----------
  let BT = null, BSEL = null, ALL = false;
  function sumPair(p) {
    const w = p.weekends, n = w.length || 1;
    const flat = w.reduce((a, x) => a + x.flat.lpLoss, 0), anch = w.reduce((a, x) => a + x.anchored.lpLoss, 0);
    return {
      n: w.length, flat, anch, cut: flat > 0 ? (1 - anch / flat) * 100 : 0,
      anchorErr: w.reduce((a, x) => a + Math.abs(x.anchorErrPct), 0) / n,
      staleErr: w.reduce((a, x) => a + Math.abs(x.staleErrPct), 0) / n,
      fee: w.reduce((a, x) => a + (x.anchored.avgFeePct || 0), 0) / n,
    };
  }
  function weeks() {
    const w = [...BT.pairs[BSEL].weekends].reverse(), rows = ALL ? w : w.slice(0, 8);
    $$("#bt-tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.s === BSEL));
    $("#bt-weeks tbody").innerHTML = rows.map((x) => `<tr>
      <td class="m">${esc(x.from)} → ${esc(x.to)}</td><td class="m">${x.hours}</td><td class="m">${fmt(x.fridayClose)}</td>
      <td class="m">${fmt(x.anchorAtOpen)}</td><td class="m">${fmt(x.mondayOpen)}</td>
      <td class="m ${x.gapPct >= 0 ? "up" : "down"}">${pct(x.gapPct)}</td><td class="m">${usd(x.flat.lpLoss)}</td><td class="m">${usd(x.anchored.lpLoss)}</td></tr>`).join("");
    $("#bt-more").hidden = w.length <= 8;
    $("#bt-more").textContent = ALL ? "Show the latest eight" : `Show all ${w.length} weekends`;
  }
  async function loadBacktest() {
    try { BT = await get("/api/backtest"); } catch { $("#bt-sum tbody").innerHTML = `<tr><td colspan="4" class="empty">The backtest could not be loaded.</td></tr>`; return; }
    const syms = Object.keys(BT.pairs), S = Object.fromEntries(syms.map((s) => [s, sumPair(BT.pairs[s])]));
    const tvl = BT.params?.tvl ? `$${fmt(BT.params.tvl / 1e6, 0)}M` : "A";
    $("#bt-sub").textContent = `${tvl} constant-product pool per stock, arbitraged every closed hour to the perps price, then to the real Monday open. Spot from ${BT.sources?.spot || "Yahoo Finance"}, anchor from ${BT.sources?.anchor || "Hyperliquid perps"}.`;
    $("#bt-sum tbody").innerHTML = syms.map((s) => `<tr>
      <td>${esc(s)}<span class="cell-cap">${S[s].n} weekends</span></td>
      <td><span class="cell-cap">LP loss</span>${usd(S[s].flat)}</td>
      <td><span class="cell-cap">LP loss</span>${usd(S[s].anch)}</td>
      <td class="res">${S[s].cut.toFixed(1)}% less LP loss</td></tr>`).join("");
    const best = syms.reduce((a, s) => (S[s].cut > S[a].cut ? s : a), syms[0]), t = S[syms[0]];
    $("#bt-stats").innerHTML = [
      [`${S[best].cut.toFixed(1)}%`, `${best} weekend LP loss cut`, `Across ${S[best].n} real weekends, the bot that waited for Monday paid most of the gap it closed.`],
      [`${(t.staleErr / (t.anchorErr || 1)).toFixed(1)}×`, `Closer to Monday's open, ${syms[0]}`, `The anchor missed the Monday open by ${t.anchorErr.toFixed(2)}% on average. Friday's close missed by ${t.staleErr.toFixed(2)}%.`],
      [`${t.fee.toFixed(2)}%`, `Average weekend fee, ${syms[0]}`, `Most weekends the fee stays near the base. It climbs only when the perps have already moved.`],
    ].map(([n, l, q]) => `<article class="panel stat"><div class="n">${n}</div><p class="l">${l}</p><p class="q">${q}</p></article>`).join("");
    BSEL = syms[0];
    $("#bt-tabs").innerHTML = syms.map((s) => `<button type="button" role="tab" data-s="${esc(s)}">${esc(s)}</button>`).join("");
    $("#bt-tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { BSEL = b.dataset.s; ALL = false; weeks(); } });
    $("#bt-more").addEventListener("click", () => { ALL = !ALL; weeks(); });
    weeks();
  }

  loadLive(); loadChain(); loadPq(); loadBacktest();
  setInterval(loadLive, 20_000);
  setInterval(loadChain, 30_000);
  setInterval(loadPq, 30_000);
})();
