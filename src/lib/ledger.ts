import type { ApprovalOutcome, Order, Refund } from "@/types/opsledger";

export type Tone = "success" | "warning" | "danger" | "neutral";

export interface LedgerRow {
  orderId: string;
  order: Order | null;
  refunds: Refund[];
}

/** One row per order. Refunds are listed as received, never summed or adjusted. */
export function joinLedger(orders: Order[], refunds: Refund[]): LedgerRow[] {
  const byOrder = new Map<string, Refund[]>();
  for (const refund of refunds) {
    byOrder.set(refund.order_id, [...(byOrder.get(refund.order_id) ?? []), refund]);
  }
  const rows: LedgerRow[] = orders.map((order) => {
    const matched = byOrder.get(order.order_id) ?? [];
    byOrder.delete(order.order_id);
    return { orderId: order.order_id, order, refunds: matched };
  });
  // A refund whose order is missing is still shown instead of being hidden.
  for (const [orderId, orphaned] of byOrder) rows.push({ orderId, order: null, refunds: orphaned });
  return rows;
}

const SUCCESS = [
  "success",
  "succeeded",
  "completed",
  "confirmed",
  "approved",
  "executed",
  "refunded",
];
const CANCELLED = ["cancelled", "canceled", "rejected", "declined"];

/** How a decision is presented. Only a status the backend sent can read as success. */
export function outcomeSummary(outcome: ApprovalOutcome): { tone: Tone; title: string } {
  const status = outcome.status.trim().toLowerCase();
  if (status.startsWith("pending") || status === "processing") {
    return { tone: "warning", title: "Still processing" };
  }
  if (CANCELLED.includes(status)) return { tone: "neutral", title: "Request cancelled" };
  if (SUCCESS.includes(status)) {
    return outcome.action === "confirm"
      ? { tone: "success", title: "Approval confirmed" }
      : { tone: "neutral", title: "Request cancelled" };
  }
  if (/fail|error|denied/.test(status)) return { tone: "danger", title: "Action failed" };
  return { tone: "neutral", title: "Backend response" };
}

export function statusTone(status: string): Tone {
  const value = status.toLowerCase();
  if (/fail|error|lost|missing|reject|denied|exception/.test(value)) return "danger";
  if (/pending|process|await|delay|transit|hold|progress/.test(value)) return "warning";
  if (/^(success|succeeded|completed|delivered|refunded|approved|paid|executed)$/.test(value)) {
    return "success";
  }
  return "neutral";
}

const LABELS: Record<string, string> = {
  lookup_order: "Order Lookup",
  order_lookup: "Order Lookup",
  check_eligibility: "Eligibility Engine",
  check_refund_eligibility: "Eligibility Engine",
  execute_refund: "Refund Executor",
  search_policy: "Policy Search",
  search_policies: "Policy Search",
};

/** "in_transit" becomes "In transit". */
export function humanize(value: string): string {
  const text = value.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function toolLabel(name: string): string {
  return LABELS[name] ?? humanize(name).replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function formatAmount(amount: number, currency?: string | null): string {
  if (currency) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amount);
    } catch {
      // Not a valid currency code: show the plain number.
    }
  }
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
