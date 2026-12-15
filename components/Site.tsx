// Shared frosted-glass header and footer for the public pages (home, doctors, how it works, privacy).
import Link from "next/link";
import { Logo } from "./Brand";

export function SiteNav() {
  return (
    <header className="snav-wrap">
      <nav className="snav glass">
        <Link href="/" className="snav-brand"><Logo size={36} /><span>ShifaCare</span></Link>
        <div className="snav-links">
          <Link href="/doctors">Doctors</Link>
          <Link href="/how-it-works">How it works</Link>
          <Link href="/#try">Try Sehat</Link>
          <Link href="/privacy">Privacy</Link>
        </div>
        <Link href="/login" className="snav-login">Log in</Link>
        <Link href="/login" className="snav-cta">Book by chat →</Link>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="sfoot">
      <div className="sfoot-sos" role="note">
        <div><p className="eyebrow-l light">EMERGENCY</p><h2>Chest pain or can&apos;t breathe?<br />Don&apos;t book. Call 1122.</h2></div>
        <a href="tel:1122" className="sos-btn">Call 1122</a>
      </div>
      <div className="sfoot-row">
        <span>ShifaCare Family Clinic · Islamabad · Mon–Fri</span>
        <span><Link href="/doctors">Doctors</Link> · <Link href="/how-it-works">How it works</Link> · <Link href="/privacy">Privacy</Link> · <Link href="/login">Log in</Link></span>
      </div>
    </footer>
  );
}
