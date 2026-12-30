"use client";

import { requestAccess } from "./actions";
import { Field, Form } from "@/components/form";

export function AccessForm({ siteKey }: { siteKey?: string }) {
  return (
    <Form action={requestAccess} submit="Get Early Access" busy="Sending…" hideWhenDone siteKey={siteKey}>
      {(v) => (
        <>
          <Field label="Name" name="name" autoComplete="name" required maxLength={100} defaultValue={v.name} />
          <Field label="Work email" name="email" type="email" autoComplete="email" required defaultValue={v.email} />
          <Field label="Company" name="company" autoComplete="organization" required maxLength={120} defaultValue={v.company} />
          <Field area label="What takes up too much of your time? (optional)" name="need" maxLength={1000} defaultValue={v.need} />
          <div hidden><label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        </>
      )}
    </Form>
  );
}
