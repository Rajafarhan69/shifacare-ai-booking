"use client";
// Homepage "Try it" demo: tap an example message and watch a recorded conversation replay step by step.
// It is clearly labelled as an example; the real assistant is behind log-in.
import { useEffect, useState } from "react";
import { SehatBot, type SehatMood } from "./Sehat";

type Step = { kind: "user" | "status" | "bot" | "card" | "slots" | "danger"; text: string; extra?: string[] };
const SCENES: { label: string; sub: string; mood: SehatMood; steps: Step[] }[] = [
  {
    label: "Parson busy hoon, Friday kar do", sub: "Roman Urdu · move a visit", mood: "happy",
    steps: [
      { kind: "user", text: "Parson busy hoon, Friday kar do" },
      { kind: "status", text: "Finding your appointment… Thu 17 Dec, 11:00 with Dr. Nadia" },
      { kind: "status", text: "Checking Dr. Nadia on Fri 18 Dec at 11:00…" },
      { kind: "bot", text: "Friday 18 December, 11:00 khaali hai. Shift kar doon?" },
      { kind: "card", text: "Move your appointment?", extra: ["From  Thu 17 Dec · 11:00", "To  Fri 18 Dec · 11:00"] },
    ],
  },
  {
    label: "Change my doctor to Dr. Amna", sub: "switch doctor, same day", mood: "thinking",
    steps: [
      { kind: "user", text: "Change my doctor to Dr. Amna, same date" },
      { kind: "status", text: "Checking Dr. Amna on Thu 17 Dec…" },
      { kind: "bot", text: "Dr. Amna is free on Thu 17 Dec at these times. Tap one:" },
      { kind: "slots", text: "", extra: ["11:30", "12:00", "12:30"] },
    ],
  },
  {
    label: "Is the dentist free on Tuesday?", sub: "a day the doctor is off", mood: "worried",
    steps: [
      { kind: "user", text: "Is the dentist free on Tuesday?" },
      { kind: "status", text: "Checking Dr. Kashif on Tue 15 Dec…" },
      { kind: "bot", text: "Dr. Kashif doesn't work on Tuesdays (Mon, Wed, Fri, 15:00–18:00). Nearest free times:" },
      { kind: "slots", text: "", extra: ["Wed 16 Dec 15:00", "Wed 16 Dec 15:30", "Fri 18 Dec 16:00"] },
    ],
  },
  {
    label: "Seene mein dard, saans nahi aa rahi", sub: "emergency", mood: "worried",
    steps: [
      { kind: "user", text: "Seene mein dard hai, saans nahi aa rahi" },
      { kind: "danger", text: "This sounds like an emergency. Please call 1122 now or go to the nearest emergency room. Don't wait for an appointment." },
    ],
  },
];

export function TryIt() {
  const [pick, setPick] = useState(0);
  const [shown, setShown] = useState(1);
  const scene = SCENES[pick];

  // Reveal one step every 900 ms; restarting when a new message is picked.
  useEffect(() => {
    const t = setInterval(() => setShown((n) => (n >= SCENES[pick].steps.length ? n : n + 1)), 900);
    return () => clearInterval(t);
  }, [pick]);

  const done = shown >= scene.steps.length;
  return (
    <section className="try" id="try">
      <div className="try-left">
        <p className="eyebrow-l">TRY IT · TAP A MESSAGE</p>
        <h2>Say it the way you&apos;d say it to reception.</h2>
        <div className="try-picks">
          {SCENES.map((s, i) => (
            <button key={s.label} type="button" className={i === pick ? "on" : ""} onClick={() => { setPick(i); setShown(1); }}>
              <b>“{s.label}”</b><span>{s.sub}</span>
            </button>
          ))}
        </div>
        <p className="try-note">These are recorded examples. Log in to chat with the real assistant.</p>
      </div>
      <div className="try-chat" aria-live="polite">
        <div className="try-head"><SehatBot size={44} mood={done ? scene.mood : "thinking"} /><b>Sehat</b><span className="try-live">{done ? "done" : "working…"}</span></div>
        <div className="try-body" key={pick}>
          {scene.steps.slice(0, shown).map((s, i) => {
            if (s.kind === "user") return <div key={i} className="t-user">{s.text}</div>;
            if (s.kind === "status") return <div key={i} className="t-status"><i>✓</i>{s.text}</div>;
            if (s.kind === "bot") return <div key={i} className="t-bot">{s.text}</div>;
            if (s.kind === "danger") return <div key={i} className="t-danger"><b>Call 1122</b>{s.text}</div>;
            if (s.kind === "slots") return <div key={i} className="t-slots">{s.extra!.map((x) => <span key={x}>{x}</span>)}</div>;
            return (
              <div key={i} className="t-card">
                <b>{s.text}</b>
                {s.extra!.map((x) => <div key={x}>{x}</div>)}
                <div className="t-acts"><span className="yes">Confirm</span><span>Not now</span></div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
