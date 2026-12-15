import { requireRole } from "@/lib/auth/guard";
import { resetDemoData } from "@/lib/clinic";
import { clearAllCtx } from "@/lib/chat/ctx";

export async function POST() {
  const u = await requireRole("reception");
  if (u instanceof Response) return u;
  await resetDemoData(); // also empties the waitlist, waitlist questions and running-late delays
  await clearAllCtx(); // forget slots offered before the reset
  return Response.json({ ok: true, message: "Demo data reset: 3 seed appointments restored; chats, waitlist and running-late notices cleared." });
}
