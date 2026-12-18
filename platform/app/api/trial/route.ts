import { trialState } from "@/lib/trial";
export const dynamic = "force-dynamic";

/** This browser's free prompts left. */
export async function GET() {
  return Response.json(await trialState(), { headers: { "cache-control": "no-store" } });
}
