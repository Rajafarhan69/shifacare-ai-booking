// /login checks the session cookie on the server first, so a logged-in user goes straight
// to their screen and never sees the login form flash up.
import { redirect } from "next/navigation";
import { readSession } from "@/lib/auth/session";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const s = await readSession();
  if (s) redirect(s.role === "patient" ? "/patient" : "/reception");
  return <LoginForm />;
}
