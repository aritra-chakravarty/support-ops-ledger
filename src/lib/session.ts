import type { Conversation, Message } from "@/types/opsledger";

const SESSION_KEY = "opsledger.session_id";
const HISTORY_KEY = "opsledger.conversation";

/** crypto.randomUUID only exists on HTTPS and localhost, so fall back to getRandomValues. */
export function createId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn("OpsLedger could not save the conversation in this browser.", error);
  }
}

export function startConversation(): Conversation {
  const conversation: Conversation = { sessionId: createId(), messages: [], outcomes: {} };
  saveConversation(conversation);
  return conversation;
}

export function saveConversation(conversation: Conversation): void {
  write(SESSION_KEY, conversation.sessionId);
  write(HISTORY_KEY, JSON.stringify(conversation));
}

/** Restores the stored session, or starts one on the first visit. */
export function loadConversation(): Conversation {
  const sessionId = read(SESSION_KEY);
  if (!sessionId) return startConversation();

  try {
    const stored = JSON.parse(read(HISTORY_KEY) ?? "null") as Conversation | null;
    if (stored?.sessionId === sessionId && Array.isArray(stored.messages)) {
      return {
        sessionId,
        outcomes: stored.outcomes ?? {},
        messages: stored.messages.map((message): Message =>
          message.role === "user" && message.status === "sending"
            ? {
                ...message,
                status: "failed",
                error:
                  "The page was reloaded before a reply arrived. The backend may already have processed this message.",
              }
            : message,
        ),
      };
    }
  } catch {
    // Unreadable history: keep the session ID so the backend still has the context.
  }
  return { sessionId, messages: [], outcomes: {} };
}
