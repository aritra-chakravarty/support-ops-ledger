import { CircleAlert, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ErrorNotice({
  title,
  message,
  onRetry,
  retryDisabled = false,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryDisabled?: boolean;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-danger-soft px-3 py-2.5 text-left text-sm",
        className,
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        <p className="break-words text-foreground/80">{message}</p>
      </div>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={onRetry}
          disabled={retryDisabled}
        >
          <RotateCw aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}
