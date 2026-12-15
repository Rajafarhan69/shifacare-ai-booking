"use client";
// Voice in and out for the chat (from the urdu-voice kit):
//  - MicButton: tap to record, tap again to stop; the audio goes to /api/transcribe and the text comes back.
//  - ListenButton: reads an answer aloud via /api/speak (Urdu voice for Urdu / Roman Urdu). One answer plays at a time.
import { useRef, useState } from "react";

type Lang = "en" | "ru" | "ur";

export function MicButton({ onText, onError, lang = "en", disabled }: { onText: (t: string) => void; onError: (m: string) => void; lang?: Lang; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "rec" | "busy">("idle");
  const rec = useRef<MediaRecorder | null>(null);

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return onError("Voice isn't supported in this browser. Please type instead.");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return onError("Microphone permission was refused. Please type instead."); }
    // Browsers record different formats (Chrome webm, Safari mp4); the file name tells Whisper which.
    const type = ["audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setState("busy");
      const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
      const ext = (r.mimeType || "audio/webm").includes("mp4") ? "mp4" : (r.mimeType || "").includes("ogg") ? "ogg" : "webm";
      try {
        const res = await fetch(`/api/transcribe?name=voice.${ext}&lang=${lang}`, { method: "POST", body: blob });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.text) onError(d.error || "I couldn't hear that clearly. Please try again or type.");
        else onText(d.text);
      } catch { onError("Couldn't reach the voice service. Please type instead."); }
      setState("idle");
    };
    rec.current = r; r.start(); setState("rec");
  }

  const label = state === "rec" ? "Stop recording" : state === "busy" ? "Understanding your voice" : "Speak your request";
  return (
    <button type="button" className={`mic-btn ${state}`} aria-label={label} title={label} disabled={disabled || state === "busy"}
      onClick={() => (state === "rec" ? rec.current?.stop() : start())}>
      {state === "busy" ? "…" : state === "rec" ? "■" : (
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      )}
    </button>
  );
}

let playing: { audio: HTMLAudioElement; stop: () => void } | null = null;

/** Rough language guess so the right voice is used (the server double-checks). */
function guessLanguage(t: string): "urdu" | "roman_urdu" | "english" {
  if (/[؀-ۿ]/.test(t)) return "urdu";
  const words = t.toLowerCase().match(/[a-z']+/g) || [];
  const marks = new Set(["hai", "hain", "nahi", "kya", "kar", "karein", "mein", "aap", "ki", "ka", "ke", "ko", "aur", "kal", "parson", "din", "khaali", "doon", "ho", "gaya", "chahiye", "kis", "kab"]);
  const hits = words.filter((w) => marks.has(w)).length;
  return words.length && hits >= 2 && hits / words.length >= 0.15 ? "roman_urdu" : "english";
}

export function ListenButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "load" | "play">("idle");

  async function go() {
    if (state === "play") { playing?.stop(); return; }
    playing?.stop();
    setState("load");
    try {
      const res = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, language: guessLanguage(text) }) });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      const stop = () => { audio.pause(); URL.revokeObjectURL(url); setState("idle"); if (playing?.audio === audio) playing = null; };
      audio.onended = stop;
      playing = { audio, stop };
      await audio.play();
      setState("play");
    } catch { setState("idle"); }
  }

  return (
    <button type="button" className={`listen ${state}`} onClick={go} aria-label={state === "play" ? "Stop reading aloud" : "Listen to this answer"}>
      {state === "load" ? "⏳ Loading" : state === "play" ? "⏹ Stop" : "🔊 Listen"}
    </button>
  );
}
