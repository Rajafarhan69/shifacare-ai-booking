// GET (public): who is in on the clinic date, hours, free slot count and running-late minutes.
// No patient data at all, so it is safe without a login (the homepage uses it).
import { clinicToday } from "@/lib/clinic";

export async function GET() {
  return Response.json(await clinicToday(), { headers: { "Cache-Control": "no-store" } });
}
