// Reception-only check: which AI providers are configured and whether each one answers.
// Shows provider errors (never the keys) so a broken key is easy to spot before judging.
import { requireRole } from "@/lib/auth/guard";
import { getLlmChain } from "@/lib/ai";

export async function GET() {
  const u = await requireRole("reception");
  if (u instanceof Response) return u;
  const results = [];
  for (const client of getLlmChain() as Array<{ source?: string; json: (s: string, u: string) => Promise<unknown> }>) {
    const started = Date.now();
    try {
      await client.json('Reply with JSON only.', 'Return {"ok":true}');
      results.push({ provider: client.source, ok: true, ms: Date.now() - started });
    } catch (e) {
      results.push({ provider: client.source, ok: false, ms: Date.now() - started, error: String((e as Error)?.message || e).slice(0, 300) });
    }
  }
  return Response.json({ configured: results.map((r) => r.provider), results });
}
