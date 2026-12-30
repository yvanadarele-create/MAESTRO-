import "server-only";
import type { FileRef, PastMessage, Source } from "./ai/chat";
import { asMember, type Who } from "./db";

export type SavedMessage = PastMessage & { id: string; sources: Source[]; steps: string[] };

export const listConversations = (who: Who) =>
  asMember(who, async (db) =>
    (await db.query<{ id: string; title: string }>("select id, title from conversation order by updated_at desc limit 100")).rows,
  );

export const getConversation = (who: Who, id: string) =>
  asMember(who, async (db) => {
    const { rows } = await db.query<{ id: string; title: string }>("select id, title from conversation where id = $1", [id]);
    if (!rows[0]) return null;
    const messages = await db.query<SavedMessage>("select id, role, content, sources, files, steps from message where conversation_id = $1 order by id", [id]);
    return { ...rows[0], messages: messages.rows };
  });

/** Saves the question, starting a conversation if there is none, and returns everything said so far. */
export const addQuestion = (who: Who, conversationId: string | null, content: string, fileIds: string[]) =>
  asMember(who, async (db) => {
    let id = conversationId;
    if (id) {
      const { rowCount } = await db.query("update conversation set updated_at = now() where id = $1", [id]);
      if (!rowCount) return null;
    } else {
      const line = content.replace(/\s+/g, " ").trim();
      const title = line.length > 60 ? `${line.slice(0, 60).replace(/\s\S*$/, "")}…` : line;
      id = (await db.query("insert into conversation (org_id, user_id, title) values ($1, $2, $3) returning id", [who.orgId, who.userId, title])).rows[0].id as string;
    }
    const files = (await db.query<FileRef>("select id, name from document where id = any($1::uuid[])", [fileIds])).rows;
    await db.query("insert into message (org_id, conversation_id, role, content, files) values ($1, $2, 'user', $3, $4)", [who.orgId, id, content, JSON.stringify(files)]);
    const past = await db.query<PastMessage>("select role, content, files from (select * from message where conversation_id = $1 order by id desc limit 60) m order by id", [id]);
    return { id, past: startWithQuestion(past.rows) };
  });

/** The API needs the first message to come from the person, and turns to alternate. */
export function startWithQuestion(past: PastMessage[]): PastMessage[] {
  const out: PastMessage[] = [];
  for (const m of past) {
    if (!out.length && m.role === "assistant") continue;
    const last = out.at(-1);
    // Two questions in a row means the first one was never answered.
    if (last?.role === m.role) out[out.length - 1] = { ...m, content: `${last.content}\n\n${m.content}`, files: [...last.files, ...m.files] };
    else out.push(m);
  }
  return out;
}

export const addAnswer = (who: Who, conversationId: string, m: { content: string; sources: Source[]; files: FileRef[]; steps: string[] }) =>
  asMember(who, (db) =>
    db.query("insert into message (org_id, conversation_id, role, content, sources, files, steps) values ($1, $2, 'assistant', $3, $4, $5, $6)", [
      who.orgId, conversationId, m.content, JSON.stringify(m.sources), JSON.stringify(m.files), JSON.stringify(m.steps),
    ]),
  );

export const deleteConversation = (who: Who, id: string) => asMember(who, (db) => db.query("delete from conversation where id = $1", [id]));

/** Takes one message from the company's daily allowance. Returns false when it is used up. */
export const takeMessage = (who: Who, limit: number) =>
  asMember(who, async (db) => {
    const { rowCount } = await db.query(
      `insert into usage_day (org_id, day, messages) values ($1, current_date, 1)
       on conflict (org_id, day) do update set messages = usage_day.messages + 1 where usage_day.messages < $2`,
      [who.orgId, limit],
    );
    return Boolean(rowCount);
  });
