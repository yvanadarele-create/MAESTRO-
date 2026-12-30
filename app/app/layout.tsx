import { Shell } from "@/components/shell";
import { listConversations } from "@/lib/conversations";
import { requireMember } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const member = await requireMember();
  return <Shell name={member.name} company={member.org.name} recent={await listConversations(member)}>{children}</Shell>;
}
