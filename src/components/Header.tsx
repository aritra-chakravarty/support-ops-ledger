import { Activity, LoaderCircle, Wifi, WifiOff } from "lucide-react";

import { ChaosToggle } from "@/components/ChaosToggle";
import { Logo } from "@/components/Logo";
import { StatusBadge } from "@/components/StatusBadge";
import type { Backend, Connection } from "@/hooks/use-backend";
import { humanize, type Tone } from "@/lib/ledger";

function ConnectionBadge({ connection }: { connection: Connection }) {
  if (connection === "checking") {
    return (
      <StatusBadge tone="neutral">
        <LoaderCircle className="animate-spin" aria-hidden="true" />
        Checking backend
      </StatusBadge>
    );
  }
  return connection === "connected" ? (
    <StatusBadge tone="success">
      <Wifi aria-hidden="true" />
      Backend connected
    </StatusBadge>
  ) : (
    <StatusBadge tone="danger">
      <WifiOff aria-hidden="true" />
      Backend disconnected
    </StatusBadge>
  );
}

function systemStatus(backend: Backend): { tone: Tone; text: string } {
  if (backend.connection === "checking") return { tone: "neutral", text: "Checking" };
  if (backend.connection === "disconnected") return { tone: "danger", text: "Unavailable" };
  if (backend.chaosEnabled) return { tone: "warning", text: "Chaos Mode active" };
  const reported = backend.health.data?.status;
  if (!reported) return { tone: "success", text: "Operational" };
  return /^(ok|healthy|up|running|operational|connected|alive)$/i.test(reported)
    ? { tone: "success", text: "Operational" }
    : { tone: "warning", text: humanize(reported) };
}

export function Header({ backend }: { backend: Backend }) {
  const status = systemStatus(backend);
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="size-9 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg font-semibold leading-tight tracking-tight">OpsLedger</h1>
            <p className="text-sm text-muted-foreground">AI Customer Support Agent</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
          <ConnectionBadge connection={backend.connection} />
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            System
            <StatusBadge tone={status.tone}>
              <Activity aria-hidden="true" />
              {status.text}
            </StatusBadge>
          </span>
          <ChaosToggle
            enabled={backend.chaosEnabled}
            busy={backend.chaosBusy}
            onToggle={(enabled) => void backend.toggleChaos(enabled)}
          />
        </div>
      </div>
    </header>
  );
}
