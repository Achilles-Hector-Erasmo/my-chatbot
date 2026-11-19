// "/c/[id]" = an existing conversation. Phase 2.
// params is runtime data, so with Cache Components it must be read inside <Suspense>.
import { Suspense } from "react";

export default function ConversationPage(props: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<p>Loading conversation…</p>}>
      <Conversation params={props.params} />
    </Suspense>
  );
}

async function Conversation({ params }: { params: PageProps<"/c/[id]">["params"] }) {
  const { id } = await params;
  // TODO: requireUser(), load conversation where userId = user.id (404 otherwise, FR-3), render MessageList.
  return <h1 className="sr-only">Conversation {id}</h1>;
}
