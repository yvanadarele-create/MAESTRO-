import { ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import { connections } from "@/lib/connections";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Connections" };

export default async function Connections() {
  await requireMember();
  return (
    <div className="page">
      <div className="page-head">
        <h1>Connections</h1>
        <p>MAESTRO will work alongside the software you already use. No application can be connected yet. These are the ones we plan to support, and what each would be allowed to do.</p>
      </div>
      <div className="tools">
        {connections.map(({ category, tools }) => (
          <section key={category}>
            <h2>{category}</h2>
            {tools.map((t) => (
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
