import { LoaderCircle, Zap } from "lucide-react";

import { Switch } from "@/components/ui/switch";

export function ChaosToggle({
  enabled,
  busy,
  onToggle,
}: {
  enabled: boolean | null;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
}) {
  const state = busy ? "Updating" : enabled === null ? "Unknown" : enabled ? "On" : "Off";
  return (
    <div className="flex h-9 items-center gap-2.5 rounded-lg border bg-card px-3 text-sm">
      {busy ? (
        <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
      ) : (
        <Zap
          className={enabled ? "size-4 text-warning" : "size-4 text-muted-foreground"}
          aria-hidden="true"
        />
      )}
      <label htmlFor="chaos-mode" className="font-medium">
        Chaos Mode
      </label>
      <span className="min-w-14 text-xs text-muted-foreground" aria-live="polite">
        {state}
      </span>
      <Switch
        id="chaos-mode"
        checked={enabled === true}
        disabled={busy}
        onCheckedChange={onToggle}
      />
    </div>
  );
}
