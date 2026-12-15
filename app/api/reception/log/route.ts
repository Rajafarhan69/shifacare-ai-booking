import { requireRole } from "@/lib/auth/guard";
import { getChangeLog } from "@/lib/clinic";

export async function GET() {
  const u = await requireRole("reception");
  if (u instanceof Response) return u;
  return Response.json({ log: await getChangeLog(50) });
}
