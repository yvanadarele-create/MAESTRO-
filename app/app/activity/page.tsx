import type { Metadata } from "next";
import { When } from "@/components/when";
import type { Action } from "@/lib/activity";
import { asMember } from "@/lib/db";
import { isAdmin, requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Activity" };

const words: Record<Action, string> = {
  "company.created": "set up the company",
  "company.updated": "changed the company profile",
  "member.joined": "joined the company",
  "member.invited": "invited someone",
  "member.role": "changed a role",
  "member.removed": "removed a member",
  "invite.revoked": "cancelled an invitation",
  "document.uploaded": "added a document",
  "document.updated": "brought in a newer version from Google Drive",
  "document.deleted": "deleted a document",
  "document.shared": "changed who can see a document",
  "app.connected": "connected",
  "app.disconnected": "disconnected",
  "drive.connected": "connected Google Drive",
  "drive.disconnected": "disconnected Google Drive",
  "answer.given": "answered a question",
  "report.created": "wrote a report",
};

export default async function ActivityPage() {
  const member = await requireMember();
  const { rows } = await asMember(member, (db) =>
    db.query<{ id: string; action: Action; detail: string; by_maestro: boolean; created_at: Date; name: string | null }>(
      `select a.id, a.action, a.detail, a.by_maestro, a.created_at, u.name from activity a left join "user" u on u.id = a.user_id order by a.id desc limit 200`,
    ),
  );
  return (
    <div className="page">
      <div className="page-head">
        <h1>Activity</h1>
        <p>{isAdmin(member) ? "What MAESTRO and your team have done. Questions and private file names aren't shown." : "What you have done, and what MAESTRO has done for you."}</p>
      </div>
      <ul className="rows">
        {rows.map((r) => {
          const who = r.name ?? "A former member";
          return (
            <li key={r.id}>
              <div className="what">
                <strong>{r.by_maestro ? `MAESTRO ${words[r.action]} for ${who}` : `${who} ${words[r.action]}`}</strong>
                {r.detail && <span>{r.detail}</span>}
              </div>
              <When date={r.created_at} time />
            </li>
          );
        })}
      </ul>
      {rows.length === 200 && <p className="hint">Showing the latest 200 entries.</p>}
    </div>
  );
}
