import { LoaderCircle } from "lucide-react";

import { ApprovalOutcomeView } from "@/components/ApprovalOutcomeView";
import { ErrorNotice } from "@/components/ErrorNotice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatAmount } from "@/lib/ledger";
import type { ApprovalAction, ApprovalOutcome, PendingApproval } from "@/types/opsledger";

interface ApprovalModalProps {
  approval: PendingApproval;
  outcome: ApprovalOutcome | undefined;
  deciding: ApprovalAction | null;
  error: string | null;
  onDecide: (action: ApprovalAction) => void;
  onClose: () => void;
}

export function ApprovalModal({
  approval,
  outcome,
  deciding,
  error,
  onDecide,
  onClose,
}: ApprovalModalProps) {
  const busy = deciding !== null;
  const details: [string, string, boolean][] = [
    ["Approval ID", approval.approval_id, true],
    ["Order ID", approval.order_id, true],
    ...(approval.customer
      ? [["Customer", approval.customer, false] as [string, string, boolean]]
      : []),
    ["Refund amount", formatAmount(approval.refund_amount, approval.currency), false],
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-xl bg-card"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle>Approve this refund?</DialogTitle>
          <DialogDescription>
            {approval.description || "The agent needs your approval before it can continue."}
          </DialogDescription>
        </DialogHeader>

        <dl className="divide-y rounded-lg border text-sm">
          {details.map(([label, value, mono]) => (
            <div key={label} className="flex justify-between gap-4 px-3 py-2.5">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd
                className={`min-w-0 break-all text-right font-medium ${mono ? "font-mono" : "tabular-nums"}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>

        {outcome ? (
          <ApprovalOutcomeView outcome={outcome} />
        ) : error ? (
          <ErrorNotice message={error} />
        ) : (
          <p className="text-xs text-muted-foreground">
            Closing this window without choosing leaves the request pending.
          </p>
        )}

        <DialogFooter className="gap-2 sm:space-x-0">
          {outcome ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="outline" disabled={busy} onClick={() => onDecide("cancel")}>
                {deciding === "cancel" && (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                )}
                {deciding === "cancel" ? "Cancelling…" : "Cancel"}
              </Button>
              <Button disabled={busy} onClick={() => onDecide("confirm")}>
                {deciding === "confirm" && (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                )}
                {deciding === "confirm" ? "Confirming…" : "Confirm"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
