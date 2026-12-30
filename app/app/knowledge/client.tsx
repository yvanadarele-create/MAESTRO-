"use client";

import { Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { removeDocument, shareDocument } from "@/app/actions";
import { When } from "@/components/when";
import type { Doc } from "@/lib/documents";
import { ACCEPT, ACCEPT_TEXT, visibilityLabel, type Visibility } from "@/lib/files";
import { upload } from "@/lib/upload-client";

type Progress = { key: number; name: string; state: "reading" | "done" | "failed"; note?: string };

export function options(admin: boolean, withPrivate = true) {
  return (Object.keys(visibilityLabel) as Visibility[])
    .filter((v) => (v !== "admins" || admin) && (v !== "private" || withPrivate))
    .map((v) => <option key={v} value={v}>{visibilityLabel[v]}</option>);
}

export function Uploader({ admin }: { admin: boolean }) {
  const router = useRouter();
  // Read from the page itself: a choice made before the page finishes loading never reaches React's state.
  const audience = useRef<HTMLSelectElement>(null);
  const [items, setItems] = useState<Progress[]>([]);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  async function add(files: File[]) {
    const visibility = audience.current!.value as Visibility;
    const queue = files.map((file) => ({ file, key: Math.random() }));
    setItems((old) => [...old.filter((i) => i.state === "reading"), ...queue.map(({ file, key }) => ({ key, name: file.name, state: "reading" as const }))]);
    // One at a time, so a folder of large files doesn't overload the server.
    for (const { file, key } of queue) {
      const update = (change: Partial<Progress>) => setItems((old) => old.map((i) => (i.key === key ? { ...i, ...change } : i)));
      try {
        const doc = await upload(file, visibility);
        update(doc.status === "ready" ? { state: "done" } : { state: "failed", note: doc.error ?? undefined });
      } catch (err) {
        update({ state: "failed", note: (err as Error).message });
      }
      router.refresh();
    }
  }

  return (
    <>
      <div className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}>
        <div className="drop-row">
          <button className="btn" onClick={() => picker.current?.click()}><Upload size={17} />Add documents</button>
          <label>Visible to <select ref={audience} defaultValue="company">{options(admin)}</select></label>
        </div>
        <p className="hint">Or drop files here. {ACCEPT_TEXT}.</p>
        <input ref={picker} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </div>
      {items.length > 0 && (
        <ul className="uploads" aria-live="polite">
          {items.map((i) => (
            <li key={i.key}><b>{i.name}</b>
              {i.state === "reading" && "Reading…"}
              {i.state === "done" && "Ready"}
              {i.state === "failed" && <span className="bad">{i.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function DocumentRow({ doc, admin }: { doc: Doc; admin: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const mine = doc.mine;
  const act = (work: () => Promise<string | null>) => start(async () => { const e = await work(); start(() => setError(e)); });

  return (
    <li aria-busy={pending}>
      <div className="what">
        <a href={`/api/documents/${doc.id}`} target="_blank" rel="noreferrer">{doc.name}</a>
        {doc.origin === "maestro" && <> <b className="tag">Written by MAESTRO</b></>}
        {doc.origin === "drive" && <> <b className="tag">Google Drive</b></>}
        <span>{doc.uploadedBy ?? "Former member"}, <When date={doc.createdAt} />{doc.status === "processing" && ", still being read"}</span>
        {doc.status === "failed" && <span className="bad">{doc.error}</span>}
        {doc.sourceError && <span className="bad">{doc.sourceError}</span>}
        {error && <span className="bad" role="alert">{error}</span>}
      </div>
      {asking ? (
        <>
          <span>Delete for good?</span>
          <button className="btn small" disabled={pending} autoFocus onClick={() => act(() => removeDocument(doc.id))}>Delete</button>
          <button className="btn small quiet" onClick={() => setAsking(false)}>Keep</button>
        </>
      ) : (
        <>
          {(mine || admin) && (doc.visibility !== "admins" || admin) ? (
            <select aria-label={`Who can see ${doc.name}`} value={doc.visibility} disabled={pending} onChange={(e) => { const v = e.target.value; act(() => shareDocument(doc.id, v)); }}>
              {options(admin, mine)}
            </select>
          ) : <span className="hint">{visibilityLabel[doc.visibility]}</span>}
          {(mine || admin) && <button className="icon-btn" aria-label={`Delete ${doc.name}`} title="Delete" onClick={() => setAsking(true)}><Trash2 size={17} /></button>}
        </>
      )}
    </li>
  );
}
