// The logged-in patient's own appointments + any change waiting for their Confirm.
import { requireRole } from "@/lib/auth/guard";
import { getMyAppointments, getOpenPending } from "@/lib/clinic";
import { cardFor } from "@/lib/chat/cards";

export async function GET() {
  const u = await requireRole("patient");
  if (u instanceof Response) return u;
  const [appointments, pending] = await Promise.all([getMyAppointments(u.id), getOpenPending(u.id)]);
  return Response.json({ appointments, pendingCard: pending ? cardFor(pending.id, pending.action) : null });
}
