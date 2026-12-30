"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { FormState } from "@/app/actions";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function Form({ action, submit, busy, children, hideWhenDone, siteKey }: { action: Action; submit: string | ((state: FormState) => string); busy: string; children: (values: Record<string, string>, state: FormState) => React.ReactNode; hideWhenDone?: boolean; siteKey?: string }) {
  const [state, run, pending] = useActionState(action, {});
  if (hideWhenDone && state.ok) return <p className="note" role="status">{state.ok}</p>;
  return (
    <form action={run} className="form">
      {children(state.values ?? {}, state)}
      {siteKey && !state.step && <Human siteKey={siteKey} answered={state} />}
      {state.error && <p className="note error" role="alert">{state.error}</p>}
      {state.ok && <div className="note" role="status">{state.ok}{state.link && <Copy text={state.link} />}</div>}
      <div><button className="btn" disabled={pending}>{pending ? busy : typeof submit === "string" ? submit : submit(state)}</button></div>
    </form>
  );
}

type Turnstile = { render: (el: HTMLElement, options: object) => string; reset: (id: string) => void; remove: (id: string) => void };
let turnstile: Promise<Turnstile> | undefined;
const loadTurnstile = () =>
  (turnstile ??= new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => done((window as unknown as { turnstile: Turnstile }).turnstile);
    script.onerror = () => { turnstile = undefined; fail(); };
    document.head.append(script);
  }));

/** Cloudflare's bot check. It adds its answer to the form, and each answer works for one attempt. */
function Human({ siteKey, answered }: { siteKey: string; answered: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false, id: string | undefined, api: Turnstile;
    loadTurnstile().then((t) => {
      if (gone || !box.current) return;
      api = t;
      id = t.render(box.current, { sitekey: siteKey, theme: document.documentElement.dataset.theme === "dark" ? "dark" : "light", size: "flexible" });
    }, () => setFailed(true));
    return () => { gone = true; if (id) api.remove(id); };
  }, [siteKey, answered]);
  return <><div ref={box} />{failed && <p className="note error" role="alert">The security check didn&apos;t load. Turn off any blocker for this page and reload it.</p>}</>;
}

export function Field({ label, name, hint, area, ...rest }: { label: string; name: string; hint?: string; area?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const shared = { id, name, className: "input", "aria-describedby": hint ? `${id}-hint` : undefined };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {area ? <textarea {...shared} defaultValue={rest.defaultValue} required={rest.required} maxLength={rest.maxLength} /> : <input {...shared} {...rest} spellCheck={rest.type === "email" || rest.autoComplete === "off" ? false : undefined} />}
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy">
      <input className="input" readOnly value={text} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn small quiet" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
