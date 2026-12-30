import { RotateCw } from "lucide-react";

import { ErrorNotice } from "@/components/ErrorNotice";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Backend } from "@/hooks/use-backend";
import { errorMessage } from "@/lib/api";
import { formatAmount, humanize, joinLedger, statusTone } from "@/lib/ledger";

const COLUMNS = [
  "Order ID",
  "Customer",
  "Order Amount",
  "Order Status",
  "Shipment Status",
  "Refund Amount",
  "Refund Status",
] as const;

function Status({ value }: { value: string | null | undefined }) {
  return value ? <StatusBadge tone={statusTone(value)}>{humanize(value)}</StatusBadge> : <Empty />;
}

function Empty() {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">—</span>
      <span className="sr-only">None</span>
    </span>
  );
}

export function OrdersTable({ backend }: { backend: Backend }) {
  const { orders, refunds } = backend;
  const refreshing = orders.isFetching || refunds.isFetching;
  const loading = orders.isPending;
  const rows = orders.data ? joinLedger(orders.data, refunds.data ?? []) : [];
  const refresh = () => void backend.refresh();
  const stale = " Showing the last data received, which may be out of date.";

  return (
    <section
      aria-labelledby="ledger-title"
      className="overflow-hidden rounded-xl border bg-card shadow-xs"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 id="ledger-title" className="font-semibold">
          Orders and refunds
        </h2>
        <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
          <RotateCw className={refreshing ? "animate-spin" : ""} aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {(orders.isError || refunds.isError) && (
        <div className="grid gap-2 px-4 pb-3">
          {orders.isError && (
            <ErrorNotice
              title="Orders could not be loaded"
              message={errorMessage(orders.error) + (orders.data ? stale : "")}
              onRetry={refresh}
              retryDisabled={refreshing}
            />
          )}
          {refunds.isError && (
            <ErrorNotice
              title="Refunds could not be loaded"
              message={errorMessage(refunds.error) + (refunds.data ? stale : "")}
              onRetry={refresh}
              retryDisabled={refreshing}
            />
          )}
        </div>
      )}

      <Table className="min-w-[56rem]" aria-busy={refreshing}>
        <TableHeader>
          <TableRow className="border-t bg-muted hover:bg-muted">
            {COLUMNS.map((column) => (
              <TableHead
                key={column}
                className={`px-4 text-xs font-semibold ${column.endsWith("Amount") ? "text-right" : ""}`}
              >
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading &&
            [0, 1, 2].map((row) => (
              <TableRow key={row}>
                {COLUMNS.map((column) => (
                  <TableCell key={column} className="px-4 py-3">
                    <Skeleton className="h-4 w-20" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          {!loading && rows.length === 0 && (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={COLUMNS.length} className="px-4 py-10 text-muted-foreground">
                {orders.isError
                  ? "No order data to show until the backend responds."
                  : "The backend returned no orders."}
              </TableCell>
            </TableRow>
          )}
          {rows.map(({ orderId, order, refunds: matched }) => (
            <TableRow key={orderId}>
              <TableCell className="px-4 py-3 font-mono font-medium">{orderId}</TableCell>
              <TableCell className="px-4 py-3">{order?.customer || <Empty />}</TableCell>
              <TableCell className="px-4 py-3 text-right tabular-nums">
                {order ? formatAmount(order.order_amount, order.currency) : <Empty />}
              </TableCell>
              <TableCell className="px-4 py-3">
                <Status value={order?.order_status} />
              </TableCell>
              <TableCell className="px-4 py-3">
                <Status value={order?.shipment_status} />
              </TableCell>
              {refunds.data ? (
                <>
                  <TableCell className="px-4 py-3 text-right tabular-nums">
                    {matched.length === 0 && <Empty />}
                    {matched.map((refund, index) => (
                      <div key={index} className="h-6 leading-6">
                        {formatAmount(refund.refund_amount, refund.currency ?? order?.currency)}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    {matched.length === 0 && <Empty />}
                    {matched.map((refund, index) => (
                      <div key={index} className="flex h-6 items-center">
                        <Status value={refund.refund_status} />
                      </div>
                    ))}
                  </TableCell>
                </>
              ) : (
                <TableCell colSpan={2} className="px-4 py-3 text-center text-muted-foreground">
                  {refunds.isError ? "Refund data unavailable" : "Loading refunds"}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
