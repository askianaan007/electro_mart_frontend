# Liquid Cash — Financial Integrity Audit

**Scope:** `/admin/liquid-cash` (frontend) and every backend module in `electro_mart_backend/src` that can move or represent real bank/cash money.
**Method:** Read-only static code review. No code was changed.

## Executive summary

The Liquid Cash system is **well-engineered and internally consistent**. It is built around a single SQL source of truth (`CASH_LEDGER_CTE` in `src/liquid-cash/cash-ledger.sql.ts`), which the summary, history, dashboard cash-flow figures and the balance sheet's `cashAndBank` line all read from — so those four surfaces structurally cannot disagree with each other. Every cash-affecting write path reviewed (dealer payments, investments/withdrawals, supplier payments, expenses, refunds, commission settlement payouts, cash adjustments) runs inside a database transaction, takes an explicit row lock on the relevant counterparty, re-validates state under that lock, and records a before-image (`PaymentRevision` / `LedgerRevision`) so edits, deletions, undos and cheque-status changes replay as dated correction rows instead of silently rewriting history. Non-cash concepts (dealer wallet credit, supplier credit balance) are implemented in separate modules that never write to the five cash-source tables, so they cannot leak into the Liquid Cash figures.

No defect was found that would let recorded cash silently diverge from the ledger's own arithmetic. The issues found are narrower: **one place where the code's actual behavior contradicts the written accounting contract**, **one place where the contract overstates its own test coverage**, **one real frontend export bug** that can show a statement with a mismatched summary header, and **one visibility gap** (field cash held by representatives has no aggregate figure anywhere an admin would look). None of these cause money to be double-counted or dropped from the ledger itself; they are documentation-trust and visibility risks, not ledger-correctness bugs.

**Total findings: 4** — 0 critical, 1 high, 2 medium, 1 low.

---

## Scope & methodology

**Read in full:** `src/liquid-cash/cash-ledger.sql.ts`, `liquid-cash.service.ts`, `liquid-cash.controller.ts`; `docs/LIQUID_CASH_ACCOUNTING_CONTRACT.md`; `src/common/utils/cheque-transitions.ts`; `src/payments/payments.service.ts` (958 lines, full); `src/collections/collections.service.ts` and `src/rep-portal/rep-collections.service.ts` (full); `src/cash-adjustments/cash-adjustments.service.ts` (full); `src/expenses/expenses.service.ts` (full); `src/commission/settlements.service.ts` (the pay / updateChequeStatus / reversePayment / createSettlementExpense paths); `src/investments/investments.service.ts` (the withdrawal-bound logic, lines 1–330); `src/cheque-flow/cheque-flow.sources.ts` (full) and the head of `cheque-flow.service.ts`; `test/support/invariants.ts` (full); the frontend `src/app/admin/liquid-cash/page.tsx`, `src/hooks/use-liquid-cash.ts`, `src/lib/liquid-cash-pdf.ts` (full).

**Checked by targeted grep / partial read, not full read:** `src/refunds/refunds.service.ts`, `src/credits/credits.service.ts`, `src/credit-balance/credit-balance.service.ts`, `src/dealer-wallet/dealer-wallet.service.ts`, `src/purchases/purchases.service.ts`, `src/orders/orders.service.ts`, `src/sales-returns/sales-returns.service.ts`, `src/purchase-returns/purchase-returns.service.ts`, `src/balance-sheet/balance-sheet.service.ts`, `src/dashboard/dashboard.service.ts`, `src/equity/equity.service.ts`, Prisma schema enums, and the `test/integration/*.int-spec.ts` file list and a few assertions inside `reconciliation.int-spec.ts`, `capital-refunds-adjustments.int-spec.ts`, `supplier-credits.int-spec.ts`.

**Not reviewed at all** (explicitly, so this isn't mistaken for a clean bill): the full bodies of `refunds.service.ts` (561 lines), `credits.service.ts` (575), `purchase-returns.service.ts` (775), `orders.service.ts` (1435), `cheque-flow.service.ts` (1148, beyond its header/source-reading section), `activity-log.service.ts`, the cheque-flow CSV/import feature, `commission-reconciliation.service.ts`, and the frontend dialogs for payments/investments/refunds/settlements beyond a presence-check grep for duplicate-handling and amount-bound code. Any defect confined entirely inside one of those files' internal logic (as opposed to its interaction with the ledger, locking or revisioning patterns already reviewed elsewhere) could exist without being caught here.

---

## Confirmed findings

### 1. Investor withdrawal bound contradicts the written accounting contract — HIGH

**Files:** `docs/LIQUID_CASH_ACCOUNTING_CONTRACT.md` §5 vs. `src/investments/investments.service.ts:79-130`; confirmed intentional by `test/integration/capital-refunds-adjustments.int-spec.ts:105` ("LC-16: withdrawals are bounded by the Liquid Cash balance (not equity or uncleared cheques)...").

**Mechanism:** The contract states as a write-safety rule: *"A withdrawal may not exceed the investor's equity less their pending withdrawal cheques."* The actual code (`assertWithdrawalWithinLiquidCash`) only checks the withdrawal against the **total** business-wide Liquid Cash balance, and says so explicitly in its own comment: *"The investor's own equity doesn't limit it: an investor may withdraw past their share and go negative."* This is confirmed as deliberate (there's a named integration test for exactly this behavior), so the bug is not in the code — it's that the contract document, which is the only place the business rule is written down for a human to trust, describes a protection that does not exist.

**Failure scenario:** An admin, an auditor, or a future developer reads the contract and believes no investor can withdraw more than they've put in. In fact any investor can draw down the shared cash pool past their own equity share — including money that functionally belongs to other investors — as long as the business's total cash balance covers it. The bank balance itself is never overdrawn (so this isn't a "money appears from nowhere" bug), but inter-investor fairness has zero system enforcement, and anyone relying on the contract for that assurance is relying on something false.

**Recommendation:** Either (a) fix the contract text to describe the actual, tested rule (cash-balance-bound, not equity-bound), and add an explicit sentence noting an investor can draw down shared cash past their own stake, or (b) if equity-bound withdrawal really is the intended business rule, implement the check in `assertWithdrawalWithinLiquidCash` and add/update the corresponding integration test. This is a decision for the business owner, not a code defect to silently "fix" either way — but the document must stop claiming a protection that isn't there.

### 2. The accounting contract overstates its own automated test coverage (supplier-balance invariant) — MEDIUM

**Files:** `docs/LIQUID_CASH_ACCOUNTING_CONTRACT.md` §6 ("Invariants (checked by `test/support/invariants.ts`)"), item **I5**; actual content of `test/support/invariants.ts` (83 lines, full file read).

**Mechanism:** The contract lists I5 — "Supplier balance = purchases − returns + replacements − counted settlements − transport charges + counted supplier refunds... The credit-balance ledger's last `balanceAfter` equals it" — as one of the invariants `assertCashInvariants()` checks on every test run. Reading that function shows it only recomputes and asserts **I1–I4** (ledger balance arithmetic and each dealer's `outstandingBalance`). There is no supplier-side recomputation anywhere in that file, and no other integration-test helper found that performs it either.

**Failure scenario:** Supplier payments are one of the largest real cash outflows in the system (`SUPPLIER_PAYMENT` in the ledger). A future refactor to purchase returns, replacements, transport-charge handling, or the supplier credit-balance ledger could silently break the supplier balance formula, and the automated suite — which the contract explicitly says exists to catch exactly this — would pass anyway, because the check it describes isn't actually implemented. The dealer side (I4) has this protection; the supplier side does not.

**Recommendation:** Add a supplier-side equivalent of the existing dealer loop in `assertCashInvariants()` (recompute `supplierBalance()` per supplier from purchases/returns/replacements/settlements/refunds and assert it equals the stored balance and the credit-balance ledger's last `balanceAfter`), or correct the contract to stop claiming I5 is covered until that test exists.

### 3. Liquid Cash statement PDF can show a summary header that doesn't match its own filtered rows — MEDIUM

**Files:** `electro_mart_frontend/src/app/admin/liquid-cash/page.tsx:254-279` (`handleExportPdf`), `src/hooks/use-liquid-cash.ts:17-22` (`useLiquidCashSummary` takes no date range), `src/lib/liquid-cash-pdf.ts:60-101`.

**Mechanism:** `handleExportPdf()` fetches history rows filtered by whatever date range / type / search the admin has set (`historyFilters`), but passes the page's `summary` object — the result of `useLiquidCashSummary()`, which is called with **no arguments and has no date parameters at all** — straight into the PDF as its `meta.summary`. The PDF's header boxes ("Closing Cash Position", "Net Capital", "Collections In", "Supplier Out", "Expenses Out", "Opening, Refunds & Adj.") are rendered from that all-time summary regardless of the date filter applied to the statement's own row listing.

**Failure scenario:** An admin filters the Liquid Cash page to, say, a single month to produce a statement for that period (e.g., for an investor or an auditor), exports the PDF, and gets a document whose transaction rows are correctly limited to that month but whose summary header shows the **all-time** closing balance and all-time category totals. Anyone reading just the header would believe those are the period's figures. This is exactly the kind of "admin believes the number shown is correct when it isn't" risk called out as the priority for this audit — the underlying ledger is fine, but the exported artifact misrepresents itself. The on-screen CSV export does not have this problem (it only emits per-row figures, no aggregate header).

**Recommendation:** Either compute a period-scoped summary for the PDF (a new backend endpoint or client-side derivation strictly from the already-fetched filtered rows' own `amount`/`balanceAfter` fields, not a re-summed total) when a date filter is active, or — simpler — suppress/relabel the summary boxes as "All-time" explicitly and add a separate "This period" closing-balance line using the first/last row's `balanceBefore`/`balanceAfter` when a filter is active, so the document never implies the two scopes are the same.

### 4. No aggregate visibility of cash currently held by representatives in the field — LOW

**Files:** `src/rep-portal/rep-collections.service.ts` (full), `src/collections/collections.service.ts` (full), `src/dashboard/dashboard.service.ts` (grepped — no reference to `CollectionSubmission`).

**Mechanism:** A representative's field collection is staged as a `CollectionSubmission` with status `PENDING_VERIFICATION` and has **zero** effect on any cash table until an admin reviews and confirms it (at which point it becomes a real `Payment`, dated on the confirmation day — already an acknowledged open decision in the contract, §7). That design choice is reasonable and already documented. What isn't covered anywhere reviewed is a simple **total**: nowhere in the admin dashboard, the Liquid Cash page, or the collections list response (`CollectionsService.findAll` returns paginated rows with no sum) is there a single figure showing "Rs. X is currently sitting with representatives, collected but not yet confirmed or banked."

**Failure scenario:** This is money that physically exists outside the bank and outside any system cash figure. If a representative sits on a growing pile of pending submissions (whether through backlog, carelessness, or dishonesty), the admin has to open the Collections review queue and manually sum unconfirmed rows, possibly per representative, to notice. On a page whose entire purpose is "track real money," this exposure has no headline number anywhere.

**Recommendation:** Add a "Pending field collections" stat (total amount + count of `PENDING_VERIFICATION` submissions, ideally broken down by representative and by age) to either the Liquid Cash page or the dashboard, clearly labeled as money not yet reflected in the cash balance — mirroring how pending cheques already get that treatment (`pendingIn`/`pendingOut`) on the same page.

---

## Already-acknowledged open decisions (not new findings)

The contract's own §7 already names several deliberate, undecided business policies that this audit's findings touch or sharpen rather than duplicate:

- **Collections dated on confirmation day, not collection day** — directly related to Finding 4 above; the contract already flags the dating choice, but does not mention the lack of an aggregate "money in the field" figure, which is the gap flagged here.
- **Equity sharing ignores when an investor joined** — a related but distinct issue from Finding 1 (that one is about profit-share timing, Finding 1 is about withdrawal bounds; both land on "the system does not enforce per-investor fairness very strictly," which may simply be the intended business model for a closely-held partnership).
- **Transport charges (LC-08)** and **settlement reversal assuming the money was returned** — reviewed only by reading the contract text; the underlying code paths (purchase-returns transport-charge handling, and the commission settlement reversal path already read in full for Finding-independent verification) were not found to contradict what's written, so these stand as the contract describes them.

---

## What's verified solid

- **Single ledger, no drift:** `LiquidCashService` is the only place `CASH_LEDGER_CTE` is queried for balances, and `balance-sheet.service.ts` and `dashboard.service.ts` both consume `LiquidCashService.getSummary()` / `getPeriodTotals()` rather than recomputing cash independently — confirmed by direct reference, so I6 and I7 structurally cannot drift from the Liquid Cash balance.
- **Dealer payments (`payments.service.ts`, full read):** create/update/delete/cheque-status-change/undo all run under an `Invoice FOR UPDATE` lock, check for duplicates within the lock, write a `PaymentRevision` before every mutation, and correctly keep `dealer.outstandingBalance` in sync via atomic increment/decrement rather than read-then-write.
- **Commission settlement payouts:** `createSettlementExpense()` is a single shared function that both the cash/bank-transfer `pay()` path and the cheque-clearance path call, using the exact same `tx.expense.create()` as the general Expenses module (so it's picked up by the ledger automatically) and a conditional `status: APPROVED → PAID` update that makes a double payout impossible even without the lock. `ExpensesService` explicitly refuses to let a commission-payout expense be edited or deleted outside of the settlement-reversal path.
- **Cash adjustments / opening balance:** admin-password re-confirmation on both create and reverse, a Postgres advisory lock enforcing "at most one active opening balance," opening balance restricted to on-or-before the first real cash entry, and adjustments are reversal-only (never edited or deleted in place) — all matches the contract exactly.
- **Cheque Flow is correctly read-only toward the ledger:** `cheque-flow.sources.ts` reads Payment/SupplierPayment/Refund live on every request rather than mirroring them into its own table, and explicitly flags (and excludes from totals) any manually-entered cheque that duplicates one already in those tables — so this separate due-date-tracking feature cannot double-count or silently diverge from Liquid Cash.
- **Non-cash balances stay non-cash:** a grep across `credit-balance.service.ts` and `dealer-wallet.service.ts` found no writes to `Payment`, `SupplierPayment`, `Investment`, `Expense`, `Refund`, or `CashAdjustment` — confirming these store-credit concepts cannot leak into the cash ledger. `credits.service.ts` (which does write `SupplierPayment`, i.e., real cash) correctly uses the same row-lock, cheque-transition and `LedgerRevision` patterns as the other cash-writing modules.
- **No bypass of the Payment pipeline found:** `purchases.service.ts` contains no direct `SupplierPayment`/paid-flag write (purchases only create payables; actual payment is a separate, explicit action), and `orders.service.ts` contains no direct cash/COD payment creation at order time — new orders start at zero paid and must go through the same `payments.service.ts` path as everything else.
- **Frontend duplicate-detection and amount-bound UI exist:** `duplicate-confirm-dialog.tsx` is wired into the payment, settlement and refund dialogs, and the relevant form dialogs (payment, investment, expense, refund, settlement) reference the money-amount bound — these were not fully exercised end-to-end, but the wiring exists and isn't missing wholesale as initially worth checking for.
- **A reconciliation view does exist:** the balance sheet page (`/admin/balance-sheet`) has its own reconciliation section (the backend's `unexplainedDifference`, I7), so "no bank-reconciliation feature at all" is not a valid concern — it just isn't on the Liquid Cash page itself.

---

## Prioritized action list

1. **Fix Finding 1** — correct `LIQUID_CASH_ACCOUNTING_CONTRACT.md`'s §5 withdrawal rule to match the actual (tested) cash-balance-bound behavior, and get explicit sign-off from the business owner that unequal, equity-exceeding withdrawals are intentional.
2. **Fix Finding 3** — stop the Liquid Cash PDF export from pairing an all-time summary header with a date-filtered row list; this is the one finding that can actively mislead someone reading an exported document about real money.
3. **Fix Finding 2** — add the missing supplier-balance (I5) check to `test/support/invariants.ts` so the contract's coverage claim becomes true, given how much real cash flows through supplier payments.
4. **Address Finding 4** — surface a "pending field collections" total so money representatives are currently holding isn't invisible until someone opens the review queue.
5. **Follow-up for next pass (not done here):** a full read of `refunds.service.ts`, `credits.service.ts`, `purchase-returns.service.ts` and `orders.service.ts` end-to-end, plus running the existing `test:integration` suite, to close the coverage gaps noted in Scope & Methodology.
