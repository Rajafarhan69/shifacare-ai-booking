"use client";
// Login screen. Demo accounts are listed as one-tap buttons that only FILL the form,
// so judges can still type the exact emails and password themselves.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/Brand";
import { SehatBot } from "@/components/Sehat";

const DEMO = [
  { email: "bilal@shifacare.example", name: "Bilal Hassan", note: "Patient · has an appointment" },
  { email: "usama@shifacare.example", name: "Usama Tariq", note: "Patient · has an appointment" },
  { email: "rabia@shifacare.example", name: "Rabia Anwar", note: "Patient · child's appointment" },
  { email: "hira@shifacare.example", name: "Hira Siddiqui", note: "Patient · no appointments" },
  { email: "reception@shifacare.example", name: "Reception", note: "Admin · sees everything" },
  { email: "nadia@shifacare.example", name: "Dr. Nadia", note: "Doctor · own schedule" },
];

const TINTS = ["t-mint", "t-sky", "t-peach", "t-butter", "t-lav", "t-mint"];
const SAYS = ["Salaam! Kaise tabiyat hai?", "Tap a demo account to try me.", "I never book without your yes."];

function homeFor(role: string) {
  return role === "patient" ? "/patient" : "/reception";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [say, setSay] = useState(0);

  // Already logged in? Go straight to the right screen.
  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => { if (d.user) router.replace(homeFor(d.user.role)); }).catch(() => {});
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const d = await r.json();
      if (!r.ok) { setError(d.error || "Login failed."); return; }
      router.replace(homeFor(d.user.role));
    } catch {
      setError("Can't reach the server. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="lg">
      <span className="lg-bub b1" /><span className="lg-bub b2" /><span className="lg-bub b3" /><span className="lg-bub b4" />
      <header className="lg-top glass">
        <Link href="/" className="lg-brand" aria-label="ShifaCare home"><Logo size={36} /><b>ShifaCare</b></Link>
        <Link href="/" className="lg-back">← Back to home</Link>
      </header>

      <section className="lg-hero">
        <div className="lg-say" role="status">{SAYS[say]}</div>
        <button type="button" className="lg-bot" onClick={() => setSay((n) => (n + 1) % SAYS.length)} aria-label="Tap Sehat">
          <SehatBot size={230} mood={say % 2 ? "love" : "happy"} />
        </button>
        <h1>Line nahi. <span>Seedha doctor.</span></h1>
        <p>Book, move or cancel your visit by chatting. English or Roman Urdu.</p>
      </section>

      <section className="lg-card">
        <h2>Welcome <b>back</b></h2>
        <p className="lg-sub">Log in to chat with Sehat about your visits.</p>
        <form onSubmit={submit}>
          <label htmlFor="email">Email</label>
          <div className="lg-in"><span aria-hidden="true">✉</span>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@shifacare.example" required /></div>
          <label htmlFor="pw">Password</label>
          <div className="lg-in"><span aria-hidden="true">🔒</span>
            <input id="pw" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="lg-eye" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button></div>
          {error && <div className="err" role="alert">✕ {error}</div>}
          <button className="lg-go" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
        </form>
        <div className="lg-or"><span />or tap a demo account (password Demo123!)<span /></div>
        <div className="lg-demo">
          {DEMO.map((d, i) => (
            <button key={d.email} type="button" className={TINTS[i % TINTS.length]} onClick={() => { setEmail(d.email); setPassword("Demo123!"); setError(""); }}>
              <i>{d.name[d.name.startsWith("Dr.") ? 4 : 0]}</i><span><b>{d.name}</b><small>{d.note}</small></span>
            </button>
          ))}
        </div>
      </section>
      <p className="lg-sos">Emergency? Call <a href="tel:1122">1122</a></p>
    </main>
  );
}
