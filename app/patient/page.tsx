"use client";
// Patient screen: chat with Sehat on the left, "My appointments" on the right.
// The chat streams live progress lines from /api/chat so the patient never stares at a blank wait.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mascot } from "@/components/Brand";
import { TopBar } from "@/components/TopBar";
import type { Appointment, Slot, User } from "@/lib/types";

interface Card { pendingId: number; type: "book" | "reschedule" | "cancel"; title: string; doctor: string; from?: string; to?: string; }
interface Offer { label: string; slot: Slot; }
interface Item {
  id: number;
  kind: "user" | "bot" | "status";
  text: string;
  tone?: string;
  done?: boolean;
  card?: Card | null;
  offers?: Offer[];
}

const DOCTOR_NAMES: Record<string, string> = { nadia: "Dr. Nadia Rehman", kashif: "Dr. Kashif Mir", amna: "Dr. Amna Farooq" };
const DOCTOR_SPEC: Record<string, string> = { nadia: "General Physician", kashif: "Dentist", amna: "Paediatrician" };
const EXAMPLES = ["Show my appointments", "Book the dentist on Wednesday at 4", "Parson busy hoon, Friday kar do", "Is Dr. Amna free on Thursday?"];

function fmt(a: { date: string; time: string }) {
  const d = new Date(a.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return `${d} · ${a.time}`;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let nextId = 1;

export default function PatientPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [today, setToday] = useState("2026-12-15");
  const [items, setItems] = useState<Item[]>([]);
  const [appts, setAppts] = useState<Appointment[]>([]);
  const [flashId, setFlashId] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const add = (it: Omit<Item, "id">) => {
    const id = nextId++;
    setItems((xs) => [...xs, { ...it, id }]);
    return id;
  };
  const patch = (id: number, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)));
  // Only the latest card / offers stay clickable; older ones are history.
  const retireActions = () => setItems((xs) => xs.map((x) => (x.card || x.offers ? { ...x, card: null, offers: [] } : x)));

  const showAppointments = useCallback((list: Appointment[], highlight = false) => {
    setAppts((old) => {
      if (highlight) {
        const changed = list.find((a) => !old.some((o) => o.id === a.id && o.date === a.date && o.time === a.time));
        if (changed) { setFlashId(changed.id); setTimeout(() => setFlashId(null), 2600); }
      }
      return list;
    });
  }, []);

  // First load: who am I, my appointments, my saved chat and any change still waiting for Confirm.
  useEffect(() => {
    (async () => {
      const me = await fetch("/api/me").then((r) => r.json());
      if (!me.user) return router.replace("/login");
      if (me.user.role !== "patient") return router.replace("/reception");
      setUser(me.user); setToday(me.clinicToday);
      const [a, c] = await Promise.all([fetch("/api/appointments").then((r) => r.json()), fetch("/api/chat").then((r) => r.json())]);
      showAppointments(a.appointments || []);
      const hist: Item[] = (c.history || []).map((m: { role: string; content: string }) => ({ id: nextId++, kind: m.role === "user" ? "user" : "bot", text: m.content }));
      if (!hist.length) {
        hist.push({ id: nextId++, kind: "bot", text: `Assalam o alaikum ${me.user.name.split(" ")[0]}! I'm Sehat, ShifaCare's booking assistant. I can book, move or cancel your appointments. Just tell me what you need, in English or Roman Urdu.` });
      }
      if (c.pendingCard) hist.push({ id: nextId++, kind: "bot", text: "This change is still waiting for your confirmation:", card: c.pendingCard });
      setItems(hist);
    })().catch(() => setItems([{ id: nextId++, kind: "bot", tone: "warn", text: "I couldn't load your data. Please refresh the page." }]));
  }, [router, showAppointments]);

  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [items]);

  function applyOutcome(d: { reply: string; tone?: string; card?: Card | null; offers?: Offer[]; appointments?: Appointment[] }) {
    add({ kind: "bot", text: d.reply, tone: d.tone, card: d.card, offers: d.offers });
    if (d.appointments) showAppointments(d.appointments, true);
  }

  async function send(message: string) {
    const msg = message.trim();
    if (!msg || busy) return;
    setBusy(true); setText(""); retireActions();
    add({ kind: "user", text: msg });
    let statusId: number | null = null;
    let shownAt = 0;
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: msg }) });
      if (res.status === 401) return router.replace("/login");
      if (!res.ok || !res.body) throw new Error("bad response");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "status") {
            // Keep each progress line on screen long enough to read, then tick it off.
            if (statusId !== null) { const wait = 650 - (Date.now() - shownAt); if (wait > 0) await sleep(wait); patch(statusId, { done: true }); }
            statusId = add({ kind: "status", text: ev.text }); shownAt = Date.now();
          } else if (ev.type === "done") {
            if (statusId !== null) { const wait = 650 - (Date.now() - shownAt); if (wait > 0) await sleep(wait); patch(statusId, { done: true }); }
            applyOutcome(ev);
          } else if (ev.type === "error") {
            if (statusId !== null) patch(statusId, { done: true });
            add({ kind: "bot", tone: "warn", text: ev.text });
          }
        }
      }
    } catch {
      if (statusId !== null) patch(statusId, { done: true });
      add({ kind: "bot", tone: "warn", text: "Sorry, I couldn't reach the clinic system just now, so nothing was changed. Please try again in a moment." });
    } finally {
      setBusy(false);
      box.current?.focus();
    }
  }

  async function post(body: object, userText: string, statusText: string) {
    if (busy) return;
    setBusy(true); retireActions();
    add({ kind: "user", text: userText });
    const sid = add({ kind: "status", text: statusText });
    try {
      const r = await fetch("/api/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      await sleep(500);
      patch(sid, { done: true });
      if (!r.ok) add({ kind: "bot", tone: "warn", text: d.error || "That didn't work and nothing was changed." });
      else applyOutcome(d);
    } catch {
      patch(sid, { done: true });
      add({ kind: "bot", tone: "warn", text: "Couldn't reach the server, so nothing was changed. Please try again." });
    } finally { setBusy(false); }
  }

  const confirm = (c: Card) => post({ pendingId: c.pendingId, decision: "confirm" }, "Confirm", "Saving your change and checking the slot is still free…");
  const cancel = (c: Card) => post({ pendingId: c.pendingId, decision: "cancel" }, "Cancel", "Leaving everything as it is…");
  const pick = (o: Offer) => post({ slot: o.slot, label: o.label }, `I'll take ${o.label}`, `Checking ${o.label} is still free…`);

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
  }

  if (!user) return <main style={{ display: "grid", placeItems: "center", minHeight: "100vh" }}><Mascot mood="thinking" size={110} /></main>;

  return (
    <>
      <TopBar name={user.name} roleLabel="Patient" clinicToday={today} onLogout={logout} />
      <main className="page">
        <section className="glass chat" aria-label="Chat with Sehat">
          <div className="chat-head">
            <Mascot mood={busy ? "thinking" : "hello"} size={44} />
            <div><h2>Sehat</h2><div className="muted" style={{ fontSize: 13, fontWeight: 700 }}>{busy ? "Working on it…" : "Booking assistant · English or Roman Urdu"}</div></div>
          </div>
          <div className="msgs" ref={scroller} aria-live="polite">
            {items.map((it) => {
              if (it.kind === "user") return <div key={it.id} className="msg user">{it.text}</div>;
              if (it.kind === "status")
                return (
                  <div key={it.id} className={`status ${it.done ? "done" : ""}`}>
                    {it.done ? <span aria-hidden>✓</span> : <span className="dots" aria-hidden><i /><i /><i /></span>}
                    {it.text}
                  </div>
                );
              return (
                <div key={it.id} style={{ display: "contents" }}>
                  <div className="bot-row">
                    <span className="mini"><Mascot mood={it.tone === "success" ? "happy" : it.tone === "danger" ? "focused" : "hello"} size={34} /></span>
                    <div className={`msg bot ${it.tone || ""}`}>{it.text}</div>
                  </div>
                  {it.card && (
                    <div className="confirm" role="group" aria-label={it.card.title}>
                      <h3>{it.card.title}</h3>
                      <div className="doc">{it.card.doctor}</div>
                      {it.card.from && <div className="slotrow"><span>{it.card.type === "cancel" ? "Slot" : "From"}</span>{it.card.type === "cancel" ? <b>{it.card.from}</b> : <s>{it.card.from}</s>}</div>}
                      {it.card.to && <div className="slotrow"><span>{it.card.type === "book" ? "When" : "To"}</span><b>{it.card.to}</b></div>}
                      <div className="note">Nothing changes until you press Confirm.</div>
                      <div className="acts">
                        <button className="btn main" onClick={() => confirm(it.card!)} disabled={busy}>Confirm <span className="go">✓</span></button>
                        <button className="btn plain" onClick={() => cancel(it.card!)} disabled={busy}>Cancel</button>
                      </div>
                    </div>
                  )}
                  {!!it.offers?.length && (
                    <div className="offers">
                      {it.offers.map((o) => <button key={o.label} onClick={() => pick(o)} disabled={busy}>{o.label}</button>)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {items.length <= 2 && (
            <div className="chips">{EXAMPLES.map((e) => <button key={e} onClick={() => send(e)} disabled={busy}>{e}</button>)}</div>
          )}
          <form className="composer" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <textarea
              ref={box} rows={1} dir="auto" value={text} placeholder="Type your request… e.g. move my appointment to Friday"
              onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
              aria-label="Message"
            />
            <button className="send" disabled={busy || !text.trim()} aria-label="Send">↑</button>
          </form>
          <div className="hint">Enter to send · Shift+Enter for a new line · Sehat never books without your Confirm</div>
        </section>

        <aside className="side-panel">
          <section className="glass panel" aria-label="My appointments">
            <div className="eyebrow">Upcoming</div>
            <h2>My appointments</h2>
            {appts.length === 0 ? (
              <div className="empty"><Mascot mood="sleepy" size={80} />No appointments yet.<br />Ask Sehat to book one.</div>
            ) : (
              appts.map((a) => (
                <div key={a.id} className={`appt ${flashId === a.id ? "flash" : ""}`}>
                  <div className="when">{fmt(a)}</div>
                  <div className="who2">{DOCTOR_NAMES[a.doctorId]} · {DOCTOR_SPEC[a.doctorId]}</div>
                  <div style={{ marginTop: 8 }}><span className="chip ok">● Booked</span>{a.reason ? <span className="muted" style={{ fontSize: 13, marginLeft: 8 }}>{a.reason}</span> : null}</div>
                </div>
              ))
            )}
          </section>
          <section className="glass panel docs" aria-label="Clinic hours">
            <div className="eyebrow">Clinic hours</div>
            <div className="d"><span><b>Dr. Nadia Rehman</b><br />General Physician</span><span>Mon–Fri<br />10:00–13:00</span></div>
            <div className="d"><span><b>Dr. Kashif Mir</b><br />Dentist</span><span>Mon, Wed, Fri<br />15:00–18:00</span></div>
            <div className="d"><span><b>Dr. Amna Farooq</b><br />Paediatrician</span><span>Tue, Thu<br />11:00–14:00</span></div>
            <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>30-minute slots · closed Saturday and Sunday</div>
          </section>
        </aside>
      </main>
    </>
  );
}
