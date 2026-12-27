import { NextRequest, NextResponse } from "next/server";
import { getTryOnJobStatus } from "@/lib/clothsyService";

export const maxDuration = 60;

/**
 * Adaptive Server-Sent Events (SSE) stream for instant zero-lag try-on completion.
 * Polls server state cleanly at adaptive intervals (2.2s -> 900ms during active finish window -> 2.2s).
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      let closed = false;

      const sendEvent = (data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      const abortHandler = () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // Ignore already closed
        }
      };
      req.signal.addEventListener("abort", abortHandler);

      try {
        for (let i = 0; i < 45 && !closed; i += 1) {
          const job = await getTryOnJobStatus(id);
          if (!job) {
            sendEvent({ error: "NOT_FOUND" });
            break;
          }

          sendEvent({ job });
          if (job.status !== "pending") {
            break;
          }

          const elapsed = Date.now() - startedAt;
          // Adaptive polling cadence: fast 900ms inside the active 5s-25s completion window
          const waitMs = elapsed >= 5_000 && elapsed <= 25_000 ? 900 : 2_200;
          await new Promise((r) => setTimeout(r, waitMs));
        }
      } catch (err) {
        sendEvent({ error: err instanceof Error ? err.message : "Stream error" });
      } finally {
        req.signal.removeEventListener("abort", abortHandler);
        abortHandler();
      }
    },
  });

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
