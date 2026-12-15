// POST {doctorId, minutes}: "running late" for the clinic date. Reception only; minutes 0 clears it.
import { requireRole } from "@/lib/auth/guard";
import { DOCTORS, MAX_DELAY_MINUTES, setDoctorDelay } from "@/lib/clinic";
import type { DoctorId } from "@/lib/types";

export async function POST(req: Request) {
  const u = await requireRole("reception");
  if (u instanceof Response) return u;
  const body = await req.json().catch(() => ({}));
  const doctorId = String(body?.doctorId ?? "") as DoctorId;
  const minutes = Number(body?.minutes);
  if (!DOCTORS.some((d) => d.id === doctorId)) return Response.json({ error: "Unknown doctor." }, { status: 400 });
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_DELAY_MINUTES)
    return Response.json({ error: `Minutes must be a whole number from 0 to ${MAX_DELAY_MINUTES}.` }, { status: 400 });
  await setDoctorDelay(doctorId, minutes);
  return Response.json({ ok: true, doctorId, minutes });
}
