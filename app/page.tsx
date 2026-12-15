// Public homepage ("A2 · Heartbeat"): what ShifaCare does, a playable example chat, and who is in today.
// No patient data here; everything real happens after log-in.
import Link from "next/link";
import { SiteNav, SiteFooter } from "@/components/Site";
import { HeartHero } from "@/components/HeartHero";
import { TryIt } from "@/components/TryIt";
import { SehatBot } from "@/components/Sehat";
import { clinicToday } from "@/lib/clinic-public";

const PHRASES = [
  "Kal 11 baje Dr. Nadia", "Is the dentist free on Friday?", "Parson busy hoon, Friday kar do", "Cancel my appointment",
  "Bachon ki doctor jumeraat ko", "Change my doctor to Dr. Amna", "Same time next week?", "Meri appointment kab hai?",
];

export default function Home() {
  const today = clinicToday();
  return (
    <div className="site">
      <section className="h-hero">
        <SiteNav />
        <div className="h-grid">
          <div className="h-copy">
            <p className="h-tag"><span className="dot" />Clinic date · {today.label} 2026</p>
            <h1>Your doctor,<br />just a chat<br />away.</h1>
            <p className="h-lead">Tell Sehat what you need in English or Roman Urdu. It checks the real schedule and books only when you press <b>Confirm</b>.</p>
            <div className="h-ctas">
              <Link href="/login" className="h-go">Start chatting <span>→</span></Link>
              <Link href="/#try" className="h-ghost">See an example</Link>
            </div>
            <div className="h-pills"><span>3 doctors · Mon–Fri</span><span>30-minute slots</span><span>English + Roman Urdu</span></div>
          </div>
          <HeartHero />
        </div>
      </section>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-run">
          {[...PHRASES, ...PHRASES].map((p, i) => <span key={i}>“{p}” <i>✦</i></span>)}
        </div>
      </div>

      <TryIt />

      <section className="today">
        <div className="today-head">
          <p className="eyebrow-l">TODAY AT THE CLINIC · {today.label.toUpperCase()}</p>
          <h2>Who&apos;s in today</h2>
          <Link href="/doctors" className="h-ghost dark">Full timetable →</Link>
        </div>
        <div className="today-grid">
          {today.doctors.map((d, i) => (
            <article key={d.id} className={"doc-card" + (d.inToday ? "" : " off")}>
              <div className="doc-bot float-slow" style={{ animationDelay: `${i * 0.6}s` }}>
                <SehatBot size={76} mood={d.inToday ? "happy" : "idle"} prop={i === 0 ? "clipboard" : undefined} label={`Sehat next to ${d.name}`} />
              </div>
              <span className={"doc-state" + (d.inToday ? " in" : "")}>{d.inToday ? `● In today · ${d.start}–${d.end}` : `Off today · back ${d.back}`}</span>
              <h3>{d.name}</h3>
              <p>{d.speciality}</p>
              <p className="doc-days">{d.days.join(", ")} · {d.start}–{d.end}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="feel">
        <h2>Feeling unwell is hard enough.<br />Booking shouldn&apos;t be.</h2>
        <div className="feel-grid">
          <div><SehatBot size={110} mood="worried" className="float-slow" /><h3>You say what&apos;s wrong</h3><p>No forms or phone queue. Type it, or tap the mic and say it.</p></div>
          <div><SehatBot size={110} mood="thinking" className="float-slow" /><h3>Sehat checks for real</h3><p>It reads the clinic&apos;s timetable and shows each step as it works.</p></div>
          <div><SehatBot size={110} mood="love" className="float-slow" /><h3>You say yes. Done.</h3><p>Nothing changes before you confirm. Reception sees it the moment you do.</p></div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
