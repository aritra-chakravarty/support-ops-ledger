# POL-004 — Order and Shipment Cancellations
Effective: 2026-02-01
Status: Operational

## Section 1: Before Dispatch
An order may be considered for cancellation before physical dispatch. The current order and shipment status must be checked before any cancellation action.

## Section 2: After Dispatch
A dispatched shipment must not be represented as cancelled merely because a cancellation request was received. The shipment must be handled through the carrier or return process.

## Section 3: Uncertain Cancellation Result
A timeout is not proof that cancellation succeeded or failed. Verify the outcome before another action is attempted. If the outcome cannot be verified, leave the case in an explicit escalation state and do not claim success.
