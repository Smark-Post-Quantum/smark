import { sessionAccount, err } from "@/lib/auth";
export const dynamic = "force-dynamic";

/** The wallet signed in on this browser (SIWE session), or 401. */
export async function GET() {
  const a = await sessionAccount();
  if (!a) return err(401, "Not signed in");
  return Response.json({ address: a.address, since: a.created });
}
