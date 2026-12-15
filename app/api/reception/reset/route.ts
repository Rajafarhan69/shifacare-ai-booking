import { requireRole } from "@/lib/auth/guard";
import { resetDemoData } from "@/lib/clinic";

export async function POST() {
  const u = await requireRole("reception");
  if (u instanceof Response) return u;
  await resetDemoData();
  return Response.json({ ok: true, message: "Demo data reset: 3 seed appointments restored, chats cleared." });
}
