import { randomUUID } from "node:crypto";
import { createCompany } from "@/lib/accounts";
import { asMember, pool, type Role, type Who } from "@/lib/db";
import type { Member } from "@/lib/session";

export async function person(name = "Sam") {
  const id = randomUUID();
  await pool.query(`insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, false)`, [id, name, `${id}@example.com`]);
  return { id, email: `${id}@example.com` };
}
export const company = async (name: string): Promise<Who> => createCompany((await person("Owner")).id, name);
export async function colleague(of: Who, role: Role): Promise<Who> {
  const { id } = await person(role);
  await asMember(of, (db) => db.query("insert into membership (org_id, user_id, role) values ($1, $2, $3)", [of.orgId, id, role]));
  return { orgId: of.orgId, userId: id, role };
}
export const asPerson = (who: Who): Member => ({ ...who, name: "Sam Lee", email: "sam@example.com", org: { name: "Acme Builders", industry: "", about: "" } });
export const textFile = (name: string, content: string) => new File([content], name);
