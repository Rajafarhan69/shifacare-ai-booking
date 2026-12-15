// Public homepage (Parhai Buddy look): what ShifaCare does, a playable example chat, and who is in today.
// No patient data here; everything real happens after log-in.
import Link from "next/link";
import { SiteNav, SiteFooter } from "@/components/Site";
import { HeroStage } from "@/components/HeroStage";
import { TryIt } from "@/components/TryIt";
import { SehatBot } from "@/components/Sehat";
import { clinicToday } from "@/lib/clinic-public";

const PHRASES = [
  "Kal 11 baje Dr. Nadia", "Is the dentist free on Friday?", "Parson busy hoon, Friday kar do", "Cancel my appointment",
  "Bachon ki doctor jumeraat ko", "Change my doctor to Dr. Amna", "Same time next week?", "Meri appointment kab hai?",
];
const AVATARS: [string, string][] = [["N", "#E1F1E7"], ["K", "#E3ECF9"], ["A", "#FCE8DE"], ["S", "#FDF1CF"], ["R", "#ECEAFB"]];

export default function Home() {
  const today = clinicToday();
  return (
    <div className="site">
      <SiteNav />
      <section className="h-hero">
        <div className="h-avs" aria-hidden="true">{AVATARS.map(([t, c]) => <span key={t} style={{ background: c }}>{t}</span>)}</div>
        <p className="h-where">ShifaCare Family Clinic · 3 doctors · Mon–Fri · today is {today.label}</p>
        <h1>Less <span className="h-strike">Queue<svg viewBox="0 0 300 40" aria-hidden="true"><path d="M4 26C80 6 200 30 296 10" fill="none" stroke="#B83A2B" strokeWidth="9" strokeLinecap="round" /></svg></span><br />More <span className="h-mark">Care.</span></h1>
        <p className="h-lead">Book, move or cancel your clinic visit by chatting in English or Roman Urdu. Sehat checks the real timetable, and nothing is booked until you say yes.</p>
        <div className="h-ctas">
          <Link href="/login" className="pill-f">Book by chat →</Link>
          <Link href="/#try" className="pill-w">See an example</Link>
        </div>
        <HeroStage />
      </section>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-run">{[...PHRASES, ...PHRASES].map((p, i) => <span key={i}>“{p}” <i>✦</i></span>)}</div>
      </div>

      <section className="bento-sec">
        <p className="eyebrow-l">EVERYTHING IN ONE CHAT</p>
        <h2>Built around your visit.</h2>
        <div className="bento">
          <div className="b-mint"><span className="chip">💬 Say it your way</span><h3>“Kal 11 baje Dr. Nadia.” Done.</h3>
            <p>English or Roman Urdu, typed or spoken. Sehat works out the doctor, day and time, and asks only if something is missing.</p>
            <div className="b-bot"><SehatBot size={120} mood="love" wave={false} label="" /></div></div>
          <div className="b-dark"><span className="chip">✓ Only real slots</span><h3>No double bookings.</h3>
            <p>Code checks the timetable, and the database blocks two people from taking one slot.</p></div>
          <div className="b-peach"><span className="chip">⏳ Waitlist</span><h3>Day full? Join the waitlist.</h3>
            <p>If a slot frees up, Sehat tells you first and you book it with one tap.</p></div>
          <div className="b-sky"><span className="chip">📅 After you confirm</span><h3>Add it to your calendar or WhatsApp.</h3>
            <div className="b-slip"><span>17<small>DEC</small></span><div><b>Dr. Nadia · 11:00</b><small>General Physician · example</small></div></div></div>
        </div>
      </section>

      <TryIt />

      <section className="today">
        <div className="today-head">
          <p className="eyebrow-l">TODAY AT THE CLINIC · {today.label.toUpperCase()}</p>
          <h2>Who&apos;s in today</h2>
          <Link href="/doctors" className="h-ghost">Full timetable →</Link>
        </div>
        <div className="today-grid">
          {today.doctors.map((d, i) => (
            <article key={d.id} className={"doc-card" + (d.inToday ? "" : " off")}>
              <div className="doc-bot float-slow" style={{ animationDelay: `${i * 0.6}s` }}>
                <SehatBot size={72} mood={d.inToday ? "happy" : "idle"} wave={false} label={`Sehat next to ${d.name}`} />
              </div>
              <span className={"doc-state" + (d.inToday ? " in" : "")}>{d.inToday ? `● In today · ${d.start}–${d.end}` : `Off today · back ${d.back}`}</span>
              <h3>{d.name}</h3>
              <p>{d.speciality}</p>
              <p className="doc-days">{d.days.join(", ")} · {d.start}–{d.end}</p>
            </article>
          ))}
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
