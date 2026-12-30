import type { z } from "zod";

import {
  approvalResultSchema,
  chaosResponseSchema,
  chatResponseSchema,
  healthSchema,
  ordersSchema,
  refundsSchema,
  type ApprovalAction,
  type ChatRequest,
} from "@/types/opsledger";

export type ApiErrorKind = "config" | "network" | "timeout" | "http" | "invalid";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** True when the request may have reached the backend but its result is not known. */
  get outcomeUnknown(): boolean {
    return this.kind === "network" || this.kind === "timeout" || this.kind === "invalid";
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something unexpected went wrong.";
}

const TIMEOUT = { health: 10_000, read: 20_000, action: 45_000, chat: 90_000 };

function baseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!value) {
    throw new ApiError(
      "config",
      "No backend address is configured. Set VITE_API_BASE_URL to the FastAPI service URL and rebuild.",
    );
  }
  return value.replace(/\/+$/, "");
}

/** Reads FastAPI's `detail` (a string, or a list of validation errors) or a `message`. */
function backendDetail(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const { detail, message } = body as { detail?: unknown; message?: unknown };
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => (item as { msg?: unknown } | null)?.msg)
      .filter((msg): msg is string => typeof msg === "string");
    if (parts.length) return parts.join("; ");
  }
  return typeof message === "string" && message ? message : null;
}

function httpMessage(status: number, detail: string | null): string {
  const summary =
    status === 503
      ? "The backend is temporarily unavailable (HTTP 503)."
      : status >= 500
        ? `The backend hit an internal error (HTTP ${status}).`
        : `The backend rejected the request (HTTP ${status}).`;
  if (!detail) return summary;
  return `${summary} ${detail}${/[.!?]$/.test(detail) ? "" : "."}`;
}

interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  timeout: number;
}

async function request<S extends z.ZodType>(
  path: string,
  schema: S,
  { method = "GET", body, timeout }: RequestOptions,
): Promise<z.infer<S>> {
  const url = baseUrl() + path;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    text = await response.text();
  } catch {
    if (controller.signal.aborted) {
      throw new ApiError(
        "timeout",
        `The backend did not answer within ${Math.round(timeout / 1000)} seconds.`,
      );
    }
    throw new ApiError(
      "network",
      "Could not reach the backend. Check that it is running and allows requests from this site.",
    );
  } finally {
    clearTimeout(timer);
  }

  let json: unknown;
  let isJson = true;
  try {
    json = JSON.parse(text);
  } catch {
    isJson = false;
  }

  if (!response.ok) {
    throw new ApiError("http", httpMessage(response.status, backendDetail(json)), response.status);
  }

  const parsed = isJson ? schema.safeParse(json) : null;
  if (!parsed?.success) {
    const issue = parsed?.error.issues[0];
    const where = issue ? ` (${issue.path.join(".") || "response"}: ${issue.message})` : "";
    throw new ApiError("invalid", `The backend sent an unexpected response${where}.`);
  }
  return parsed.data;
}

export const api = {
  health: () => request("/health", healthSchema, { timeout: TIMEOUT.health }),

  chat: (body: ChatRequest) =>
    request("/api/chat", chatResponseSchema, { method: "POST", body, timeout: TIMEOUT.chat }),

  orders: () => request("/api/orders", ordersSchema, { timeout: TIMEOUT.read }),

  refunds: () => request("/api/refunds", refundsSchema, { timeout: TIMEOUT.read }),

  decideApproval: (approvalId: string, action: ApprovalAction) =>
    request(`/api/approvals/${encodeURIComponent(approvalId)}/${action}`, approvalResultSchema, {
      method: "POST",
      timeout: TIMEOUT.action,
    }),

  toggleChaos: (enabled: boolean) =>
    request("/api/chaos/toggle", chaosResponseSchema, {
      method: "POST",
      body: { enabled },
      timeout: TIMEOUT.action,
    }),
};
