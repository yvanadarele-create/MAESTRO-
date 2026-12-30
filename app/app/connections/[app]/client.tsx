"use client";

import { useState, useTransition } from "react";
import { endApp } from "@/app/actions";
import type { AppId } from "@/lib/app-catalog";

export function DisconnectApp({ app, name }: { app: AppId; name: string }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) return <button className="btn small quiet" onClick={() => setAsking(true)}>Disconnect {name}</button>;
  return (
    <>
      <p>MAESTRO will no longer be able to look anything up in {name}. Answers it already gave stay in your chats, and nothing changes in {name}.</p>
      <div className="actions">
        <button className="btn small" autoFocus disabled={pending} onClick={() => start(() => endApp(app))}>Disconnect</button>
        <button className="btn small quiet" disabled={pending} onClick={() => setAsking(false)}>Cancel</button>
      </div>
    </>
  );
}
