// POST: one chat turn. Streams NDJSON lines so the patient sees live progress:
//   {"type":"status","text":"Checking Dr. Nadia's availability on Friday 18 December…"}
//   {"type":"done", ...ChatOutcome}
// GET: chat history (so the conversation survives a refresh) + any open confirmation card.
import { requireRole } from "@/lib/auth/guard";
import { handleMessage } from "@/lib/chat/orchestrator";
import { getChatHistory, getOpenPending } from "@/lib/clinic";
import { cardFor } from "@/lib/chat/cards";

export const maxDuration = 60;

export async function GET() {
  const u = await requireRole("patient");
  if (u instanceof Response) return u;
  const [history, pending] = await Promise.all([getChatHistory(u.id, 50), getOpenPending(u.id)]);
  return Response.json({ history, pendingCard: pending ? cardFor(pending.id, pending.action) : null });
}

export async function POST(req: Request) {
  const u = await requireRole("patient");
  if (u instanceof Response) return u;
  const body = await req.json().catch(() => ({}));
  const message = String(body.message || "").trim().slice(0, 500);
  if (!message) return Response.json({ error: "Please type a message." }, { status: 400 });

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      try {
        const out = await handleMessage(u, message, (text) => send({ type: "status", text }));
        send({ type: "done", ...out });
      } catch (e) {
        console.error("chat failed", e);
        send({ type: "error", text: "Sorry, something went wrong on our side and nothing was changed. Please try again." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
