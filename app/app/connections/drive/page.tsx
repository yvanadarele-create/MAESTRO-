import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connectDrive } from "@/app/actions";
import { DocumentRow } from "@/app/app/knowledge/client";
import { When } from "@/components/when";
import { listDocuments } from "@/lib/documents";
import { getDrive } from "@/lib/drive";
import { env } from "@/lib/env";
import { isAdmin, requireMember } from "@/lib/session";
import { Disconnect, DriveFiles } from "./client";

export const metadata: Metadata = { title: "Google Drive" };

const problems: Record<string, string> = {
  denied: "Google Drive wasn't connected, because access wasn't allowed. To connect it, keep the box for Drive files ticked on Google's page.",
  failed: "Google Drive couldn't be connected. Try again.",
};

export default async function Drive({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const member = await requireMember();
  if (!env.drive.ready) redirect("/app/connections");
  const [drive, { result }] = [await getDrive(member), await searchParams];
  const files = (await listDocuments(member)).filter((d) => d.origin === "drive" && d.mine);
  const problem = result && Object.hasOwn(problems, result) ? problems[result] : null;
  return (
    <div className="page">
      <div className="page-head">
        <h1>Google Drive</h1>
        <p>You choose the files in Google&apos;s own window. MAESTRO copies those, can&apos;t see anything else in your Drive, and never changes or deletes anything there.</p>
      </div>
      {problem && !drive && <p className="note error" role="alert">{problem}</p>}
      {drive && !drive.broken ? (
        <>
          <DriveFiles admin={isAdmin(member)} hasFiles={files.length > 0} />
          <p className="hint">Connected as {drive.account}. Last checked for changes <When date={drive.checkedAt} time />.</p>
        </>
      ) : (
        <>
          {drive && <p className="note error" role="alert">Google ended the connection to {drive.account}. Connect it again to keep your files up to date.</p>}
          <form action={connectDrive} className="actions"><button className="btn">{drive ? "Connect again" : "Connect Google Drive"}</button></form>
        </>
      )}
      {files.length > 0 && (
        <section className="section">
          <h2>Files you brought in</h2>
          <ul className="rows">{files.map((d) => <DocumentRow key={d.id} doc={d} admin={isAdmin(member)} />)}</ul>
        </section>
      )}
      {drive && <section className="section"><h2>Disconnect</h2><Disconnect files={drive.files} /></section>}
    </div>
  );
}
