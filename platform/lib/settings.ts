import { meta, setMeta } from "./db";

/** Token settings set from /admin: contract address, ticker and buy link. Empty contract = "Coming soon" on the site. */
export type Token = { contract: string; symbol: string; buy: string };

export function getToken(): Token {
  return { contract: meta("contract") || "", symbol: meta("symbol") || "", buy: meta("buy") || "" };
}
export function setToken(t: Token) {
  setMeta("contract", t.contract || null);
  setMeta("symbol", t.symbol || null);
  setMeta("buy", t.buy || null);
}
