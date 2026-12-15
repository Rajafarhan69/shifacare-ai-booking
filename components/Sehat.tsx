"use client";
// Sehat, the 3D mascot: a glossy mint body with a white sticker outline, nurse cap, stethoscope and a beating heart.
// mood changes the face; look moves the eyes (homepage: they follow the pointer); wave lifts the right arm.
import { useId } from "react";

export type SehatMood = "idle" | "happy" | "thinking" | "worried" | "love";

export function SehatBot({
  mood = "idle", look = { x: 0, y: 0 }, wave = true, size = 160, className, label = "Sehat, the ShifaCare helper",
}: {
  mood?: SehatMood; look?: { x: number; y: number }; wave?: boolean; size?: number;
  prop?: string; className?: string; label?: string;
}) {
  const u = "s3" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const ex = Math.max(-6, Math.min(6, look.x)), ey = Math.max(-4, Math.min(4, look.y));
  return (
    <svg className={className} width={size} height={Math.round((size * 260) / 240)} viewBox="0 0 240 260" role="img" aria-label={label} style={{ overflow: "visible" }}>
      <defs>
        <radialGradient id={u + "b"} cx=".34" cy=".28" r=".85"><stop offset="0" stopColor="#E4FFF0" /><stop offset=".3" stopColor="#8FE7B6" /><stop offset=".7" stopColor="#34C27F" /><stop offset="1" stopColor="#127A4C" /></radialGradient>
        <radialGradient id={u + "a"} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#C9F7DD" /><stop offset=".6" stopColor="#3CC584" /><stop offset="1" stopColor="#16804F" /></radialGradient>
        <linearGradient id={u + "c"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#DCE7E2" /></linearGradient>
        <radialGradient id={u + "g"} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#FFFFFF" /><stop offset=".5" stopColor="#FFFFFF" stopOpacity=".55" /><stop offset="1" stopColor="#FFFFFF" stopOpacity="0" /></radialGradient>
        <radialGradient id={u + "s"} cx=".5" cy=".95" r=".7"><stop offset="0" stopColor="#0B4F34" stopOpacity=".45" /><stop offset="1" stopColor="#0B4F34" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="120" cy="250" rx="70" ry="9" fill="#103D2B" opacity=".18" />
      <g stroke="#fff" strokeWidth="7"><ellipse cx="92" cy="232" rx="22" ry="13" fill={`url(#${u}a)`} /><ellipse cx="148" cy="232" rx="22" ry="13" fill={`url(#${u}a)`} /></g>
      <ellipse cx="44" cy="160" rx="17" ry="26" fill={`url(#${u}a)`} stroke="#fff" strokeWidth="7" transform="rotate(20 44 160)" />
      <g className={wave ? "s3-wave" : undefined}>
        <ellipse cx="200" cy="118" rx="17" ry="27" fill={`url(#${u}a)`} stroke="#fff" strokeWidth="7" transform="rotate(-28 200 118)" />
      </g>
      <path d="M120 46C178 46 206 92 206 144C206 202 170 236 120 236C70 236 34 202 34 144C34 92 62 46 120 46Z" fill={`url(#${u}b)`} stroke="#fff" strokeWidth="8" />
      <path d="M120 46C178 46 206 92 206 144C206 202 170 236 120 236C70 236 34 202 34 144C34 92 62 46 120 46Z" fill={`url(#${u}s)`} />
      <ellipse cx="78" cy="96" rx="20" ry="11" fill="#fff" opacity=".75" transform="rotate(-38 78 96)" />
      <circle cx="66" cy="122" r="4" fill="#fff" opacity=".7" />
      <path d="M190 170q-6 34-40 52" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".35" />
      <path d="M78 168q42 30 84 0" fill="none" stroke="#103D2B" strokeWidth="5" strokeLinecap="round" />
      <path d="M162 168q8 16 4 28" fill="none" stroke="#103D2B" strokeWidth="4" strokeLinecap="round" />
      <circle cx="165" cy="200" r="8" fill="#F2C14E" stroke="#103D2B" strokeWidth="3" />
      <circle cx="120" cy="200" r="22" fill={`url(#${u}g)`} />
      <path className="s3-beat" d="M120 210l-9-9a5.5 5.5 0 0 1 9-6a5.5 5.5 0 0 1 9 6z" fill="#fff" />
      <path d="M66 64C70 30 170 30 174 64C160 74 80 74 66 64Z" fill={`url(#${u}c)`} stroke="#fff" strokeWidth="5" />
      <path d="M66 64C80 74 160 74 174 64" fill="none" stroke="#C5CCC9" strokeWidth="3" />
      <path d="M114 38h12v8h8v12h-8v8h-12v-8h-8v-12h8z" fill="#0F6B45" />

      <g style={{ transform: `translate(${ex}px, ${ey}px)`, transition: "transform .12s ease-out" }}>
        {mood === "idle" && (
          <g className="s3-blink"><ellipse cx="96" cy="128" rx="12" ry="15" fill="#141A1F" /><ellipse cx="144" cy="128" rx="12" ry="15" fill="#141A1F" />
            <circle cx="100" cy="122" r="4.5" fill="#fff" /><circle cx="148" cy="122" r="4.5" fill="#fff" /></g>
        )}
        {mood === "happy" && <path d="M84 130q12-18 24 0M132 130q12-18 24 0" fill="none" stroke="#141A1F" strokeWidth="6" strokeLinecap="round" />}
        {mood === "thinking" && (
          <g><ellipse cx="98" cy="126" rx="10" ry="12" fill="#141A1F" /><ellipse cx="146" cy="122" rx="10" ry="12" fill="#141A1F" />
            <circle cx="101" cy="121" r="3.5" fill="#fff" /><circle cx="149" cy="117" r="3.5" fill="#fff" /></g>
        )}
        {mood === "worried" && (
          <g><path d="M82 110l18-6M158 110l-18-6" stroke="#141A1F" strokeWidth="5" strokeLinecap="round" />
            <ellipse cx="96" cy="130" rx="10" ry="13" fill="#141A1F" /><ellipse cx="144" cy="130" rx="10" ry="13" fill="#141A1F" />
            <circle cx="99" cy="125" r="3.5" fill="#fff" /><circle cx="147" cy="125" r="3.5" fill="#fff" /></g>
        )}
        {mood === "love" && <path d="M96 138l-13-13a8 8 0 0 1 13-9a8 8 0 0 1 13 9zM144 138l-13-13a8 8 0 0 1 13-9a8 8 0 0 1 13 9z" fill="#E0645A" />}
      </g>
      {mood === "happy" && <><path d="M104 146q16 20 32 0z" fill="#141A1F" /><path d="M112 152q8 6 16 0" fill="#F5B3A0" /></>}
      {mood === "idle" && <path d="M108 150q12 11 24 0" fill="none" stroke="#141A1F" strokeWidth="5" strokeLinecap="round" />}
      {mood === "thinking" && <><path d="M110 152h22" stroke="#141A1F" strokeWidth="5" strokeLinecap="round" />
        <g fill="#0F6B45"><circle className="s3-dot" cx="186" cy="62" r="5" /><circle className="s3-dot d2" cx="200" cy="48" r="6" /><circle className="s3-dot d3" cx="216" cy="32" r="7" /></g></>}
      {mood === "worried" && <path d="M106 156q7-7 14 0t14 0" fill="none" stroke="#141A1F" strokeWidth="5" strokeLinecap="round" />}
      {mood === "love" && <path d="M106 150q14 15 28 0" fill="none" stroke="#141A1F" strokeWidth="5" strokeLinecap="round" />}
      <ellipse cx="72" cy="148" rx="13" ry="8" fill="#F5B3A0" opacity={mood === "worried" ? 0.4 : 0.85} />
      <ellipse cx="168" cy="148" rx="13" ry="8" fill="#F5B3A0" opacity={mood === "worried" ? 0.4 : 0.85} />
    </svg>
  );
}

/** App icon: Sehat on a forest-green rounded square. */
export function SehatIcon({ size = 40 }: { size?: number }) {
  return (
    <span className="s3-icon" style={{ width: size, height: size, borderRadius: size * 0.3 }} aria-hidden="true">
      <SehatBot size={Math.round(size * 0.8)} mood="happy" wave={false} label="" />
    </span>
  );
}
