import { createFileRoute } from "@tanstack/react-router";

import { Dashboard } from "@/components/Dashboard";

const title = "OpsLedger | AI Customer Support Agent";
const description =
  "Support console for order questions, policy answers and refunds that need human approval.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});
