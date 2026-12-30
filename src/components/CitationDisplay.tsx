import { FileText } from "lucide-react";

import type { Citation } from "@/types/opsledger";

export function CitationDisplay({ citations }: { citations: Citation[] }) {
  if (citations.length === 0) return null;
  return (
    <section aria-label="Policy citations" className="border-t pt-3">
      <h3 className="text-xs font-semibold text-muted-foreground">Policy citations</h3>
      <ul className="mt-2 grid gap-2">
        {citations.map((citation, index) => (
          <li key={index} className="rounded-md bg-accent px-3 py-2 text-xs">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <FileText className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="break-all font-mono font-medium text-accent-foreground">
                {citation.document}
              </span>
              {citation.section && (
                <span className="text-muted-foreground">{citation.section}</span>
              )}
            </p>
            {citation.excerpt && (
              <blockquote className="mt-1.5 whitespace-pre-line text-foreground/80">
                “{citation.excerpt}”
              </blockquote>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
