import { Check, CircleDashed, Clock, SkipForward, X } from "lucide-react";

import { StatusBadge } from "@/components/StatusBadge";
import { humanize, toolLabel, type Tone } from "@/lib/ledger";
import type { ToolUse } from "@/types/opsledger";

function presentation(status: string): { tone: Tone; Icon: typeof Check } {
  const value = status.toLowerCase();
  if (value === "success") return { tone: "success", Icon: Check };
  if (value === "failed") return { tone: "danger", Icon: X };
  if (value.startsWith("pending")) return { tone: "warning", Icon: Clock };
  if (value === "skipped") return { tone: "neutral", Icon: SkipForward };
  return { tone: "neutral", Icon: CircleDashed };
}

/** Lists only the tools the backend reported for this message. */
export function ToolStatus({ tools }: { tools: ToolUse[] }) {
  return (
    <section aria-label="Tools Used" className="border-t pt-3">
      <h3 className="text-xs font-semibold text-muted-foreground">Tools Used</h3>
      {tools.length === 0 ? (
        <p className="mt-1.5 text-xs text-muted-foreground">
          The backend reported no tools for this reply.
        </p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {tools.map((tool, index) => {
            const { tone, Icon } = presentation(tool.status);
            return (
              <li key={index} className="flex items-center gap-2 text-xs">
                <span className="font-medium">{toolLabel(tool.name)}</span>
                <StatusBadge tone={tone}>
                  <Icon aria-hidden="true" />
                  {humanize(tool.status)}
                </StatusBadge>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
