// Short-term chat context: the slots we just offered, so a follow-up like "11:30 is fine"
// or a click on an offered slot knows which doctor and action it belongs to.
// Stored in the database (not a cookie) because the chat answer is streamed, and cookies
// can't be set once a streamed response has started. The real booking is still re-checked.
import { query } from "@/lib/clinic";
import type { DoctorId, Slot } from "@/lib/types";

export interface ChatCtx {
  action: "book" | "reschedule";
  doctorId: DoctorId;
  appointmentId?: number;
  offers: Slot[];
  reason?: string;
}

let ready: Promise<unknown> | null = null;
function ensureTable() {
  ready ??= query(`CREATE TABLE IF NOT EXISTS chat_ctx (patient_id INTEGER PRIMARY KEY, ctx TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  return ready;
}

export async function readCtx(patientId: number): Promise<ChatCtx | null> {
  await ensureTable();
  const rows = await query<{ ctx: string }>(`SELECT ctx FROM chat_ctx WHERE patient_id = $1`, [patientId]);
  return rows[0] ? (JSON.parse(rows[0].ctx) as ChatCtx) : null;
}

export async function writeCtx(patientId: number, ctx: ChatCtx | null) {
  await ensureTable();
  if (!ctx) { await query(`DELETE FROM chat_ctx WHERE patient_id = $1`, [patientId]); return; }
  await query(
    `INSERT INTO chat_ctx (patient_id, ctx, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (patient_id) DO UPDATE SET ctx = EXCLUDED.ctx, updated_at = now()`,
    [patientId, JSON.stringify(ctx)],
  );
}

export async function clearAllCtx() {
  await ensureTable();
  await query(`DELETE FROM chat_ctx`);
}
