/**
 * Integration contract with the FastAPI backend.
 * Every response is validated against these schemas at runtime (see lib/api.ts), so a
 * mismatch surfaces as an "invalid response" error instead of silently wrong data.
 */
import { z } from "zod";

const optionalText = z.string().nullish();

// GET /health
export const healthSchema = z.object({
  /** Shown as reported, e.g. "ok" or "degraded". */
  status: optionalText,
  /** Lets the UI show the real Chaos Mode state after a page load. */
  chaos_enabled: z.boolean().nullish(),
});
export type Health = z.infer<typeof healthSchema>;

// POST /api/chat
export interface ChatRequest {
  session_id: string;
  message: string;
}

export const citationSchema = z.object({
  document: z.string(),
  section: optionalText,
  excerpt: optionalText,
});
export type Citation = z.infer<typeof citationSchema>;

export const toolUseSchema = z.object({
  name: z.string(),
  /** "success" | "failed" | "pending" | "skipped" */
  status: z.string(),
});
export type ToolUse = z.infer<typeof toolUseSchema>;

export const pendingApprovalSchema = z.object({
  approval_id: z.string().min(1),
  order_id: z.string(),
  customer: optionalText,
  refund_amount: z.number(),
  description: optionalText,
  /** Optional ISO 4217 code, e.g. "INR". Without it amounts show no currency. */
  currency: optionalText,
});
export type PendingApproval = z.infer<typeof pendingApprovalSchema>;

export const chatResponseSchema = z.object({
  session_id: z.string(),
  response: z.string(),
  citations: z.array(citationSchema),
  tools_used: z.array(toolUseSchema),
  pending_approval: pendingApprovalSchema.nullable(),
});
export type ChatResponse = z.infer<typeof chatResponseSchema>;

// GET /api/orders
export const orderSchema = z.object({
  order_id: z.string(),
  customer: z.string(),
  order_amount: z.number(),
  order_status: z.string(),
  shipment_status: z.string().nullable(),
  currency: optionalText,
});
export const ordersSchema = z.array(orderSchema);
export type Order = z.infer<typeof orderSchema>;

// GET /api/refunds
export const refundSchema = z.object({
  order_id: z.string(),
  refund_amount: z.number(),
  refund_status: z.string(),
  currency: optionalText,
});
export const refundsSchema = z.array(refundSchema);
export type Refund = z.infer<typeof refundSchema>;

// POST /api/approvals/{approval_id}/confirm and /cancel
export type ApprovalAction = "confirm" | "cancel";
export const approvalResultSchema = z.object({
  /** e.g. "success", "cancelled", "failed", "pending" */
  status: z.string(),
  message: optionalText,
});
export type ApprovalResult = z.infer<typeof approvalResultSchema>;
export interface ApprovalOutcome extends ApprovalResult {
  action: ApprovalAction;
}

// POST /api/chaos/toggle
export const chaosResponseSchema = z.object({
  enabled: z.boolean(),
  message: optionalText,
});
export type ChaosResponse = z.infer<typeof chaosResponseSchema>;

// Conversation state kept in the browser
export interface UserMessage {
  id: string;
  role: "user";
  text: string;
  createdAt: number;
  status: "sending" | "sent" | "failed";
  error?: string;
}
export interface AgentMessage {
  id: string;
  role: "agent";
  text: string;
  createdAt: number;
  citations: Citation[];
  tools: ToolUse[];
  approval: PendingApproval | null;
}
export type Message = UserMessage | AgentMessage;

export interface Conversation {
  sessionId: string;
  messages: Message[];
  /** Backend answers to approval decisions, by approval ID. */
  outcomes: Record<string, ApprovalOutcome>;
}
