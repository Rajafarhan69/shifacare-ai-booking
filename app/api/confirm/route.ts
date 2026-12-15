// The Confirm / Cancel buttons on a confirmation card, plus clicking an offered slot.
// This is the only route that turns a pending change into a saved one.
import { requireRole } from "@/lib/auth/guard";
import { applyDecision, pickOfferedSlot } from "@/lib/chat/orchestrator";
import { saveChatMessage } from "@/lib/clinic";

export async function POST(req: Request) {
  const u = await requireRole("patient");
  if (u instanceof Response) return u;
  const body = await req.json().catch(() => ({}));
  const statuses: string[] = [];
  const emit = (s: string) => statuses.push(s);
  try {
    if (body.slot && body.slot.date && body.slot.time) {
      await saveChatMessage(u.id, { role: "user", content: `I'll take ${body.label || body.slot.date + " " + body.slot.time}` });
      return Response.json(await pickOfferedSlot(u, { date: String(body.slot.date), time: String(body.slot.time) }, emit));
    }
    const pendingId = Number(body.pendingId);
    // A malformed request is the client's mistake: say so plainly instead of a server error.
    if (!Number.isInteger(pendingId) || pendingId <= 0) return Response.json({ error: "Nothing to confirm." }, { status: 400 });
    const decision = body.decision === "confirm" ? "confirm" : "cancel";
    await saveChatMessage(u.id, { role: "user", content: decision === "confirm" ? "Confirm" : "Cancel" });
    return Response.json(await applyDecision(u, pendingId, decision, "en", emit));
  } catch (e) {
    console.error("confirm failed", e);
    return Response.json({ error: "Sorry, that didn't go through and nothing was changed. Please try again." }, { status: 500 });
  }
}
