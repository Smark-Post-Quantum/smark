import type { Metadata } from "next";
import { isAdmin } from "@/lib/admin";
import { getToken } from "@/lib/settings";
import { AdminPanel } from "./panel";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Admin() {
  const signedIn = await isAdmin();
  // keyed on sign-in so the form remounts with the saved values after login (useState keeps its first props otherwise)
  return <AdminPanel key={signedIn ? "in" : "out"} signedIn={signedIn} token={signedIn ? getToken() : { contract: "", symbol: "", buy: "" }} />;
}
