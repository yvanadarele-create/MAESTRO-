import type { Metadata } from "next";
import { Chat } from "@/components/chat";
import { listDocuments } from "@/lib/documents";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Chat" };

export default async function NewChat() {
  const member = await requireMember();
  const hasDocuments = (await listDocuments(member, 1)).length > 0;
  return <Chat key="new" id={null} initial={[]} hasDocuments={hasDocuments} ready={env.aiReady} firstName={member.name.split(" ")[0]} />;
}
