import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/lib/api";

const respond = (body: unknown, status = 200) =>
  vi.fn(
    async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }),
  );

beforeEach(() => vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("API client", () => {
  it("sends the session ID and message to POST /api/chat", async () => {
    const fetchMock = respond({
      session_id: "s1",
      response: "Hi",
      citations: [],
      tools_used: [],
      pending_approval: null,
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.chat({ session_id: "s1", message: "Hello" });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.test/api/chat");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ session_id: "s1", message: "Hello" });
  });

  it.each([500, 503])("rejects HTTP %i with the backend's reason", async (status) => {
    vi.stubGlobal("fetch", respond({ detail: "Ledger locked" }, status));
    await expect(api.decideApproval("a1", "confirm")).rejects.toMatchObject({
      kind: "http",
      status,
      message: expect.stringContaining("Ledger locked"),
    });
  });

  it("rejects a response that breaks the contract", async () => {
    vi.stubGlobal("fetch", respond({ ok: true }));
    await expect(api.decideApproval("a1", "confirm")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("times out when the backend never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    );
    const assertion = expect(api.health()).rejects.toMatchObject({ kind: "timeout" });
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
  });

  it("reports a missing backend address without sending anything", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "");
    const fetchMock = respond({});
    vi.stubGlobal("fetch", fetchMock);
    await expect(api.orders()).rejects.toMatchObject({ kind: "config" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
