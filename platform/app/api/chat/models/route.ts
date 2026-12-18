import { MODELS, DEFAULT_CHAT, publicModel } from "@/lib/models";
import { chatReady } from "@/lib/chat";
export const dynamic = "force-dynamic";

/** Free chat models, the default one, and whether chat is switched on (the server has its host key). */
export function GET() {
  return Response.json({ ready: chatReady(), default: DEFAULT_CHAT, models: MODELS.map(publicModel) }, { headers: { "cache-control": "no-store" } });
}
