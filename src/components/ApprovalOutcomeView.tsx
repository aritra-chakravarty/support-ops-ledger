import { Ban, CircleCheck, CircleX, Clock, Info } from "lucide-react";

import { humanize, outcomeSummary, type Tone } from "@/lib/ledger";
import { cn } from "@/lib/utils";
import type { ApprovalOutcome } from "@/types/opsledger";

const STYLES: Record<Tone, string> = {
  success: "bg-success-soft [&>svg]:text-success",
  warning: "bg-warning-soft [&>svg]:text-warning",
  danger: "bg-danger-soft [&>svg]:text-destructive",
  neutral: "bg-muted [&>svg]:text-muted-foreground",
};

/** Shows the backend's own answer to a confirm or cancel request. */
export function ApprovalOutcomeView({ outcome }: { outcome: ApprovalOutcome }) {
  const { tone, title } = outcomeSummary(outcome);
  const Icon =
    tone === "success"
      ? CircleCheck
      : tone === "danger"
        ? CircleX
        : tone === "warning"
          ? Clock
          : title === "Request cancelled"
            ? Ban
            : Info;
  return (
    <div role="status" className={cn("flex gap-2.5 rounded-lg px-3 py-2.5 text-sm", STYLES[tone])}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        <p className="break-words text-foreground/80">
          {outcome.message || `Backend status: ${humanize(outcome.status)}`}
        </p>
      </div>
    </div>
  );
}
