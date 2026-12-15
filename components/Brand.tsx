"use client";
// Brand art: the app icon and the mascot Sehat (3D style). Older screens use <Mascot mood=...>; it maps onto SehatBot.
import { SehatBot, SehatIcon, type SehatMood } from "./Sehat";

export function Logo({ size = 40 }: { size?: number }) {
  return <SehatIcon size={size} />;
}

export type Mood = "hello" | "happy" | "thinking" | "focused" | "sleepy";
const MAP: Record<Mood, SehatMood> = { hello: "happy", happy: "love", thinking: "thinking", focused: "worried", sleepy: "idle" };

export function Mascot({ mood = "hello", size = 120, className }: { mood?: Mood; size?: number; className?: string }) {
  return <span className={className} style={{ display: "inline-flex" }}><SehatBot size={size} mood={MAP[mood] ?? "idle"} wave={mood === "hello"} /></span>;
}
