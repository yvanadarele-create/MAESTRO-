"use client";

import { FolderOpen, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { checkDrive, disconnectDrive, driveWindow } from "@/app/actions";
import { options } from "@/app/app/knowledge/client";
import type { Doc } from "@/lib/documents";
import type { Visibility } from "@/lib/files";

type Progress = { id: string; name: string; state: "reading" | "done" | "failed"; note?: string };
type Picked = { id: string; name: string };

const KINDS = [
  "application/vnd.google-apps.document", "application/vnd.google-apps.spreadsheet", "application/vnd.google-apps.presentation", "application/vnd.google-apps.drawing",
  "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/csv", "text/plain", "text/markdown", "image/png", "image/jpeg", "image/webp",
].join(",");

// Google publishes no types with its script. Only what is used here is described.
let loading: Promise<any> | undefined;
const loadPicker = () =>
  (loading ??= new Promise((done, fail) => {
    const script = document.createElement("script");
    const stop = () => { loading = undefined; script.remove(); fail(new Error("Google's file window didn't load. Turn off any blocker for this page and reload it.")); };
    script.src = "https://apis.google.com/js/api.js";
    script.onload = () => (window as any).gapi.load("picker", { callback: () => done((window as any).google.picker), onerror: stop, timeout: 15_000, ontimeout: stop });
    script.onerror = stop;
    document.head.append(script);
  }));

/** Opens Google's file window and answers with what the person picked, or nothing if they closed it. */
function pick(google: any, opened: { token: string; apiKey: string; appId: string }): Promise<Picked[]> {
  return new Promise((done) => {
    const view = () => new google.DocsView(google.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false).setMimeTypes(KINDS).setMode(google.DocsViewMode.LIST);
    new google.PickerBuilder()
      .addView(view()).addView(view().setEnableDrives(true))
      .enableFeature(google.Feature.MULTISELECT_ENABLED).enableFeature(google.Feature.SUPPORT_DRIVES)
      .setOAuthToken(opened.token).setDeveloperKey(opened.apiKey).setAppId(opened.appId).setOrigin(location.origin)
      .setCallback((e: any) => {
        if (e.action === google.Action.PICKED) done(e.docs.map((d: any) => ({ id: d.id, name: d.name })));
        if (e.action === google.Action.CANCEL) done([]);
      })
      .build().setVisible(true);
  });
}

export function DriveFiles({ admin, hasFiles }: { admin: boolean; hasFiles: boolean }) {
  const router = useRouter();
  // Read from the page itself: a choice made before the page finishes loading never reaches React's state.
  const audience = useRef<HTMLSelectElement>(null);
  const [items, setItems] = useState<Progress[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, start] = useTransition();

  async function choose() {
    setError(null); setNews(null); setBusy(true);
    try {
      const [google, opened] = await Promise.all([loadPicker(), driveWindow()]);
      if ("error" in opened) throw new Error(opened.error);
      const files = await pick(google, opened);
      const visibility = audience.current!.value as Visibility;
      setItems(files.map((f) => ({ ...f, state: "reading" })));
      // One at a time, so a long list doesn't overload the server.
      for (const { id } of files) {
        const change = await bringIn(id, visibility);
        setItems((old) => old.map((i) => (i.id === id ? { ...i, ...change } : i)));
        router.refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="drop">
        <div className="drop-row">
          <button className="btn" disabled={busy} onClick={choose}><FolderOpen size={17} />Choose files</button>
          <label>Visible to <select ref={audience} defaultValue="company" disabled={busy}>{options(admin)}</select></label>
        </div>
        <p className="hint">Google Docs, Sheets and Slides, PDF, Office files, CSV, text or images, up to 20 MB each. The people you choose here can read them in MAESTRO, even without access in Drive.</p>
      </div>
      {error && <p className="note error" role="alert">{error}</p>}
      {items.length > 0 && (
        <ul className="uploads" aria-live="polite">
          {items.map((i) => (
            <li key={i.id}><b>{i.name}</b>
              {i.state === "reading" && "Reading…"}
              {i.state === "done" && "Ready"}
              {i.state === "failed" && <span className="bad">{i.note}</span>}
            </li>
          ))}
        </ul>
      )}
      {hasFiles && (
        <div className="actions">
          <button className="btn small quiet" disabled={checking || busy} onClick={() => start(async () => { const n = await checkDrive(); start(() => setNews(n)); })}>
            <RefreshCw size={15} />{checking ? "Checking…" : "Check for changes"}
          </button>
          <span className="hint" role="status">{news ?? "MAESTRO also checks by itself while you use it, at most every 15 minutes."}</span>
        </div>
      )}
    </>
  );
}

async function bringIn(id: string, visibility: Visibility): Promise<Partial<Progress>> {
  const res = await fetch("/api/connections/google/files", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, visibility }) }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as (Doc & { error: string | null }) | null;
  if (!res?.ok || !body) return { state: "failed", note: body?.error ?? "The connection was lost. Try again." };
  return body.status === "ready" ? { state: "done" } : { state: "failed", note: body.error ?? undefined };
}

export function Disconnect({ files }: { files: number }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const end = (deleteFiles: boolean) => start(() => disconnectDrive(deleteFiles));
  if (!asking) return <button className="btn small quiet" onClick={() => setAsking(true)}>Disconnect Google Drive</button>;
  const those = files === 1 ? "the file" : `the ${files} files`;
  return (
    <>
      <p>MAESTRO will no longer be able to open anything in your Drive. {files > 0 && `You can keep ${those} you brought in, or delete ${files === 1 ? "it" : "them"} from MAESTRO. Nothing changes in Drive.`}</p>
      <div className="actions">
        <button className="btn small" autoFocus disabled={pending} onClick={() => end(false)}>{files > 0 ? `Disconnect and keep ${those}` : "Disconnect"}</button>
        {files > 0 && <button className="btn small quiet" disabled={pending} onClick={() => end(true)}>Disconnect and delete {those}</button>}
        <button className="btn small quiet" disabled={pending} onClick={() => setAsking(false)}>Cancel</button>
      </div>
    </>
  );
}
