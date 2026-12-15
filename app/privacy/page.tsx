// Privacy (public): what Sehat will and won't show, matching the guards in lib/ai/guards.ts and the API checks.
import { SiteNav, SiteFooter } from "@/components/Site";
import { SehatBot } from "@/components/Sehat";

export const metadata = { title: "Privacy · ShifaCare" };
const ITEMS = [
  ["Only your own appointments", "Patients only ever see their own bookings (and their children's, if you booked them). Asking about someone else gets a polite no."],
  ["No IDs or internal data in chat", "Sehat replies in plain words. It never shows record numbers or anything about other patients."],
  ["Doctors see their own day", "Doctors see their own schedule. Reception sees the whole clinic to help patients."],
  ["Emergencies go to 1122", "If you describe an emergency, Sehat tells you to call 1122 instead of booking."],
];

export default function Privacy() {
  return (
    <div className="site info">
      <SiteNav dark />
      <section className="info-hero">
        <div>
          <p className="eyebrow-l">PRIVACY</p>
          <h1>Your health is<br />your business.</h1>
          <p>What Sehat will show you, and what it never will.</p>
        </div>
        <SehatBot size={190} mood="love" className="float-slow" />
      </section>
      <div className="cards3">
        {ITEMS.map(([t, d]) => <article key={t}><h3>{t}</h3><p>{d}</p></article>)}
      </div>
      <SiteFooter />
    </div>
  );
}
