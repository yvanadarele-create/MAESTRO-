import { z } from "zod";
import { record } from "@/lib/activity";
import { answer, type ChatEvent, type FileRef, type Source } from "@/lib/ai/chat";
import { explain } from "@/lib/ai/client";
import { addAnswer, addQuestion, takeMessage } from "@/lib/conversations";
import { allow, asMember } from "@/lib/db";
import { env } from "@/lib/env";
import { getMember, sameOrigin } from "@/lib/session";

export const maxDuration = 300;

const Body = z.object({
  conversationId: z.uuid().nullable(),
  text: z.string().trim().min(1).max(20_000),
  fileIds: z.array(z.uuid()).max(10),
});

export type StreamLine = ChatEvent | { type: "start"; conversationId: string } | { type: "error"; text: string } | { type: "done" };

const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return refuse(403, "This request came from another site.");
  const member = await getMember();
  if (!member) return refuse(401, "Your session has ended. Sign in again.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return refuse(400, "This message is empty or too long.");
  if (!env.aiReady) return refuse(503, "Answers aren't switched on yet. The AI key still has to be added on the server.");
  if (!(await allow(`chat:${member.userId}`, 20, 60))) return refuse(429, "That's a lot of messages at once. Wait a minute and try again.");
  if (!(await allow("ai-total", env.totalMessages, 86_400))) return refuse(429, "MAESTRO is very busy today. Try again tomorrow.");
  if (!(await takeMessage(member, env.dailyMessages))) return refuse(429, "Your company has used today's messages. The limit resets at midnight UTC.");

  const { conversationId, text, fileIds } = body.data;
  const question = await addQuestion(member, conversationId, text, fileIds);
  if (!question) return refuse(404, "This conversation no longer exists.");

  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (line: StreamLine) => {
        if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      };
      const reply = { content: "", sources: [] as Source[], files: [] as FileRef[], steps: [] as string[] };
      send({ type: "start", conversationId: question.id });
      try {
        await answer(member, question.past, (e) => {
          if (e.type === "text") reply.content += e.text;
          if (e.type === "source") reply.sources.push(e.source);
          if (e.type === "file") reply.files.push(e.file);
          if (e.type === "step") reply.steps.push(e.text);
          send(e);
        }, stop.signal);
      } catch (err) {
        if (!stop.signal.aborted) {
          console.error("Answering failed", err);
          send({ type: "error", text: explain(err) });
        }
      }
      // Whatever the person saw is kept, including when they pressed Stop.
      try {
        if (reply.content || reply.files.length) {
          await addAnswer(member, question.id, reply);
          const files = new Set(reply.sources.map((s) => s.docId)).size;
          await asMember(member, (db) => record(db, member, "answer.given", files ? `Used ${files} ${files === 1 ? "document" : "documents"}` : "No documents used", true));
        }
      } catch (err) {
        console.error("Saving an answer failed", err);
      }
      // Sent last, so the page can reload the saved conversation as soon as it sees this.
      send({ type: "done" });
      if (!stop.signal.aborted) controller.close();
    },
    cancel() {
      stop.abort();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
