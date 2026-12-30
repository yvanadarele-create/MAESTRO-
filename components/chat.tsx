"use client";

import { ArrowUp, FileText, Paperclip, Square, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { StreamLine } from "@/app/api/chat/route";
import type { FileRef, Source } from "@/lib/ai/chat";
import type { SavedMessage } from "@/lib/conversations";
import { ACCEPT } from "@/lib/files";
import { upload } from "@/lib/upload-client";

type Message = Omit<SavedMessage, "id"> & { id?: string };
type Attachment = { key: number; name: string; id?: string; error?: string };

const ideas = [
  "What are the payment terms in our contracts?",
  "Summarize the most recent document",
  "Write a weekly project status report",
];

export function Chat({ id: initialId, initial, hasDocuments, ready, firstName }: { id: string | null; initial: Message[]; hasDocuments: boolean; ready: boolean; firstName: string }) {
  const router = useRouter();
  const [id, setId] = useState(initialId);
  const [messages, setMessages] = useState<Message[]>(initial);
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  const stop = useRef<AbortController | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const follow = useRef(true);
  const uploading = attached.some((a) => !a.id && !a.error);

  useEffect(() => {
    if (follow.current) scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [messages, error]);
  useEffect(() => () => stop.current?.abort(), []);
  // On a phone, focusing would open the keyboard over the page.
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) input.current?.focus(); }, []);
  useEffect(() => {
    if (!source) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSource(null);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [source]);

  function attach(files: Iterable<File>) {
    for (const file of [...files].slice(0, 10 - attached.length)) {
      const key = Math.random();
      setAttached((a) => [...a, { key, name: file.name }]);
      const update = (change: Partial<Attachment>) => setAttached((a) => a.map((x) => (x.key === key ? { ...x, ...change } : x)));
      upload(file, "private").then(
        (d) => update(d.status === "ready" ? { id: d.id } : { error: d.error ?? "This file could not be read." }),
        (e: Error) => update({ error: e.message }),
      );
    }
  }

  async function send() {
    const question = text.trim();
    if (!question || busy || uploading) return;
    const files = attached.flatMap((a) => (a.id ? [{ id: a.id, name: a.name }] : []));
    const asked: Message = { role: "user", content: question, files, sources: [], steps: [] };
    const reply: Message = { role: "assistant", content: "", files: [], sources: [], steps: [] };
    const before = messages;
    const restore = (message: string) => { setMessages(before); setText(question); setAttached(attached); setError(message); };

    setMessages([...before, asked, reply]);
    setText(""); setAttached([]); setError(""); setBusy(true);
    follow.current = true;
    stop.current = new AbortController();
    let conversation = id;
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ conversationId: id, text: question, fileIds: files.map((f) => f.id) }),
        signal: stop.current.signal,
      });
      if (!response.ok || !response.body) {
        restore((await response.json().catch(() => null))?.error ?? "The message didn't go through. Try again.");
        return;
      }
      let finished = false;
      for await (const line of lines(response.body)) {
        switch (line.type) {
          case "start":
            conversation = line.conversationId;
            setId(conversation);
            break;
          case "text": reply.content += line.text; break;
          case "step": reply.steps = [...reply.steps, line.text]; break;
          case "source": reply.sources = [...reply.sources, line.source]; break;
          case "file": reply.files = [...reply.files, line.file]; break;
          case "error": setError(line.text); break;
          case "done": finished = true; break;
        }
        setMessages([...before, asked, { ...reply }]);
      }
      if (!finished) setError("The connection was lost before the answer was complete. Reload the page to see what was saved.");
    } catch {
      if (!stop.current.signal.aborted) setError("The connection was lost. Check your internet and try again.");
    } finally {
      setBusy(false);
      setMessages((all) => all.filter((m, i) => i < all.length - 1 || m.role === "user" || m.content || m.files.length));
      if (matchMedia("(pointer: fine)").matches) input.current?.focus();
      // After Stop, the server needs a moment to save what was already written.
      if (stop.current?.signal.aborted) await new Promise((done) => setTimeout(done, 700));
      if (conversation && conversation !== id) router.replace(`/app/c/${conversation}`, { scroll: false });
      else router.refresh();
    }
  }

  const composer = (
    <div className="composer">
      {!ready && <p className="note">Answers aren&apos;t switched on yet. You can already upload documents. To start chatting, the person who runs this server has to add the AI key.</p>}
      {error && <p className="note error" role="alert">{error}</p>}
      <form className="box" onSubmit={(e) => { e.preventDefault(); void send(); }}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files); }}>
        {attached.length > 0 && (
          <div className="files" aria-live="polite">
            {attached.map((a) => (
              <div key={a.key} className={`chip ${a.error ? "failed" : ""}`}>
                {a.id || a.error ? <FileText size={15} /> : <i className="pulse" />}
                <span>{a.error ? `${a.name}: ${a.error}` : a.id ? a.name : `Reading ${a.name}…`}</span>
                <button type="button" aria-label={`Remove ${a.name}`} onClick={() => setAttached((all) => all.filter((x) => x.key !== a.key))}><X size={14} /></button>
              </div>
            ))}
          </div>
        )}
        <textarea ref={input} value={text} rows={1} maxLength={20000} aria-label="Message MAESTRO" placeholder="Ask about your business, or say what you need"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <div className="box-row">
          <button type="button" className="icon-btn" aria-label="Attach files" title="Attach files" onClick={() => picker.current?.click()}><Paperclip size={19} /></button>
          <input ref={picker} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { attach(e.target.files ?? []); e.target.value = ""; }} />
          {busy
            ? <button type="button" className="send" aria-label="Stop" title="Stop" onClick={() => stop.current?.abort()}><Square size={15} fill="currentColor" /></button>
            : <button className="send" aria-label="Send" title="Send" disabled={!text.trim() || uploading || !ready}><ArrowUp size={20} /></button>}
        </div>
      </form>
      <p className="hint">{attached.length ? "Attached files are saved in Knowledge, visible only to you." : "MAESTRO can make mistakes. Open the sources to check important facts."}</p>
    </div>
  );

  if (!messages.length) {
    return (
      <div className="chat"><div className="talk">
        <div className="scroll" style={{ display: "flex" }}>
          <div className="hello">
            <h1>What do you need, {firstName}?</h1>
            {hasDocuments ? (
              <div className="ideas">
                {ideas.map((idea) => <button key={idea} type="button" onClick={() => { setText(idea); input.current?.focus(); }}>{idea}<ArrowUp size={16} /></button>)}
              </div>
            ) : (
              <>
                <p>MAESTRO answers from your company&apos;s own documents. Start by adding a contract, a schedule, a budget or meeting notes.</p>
                <div><Link className="btn" href="/app/knowledge">Add documents</Link></div>
              </>
            )}
          </div>
        </div>
        {composer}
      </div></div>
    );
  }

  return (
    <div className={`chat ${source ? "with-source" : ""}`}>
      <div className="talk">
        <div className="scroll" ref={scroll} onScroll={(e) => { const s = e.currentTarget; follow.current = s.scrollHeight - s.scrollTop - s.clientHeight < 80; }}>
          <div className="thread">
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="said-group">
                  <p className="said"><span className="sr">You: </span>{m.content}</p>
                  {m.files.length > 0 && <Files files={m.files} />}
                </div>
              ) : (
                <Reply key={i} message={m} working={busy && i === messages.length - 1} open={source} onOpen={setSource} />
              ),
            )}
            <p className="sr" role="status">{busy ? "MAESTRO is working" : ""}</p>
          </div>
        </div>
        {composer}
      </div>
      {source && (
        <aside className="source" aria-label={`Source ${source.n}`}>
          <header>
            <div><h2>{source.name}</h2><p>{source.label}</p></div>
            <button className="icon-btn" aria-label="Close source" onClick={() => setSource(null)}><X size={18} /></button>
          </header>
          {source.origin === "maestro" && <p className="note">MAESTRO wrote this file. It isn&apos;t an original company record.</p>}
          <blockquote>{source.quote}</blockquote>
          <div><a className="btn small quiet" href={fileUrl(source.docId, source.label)} target="_blank" rel="noreferrer">Open the file</a></div>
        </aside>
      )}
    </div>
  );
}

const fileUrl = (id: string, label = "") => `/api/documents/${id}${/^Page (\d+)/.exec(label) ? `#page=${/\d+/.exec(label)![0]}` : ""}`;

function Files({ files }: { files: FileRef[] }) {
  return <div className="files">{files.map((f) => <a key={f.id} className="chip" href={fileUrl(f.id)} target="_blank" rel="noreferrer"><FileText size={15} /><span>{f.name}</span></a>)}</div>;
}

function Reply({ message: m, working, open, onOpen }: { message: Message; working: boolean; open: Source | null; onOpen: (s: Source) => void }) {
  const now = m.steps.at(-1);
  return (
    <div className="reply">
      <span className="sr">MAESTRO: </span>
      {m.steps.length > 0 && !working && (
        <details className="steps"><summary>How MAESTRO worked on this</summary><ul>{m.steps.map((s, i) => <li key={i}>{s}</li>)}</ul></details>
      )}
      {m.content && <Text content={m.content} sources={m.sources} open={open} onOpen={onOpen} />}
      {working && <div className="working"><i className="pulse" />{m.content ? "Working…" : now ?? "Thinking…"}</div>}
      {m.files.length > 0 && <Files files={m.files} />}
      {!working && m.sources.length > 0 && (
        <div className="sources">
          <strong>Sources</strong>
          {m.sources.map((s) => (
            <button key={s.n} type="button" onClick={() => onOpen(s)}><b className="cite">{s.n}</b><span>{s.name}</span><i>{s.label}</i></button>
          ))}
        </div>
      )}
    </div>
  );
}

const CITE = "#cite-";

const Text = memo(function Text({ content, sources, open, onOpen }: { content: string; sources: Source[]; open: Source | null; onOpen: (s: Source) => void }) {
  // The server marks citations with private-use characters. Links the model wrote itself can't pass for one.
  const markdown = content.replaceAll(CITE, "#").replace(/\uE000(\d+)\uE001/g, `[$1](${CITE}$1)`);
  return (
    <div className="md">
      <Markdown
        remarkPlugins={[remarkGfm]}
        // A picture address could carry company data to another server as soon as it loads.
        disallowedElements={["img"]}
        components={{
          a: ({ href, children }) => {
            const s = href?.startsWith(CITE) ? sources.find((x) => x.n === Number(href.slice(CITE.length))) : undefined;
            if (s) return <button type="button" className="cite" aria-expanded={open?.n === s.n && open.docId === s.docId} aria-label={`Source ${s.n}: ${s.name}, ${s.label}`} onClick={() => onOpen(s)}>{s.n}</button>;
            return <a href={href} target="_blank" rel="noreferrer nofollow">{children}</a>;
          },
          table: ({ children }) => <div className="table"><table>{children}</table></div>,
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
});

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<StreamLine> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let rest = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    const parts = (rest + value).split("\n");
    rest = parts.pop()!;
    for (const part of parts) if (part) yield JSON.parse(part);
  }
}
