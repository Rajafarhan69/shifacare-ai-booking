"use client";
// Reception (admin) screen: every appointment, filters, change history and the Reset demo data button.
// Doctors (bonus) land here too but only see their own list, without reset or history.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Mascot } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import { ReceptionInsights } from "@/components/ReceptionInsights";
import type { Appointment, ChangeLogEntry, User } from "@/lib/types";

const DOCTORS = [
  { id: "nadia", name: "Dr. Nadia Rehman", spec: "General Physician" },
  { id: "kashif", name: "Dr. Kashif Mir", spec: "Dentist" },
  { id: "amna", name: "Dr. Amna Farooq", spec: "Paediatrician" },
];
const docName = (id: string) => DOCTORS.find((d) => d.id === id)?.name || id;
const dayLabel = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const short = (s: { date: string; time: string } | null) => (s ? `${dayLabel(s.date).replace(/ \d{4}$/, "")} ${s.time}` : "");

function logLine(e: ChangeLogEntry) {
  if (e.action === "RESCHEDULED") return <><b>{e.patientName}</b> moved from {short(e.oldSlot)} to <b>{short(e.newSlot)}</b></>;
  if (e.action === "CANCELLED") return <><b>{e.patientName}</b> cancelled {short(e.oldSlot)}</>;
  return <><b>{e.patientName}</b> booked <b>{short(e.newSlot)}</b></>;
}

export default function ReceptionPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [today, setToday] = useState("2026-12-15");
  const [rows, setRows] = useState<Appointment[]>([]);
  const [log, setLog] = useState<ChangeLogEntry[]>([]);
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [askReset, setAskReset] = useState(false);
  const [toast, setToast] = useState("");

  const load = useCallback(async (u: User | null = user) => {
    if (!u) return;
    setLoading(true);
    const q = new URLSearchParams();
    if (doctor) q.set("doctorId", doctor);
    if (date) q.set("date", date);
    const a = await fetch("/api/reception/appointments?" + q).then((r) => r.json());
    setRows(a.appointments || []);
    if (u.role === "reception") setLog((await fetch("/api/reception/log").then((r) => r.json())).log || []);
    setLoading(false);
  }, [doctor, date, user]);

  useEffect(() => {
    (async () => {
      const me = await fetch("/api/me").then((r) => r.json());
      if (!me.user) return router.replace("/login");
      if (me.user.role === "patient") return router.replace("/patient");
      setUser(me.user); setToday(me.clinicToday);
    })();
  }, [router]);

  useEffect(() => { if (user) load(user); }, [user, doctor, date]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh every 10 s so reception sees patient changes without pressing anything.
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => load(user), 10000);
    return () => clearInterval(t);
  }, [user, load]);

  async function reset() {
    setAskReset(false);
    const r = await fetch("/api/reception/reset", { method: "POST" }).then((x) => x.json());
    setDoctor(""); setDate("");
    await load();
    setToast(r.message || "Demo data reset.");
    setTimeout(() => setToast(""), 3500);
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
  }

  if (!user) return <main style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}><Mascot mood="thinking" size={110} /></main>;
  const isReception = user.role === "reception";
  const booked = rows.filter((r) => r.status === "BOOKED");

  return (
    <>
      <TopBar name={user.name} roleLabel={isReception ? "Reception" : "Doctor"} clinicToday={today} onLogout={logout} />
      <main className="rec">
        <section className="glass rec-head">
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="eyebrow">{isReception ? "Reception desk" : "My schedule"}</div>
            <h1>{isReception ? "All appointments" : `${user.name}'s appointments`}</h1>
            <div className="stats" style={{ marginTop: 14 }}>
              <div className="stat"><b>{booked.length}</b><span>Booked</span></div>
              <div className="stat"><b>{rows.length - booked.length}</b><span>Cancelled</span></div>
              {isReception && <div className="stat"><b>{log.length}</b><span>Changes</span></div>}
            </div>
          </div>
          <div className="filters">
            {isReception && (
              <div className="field">
                <label htmlFor="fdoc">Doctor</label>
                <select id="fdoc" value={doctor} onChange={(e) => setDoctor(e.target.value)}>
                  <option value="">All doctors</option>
                  {DOCTORS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </div>
            )}
            <div className="field">
              <label htmlFor="fdate">Date</label>
              <input id="fdate" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            {(doctor || date) && <button className="btn plain sm" onClick={() => { setDoctor(""); setDate(""); }}>Clear filters</button>}
            {isReception && <button className="btn danger" onClick={() => setAskReset(true)}>Reset demo data</button>}
          </div>
        </section>

        {isReception && <ReceptionInsights refreshKey={log.length} />}

        <div className={isReception ? "rec-grid" : ""}>
          <section className="glass tbl-wrap" aria-label="Appointments table">
            {rows.length === 0 && !loading ? (
              <div className="empty" style={{ padding: 40 }}><Mascot mood="sleepy" size={90} />No appointments match these filters.</div>
            ) : (
              <table className="tbl">
                <thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Time</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={r.status === "CANCELLED" ? "cancelled" : ""}>
                      <td>{r.patientName}{r.reason ? <div className="muted" style={{ fontSize: 12 }}>{r.reason}</div> : null}</td>
                      <td>{docName(r.doctorId)}</td>
                      <td><span className="strike">{dayLabel(r.date)}</span></td>
                      <td><span className="strike">{r.time}</span></td>
                      <td>{r.status === "BOOKED" ? <span className="chip ok">● Booked</span> : <span className="chip off">Cancelled</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {isReception && (
            <section className="glass log" aria-label="Change history">
              <div className="eyebrow">Live</div>
              <h2>Change history</h2>
              {log.length === 0 ? (
                <div className="empty"><Mascot mood="hello" size={70} />No changes yet. Patient changes appear here right away.</div>
              ) : (
                log.map((e) => (
                  <div key={e.id} className="log-item">
                    <span className={`pin ${e.action === "CANCELLED" ? "c" : ""}`} />
                    <div>
                      {logLine(e)}
                      <small>{docName(e.doctorId)} · {e.action.toLowerCase()} by {e.by} · {new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" })}</small>
                    </div>
                  </div>
                ))
              )}
            </section>
          )}
        </div>
      </main>

      {askReset && (
        <div className="sheet-bg" onClick={() => setAskReset(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="rt" onClick={(e) => e.stopPropagation()}>
            <h3 id="rt">Reset demo data?</h3>
            <p className="muted" style={{ margin: 0 }}>This deletes all appointments and chats and restores the 3 seed appointments (Bilal, Usama, Rabia).</p>
            <div className="acts">
              <button className="btn plain" onClick={() => setAskReset(false)}>Keep data</button>
              <button className="btn main" onClick={reset}>Reset <span className="go">↺</span></button>
            </div>
          </div>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
