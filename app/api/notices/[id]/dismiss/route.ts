// POST: "No thanks" on a waitlist notice. A patient can only dismiss their own notices.
import { requireRole } from "@/lib/auth/guard";
import { dismissNotice } from "@/lib/clinic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = await requireRole("patient");
  if (u instanceof Response) return u;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: "Unknown notice." }, { status: 400 });
  const ok = await dismissNotice(u.id, id);
  return ok ? Response.json({ ok: true }) : Response.json({ error: "Unknown notice." }, { status: 404 });
}
