import type { Metadata } from "next";
import { listDocuments } from "@/lib/documents";
import { isAdmin, requireMember } from "@/lib/session";
import { DocumentRow, Uploader } from "./client";

export const metadata: Metadata = { title: "Knowledge" };

export default async function Knowledge() {
  const member = await requireMember();
  const documents = await listDocuments(member);
  return (
    <div className="page">
      <div className="page-head">
        <h1>Knowledge</h1>
        <p>The documents MAESTRO can use to answer. It only shows people what they are allowed to see.</p>
      </div>
      <Uploader admin={isAdmin(member)} />
      <section className="section">
        <h2>Documents</h2>
        {documents.length ? (
          <ul className="rows">{documents.map((d) => <DocumentRow key={d.id} doc={d} admin={isAdmin(member)} />)}</ul>
        ) : (
          <p className="empty">No documents yet. Add a contract, schedule or budget and MAESTRO can answer questions about it.</p>
        )}
        {documents.length === 500 && <p className="hint">Showing the newest 500 documents.</p>}
      </section>
    </div>
  );
}
