import { ChevronDown, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { connections } from "@/lib/connections";
import { getDrive } from "@/lib/drive";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Connections" };

export default async function Connections() {
  const member = await requireMember();
  const drive = env.drive.ready ? await getDrive(member) : null;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Connections</h1>
        <p>MAESTRO works alongside the software you already use. {env.drive.ready ? "Google Drive can be connected today. The others are planned." : "No application can be connected yet. These are the ones we plan to support."} Open one to see what it may do.</p>
      </div>
      <div className="tools">
        {connections.map(({ category, tools }) => (
          <section key={category}>
            <h2>{category}</h2>
            {tools.map((t) => t.name === "Google Drive" && env.drive.ready ? (
              // A full page load, because that page alone may run Google's file window.
              <a key={t.name} className="tool" href="/app/connections/drive">
                <strong>{t.name}</strong><span>{t.enables}</span>
                <span className="tag">{!drive ? "Connect" : drive.broken ? "Needs attention" : "Connected"}</span><ChevronRight size={18} />
              </a>
            ) : (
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
