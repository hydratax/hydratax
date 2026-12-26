import { requireSession } from "@/server/auth/session";
import { NativeChatScreen } from "@/components/mobile/native-chat-screen";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Team Chat — HydraTax",
};

export default async function TeamChatPage() {
  const session = await requireSession();
  return <NativeChatScreen currentUserId={session.userId} />;
}
