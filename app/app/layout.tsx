import { after } from "next/server";
import { Shell } from "@/components/shell";
import { listConversations } from "@/lib/conversations";
import { UploadError } from "@/lib/documents";
import { syncDrive } from "@/lib/drive";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember();
  // Drive files are brought up to date while people work, because nothing runs when nobody is here.
  if (env.drive.ready) after(() => syncDrive(member).catch((err) => { if (!(err instanceof UploadError)) console.error("Checking Google Drive failed", err); }));
  return <Shell name={member.name} company={member.org.name} recent={await listConversations(member)}>{children}</Shell>;
}
