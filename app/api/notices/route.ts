// GET -> {notices:[{id, text, offer?:{doctorId,date,time}}]}: waitlist news for the logged-in patient only.
import { requireRole } from "@/lib/auth/guard";
import { getNotices } from "@/lib/clinic";

export async function GET() {
  const u = await requireRole("patient");
  if (u instanceof Response) return u;
  return Response.json({ notices: await getNotices(u.id) });
}
