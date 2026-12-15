// How it works (public): the safety promises, in plain words, matching what the code really does.
import { SiteNav, SiteFooter } from "@/components/Site";
import { SehatBot, type SehatMood } from "@/components/Sehat";

export const metadata = { title: "How it works · ShifaCare" };
const STEPS: { mood: SehatMood; t: string; d: string }[] = [
  { mood: "idle", t: "1. You ask", d: "Type in English or Roman Urdu, for example “Parson busy hoon, Friday kar do”. The AI only works out what you want: book, move, cancel or check." },
  { mood: "thinking", t: "2. Code checks the real schedule", d: "Doctor days and hours, 30-minute slots, weekends, the past and existing bookings are all checked by the clinic's own code and database, not by the AI." },
  { mood: "happy", t: "3. You confirm", d: "You see a card with the exact doctor, day and time. Nothing is saved until you press Confirm. Two people can't get the same slot: the database refuses it." },
  { mood: "love", t: "4. Reception sees it", d: "Reception sees every booking and change straight away, with a log of what changed and when." },
];

export default function How() {
  return (
    <div className="site info">
      <SiteNav dark />
      <section className="info-hero">
        <div>
          <p className="eyebrow-l">HOW IT WORKS</p>
          <h1>The AI listens.<br />The clinic decides.</h1>
          <p>Sehat understands your message, but every slot it shows comes from the clinic&apos;s real timetable, and nothing changes without your yes.</p>
        </div>
        <SehatBot size={190} mood="thinking" className="float-slow" />
      </section>
      <div className="cards3">
        {STEPS.map((s) => (
          <article key={s.t}><SehatBot size={70} mood={s.mood} /><h3>{s.t}</h3><p>{s.d}</p></article>
        ))}
      </div>
      <SiteFooter />
    </div>
  );
}
