"use client";
// Login screen. Demo accounts are listed as one-tap buttons that only FILL the form,
// so judges can still type the exact emails and password themselves.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Mascot, Logo } from "@/components/Brand";

const DEMO = [
  { email: "bilal@shifacare.example", name: "Bilal Hassan", note: "Patient · has an appointment" },
  { email: "usama@shifacare.example", name: "Usama Tariq", note: "Patient · has an appointment" },
  { email: "rabia@shifacare.example", name: "Rabia Anwar", note: "Patient · child's appointment" },
  { email: "hira@shifacare.example", name: "Hira Siddiqui", note: "Patient · no appointments" },
  { email: "reception@shifacare.example", name: "Reception", note: "Admin · sees everything" },
  { email: "nadia@shifacare.example", name: "Dr. Nadia", note: "Doctor · own schedule" },
];

function homeFor(role: string) {
  return role === "patient" ? "/patient" : "/reception";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
    <main className="login-wrap">
      <section className="hero">
        <Link href="/" className="brand" style={{ position: "relative", zIndex: 1 }} aria-label="ShifaCare home">
          <Logo size={42} />
          <div><b style={{ color: "#fff" }}>ShifaCare</b><small style={{ color: "var(--light)" }}>← Back to home</small></div>
        </Link>
        <h1>Book your doctor <span>by just chatting.</span></h1>
        <p>Tell Sehat what you need, in English or Roman Urdu. It checks the real schedule, shows you the exact slot and only saves after you press Confirm.</p>
        <div className="steps">
          <div><i>1</i>&ldquo;Parson busy hoon, Friday kar do&rdquo;</div>
          <div><i>2</i>Sehat checks Dr. Nadia&apos;s real free slots</div>
          <div><i>3</i>You confirm. Reception sees the change.</div>
        </div>
        <div className="mascot-spot floaty"><Mascot mood="hello" size={170} /></div>
      </section>

      <section className="glass login-card">
        <div className="eyebrow">Welcome back</div>
        <h2>Log in</h2>
        <p className="muted" style={{ margin: 0 }}>Use your clinic account.</p>
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@shifacare.example" required />
          </div>
          <div className="field">
            <label htmlFor="pw">Password</label>
            <input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <div className="err" role="alert">{error}</div>}
          <button className="btn main" style={{ marginTop: 20, width: "100%", justifyContent: "space-between", paddingLeft: 22 }} disabled={busy}>
            {busy ? "Logging in…" : "Log in"} <span className="go">→</span>
          </button>
        </form>
        <div className="eyebrow" style={{ marginTop: 26 }}>Demo accounts · password Demo123!</div>
        <div className="demo-list">
          {DEMO.map((d) => (
            <button key={d.email} type="button" onClick={() => { setEmail(d.email); setPassword("Demo123!"); setError(""); }}>
              <b>{d.name}</b><span>{d.note}</span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}
