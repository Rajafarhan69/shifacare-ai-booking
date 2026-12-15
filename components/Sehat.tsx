"use client";
// Live Sehat: a React SVG robot whose eyes can follow a point and whose face shows a mood.
// Used on the homepage hero and the info pages. (The chat keeps the lighter Brand <Mascot>.)
import { useId } from "react";

export type SehatMood = "idle" | "happy" | "thinking" | "worried" | "love";

export function SehatBot({
  mood = "idle", look = { x: 0, y: 0 }, wave = false, size = 160, prop, className, label = "Sehat, the ShifaCare helper",
}: {
  mood?: SehatMood; look?: { x: number; y: number }; wave?: boolean; size?: number;
  prop?: "stethoscope" | "brush" | "calendar" | "clipboard"; className?: string; label?: string;
}) {
  const u = "sb" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const ex = Math.max(-7, Math.min(7, look.x)), ey = Math.max(-5, Math.min(5, look.y));
  return (
    <svg className={className} width={size} height={Math.round((size * 260) / 240)} viewBox="0 0 240 260" role="img" aria-label={label} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={u + "b"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#34DCC7" /><stop offset=".55" stopColor="#00B3A6" /><stop offset="1" stopColor="#007E7A" /></linearGradient>
        <linearGradient id={u + "h"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A6F4EA" /><stop offset="1" stopColor="#34DCC7" /></linearGradient>
      </defs>
      <ellipse cx="120" cy="250" rx="62" ry="8" fill="#004D4D" opacity=".16" />
      <rect x="82" y="220" width="30" height="20" rx="10" fill="#007E7A" /><rect x="128" y="220" width="30" height="20" rx="10" fill="#007E7A" />
      {mood === "happy" || mood === "love" ? (
        <><rect x="44" y="98" width="20" height="54" rx="10" fill="#00B3A6" /><circle cx="54" cy="96" r="13" fill="#34DCC7" /></>
      ) : (
        <><rect x="44" y="146" width="22" height="44" rx="11" fill="#00B3A6" /><circle cx="55" cy="192" r="12" fill="#34DCC7" /></>
      )}
      <g className={wave || mood === "happy" || mood === "love" ? "sb-wave" : undefined}>
        <rect x="176" y="98" width="20" height="54" rx="10" fill="#00B3A6" /><circle cx="186" cy="96" r="13" fill="#34DCC7" />
      </g>
      <rect x="58" y="112" width="124" height="118" rx="54" fill={`url(#${u}b)`} />
      <ellipse cx="86" cy="150" rx="10" ry="22" fill="#fff" opacity=".3" transform="rotate(-18 86 150)" />
      <path d="M82 126q38 34 76 0" fill="none" stroke="#E8FFFB" strokeWidth="5" strokeLinecap="round" />
      <circle cx="156" cy="160" r="7" fill="#E8FFFB" stroke="#007E7A" strokeWidth="2" />
      <rect x="86" y="174" width="68" height="34" rx="17" fill="#004D4D" opacity=".88" />
      <path className="sb-ekg" d="M94 191h14l6-12 8 22 6-10h18" fill="none" stroke="#E8FFFB" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="44" y="40" width="152" height="100" rx="46" fill={`url(#${u}h)`} />
      <rect x="62" y="60" width="116" height="62" rx="28" fill="#004D4D" />
      <g style={{ transform: `translate(${ex}px, ${ey}px)`, transition: "transform .12s ease-out" }}>
        {mood === "idle" && (
          <g className="sb-blink"><rect x="90" y="76" width="16" height="22" rx="8" fill="#34DCC7" /><rect x="134" y="76" width="16" height="22" rx="8" fill="#34DCC7" />
            <circle cx="101" cy="82" r="3" fill="#E8FFFB" /><circle cx="145" cy="82" r="3" fill="#E8FFFB" /></g>
        )}
        {mood === "happy" && <path d="M88 92q10-16 20 0M132 92q10-16 20 0" fill="none" stroke="#34DCC7" strokeWidth="6" strokeLinecap="round" />}
        {mood === "thinking" && (
          <g fill="#34DCC7"><circle className="sb-dot" cx="100" cy="88" r="6" /><circle className="sb-dot d2" cx="120" cy="88" r="6" /><circle className="sb-dot d3" cx="140" cy="88" r="6" /></g>
        )}
        {mood === "worried" && (
          <g><path d="M88 74l16-6M152 74l-16-6" stroke="#A6F4EA" strokeWidth="4" strokeLinecap="round" />
            <rect x="92" y="80" width="14" height="16" rx="7" fill="#34DCC7" /><rect x="134" y="80" width="14" height="16" rx="7" fill="#34DCC7" /></g>
        )}
        {mood === "love" && <path d="M98 96l-10-10a6 6 0 0 1 10-7a6 6 0 0 1 10 7zM142 96l-10-10a6 6 0 0 1 10-7a6 6 0 0 1 10 7z" fill="#FF8FA3" />}
      </g>
      {mood === "worried"
        ? <path d="M108 110q6-5 12 0t12 0" fill="none" stroke="#A6F4EA" strokeWidth="4" strokeLinecap="round" />
        : mood === "thinking" ? <path d="M112 108h16" stroke="#A6F4EA" strokeWidth="4" strokeLinecap="round" />
        : <path d={mood === "happy" || mood === "love" ? "M106 104q14 14 28 0" : "M110 106q10 8 20 0"} fill="none" stroke="#A6F4EA" strokeWidth="4" strokeLinecap="round" />}
      {(mood === "happy" || mood === "love") && <><ellipse cx="76" cy="110" rx="8" ry="5" fill="#FF8FA3" opacity=".7" /><ellipse cx="164" cy="110" rx="8" ry="5" fill="#FF8FA3" opacity=".7" /></>}
      <path d="M50 60C50 14 190 14 190 60z" fill="#fff" stroke="#007E7A" strokeWidth="3" strokeLinejoin="round" />
      <path d="M114 24h12v10h10v12h-10v10h-12v-10h-10v-12h10z" fill="#34DCC7" stroke="#007E7A" strokeWidth="2" />
      <rect x="36" y="54" width="168" height="14" rx="7" fill="#fff" stroke="#007E7A" strokeWidth="3" />
      {prop === "brush" && <g transform="rotate(-35 196 120)"><rect x="190" y="60" width="10" height="70" rx="5" fill="#E6FF7A" stroke="#004D4D" strokeWidth="3" /><rect x="186" y="44" width="18" height="22" rx="5" fill="#004D4D" /></g>}
      {prop === "calendar" && <g><rect x="150" y="150" width="70" height="64" rx="12" fill="#fff" stroke="#007E7A" strokeWidth="3" /><rect x="150" y="150" width="70" height="18" rx="9" fill="#00B3A6" /><text x="185" y="204" textAnchor="middle" fontFamily="Bricolage Grotesque, sans-serif" fontWeight="800" fontSize="28" fill="#004D4D">17</text></g>}
      {prop === "clipboard" && <g><rect x="152" y="150" width="56" height="70" rx="8" fill="#fff" stroke="#007E7A" strokeWidth="3" /><path d="M164 172h32M164 186h32M164 200h20" stroke="#00B3A6" strokeWidth="4" strokeLinecap="round" /></g>}
    </svg>
  );
}
