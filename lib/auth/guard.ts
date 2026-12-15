// Small helpers so every route checks the role the same way.
import { readSession } from "./session";
import { getUserById } from "@/lib/clinic";
import type { Role, User } from "@/lib/types";

export async function currentUser(): Promise<User | null> {
  const s = await readSession();
  if (!s) return null;
  return getUserById(s.uid);
}

export async function requireRole(...roles: Role[]): Promise<User | Response> {
  const u = await currentUser();
  if (!u) return Response.json({ error: "Please log in." }, { status: 401 });
  if (!roles.includes(u.role)) return Response.json({ error: "You don't have access to this." }, { status: 403 });
  return u;
}
