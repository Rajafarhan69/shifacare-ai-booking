import { currentUser } from "@/lib/auth/guard";
import { CLINIC_TODAY } from "@/lib/config";

export async function GET() {
  const user = await currentUser();
  return Response.json({ user, clinicToday: CLINIC_TODAY });
}
