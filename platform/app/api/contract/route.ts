import { getToken } from "@/lib/settings";
export const dynamic = "force-dynamic";

/** Public: the live contract address (null before launch), ticker and buy link. */
export function GET() {
  const t = getToken();
  return Response.json(
    { contract: t.contract || null, symbol: t.symbol || null, buy: t.contract && t.buy ? t.buy : null },
    { headers: { "cache-control": "no-store" } },
  );
}
