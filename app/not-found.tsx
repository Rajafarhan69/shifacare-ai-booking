// 404 with a lost Sehat.
import Link from "next/link";
import { SehatBot } from "@/components/Sehat";

export default function NotFound() {
  return (
    <main className="site lost">
      <div>
        <SehatBot size={180} mood="worried" className="float-slow" />
        <h1 style={{ fontSize: 48, marginTop: 16 }}>Sehat couldn&apos;t find that page.</h1>
        <p className="muted" style={{ fontSize: 18, fontWeight: 600 }}>Maybe it moved, or the link has a typo.</p>
        <Link href="/" className="h-go" style={{ marginTop: 10 }}>Back home <span>→</span></Link>
      </div>
    </main>
  );
}
