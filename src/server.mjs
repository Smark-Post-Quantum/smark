// SMARK API backend. npm start  ->  http://localhost:5950/api/...
// Env: PORT (5950), HOST, CORS_ORIGIN (* = any; or comma list), WEB_DIR (frontend), SERVE_WEB=0 for API only, RPC_URL (Robinhood Chain RPC)
//      The CA, /admin and wallet sign-in live in the Next app (platform/), which proxies the API paths here.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync, readFileSync, createReadStream } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { live, MARKETS } from "./live.mjs";
import { createLedger } from "./pq/ledger.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = join(ROOT, process.env.WEB_DIR || "frontend");
const PORT = +(process.env.PORT || 5950);
import { ethers } from "ethers";
const SERVE_WEB = process.env.SERVE_WEB !== "0" && existsSync(WEB);
const CORS = (process.env.CORS_ORIGIN || "*").split(",").map((x) => x.trim()).filter(Boolean);
const RPC_MAINNET = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const STARTED = Date.now();

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4", ".woff2": "font/woff2" };
const HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'",
};

// on-chain state of a deployment (local hardhat or mainnet)
const POOL_ABI = [
  "function poolPrice() view returns (uint256)", "function reserveStock() view returns (uint256)", "function reserveUsdg() view returns (uint256)",
  "function feeNow(bool) view returns (tuple(uint256 feeBps,uint256 gapBps,uint256 bandBps,bool toward,bool open,bool stale,uint256 anchor,uint256 anchorAge))",
];
const POOL_EVENTS = [
  "event Liquidity(address indexed who, int256 stockDelta, int256 usdgDelta, int256 shares)",
  "event Swap(address indexed who, bool stockIn, uint256 amountIn, uint256 amountOut, uint256 feeBps, uint256 poolPrice, uint256 anchor, bool marketOpen)",
];
const ORACLE_ABI = [
  "function latest() view returns (uint128,uint64)", "function sigma() view returns (uint256)", "function rewardPool() view returns (uint256)",
  "function roundCount() view returns (uint256)", "function live() view returns (bool,uint256)", "function window() view returns (uint64)",
  "function rounds(uint256) view returns (address reporter,uint128 amount,uint128 price,uint64 start,uint32 challenges,bool settled)",
];
// last good chain read; a slow or failing RPC serves it (marked stale) instead of an error
let lastChain = null;
async function refreshChain() {
  try { const v = await chain(); if (v.deployed) lastChain = { ...v, readAt: Date.now() }; return v; }
  catch (e) { return lastChain ? { ...lastChain, stale: true } : { deployed: false, error: e.shortMessage || e.message }; }
}
async function chainCached() {
  if (lastChain && Date.now() - lastChain.readAt < 60_000) return lastChain;
  return refreshChain();
}
async function chain() {
  const net = existsSync(join(ROOT, "data", "deploy-mainnet.json")) ? "mainnet" : existsSync(join(ROOT, "data", "deploy-local.json")) ? "local" : null;
  if (!net) return { deployed: false };
  const dep = JSON.parse(readFileSync(join(ROOT, "data", `deploy-${net}.json`), "utf8"));
  const p = new ethers.JsonRpcProvider(net === "local" ? "http://127.0.0.1:8546" : RPC_MAINNET, undefined, { staticNetwork: true });
  const pool = new ethers.Contract(dep.pool, POOL_ABI, p), oracle = new ethers.Contract(dep.oracle, ORACLE_ABI, p);
  const [price, rs, ru, sell, buy, latest, sigma, rewardPool, n, lv, win, block] = await Promise.all([
    pool.poolPrice(), pool.reserveStock(), pool.reserveUsdg(), pool.feeNow(true), pool.feeNow(false),
    oracle.latest(), oracle.sigma(), oracle.rewardPool(), oracle.roundCount(), oracle.live(), oracle.window(), p.getBlock("latest"),
  ]);
  const rounds = [];
  for (let i = Number(n) - 1; i >= 0 && rounds.length < 8; i--) {
    const r = await oracle.rounds(i);
    rounds.push({ id: i, reporter: r.reporter, price: Number(r.price) / 1e6, amount: Number(ethers.formatUnits(r.amount, 18)), start: Number(r.start), challenges: Number(r.challenges), settled: r.settled });
  }
  // every Liquidity and Swap the pool has emitted, newest first, each with its transaction
  const ev = new ethers.Interface(POOL_EVENTS);
  const logs = await p.getLogs({ address: dep.pool, fromBlock: dep.fromBlock || 0, toBlock: "latest" }).catch(() => []);
  const activity = logs.map((l) => {
    const e = ev.parseLog(l); if (!e) return null;
    const a = e.args, base = { tx: l.transactionHash, block: l.blockNumber, who: a.who };
    if (e.name === "Liquidity") return { ...base, kind: Number(a.shares) >= 0 ? "add" : "remove", stock: Number(ethers.formatUnits(a.stockDelta, 18)), usdg: Number(a.usdgDelta) / 1e6 };
    return { ...base, kind: a.stockIn ? "sell" : "buy", amountIn: a.stockIn ? Number(ethers.formatUnits(a.amountIn, 18)) : Number(a.amountIn) / 1e6, amountOut: a.stockIn ? Number(a.amountOut) / 1e6 : Number(ethers.formatUnits(a.amountOut, 18)), feeBps: Number(a.feeBps), poolPrice: Number(a.poolPrice) / 1e6, anchor: Number(a.anchor) / 1e6, marketOpen: a.marketOpen };
  }).filter(Boolean).reverse();
  const fee = (q) => ({ feeBps: Number(q.feeBps), gapBps: Number(q.gapBps), bandBps: Number(q.bandBps), toward: q.toward, open: q.open, stale: q.stale });
  return {
    deployed: true, network: net, addresses: { stock: dep.stock, usdg: dep.usdg, clock: dep.clock, oracle: dep.oracle, pool: dep.pool },
    explorer: net === "mainnet" ? "https://robinhoodchain.blockscout.com" : null,
    block: { number: block.number, time: block.timestamp },
    pool: { price: Number(price) / 1e6, stock: Number(ethers.formatUnits(rs, 18)), usdg: Number(ru) / 1e6, sellFee: fee(sell), buyFee: fee(buy) },
    activity,
    oracle: { anchor: Number(latest[0]) / 1e6, observedAt: Number(latest[1]), sigmaPct: Number(sigma) / 1e16, rewardPool: Number(rewardPool) / 1e6, rounds, live: lv[0], window: Number(win) },
  };
}

function corsFor(req) {
  const o = req.headers.origin;
  if (CORS.includes("*")) return { "access-control-allow-origin": "*" };
  return o && CORS.includes(o) ? { "access-control-allow-origin": o, vary: "origin" } : {};
}
function send(res, code, body, type = "application/json") {
  // pages, styles and scripts revalidate on every load so a deploy shows at once; images and fonts cache for a day
  const cc = type === "application/json" ? "no-store" : /html|css|javascript/.test(type) ? "no-cache" : "public, max-age=86400";
  res.writeHead(code, { ...HEADERS, "content-type": type, "cache-control": cc });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// post-quantum receipts: every fresh anchor is recorded, and batches are sealed with SLH-DSA
const ledger = createLedger();
ledger.start();
const liveRecorded = () => live().then((v) => (ledger.record(v), v));

// keep both reads warm so a visitor never waits on a cold RPC
refreshChain(); liveRecorded().catch(() => {});
setInterval(() => { refreshChain(); liveRecorded().catch(() => {}); }, 20_000).unref();

function pqRoute(url) {
  const p = url.pathname.slice("/api/pq".length).replace(/\/$/, "");
  const lim = (d, max) => Math.max(1, Math.min(max, +(url.searchParams.get("limit") || d) || d));
  if (p === "") return [200, ledger.status()];
  if (p === "/key") return ledger.publicKey() ? [200, ledger.publicKey()] : [404, { error: "no key yet" }];
  if (p === "/seals") return [200, ledger.seals(lim(20, 200))];
  let m = /^\/seals\/(\d+)$/.exec(p);
  if (m) { const s = ledger.seal(+m[1]); return s ? [200, s] : [404, { error: "no such seal" }]; }
  if (p === "/receipts") return [200, ledger.receipts(lim(30, 500), url.searchParams.get("sym") || undefined)];
  m = /^\/proof\/(r_[0-9a-f]{16})$/.exec(p);
  if (m) { const pr = ledger.proof(m[1]); return [pr.error ? (pr.pending ? 409 : 404) : 200, pr]; }
  return [404, { error: "not found" }];
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const cors = corsFor(req);
    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...cors, "access-control-allow-methods": "GET, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" });
      return res.end();
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method not allowed" });
    if (url.pathname === "/" || url.pathname === "/api" || url.pathname === "/api/") {
      if (!(SERVE_WEB && url.pathname === "/")) return send(res, 200, { name: "smark-api", endpoints: ["/api/health", "/api/live", "/api/chain", "/api/backtest", "/api/markets", "/api/sessions", "/api/pq", "/api/pq/key", "/api/pq/seals", "/api/pq/seals/:seq", "/api/pq/receipts?sym=&limit=", "/api/pq/proof/:receiptId"] });
    }
    if (url.pathname === "/api/health") return send(res, 200, { ok: true, uptimeSec: Math.round((Date.now() - STARTED) / 1000), chainCachedAt: lastChain?.readAt ?? null });
    if (url.pathname === "/api/sessions") return send(res, 200, await readFile(join(ROOT, "data", "sessions.json")));
    if (url.pathname === "/api/live") return send(res, 200, await liveRecorded());
    if (url.pathname === "/api/pq" || url.pathname.startsWith("/api/pq/")) { const [code, body] = pqRoute(url); return send(res, code, body); }
    if (url.pathname === "/api/backtest") return send(res, 200, await readFile(join(ROOT, "data", "backtest.json")));
    if (url.pathname === "/api/chain") return send(res, 200, await chainCached());
    if (url.pathname === "/api/markets") return send(res, 200, MARKETS);
    if (!SERVE_WEB || url.pathname.startsWith("/api/")) return send(res, 404, { error: "not found" });
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith("/")) p += "index.html";
    p = normalize(p).replace(/^(\.\.[/\\])+/, "");
    const file = join(WEB, p);
    if (!file.startsWith(WEB)) return send(res, 403, "forbidden", "text/plain");
    const st = await stat(file).catch(() => null);
    if (!st) return send(res, 404, "not found", "text/plain");
    if (st.isDirectory()) { res.writeHead(301, { location: url.pathname + "/" }); return res.end(); }
    // videos answer byte ranges (Safari and iOS will not play an mp4 without them)
    if (extname(file) === ".mp4") {
      const size = st.size, m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
      const base = { ...HEADERS, "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "public, max-age=86400" };
      if (!m) { res.writeHead(200, { ...base, "content-length": size }); return createReadStream(file).pipe(res); }
      const start = m[1] ? +m[1] : Math.max(0, size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
      if (start >= size || start > end) { res.writeHead(416, { ...base, "content-range": `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
      return createReadStream(file, { start, end }).pipe(res);
    }
    send(res, 200, await readFile(file), TYPES[extname(file)] || "application/octet-stream");
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
}).listen(PORT, process.env.HOST || undefined, () => console.log(`SMARK API on http://localhost:${PORT}/api  (CORS: ${CORS.join(", ")}${SERVE_WEB ? ", site on http://localhost:" + PORT + "/" : ""})`));
