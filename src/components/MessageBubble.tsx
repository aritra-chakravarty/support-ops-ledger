import { ShieldAlert } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { ApprovalOutcomeView } from "@/components/ApprovalOutcomeView";
import { CitationDisplay } from "@/components/CitationDisplay";
import { ErrorNotice } from "@/components/ErrorNotice";
import { Logo } from "@/components/Logo";
import { ToolStatus } from "@/components/ToolStatus";
import { Button } from "@/components/ui/button";
import type {
  AgentMessage,
  ApprovalOutcome,
  PendingApproval,
  UserMessage,
} from "@/types/opsledger";

function Time({ value }: { value: number }) {
  return (
    <time dateTime={new Date(value).toISOString()} className="text-xs text-muted-foreground">
      {new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
    </time>
  );
}

export function CustomerBubble({
  message,
  onRetry,
  retryDisabled,
}: {
  message: UserMessage;
  onRetry: () => void;
  retryDisabled: boolean;
}) {
  return (
    <div className="ml-auto flex max-w-[88%] flex-col items-end gap-1.5 sm:max-w-[75%]">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium">Customer</span>
        <Time value={message.createdAt} />
      </div>
      <p className="whitespace-pre-wrap rounded-xl rounded-tr-sm bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground [overflow-wrap:anywhere]">
        {message.text}
      </p>
      {message.status === "failed" && (
        <ErrorNotice
          title="No reply received"
          message={message.error ?? "The message could not be processed."}
          onRetry={onRetry}
          retryDisabled={retryDisabled}
        />
      )}
    </div>
  );
}

export function AgentBubble({
  message,
  outcome,
  onReviewApproval,
}: {
  message: AgentMessage;
  outcome: ApprovalOutcome | undefined;
  onReviewApproval: (approval: PendingApproval) => void;
}) {
  const { approval } = message;
  return (
    <div className="flex max-w-full gap-2.5 sm:max-w-[88%]">
      <Logo className="mt-0.5 size-7 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-xs font-medium">OpsLedger agent</span>
          <Time value={message.createdAt} />
        </div>
        <div className="space-y-3 rounded-xl rounded-tl-sm border bg-card px-3.5 py-3 shadow-xs">
          <div className="agent-text">
            {/* Images are blocked: agent text can carry injected URLs that would leak data. */}
            <Markdown
              remarkPlugins={[remarkGfm]}
              disallowedElements={["img"]}
              components={{
                a: ({ href, children }) => (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {message.text}
            </Markdown>
          </div>

          {approval &&
            (outcome ? (
              <ApprovalOutcomeView outcome={outcome} />
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-warning-soft px-3 py-2.5 text-sm">
                <ShieldAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
                <p className="min-w-0 flex-1">
                  Approval required for order{" "}
                  <span className="font-mono font-medium">{approval.order_id}</span>
                </p>
                <Button size="sm" variant="outline" onClick={() => onReviewApproval(approval)}>
                  Review
                </Button>
              </div>
            ))}

          <CitationDisplay citations={message.citations} />
          <ToolStatus tools={message.tools} />
        </div>
      </div>
    </div>
  );
}
