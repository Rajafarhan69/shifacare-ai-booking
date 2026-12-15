// Shared header and footer for the public pages (home, doctors, how it works, privacy).
import Link from "next/link";
import { Logo } from "./Brand";

export function SiteNav({ dark = false }: { dark?: boolean }) {
  return (
    <nav className={"snav" + (dark ? " dark" : "")}>
      <Link href="/" className="snav-brand"><Logo size={40} /><span>ShifaCare</span></Link>
      <div className="snav-links">
        <Link href="/doctors">Doctors</Link>
        <Link href="/#try">Try Sehat</Link>
        <Link href="/how-it-works">How it works</Link>
        <Link href="/privacy">Privacy</Link>
      </div>
      <Link href="/login" className="snav-cta">Log in <span>↗</span></Link>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="sfoot">
      <div className="sfoot-sos" role="note"><b>Emergency?</b> Don&apos;t book online. Call <a href="tel:1122">1122</a> or go to the nearest emergency room.</div>
      <div className="sfoot-row">
        <span>ShifaCare Family Clinic · Islamabad · Mon–Fri</span>
        <span><Link href="/doctors">Doctors</Link> · <Link href="/how-it-works">How it works</Link> · <Link href="/privacy">Privacy</Link> · <Link href="/login">Log in</Link></span>
      </div>
    </footer>
  );
}
