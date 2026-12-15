// Doctors and weekly timetable (public). Answers "when is Dr. X available?" at a glance.
import Link from "next/link";
import { SiteNav, SiteFooter } from "@/components/Site";
import { SehatBot } from "@/components/Sehat";
import { clinicToday, weekday } from "@/lib/clinic-public";
import { DOCTORS } from "@/lib/clinic/doctors";

export const metadata = { title: "Doctors & timetable · ShifaCare" };
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Doctors() {
  const today = clinicToday();
  const wd = weekday(today.date);
  return (
    <div className="site info">
      <SiteNav dark />
      <section className="info-hero">
        <div>
          <p className="eyebrow-l">DOCTORS &amp; TIMETABLE</p>
          <h1>Who&apos;s in, and when.</h1>
          <p>Every appointment is 30 minutes. The clinic is closed on Saturday and Sunday. Ask Sehat for a day and it shows the real free times.</p>
          <Link href="/login" className="h-go" style={{ marginTop: 10 }}>Book by chat <span>→</span></Link>
        </div>
        <SehatBot size={190} mood="happy" prop="calendar" className="float-slow" />
      </section>
      <div className="tt-wrap">
        <table className="tt">
          <thead><tr><th></th>{WEEK.map((d) => <th key={d} className={d === wd ? "today" : ""}>{NAMES[d]}{d === wd ? " · today" : ""}</th>)}</tr></thead>
          <tbody>
            {DOCTORS.map((doc) => (
              <tr key={doc.id}>
                <td className="doc"><b>{doc.name}</b><span>{doc.speciality}</span></td>
                {WEEK.map((d) => {
                  const on = doc.days.includes(d);
                  return <td key={d} className={(on ? "on" : "off") + (d === wd ? " today" : "")}>{on ? `${doc.start}–${doc.end}` : d === 0 || d === 6 ? "Closed" : "Off"}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cards3">
        {DOCTORS.map((doc, i) => (
          <article key={doc.id}>
            <SehatBot size={70} mood={i === 2 ? "love" : "happy"} prop={i === 0 ? "clipboard" : undefined} />
            <h3>{doc.name}</h3>
            <p>{doc.speciality}. {doc.days.map((d) => NAMES[d]).join(", ")}, {doc.start}–{doc.end}.</p>
            <p className="muted" style={{ fontSize: 14 }}>Try: “{["Kal Dr. Nadia ke paas 11 baje", "Is the dentist free on Friday?", "Bachon ki doctor jumeraat ko"][i] ?? `Book ${doc.shortName}`}”</p>
          </article>
        ))}
      </div>
      <SiteFooter />
    </div>
  );
}
