// GET (reception only): booking numbers by doctor and by time, cancellations today, waitlist size.
import { requireRole } from "@/lib/auth/guard";
import { getInsights } from "@/lib/clinic";

export async function GET() {
  const u = await requireRole("reception");
  if (u instanceof Response) return u;
  return Response.json(await getInsights());
}
