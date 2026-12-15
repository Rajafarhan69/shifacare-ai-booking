"use client";
// Homepage hero art: a giant beating heart with three Sehats at work.
// The top Sehat's eyes follow the visitor's pointer; tapping it makes it react and say something.
import { useEffect, useRef, useState } from "react";
import { SehatBot, type SehatMood } from "./Sehat";

const LINES = [
  { mood: "happy" as SehatMood, text: "Assalam o alaikum! Tap “Start chatting” and tell me what you need." },
  { mood: "love" as SehatMood, text: "I speak English and Roman Urdu. “Kal 11 baje” works too." },
  { mood: "thinking" as SehatMood, text: "I only show real free slots. I check the timetable every time." },
  { mood: "happy" as SehatMood, text: "Nothing is booked until you press Confirm. Promise." },
];

export function HeartHero() {
  const box = useRef<HTMLDivElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [line, setLine] = useState(-1);

  // Eyes follow the pointer anywhere on the page (cheap: one listener, clamped offsets).
  useEffect(() => {
    function move(e: PointerEvent) {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const cx = r.left + r.width * 0.52, cy = r.top + r.height * 0.1;
      setLook({ x: (e.clientX - cx) / 40, y: (e.clientY - cy) / 50 });
    }
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  // A reaction fades back to idle after a few seconds.
  useEffect(() => {
    if (line < 0) return;
    const t = setTimeout(() => setLine(-1), 4200);
    return () => clearTimeout(t);
  }, [line]);

  const say = line >= 0 ? LINES[line] : null;
  return (
    <div className="hh" ref={box}>
      <svg className="hh-art" viewBox="0 0 640 760" aria-hidden="true">
        <defs>
          <radialGradient id="hhGloss" cx=".35" cy=".25" r=".85"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".55" stopColor="#F2FFFC" /><stop offset=".85" stopColor="#C9EFE8" /><stop offset="1" stopColor="#9ED9CF" /></radialGradient>
        </defs>
        <g fill="none" stroke="#004D4D" strokeWidth="5" strokeLinecap="round" opacity=".45"><path d="M60 760V470M150 760V470M60 470h90M60 560h90M60 650h90M60 470l90 90M60 560l90 90" /></g>
        <ellipse cx="350" cy="730" rx="200" ry="18" fill="#004D4D" opacity=".18" />
        <g className="hh-beat">
          <path d="M350 680C150 540 100 420 100 310C100 200 180 130 270 130C320 130 345 160 350 185C355 160 380 130 430 130C520 130 600 200 600 310C600 420 550 540 350 680Z" fill="url(#hhGloss)" stroke="#fff" strokeWidth="4" />
          <path d="M150 260C160 205 200 175 250 172" fill="none" stroke="#fff" strokeWidth="18" strokeLinecap="round" />
          <path className="hh-trace" d="M130 380h110l26-60 34 130 30-100 22 50h150" fill="none" stroke="#004D4D" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g className="hh-tw"><path d="M110 140l8 22 22 8-22 8-8 22-8-22-22-8 22-8z" fill="#fff" /></g>
        <g className="hh-tw" style={{ animationDelay: "1.1s" }}><path d="M600 470l6 16 16 6-16 6-6 16-6-16-16-6 16-6z" fill="#E6FF7A" /></g>
        <g className="hh-tw" style={{ animationDelay: ".4s" }}><path d="M560 60l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="#fff" /></g>
      </svg>

      {/* The listening Sehat on top of the heart: interactive. */}
      <button type="button" className="hh-top" onClick={() => setLine((l) => (l + 1) % LINES.length)} aria-label="Say hello to Sehat">
        <SehatBot size={150} look={look} mood={say?.mood ?? "idle"} wave={!!say} />
        <span className="hh-steth" aria-hidden="true" />
      </button>
      {say && <div className="hh-say" role="status">{say.text}</div>}
      {!say && <div className="hh-tap" aria-hidden="true">tap me</div>}

      <div className="hh-painter"><SehatBot size={110} prop="brush" mood="happy" label="Sehat painting the heartbeat line" /></div>
      <div className="hh-carrier"><SehatBot size={120} prop="calendar" mood="idle" label="Sehat carrying a calendar" /></div>

      <div className="hh-ticket float-slow">
        <span className="tick">✓</span>
        <span><b>Example · confirmed</b><small>Dr. Nadia · Thu 17 Dec, 11:30</small></span>
      </div>
      <div className="hh-step float-slow" style={{ animationDelay: "1.6s" }}><i>✓</i>Checking Dr. Nadia&apos;s free slots…</div>
      <svg className="hh-badge" viewBox="0 0 200 200" role="img" aria-label="Book by chat">
        <circle cx="100" cy="100" r="98" fill="#E6FF7A" />
        <g className="hh-spin">
          <path id="hhRing" d="M100 100m-72 0a72 72 0 1 1 144 0a72 72 0 1 1-144 0" fill="none" />
          <text fontFamily="Manrope, sans-serif" fontWeight="800" fontSize="17" letterSpacing="4" fill="#00302F"><textPath href="#hhRing">BOOK BY CHAT • BAAT KAREIN • BOOK BY CHAT •</textPath></text>
        </g>
        <path d="M76 124l48-48M88 76h36v36" fill="none" stroke="#00302F" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
