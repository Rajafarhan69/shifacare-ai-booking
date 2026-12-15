import { verifyLogin } from "@/lib/clinic";
import { createSession } from "@/lib/auth/session";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  // Emails are matched lowercase and trimmed so " Hira@ShifaCare.example" still works; password is exact.
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  try {
    const user = await verifyLogin(email, password);
    if (!user) return Response.json({ error: "Email or password is not correct." }, { status: 401 });
    await createSession({ uid: user.id, role: user.role });
    return Response.json({ user });
  } catch (e) {
    console.error("login failed", e);
    return Response.json({ error: "Login is not working right now. Please try again." }, { status: 500 });
  }
}
