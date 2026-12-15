"use client";
// Reception extras: real booking numbers (per doctor, per hour) and "running late" notices that patients see.
// Data comes from /api/reception/insights and /api/clinic/today; the panel hides itself if those aren't available.
import { useEffect, useState } from "react";

interface Insights { byDoctor: { doctorId: string; booked: number }[]; byHour: { time: string; booked: number }[]; cancelledToday: number; waitlistCount: number }
interface TodayDoc { doctorId: string; name: string; inToday: boolean; delayMinutes?: number }
const NAMES: Record<string, string> = { nadia: "Dr. Nadia", kashif: "Dr. Kashif", amna: "Dr. Amna" };

export function ReceptionInsights({ refreshKey }: { refreshKey: number }) {
  const [ins, setIns] = useState<Insights | null>(null);
  const [docs, setDocs] = useState<TodayDoc[]>([]);
  const [msg, setMsg] = useState("");

  const [tick, setTick] = useState(0);
  useEffect(() => {
    let off = false;
    Promise.all([
      fetch("/api/reception/insights").then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/clinic/today").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([a, b]) => { if (off) return; setIns(a); setDocs(Array.isArray(b) ? b : b?.doctors || []); });
    return () => { off = true; };
  }, [refreshKey, tick]);

  async function setDelay(doctorId: string, minutes: number) {
    const r = await fetch("/api/reception/delay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doctorId, minutes }) });
    setMsg(r.ok ? (minutes ? `${NAMES[doctorId]}'s patients will see "running ${minutes} min late".` : `${NAMES[doctorId]} is back on time.`) : "Couldn't save that. Try again.");
    setTimeout(() => setMsg(""), 3500);
    setTick((t) => t + 1);
  }

  if (!ins && !docs.length) return null;
  const maxD = Math.max(1, ...(ins?.byDoctor || []).map((x) => x.booked));
  const maxH = Math.max(1, ...(ins?.byHour || []).map((x) => x.booked));
  return (
    <section className="glass insights" aria-label="Clinic insights">
      {ins && (
        <>
          <div className="ins-block">
            <div className="eyebrow">Booked, by doctor</div>
            {ins.byDoctor.map((x) => (
              <div key={x.doctorId} className="bar-row"><span>{NAMES[x.doctorId] ?? x.doctorId}</span><i style={{ width: `${(x.booked / maxD) * 100}%` }} /><b>{x.booked}</b></div>
            ))}
          </div>
          <div className="ins-block">
            <div className="eyebrow">Busiest times</div>
            <div className="hours">
              {ins.byHour.map((x) => (
                <div key={x.time} className="hcol" title={`${x.time}: ${x.booked} booked`}><i style={{ height: `${(x.booked / maxH) * 100}%` }} /><span>{x.time}</span></div>
              ))}
            </div>
          </div>
          <div className="ins-block nums">
            <div className="stat"><b>{ins.cancelledToday}</b><span>Cancelled today</span></div>
            <div className="stat"><b>{ins.waitlistCount}</b><span>On waitlist</span></div>
          </div>
        </>
      )}
      {!!docs.length && (
        <div className="ins-block">
          <div className="eyebrow">Running late today?</div>
          {docs.filter((d) => d.inToday).map((d) => (
            <div key={d.doctorId} className="late-row">
              <b>{NAMES[d.doctorId] ?? d.name}</b>
              {[0, 15, 30].map((m) => (
                <button key={m} className={(d.delayMinutes || 0) === m ? "on" : ""} onClick={() => setDelay(d.doctorId, m)}>{m ? `+${m} min` : "On time"}</button>
              ))}
            </div>
          ))}
          {msg && <div className="muted" role="status" style={{ fontSize: 13, marginTop: 6 }}>{msg}</div>}
        </div>
      )}
    </section>
  );
}
