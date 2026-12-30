import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { LoaderCircle, MessagesSquare, Plus, Send } from "lucide-react";

import { AgentBubble, CustomerBubble } from "@/components/MessageBubble";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ConversationState } from "@/hooks/use-conversation";

export function ChatPanel({ chat, busy }: { chat: ConversationState; busy: boolean }) {
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const { messages, sending, ready } = chat;

  // Scrolls the conversation only, never the page.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length, sending]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!draft.trim() || busy || !ready) return;
    void chat.send(draft);
    setDraft("");
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <section
      aria-labelledby="chat-title"
      className="flex h-[min(44rem,calc(100dvh-6rem))] min-h-[28rem] flex-col overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 id="chat-title" className="font-semibold">
            Customer chat
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            Session <span className="font-mono">{chat.sessionId ?? "loading"}</span>
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => {
            chat.startNew();
            input.current?.focus();
          }}
          disabled={!ready || busy || chat.deciding !== null}
        >
          <Plus aria-hidden="true" />
          New conversation
        </Button>
      </div>

      <div
        ref={scroller}
        role="log"
        aria-label="Conversation"
        tabIndex={0}
        className="flex-1 space-y-5 overflow-y-auto overscroll-contain bg-background px-4 py-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {ready && messages.length === 0 && (
          <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center text-center">
            <MessagesSquare className="size-6 text-primary" aria-hidden="true" />
            <p className="mt-3 font-medium">How can we help with your order?</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Ask about an order, delivery, return or refund. Include your order ID if you have it.
            </p>
          </div>
        )}
        {messages.map((message) =>
          message.role === "user" ? (
            <CustomerBubble
              key={message.id}
              message={message}
              onRetry={() => void chat.send(message.text, message.id)}
              retryDisabled={busy}
            />
          ) : (
            <AgentBubble
              key={message.id}
              message={message}
              outcome={message.approval ? chat.outcomes[message.approval.approval_id] : undefined}
              onReviewApproval={chat.openApproval}
            />
          ),
        )}
        {sending && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />
            The agent is working on this…
          </p>
        )}
      </div>

      <form onSubmit={submit} className="border-t p-3">
        <label htmlFor="message" className="sr-only">
          Message
        </label>
        <div className="flex items-end gap-2">
          <Textarea
            ref={input}
            id="message"
            value={draft}
            rows={2}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type a customer message"
            aria-describedby="message-hint"
            className="field-sizing-content max-h-40 min-h-16 resize-none text-base md:text-sm"
          />
          <Button type="submit" disabled={!ready || busy || !draft.trim()} className="h-10">
            <Send aria-hidden="true" />
            Send
          </Button>
        </div>
        <p id="message-hint" className="mt-1.5 text-xs text-muted-foreground">
          Enter to send, Shift + Enter for a new line
        </p>
      </form>
    </section>
  );
}
