// Login session = a signed cookie holding only the user id and role.
// Every API route reads the user from here, never from the request body,
// so one patient can never act as another.
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import type { Role, Slot, DoctorId } from "@/lib/types";

const SESSION_COOKIE = "sc_session";
const CTX_COOKIE = "sc_ctx";

function secret() {
  // A fixed fallback keeps the demo working if the env var is missing; real deploys set SESSION_SECRET.
  return new TextEncoder().encode(process.env.SESSION_SECRET || "shifacare-demo-session-secret-change-me");
}

export interface Session { uid: number; role: Role; }

export async function createSession(s: Session) {
  const token = await new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("7d").sign(secret());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7,
  });
}

export async function readSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return { uid: Number(payload.uid), role: payload.role as Role };
  } catch {
    return null;
  }
}

export async function clearSession() {
  const c = await cookies();
  c.delete(SESSION_COOKIE);
  c.delete(CTX_COOKIE);
}

/**
 * Short-term chat context: the slots we just offered, so a follow-up like
 * "11:30 is fine" or a click on an offered slot knows which doctor and which action it belongs to.
 * Signed so the browser can't tamper with it. The real booking is still checked by the backend.
 */
export interface ChatCtx {
  action: "book" | "reschedule";
  doctorId: DoctorId;
  appointmentId?: number;
  offers: Slot[];
  reason?: string;
}

export async function readCtx(uid: number): Promise<ChatCtx | null> {
  const token = (await cookies()).get(CTX_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (Number(payload.uid) !== uid) return null;
    return payload.ctx as ChatCtx;
  } catch {
    return null;
  }
}

export async function writeCtx(uid: number, ctx: ChatCtx | null) {
  const c = await cookies();
  if (!ctx) { c.delete(CTX_COOKIE); return; }
  const token = await new SignJWT({ uid, ctx: ctx as unknown as Record<string, unknown> })
    .setProtectedHeader({ alg: "HS256" }).setExpirationTime("2h").sign(secret());
  c.set(CTX_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7200 });
}
