import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { Chat } from "@/components/chat";
import { getConversation } from "@/lib/conversations";
import { env } from "@/lib/env";
import { requireMember } from "@/lib/session";

type Props = { params: Promise<{ id: string }> };

const load = cache(async (id: string) => {
  const member = await requireMember();
  const conversation = z.uuid().safeParse(id).success ? await getConversation(member, id) : null;
  return { member, conversation };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await load((await params).id)).conversation?.title ?? "Not found" };
}

export default async function SavedChat({ params }: Props) {
  const { member, conversation } = await load((await params).id);
  if (!conversation) notFound();
  return <Chat key={conversation.id} id={conversation.id} initial={conversation.messages} hasDocuments ready={env.aiReady} firstName={member.name.split(" ")[0]} />;
}
