import { FileWarning, LoaderCircle, ShieldAlert, Zap } from "lucide-react";

import { SCENARIOS, type Scenario } from "@/lib/scenarios";

const ICONS: Record<Scenario["id"], typeof Zap> = {
  "conflicting-policy": FileWarning,
  "chaos-failure": Zap,
  "prompt-injection": ShieldAlert,
};

export function PresetScenarios({
  disabled,
  runningId,
  onRun,
}: {
  disabled: boolean;
  runningId: Scenario["id"] | null;
  onRun: (scenario: Scenario) => void;
}) {
  return (
    <section
      aria-labelledby="presets-title"
      className="rounded-xl border bg-card p-4 shadow-xs lg:self-start"
    >
      <h2 id="presets-title" className="font-semibold">
        Preset scenarios
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Each one sends a real message to the agent in this conversation.
      </p>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1">
        {SCENARIOS.map((scenario) => {
          const running = runningId === scenario.id;
          const Icon = running ? LoaderCircle : ICONS[scenario.id];
          return (
            <button
              key={scenario.id}
              type="button"
              disabled={disabled}
              onClick={() => onRun(scenario)}
              className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Icon
                className={`mt-0.5 size-4 shrink-0 text-primary ${running ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{scenario.title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                  {scenario.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
