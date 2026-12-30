"use client";

import { useActionState, useId, useState } from "react";
import type { FormState } from "@/app/actions";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function Form({ action, submit, busy, children, hideWhenDone }: { action: Action; submit: string; busy: string; children: (values: Record<string, string>) => React.ReactNode; hideWhenDone?: boolean }) {
  const [state, run, pending] = useActionState(action, {});
  if (hideWhenDone && state.ok) return <p className="note" role="status">{state.ok}</p>;
  return (
    <form action={run} className="form">
      {children(state.values ?? {})}
      {state.error && <p className="note error" role="alert">{state.error}</p>}
      {state.ok && <div className="note" role="status">{state.ok}{state.link && <Copy text={state.link} />}</div>}
      <div><button className="btn" disabled={pending}>{pending ? busy : submit}</button></div>
    </form>
  );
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
