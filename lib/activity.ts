import type { Db, Who } from "./db";

export type Action =
  | "company.created" | "company.updated"
  | "member.joined" | "member.invited" | "member.role" | "member.removed" | "invite.revoked"
  | "document.uploaded" | "document.updated" | "document.deleted" | "document.shared"
  | "drive.connected" | "drive.disconnected" | "app.connected" | "app.disconnected"
  | "answer.given" | "report.created";

export function record(db: Db, who: Who, action: Action, detail = "", byMaestro = false) {
  return db.query("insert into activity (org_id, user_id, by_maestro, action, detail) values ($1, $2, $3, $4, $5)", [
    who.orgId, who.userId, byMaestro, action, detail.slice(0, 300),
  ]);
}
