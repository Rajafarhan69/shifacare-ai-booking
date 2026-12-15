// One tiny database layer: Neon Postgres when DATABASE_URL is set, otherwise PGlite
// (real Postgres running inside Node), so the same SQL works everywhere.
import { PGlite } from "@electric-sql/pglite";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { DOCTORS } from "./doctors";

export type Query = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;

interface Db {
  query: Query;
  transaction<T>(fn: (q: Query) => Promise<T>): Promise<T>;
}

function connect(): Db {
  const url = process.env.DATABASE_URL;
  if (url) {
    // prepare:false because Neon's pooled connection does not keep prepared statements.
    const sql = postgres(url, { ssl: "require", prepare: false, onnotice: () => {} });
    const wrap = (s: postgres.Sql | postgres.TransactionSql): Query =>
      (async (text: string, params: unknown[] = []) => [...(await s.unsafe(text, params as never[]))]) as Query;
    return {
      query: wrap(sql),
      transaction: <T>(fn: (q: Query) => Promise<T>) => sql.begin((tx) => fn(wrap(tx))) as Promise<T>,
    };
  }

  const inMemory = process.env.NODE_ENV === "test" || !!process.env.VITEST;
  const lite = new PGlite(inMemory ? undefined : "./.pglite");
  const wrap = (c: Pick<PGlite, "query">): Query =>
    (async (text: string, params: unknown[] = []) => (await c.query(text, params)).rows) as Query;
  return {
    query: wrap(lite),
    transaction: <T>(fn: (q: Query) => Promise<T>) => lite.transaction((tx) => fn(wrap(tx))) as Promise<T>,
  };
}

// Kept on globalThis so Next.js hot reload does not open a second connection.
const store = globalThis as unknown as { clinicDb?: Db; clinicReady?: Promise<void> };
const db = () => (store.clinicDb ??= connect());

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
     role TEXT NOT NULL, doctor_id TEXT, password_hash TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS appointments (
     id SERIAL PRIMARY KEY, doctor_id TEXT NOT NULL, patient_id INTEGER NOT NULL REFERENCES users(id),
     date TEXT NOT NULL, time TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'BOOKED', reason TEXT)`,
  // The database itself refuses a double booking, even if two patients confirm at the same moment.
  // Cancelled rows are excluded, so a cancelled slot can be booked again.
  `CREATE UNIQUE INDEX IF NOT EXISTS appointments_one_per_slot
     ON appointments (doctor_id, date, time) WHERE status = 'BOOKED'`,
  `CREATE TABLE IF NOT EXISTS change_log (
     id SERIAL PRIMARY KEY, appointment_id INTEGER NOT NULL, action TEXT NOT NULL,
     old_date TEXT, old_time TEXT, new_date TEXT, new_time TEXT,
     doctor_id TEXT NOT NULL, patient_id INTEGER NOT NULL, changed_by TEXT NOT NULL,
     at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
     id SERIAL PRIMARY KEY, patient_id INTEGER NOT NULL, role TEXT NOT NULL,
     content TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS pending_actions (
     id SERIAL PRIMARY KEY, patient_id INTEGER NOT NULL, action TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'OPEN')`,
  // Waitlist: time NULL means "any time that day". offered_time is the slot that opened up for them.
  `CREATE TABLE IF NOT EXISTS waitlist (
     id SERIAL PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES users(id), doctor_id TEXT NOT NULL,
     date TEXT NOT NULL, time TEXT, offered_time TEXT,
     status TEXT NOT NULL DEFAULT 'WAITING', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  // "Shall I put you on the waitlist?" asked in the last reply, so a typed "yes" can answer it.
  `CREATE TABLE IF NOT EXISTS waitlist_ask (
     patient_id INTEGER PRIMARY KEY, doctor_id TEXT NOT NULL, date TEXT NOT NULL, time TEXT)`,
  `CREATE TABLE IF NOT EXISTS doctor_delay (
     doctor_id TEXT NOT NULL, date TEXT NOT NULL, minutes INTEGER NOT NULL, PRIMARY KEY (doctor_id, date))`,
];

const PATIENTS = [
  ["bilal", "Bilal Hassan"],
  ["usama", "Usama Tariq"],
  ["rabia", "Rabia Anwar"],
  ["hira", "Hira Siddiqui"],
];

async function seedUsers(q: Query) {
  const hash = await bcrypt.hash("Demo123!", 10); // public demo password from the challenge
  const users = [
    ["reception", "Reception", "reception", null],
    ...PATIENTS.map(([id, name]) => [id, name, "patient", null]),
    ...DOCTORS.map((d) => [d.id, d.name, "doctor", d.id]),
  ];
  for (const [id, name, role, doctorId] of users) {
    await q(`INSERT INTO users (email, name, role, doctor_id, password_hash) VALUES ($1,$2,$3,$4,$5)`,
      [`${id}@shifacare.example`, name, role, doctorId, hash]);
  }
}

export async function seedAppointments(q: Query) {
  const seed = [
    ["bilal", "nadia", "2026-12-17", "11:00", null],
    ["usama", "kashif", "2026-12-16", "16:00", null],
    ["rabia", "amna", "2026-12-17", "11:00", "for her child"],
  ];
  for (const [patient, doctorId, date, time, reason] of seed) {
    await q(`INSERT INTO appointments (doctor_id, patient_id, date, time, reason)
             SELECT $1, id, $2, $3, $4 FROM users WHERE email = $5`,
      [doctorId, date, time, reason, `${patient}@shifacare.example`]);
  }
}

/** Creates missing tables and seeds an empty database. Runs once per server process. */
export function ensureSchema(): Promise<void> {
  store.clinicReady ??= db()
    .transaction(async (q) => {
      // Lock so two servers starting together cannot both seed.
      await q(`SELECT pg_advisory_xact_lock(20261215)`);
      for (const statement of SCHEMA) await q(statement);
      if ((await q(`SELECT 1 FROM users LIMIT 1`)).length === 0) {
        await seedUsers(q);
        await seedAppointments(q);
      }
    })
    .catch((error) => {
      store.clinicReady = undefined; // let the next request try again
      throw error;
    });
  return store.clinicReady;
}

/** The query helper used everywhere. Always use $1, $2 parameters, never string concatenation. */
export async function query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
  await ensureSchema();
  return db().query<T>(sql, params);
}

/** All-or-nothing. Inside fn use only the q you are given (query() would wait on itself in PGlite). */
export async function transaction<T>(fn: (q: Query) => Promise<T>): Promise<T> {
  await ensureSchema();
  return db().transaction(fn);
}
