import { ChevronDown, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { connections } from "@/lib/connections";
import { appReady, listApps } from "@/lib/apps";
import { getDrive } from "@/lib/drive";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Connections" };

export default async function Connections() {
  const member = await requireMember();
  const drive = env.drive.ready ? await getDrive(member) : null;
  const mine = await listApps(member);
  const link = (t: { name: string; enables: string }, href: string, state: { broken: boolean } | null | undefined) => (
    // A full page load, because only the Drive page may run Google's file window.
    <a key={t.name} className="tool" href={href}>
      <strong>{t.name}</strong><span>{t.enables}</span>
      <span className="tag">{!state ? "Connect" : state.broken ? "Needs attention" : "Connected"}</span><ChevronRight size={18} />
    </a>
  );
  return (
    <div className="page">
      <div className="page-head">
        <h1>Connections</h1>
        <p>MAESTRO works alongside the software you already use. Those marked “Connect” can be connected now, and the others are planned. Open one to see what it may do.</p>
      </div>
      <div className="tools">
        {connections.map(({ category, tools }) => (
          <section key={category}>
            <h2>{category}</h2>
            {tools.map((t) => t.app && appReady(t.app) ? link(t, `/app/connections/${t.app}`, mine.find((c) => c.app === t.app)) : t.name === "Google Drive" && env.drive.ready ? link(t, "/app/connections/drive", drive) : (
              <details key={t.name}>
                <summary><strong>{t.name}</strong><span>{t.enables}</span><span className="tag">Planned</span><ChevronDown size={18} /></summary>
                <dl>
                  <dt>MAESTRO will see</dt><dd>{t.sees}</dd>
                  <dt>MAESTRO will be able to</dt><dd>{t.does}</dd>
                  <dt>Permission needed</dt><dd>{t.permission}</dd>
                  <dt>Status</dt><dd>Not available yet</dd>
                </dl>
              </details>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
