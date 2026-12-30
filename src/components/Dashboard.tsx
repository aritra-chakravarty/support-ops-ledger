import { useState } from "react";
import { CircleCheck, X } from "lucide-react";

import { ApprovalModal } from "@/components/ApprovalModal";
import { ChatPanel } from "@/components/ChatPanel";
import { ErrorNotice } from "@/components/ErrorNotice";
import { Header } from "@/components/Header";
import { OrdersTable } from "@/components/OrdersTable";
import { PresetScenarios } from "@/components/PresetScenarios";
import { Button } from "@/components/ui/button";
import { useBackend } from "@/hooks/use-backend";
import { useConversation } from "@/hooks/use-conversation";
import { errorMessage } from "@/lib/api";
import type { Scenario } from "@/lib/scenarios";

export function Dashboard() {
  const backend = useBackend();
  const chat = useConversation(backend.refresh);
  const [runningId, setRunningId] = useState<Scenario["id"] | null>(null);
  const busy = chat.sending || runningId !== null;
  const { notice } = backend;

  const runScenario = async (scenario: Scenario) => {
    if (busy) return;
    setRunningId(scenario.id);
    try {
      // Without confirmed chaos the scenario would prove nothing, so it stops here.
      if (scenario.enableChaos && !(await backend.toggleChaos(true))) return;
      await chat.send(scenario.message);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="min-h-screen">
      <Header backend={backend} />
      <main className="mx-auto grid max-w-[1440px] gap-4 px-4 py-4 sm:px-6 sm:py-5">
        {backend.health.isError && (
          <ErrorNotice
            title="Backend disconnected"
            message={errorMessage(backend.health.error)}
            onRetry={() => void backend.refresh()}
            retryDisabled={backend.health.isFetching}
          />
        )}
        {notice && (
          <div className="flex items-start gap-2">
            {notice.tone === "danger" ? (
              <ErrorNotice message={notice.text} className="flex-1" />
            ) : (
              <p
                role="status"
                className="flex flex-1 items-center gap-2.5 rounded-lg bg-success-soft px-3 py-2.5 text-sm"
              >
                <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                {notice.text}
              </p>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label="Dismiss notice"
              onClick={backend.dismissNotice}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        )}

        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ChatPanel chat={chat} busy={busy} />
          <PresetScenarios
            disabled={!chat.ready || busy || backend.chaosBusy}
            runningId={runningId}
            onRun={(scenario) => void runScenario(scenario)}
          />
        </div>

        <OrdersTable backend={backend} />
      </main>

      {chat.activeApproval && (
        <ApprovalModal
          approval={chat.activeApproval}
          outcome={chat.outcomes[chat.activeApproval.approval_id]}
          deciding={chat.deciding}
          error={chat.approvalError}
          onDecide={(action) => void chat.decide(action)}
          onClose={chat.closeApproval}
        />
      )}
    </div>
  );
}
