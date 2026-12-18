import { getToken } from "@/lib/settings";
export const dynamic = "force-dynamic";

/** Same data as /api/contract in the shape the site's ca.js reads ({live, ca, symbol, buy}). */
export function GET() {
  const t = getToken();
  return Response.json(
    { live: !!t.contract, ca: t.contract, symbol: t.symbol, buy: t.contract ? t.buy : "" },
    { headers: { "cache-control": "no-store" } },
  );
}
