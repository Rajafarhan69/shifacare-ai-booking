import { requireRole } from "@/lib/auth/guard";
import { getAllAppointments } from "@/lib/clinic";
import type { DoctorId } from "@/lib/types";

export async function GET(req: Request) {
  const u = await requireRole("reception", "doctor");
  if (u instanceof Response) return u;
  const url = new URL(req.url);
  // Doctors (bonus screen) only ever see their own list.
  const doctorId = (u.role === "doctor" ? u.doctorId : url.searchParams.get("doctorId")) || undefined;
  const date = url.searchParams.get("date") || undefined;
  const appointments = await getAllAppointments({ doctorId: doctorId as DoctorId | undefined, date });
  return Response.json({ appointments });
}
