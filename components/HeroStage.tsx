"use client";
// Homepage stage: a big waving Sehat standing on three phone screens (home, timetable, chat).
// Sehat's eyes follow the pointer; tapping it changes its face and what it says.
import { useEffect, useRef, useState } from "react";
import { SehatBot, type SehatMood } from "./Sehat";

const LINES: { mood: SehatMood; text: string }[] = [
  { mood: "happy", text: "Salaam! Kaise hain?" },
  { mood: "love", text: "Just tell me the day. “Kal 11 baje” works." },
  { mood: "thinking", text: "I only offer slots that are really free." },
  { mood: "happy", text: "Nothing is booked until you say yes." },
];

export function HeroStage() {
  const box = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [i, setI] = useState(0);

  useEffect(() => {
    function move(e: PointerEvent) {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      setLook({ x: (e.clientX - (r.left + r.width / 2)) / 50, y: (e.clientY - (r.top + 90)) / 60 });
    }
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  return (
    <div className="stage" ref={box}>
      <button type="button" className="stage-bot" onClick={() => setI((n) => (n + 1) % LINES.length)} aria-label="Tap Sehat">
        <SehatBot size={170} mood={LINES[i].mood} look={look} />
      </button>
      <div className="stage-say" key={i} role="status">{LINES[i].text}</div>
      <div className="phone p-left" aria-hidden="true"><div className="screen">
        <div className="ph-head"><b>Doctors</b><small>This week · 30-min slots</small></div>
        {[["Dr. Nadia Rehman", "General Physician", "mint", "MTWTF"], ["Dr. Kashif Mir", "Dentist", "sky", "M_W_F"], ["Dr. Amna Farooq", "Children", "peach", "_T_T_"]].map(([n, s, c, d]) => (
          <div key={n} className={`ph-doc ${c}`}><small>{s}</small><b>{n}</b>
            <div className="ph-days">{"MTWTF".split("").map((x, k) => <span key={k} className={d[k] !== "_" ? "on" : ""}>{x}</span>)}</div></div>
        ))}
      </div></div>
      <div className="phone p-mid" aria-hidden="true"><div className="screen">
        <div className="ph-head row"><span className="ph-av">B</span><b>Hey, Bilal</b></div>
        <div className="ph-hero"><b>Next visit</b><span>Thu 17 Dec · 11:00</span><span>Dr. Nadia · General Physician</span><em>Ask Sehat</em>
          <div className="ph-hero-bot"><SehatBot size={66} mood="happy" wave={false} label="" /></div></div>
        <div className="ph-grid">{["Book", "Move", "Cancel", "Doctors", "Waitlist", "1122"].map((x) => <span key={x}>{x}</span>)}</div>
        <b className="ph-sub">Today at the clinic</b>
        <div className="ph-two"><div className="mint"><small>In now</small><b>Dr. Nadia</b>10:00–13:00</div><div className="butter"><small>From 11:00</small><b>Dr. Amna</b>Children</div></div>
      </div></div>
      <div className="phone p-right dark" aria-hidden="true"><div className="screen">
        <div className="ph-head row light"><SehatBot size={28} mood="happy" wave={false} label="" /><b>Sehat</b><small>online</small></div>
        <div className="ph-chat">
          <span className="me">Parson busy hoon, Friday kar do</span>
          <span className="step">✓ Checking Dr. Nadia, Fri 11:00…</span>
          <span className="bot">Friday 18 Dec, 11:00 khaali hai. <b>Shift kar doon?</b></span>
          <span className="cardy"><b>Move your appointment?</b><i><s>Thu 11:00</s> → <strong>Fri 11:00</strong></i><em>Confirm</em></span>
        </div>
        <div className="ph-input">Apni baat likhein…<span>↑</span></div>
      </div></div>
    </div>
  );
}
