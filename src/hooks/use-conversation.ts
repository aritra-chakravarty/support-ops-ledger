import { useCallback, useEffect, useRef, useState } from "react";

import { api, ApiError, errorMessage } from "@/lib/api";
import { createId, loadConversation, saveConversation, startConversation } from "@/lib/session";
import type {
  ApprovalAction,
  ApprovalOutcome,
  Conversation,
  PendingApproval,
  UserMessage,
} from "@/types/opsledger";

/** The chat session: history, sending, and approval decisions. */
export function useConversation(onOperationSettled: () => Promise<void>) {
  // Null until the browser's stored session has been read.
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [sending, setSending] = useState(false);
  const [activeApproval, setActiveApproval] = useState<PendingApproval | null>(null);
  const [deciding, setDeciding] = useState<ApprovalAction | null>(null);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  // State updates are async, so refs are what stops a fast double click.
  const sendLock = useRef(false);
  const decisionLock = useRef(false);

  useEffect(() => setConversation(loadConversation()), []);
  useEffect(() => {
    if (conversation) saveConversation(conversation);
  }, [conversation]);

  const sessionId = conversation?.sessionId;

  const send = useCallback(
    async (text: string, retryId?: string) => {
      const message = text.trim();
      if (!message || !sessionId || sendLock.current) return;
      sendLock.current = true;
      setSending(true);

      const outgoing: UserMessage = {
        id: createId(),
        role: "user",
        text: message,
        createdAt: Date.now(),
        status: "sending",
      };
      const settle = (change: Partial<UserMessage>) => (current: Conversation) => ({
        ...current,
        messages: current.messages.map((item) =>
          item.id === outgoing.id && item.role === "user" ? { ...item, ...change } : item,
        ),
      });
      // A retry replaces the failed message at the end, where its reply will appear.
      setConversation(
        (current) =>
          current && {
            ...current,
            messages: [...current.messages.filter((item) => item.id !== retryId), outgoing],
          },
      );

      try {
        const reply = await api.chat({ session_id: sessionId, message });
        setConversation((current) => {
          if (!current) return current;
          const updated = settle({ status: "sent" })(current);
          return {
            ...updated,
            messages: [
              ...updated.messages,
              {
                id: createId(),
                role: "agent",
                text: reply.response,
                createdAt: Date.now(),
                citations: reply.citations,
                tools: reply.tools_used,
                approval: reply.pending_approval,
              },
            ],
          };
        });
        if (reply.pending_approval) {
          setApprovalError(null);
          setActiveApproval(reply.pending_approval);
        }
      } catch (error) {
        const unknown =
          error instanceof ApiError && error.outcomeUnknown
            ? " The message may still have been processed, so check the table before retrying."
            : "";
        const failure = errorMessage(error) + unknown;
        setConversation(
          (current) => current && settle({ status: "failed", error: failure })(current),
        );
      } finally {
        sendLock.current = false;
        setSending(false);
        void onOperationSettled();
      }
    },
    [sessionId, onOperationSettled],
  );

  const decide = useCallback(
    async (action: ApprovalAction) => {
      if (!activeApproval || decisionLock.current) return;
      decisionLock.current = true;
      setDeciding(action);
      setApprovalError(null);
      try {
        const result = await api.decideApproval(activeApproval.approval_id, action);
        const outcome: ApprovalOutcome = { ...result, action };
        setConversation(
          (current) =>
            current && {
              ...current,
              outcomes: { ...current.outcomes, [activeApproval.approval_id]: outcome },
            },
        );
      } catch (error) {
        const unknown =
          error instanceof ApiError && error.outcomeUnknown
            ? " The result is unknown. Check the refund status in the table before trying again."
            : " The backend did not confirm this action.";
        setApprovalError(errorMessage(error) + unknown);
      } finally {
        decisionLock.current = false;
        setDeciding(null);
        void onOperationSettled();
      }
    },
    [activeApproval, onOperationSettled],
  );

  return {
    ready: conversation !== null,
    sessionId,
    messages: conversation?.messages ?? [],
    outcomes: conversation?.outcomes ?? {},
    sending,
    send,
    startNew: () => {
      if (sendLock.current || decisionLock.current) return;
      setActiveApproval(null);
      setConversation(startConversation());
    },
    activeApproval,
    deciding,
    approvalError,
    decide,
    openApproval: (approval: PendingApproval) => {
      setApprovalError(null);
      setActiveApproval(approval);
    },
    closeApproval: () => {
      if (!decisionLock.current) setActiveApproval(null);
    },
  };
}

export type ConversationState = ReturnType<typeof useConversation>;
