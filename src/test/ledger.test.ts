import { describe, expect, it } from "vitest";

import { joinLedger, outcomeSummary } from "@/lib/ledger";

const order = {
  order_id: "A",
  customer: "Test",
  order_amount: 10,
  order_status: "paid",
  shipment_status: null,
};

describe("ledger", () => {
  it("joins refunds by order ID without summing them, and keeps unmatched refunds", () => {
    const refund = (order_id: string, refund_amount: number) => ({
      order_id,
      refund_amount,
      refund_status: "pending",
    });
    const rows = joinLedger([order], [refund("A", 4), refund("A", 3), refund("B", 9)]);
    expect(rows.map((row) => [row.orderId, row.refunds.map((r) => r.refund_amount)])).toEqual([
      ["A", [4, 3]],
      ["B", [9]],
    ]);
  });

  it("only reads as success when the backend status says so", () => {
    const tone = (status: string) => outcomeSummary({ action: "confirm", status }).tone;
    expect(tone("success")).toBe("success");
    expect(tone("failed")).toBe("danger");
    expect(tone("pending")).toBe("warning");
    expect(tone("something_else")).not.toBe("success");
  });
});
