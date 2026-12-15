"use client";
import { Logo } from "./Brand";

/** "Tue 15 Dec 2026" from "2026-12-15" (fixed clinic date, never the real clock). */
export function clinicDateLabel(d: string) {
  return new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function TopBar({ name, roleLabel, clinicToday, onLogout }: { name: string; roleLabel: string; clinicToday: string; onLogout: () => void }) {
  return (
    <header className="top glass">
      <div className="brand">
        <Logo size={38} />
        <div><b>ShifaCare</b><small>Family Clinic · Islamabad</small></div>
      </div>
      <div className="spacer" />
      <span className="datepill" title="All dates are worked out from this clinic date"><span className="dot" />Clinic date: {clinicDateLabel(clinicToday)}</span>
      <div className="who">
        <span className="avatar">{name.slice(0, 1)}</span>
        <span className="name">{name} <span className="muted">· {roleLabel}</span></span>
      </div>
      <button className="btn plain sm" onClick={onLogout}>Log out</button>
    </header>
  );
}
