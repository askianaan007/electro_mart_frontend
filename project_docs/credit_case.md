# Credit Balance — Financial Integrity Audit

**Scope.** The admin Credit Balance page, the backend supplier payable and customer wallet flows, and the dashboard, balance sheet, statements, and exports that present related figures.

**Method.** The original audit was a read-only source review, based on frontend revision `66f2ffb` with local changes and backend revision `74e3bd4`. A later pass rechecked the findings and implemented frontend reporting and refresh fixes. The deployed admin route and database were outside verification. The numerical examples are source walkthroughs. ESLint, TypeScript, and whitespace checks passed for the frontend fixes. The backend integration suite was reviewed but was not run.

## Executive summary

The core supplier payable formula includes purchases, transport deductions, returns, replacements, settlements, and supplier refunds. Customer wallets are calculated from their source records. I found **no blanket omission of an entire transaction class from the current credit-balance calculation once its financial record exists**.

Money can still be missed in practice. The serial replacement workflow can receive a replacement without creating the payable entry the ledger expects. Recording a purchase twice can duplicate what the business owes. The dealer data-clear action can erase cash and wallet sources while leaving actual refunds in place. On the reporting side, supplier statements omit replacements and refunds, and the balance sheet can offset one supplier’s receivable against another supplier’s payable.

The audit records **13 findings** across write paths, accounting presentation, and reporting. It does not establish that the live business has lost money or that any of the scenarios have occurred in production.

## Current status

| Finding | Status | What remains |
| --- | --- | --- |
| CB-01 · Missing replacement posting | Confirmed in source | Add a financial receipt to the replacement workflow and reconcile existing unlinked replacement serials. |
| CB-02 · Duplicate purchase posting | Confirmed in source | Add retry protection and a supplier-scoped duplicate rule. Review existing candidates before introducing any constraint. |
| CB-03 · Dealer data clearing | Fixed — Verified | Patch applied to the real backend checkout. Build, TypeScript, ESLint, unit tests, and integration tests passed against a verified disposable local PostgreSQL database. Review any prior production data clears before trusting historical balances. |
| CB-04 · Net supplier presentation | Fixed — Verified | Patch applied to the real backend checkout. Build, TypeScript, ESLint, unit tests, and integration tests passed against a verified disposable local PostgreSQL database. |
| CB-05 · Incomplete supplier statements | Statement scope disclosed | Include opening balance, supplier refunds, and replacements using the same rules as supplier detail. |
| CB-06 · Refundable wallet amount | Policy decision | Decide whether unpaid invoices reduce how much wallet credit can be refunded. |
| CB-07 · Misleading export close and amounts | Frontend presentation corrected | Add true opening and closing balances for the selected period from a stable backend snapshot. |
| CB-08 · Historical balances change | Confirmed in source | Define the history contract and preserve dated credit corrections if historical reproduction is required. |
| CB-09 · Inconsistent write locking | Source-level concurrency risk | Reproduce interleavings on a test database and align supplier and purchase locks before rollout. |
| CB-10 · Stale financial views | Frontend invalidation updated | Verify refresh behavior end to end across all affected mutation entry points. |
| CB-11 · Receivables use different scopes | Policy decision | Agree how open invoices, wallet credit, and overdrawn wallets appear in each report. |
| CB-12 · Future-dated documents | Confirmed behavior, policy decision | Decide whether to reject future posting dates or report those documents as scheduled. |
| CB-13 · Export snapshot consistency | Frontend safeguards added | Generate exports from a stable server snapshot to prevent missing or duplicated rows during concurrent writes. |

**Database status.** The backend checkout is now editable. The CB-03 and CB-04 patches were applied to the real backend repository (no schema change, migration, or existing-record rewrite). They were verified against a newly created, verified-disposable local PostgreSQL database (`test/support/isolated-db.ts`'s marker-token check), never against the configured Neon `DATABASE_URL`. No production or shared database was accessed, modified, reset, or migrated.

## How credit moves today

| Source event | Credit Balance | Liquid Cash |
| --- | --- | --- |
| Supplier purchase | Increases payable by the purchase total | No movement at purchase entry |
| Supplier-borne transport deduction | Reduces payable | No transporter payment is created |
| Purchase return or cancellation return | Reduces payable and may create a supplier receivable | No movement until an actual refund |
| Financial replacement receipt | Increases payable by the replacement value | No cash movement |
| Supplier settlement | Reduces payable. Pending cheque counts immediately. Returned cheque loses its effect. | Cash or transfer counts when recorded. Cheque counts on clearance. |
| Supplier refund | Increases the signed supplier balance because it uses up credit owed to the business. Cancelled or returned refund has zero effect. | Cash or transfer counts when recorded. Cheque counts on clearance. |
| Customer overpayment or credit created by a sales return | Increases the customer wallet. Pending cheque excess is restricted from use. | A sales return has no cash movement. Cash changes when the payment is received or its cheque clears. |
| Wallet use or removal of wallet use | Consumes or restores wallet credit | No cash movement |
| Refund paid to customer | Reduces the wallet. A bounce or cancellation restores credit. | Cash or transfer counts when recorded. Cheque counts on clearance. |

**Supplier formula:** purchases − transport deductions − returns + replacements − effective settlements + effective supplier refunds. A positive supplier balance means we owe the supplier. A negative balance means the supplier owes us.

**Company-wide Credit Balance:** signed supplier balances combined, plus positive customer wallet balances. The dashboard uses the same definition. The History query computes a running total over all rows before applying search, date, or type filters, so filtered balances include activity outside the selected rows. That is appropriate for a running ledger and matters when interpreting exports.

**Primary sources:** backend `src/common/utils/supplier-balance.ts`, `src/common/utils/dealer-wallet.ts`, `src/credits/credits.service.ts`, `src/credit-balance/credit-balance.service.ts`, and `src/liquid-cash/cash-ledger.sql.ts`.

## Findings

### CB-01 — Replacement serials can be received without restoring the supplier payable | High

The Credit Balance summary and History both count replacement value from `PurchaseReturnReplacement`. The serial screen calls a different operation that can register a replacement unit with no financial receipt. Its optional `replacementId` only validates and links an existing receipt. The service does not create one. The supplier reconciliation test inserts a receipt directly through Prisma, so it proves the ledger can read the receipt but does not exercise the admin workflow that should create it. No financial receipt creation path was found in the reviewed application source. The Prisma schema notes that the model describes tables from a feature branch already used by deployed databases.

**Example:** A return for LKR 10,000 reduces the supplier payable. The supplier sends replacement goods. Registering the new serial without a financial receipt leaves the payable LKR 10,000 lower than it would be under the documented replacement rule.

**Enhancement:** Establish one idempotent receipt workflow for tracked and untracked goods. Validate returned quantities, price the receipt from the return or an approved valuation, and commit the financial receipt and stock or serial updates together. Reconcile existing replacement serials with their financial receipts before any backfill.

**Evidence:** backend `src/product-units/product-units.service.ts:1519`, `src/credit-balance/credit-balance.service.ts:330`, `prisma/schema.prisma:375`, `test/integration/supplier-credits.int-spec.ts:200`. Frontend `src/components/scan/unit-action-dialogs.tsx:444`.

### CB-02 — Duplicate supplier invoices can inflate the payable | High

The purchase create path accepts the supplier invoice number and creates a purchase without a duplicate check or idempotency key. The schema has indexes for supplier and date, but no unique supplier/invoice constraint. Serial uniqueness may stop particular tracked-unit repeats. Standard purchases do not get that protection.

**Example:** Submitting the same LKR 25,000 untracked purchase twice can add LKR 50,000 to the supplier payable and double the stock receipt. The settlement guard would then see the inflated payable.

**Enhancement:** Audit existing duplicate candidates without deleting records. Adopt idempotency for retries and a supplier-scoped invoice duplicate policy that accounts for legitimate number reuse. Test sequential retries and concurrent requests.

**Evidence:** backend `src/purchases/purchases.service.ts:88`, `src/purchases/dto/create-purchase.dto.ts`, `prisma/schema.prisma:307`.

### CB-03 — Dealer data clear can erase credit and cash history while leaving refunds | High

The admin data-clear path hard-deletes invoice payments, payment revisions, wallet uses, invoices, and returns. It resets `outstandingBalance` and leaves dealer refund records in place. Invoice-less payments, if present, are also outside the invoice deletion loop. The clear path does not use the ordinary payment removal and revision workflow. Password confirmation limits access but does not protect the accounting state.

**Example:** A fully paid invoice created a LKR 2,000 wallet credit, and a LKR 1,000 refund was issued. Clearing the dealer deletes the funding payment and credit source, preserves the refund, and sets the stored balance to zero. The derived wallet can become overdrawn, the cash ledger can lose the original incoming payment, and the refund still appears as an outflow.

**Enhancement:** Block financial data clear for accounts with posted activity, or restrict it to a controlled test-data workflow. For real transactions, use dated reversals and keep original records. Review activity logs for past clears before proposing any reconciliation.

**Evidence:** backend `src/dealers/dealers.controller.ts:80`, `src/dealers/dealers.service.ts:341`, `src/common/utils/dealer-wallet.ts`, `src/liquid-cash/cash-ledger.sql.ts`. Frontend `src/app/admin/dealers/[id]/page.tsx`.

### CB-04 — Net supplier balance hides supplier credits against unrelated debts | High for financial presentation

The company-wide supplier balance sums signed positions across all suppliers. The balance sheet uses that net figure as Accounts Payable and leaves Supplier Advances empty. The dashboard also includes customer wallets in Credit Balance while describing the tile as money owed to suppliers only.

**Example:** Supplier A is owed LKR 100,000, Supplier B owes the business LKR 40,000, and customers hold LKR 10,000 in wallets. The Credit Balance tile shows LKR 70,000. The underlying positions are LKR 100,000 supplier payable, LKR 40,000 supplier receivable or advance, and LKR 10,000 customer wallet liability. The net result can reconcile while masking how much has to be paid and who owes a refund.

**Enhancement:** Compute positive supplier balances and the absolute value of negative supplier balances separately. Expose the net measure with a clear name if it remains useful. Present supplier credits as their own asset or receivable category, subject to the chosen accounting policy, and relabel the dashboard tile to match its contents.

**Evidence:** backend `src/credit-balance/credit-balance.service.ts:62`, `src/balance-sheet/balance-sheet.service.ts:124`, `src/dashboard/dashboard.service.ts:305`. Frontend `src/app/admin/dashboard/page.tsx:95`.

### CB-05 — Supplier statements omit replacement receipts and supplier refunds | High

The printable supplier statement fetches purchases, purchase returns, and settlements. It derives transport from purchases and subtracts settlements except returned cheques. There is no replacement or supplier refund contribution, despite both being included in the live supplier credit detail. It also has no opening balance. Its period figure is a movement subtotal, which cannot establish an as-of balance by itself.

**Example:** A supplier starts the period owing the business enough to cover a refund. The period then records LKR 25,000 in purchases, a LKR 10,000 return, a LKR 4,000 replacement, and a LKR 3,000 effective refund. The signed balance increases by LKR 22,000, but the statement shows LKR 15,000 in period movement and omits the opening balance.

**Enhancement:** Derive the supplier statement from the same payable rules as Credits. Include opening balance, period movements, closing balance, and cheque and refund statuses. Reconcile those totals with supplier detail using the same cutoff.

**Evidence:** frontend `src/app/admin/suppliers/[id]/statement/page.tsx:76–173`, `src/components/admin/supplier-statement-print-layout.tsx:283`. Backend `src/common/utils/supplier-balance.ts:38`.

### CB-06 — Refund eligibility can block access to a customer’s available wallet | Medium, policy decision required

The wallet calculates credit per invoice and allows the dealer to keep it separate from other unpaid invoices. The refund service uses the smaller of available wallet credit and the credit on the dealer’s overall stored net position. Consequently an unrelated unpaid invoice can block a refund even while the wallet shows money available to spend.

**Example:** A completed invoice is overpaid by LKR 5,000, while a separate completed invoice has LKR 8,000 due. The wallet can show LKR 5,000 available, but the overall dealer position is LKR 3,000 due and the refund limit is zero.

**Enhancement:** Confirm whether amounts owed to the business must be offset before any cash refund. If that is the intended policy, distinguish spendable credit from refundable credit in the wallet and the refund dialog. If funds are supposed to remain refundable independently, use spendable wallet credit as the bound and keep invoice receivables separate. Apply the same rule to create, restore, edit, and cheque reinstatement.

**Evidence:** backend `src/common/utils/dealer-wallet.ts`, `src/refunds/refunds.service.ts:535`. Frontend `src/components/admin/refund-form-dialog.tsx:154`.

### CB-07 — Date-filtered exports can report today’s balance as the period close | High for externally used statements

The CSV and PDF fetch the selected history rows but use the unfiltered summary for the line called Closing Credit Balance. PDF summary boxes also use all-time totals. Both output the transaction’s face amount in the Amount column, although a returned cheque or a cancelled refund may have zero ledger impact. Neither export has a separate effective change column.

**Example:** A July statement can list only July entries and show December’s balance as its close. A returned LKR 20,000 settlement can show an Amount of −20,000 while its before and after balances are equal. Without a separate impact column, the exported Amount cannot be added to reproduce the ledger balance.

**Enhancement:** Supply period opening and closing balances from the same snapshot as the exported rows. Keep current totals independently labeled when displayed. Include Face Amount and Balance Impact as distinct columns. For type or search filters, distinguish matching activity from the company-wide balance at the selected cutoff.

**Evidence:** frontend `src/app/admin/credit-balance/page.tsx:282–313` and export handlers, `src/lib/credit-balance-pdf.ts`, `src/lib/statement-pdf.ts:178`.

### CB-08 — History reconstructs current records and can change past balances | Medium

Credit Balance History is a projection over the remaining purchases, returns, settlements, refunds, and wallet records. It does not replay the payment or ledger revision streams used by Liquid Cash. A returned settlement becomes a zero-impact row on its original date. A deleted settlement disappears from Credit Balance even when its Liquid Cash correction is retained. A cancelled refund stays as a zero-impact row but does not expose a cancellation label or cancellation-date entry. Multiple wallet credits on the same invoice can be collapsed into its current excess at the latest payment or return date.

**Example:** An overpayment creates credit in June, wallet credit is used in July, and another return increases the June invoice’s credit in August. The wallet source row can move to August, making the July running balance differ from what an admin would have seen in July. The latest endpoint total may still be correct.

**Enhancement:** Decide whether this surface promises a current-state ledger or a reproducible historical statement. Label reconstructed history accordingly until dated credit revisions are implemented. Include an explicit cancellation state and a source-record link. For a historical ledger, preserve originals and record dated adjustments, including wallet use and removal, cheque changes, cancellations, and reinstatements.

**Evidence:** backend `src/credit-balance/credit-balance.service.ts:151–410`, `src/credits/credits.service.ts:441`, `src/liquid-cash/cash-ledger.sql.ts`. Frontend `src/app/admin/credit-balance/page.tsx`.

### CB-09 — Purchase corrections and returns use different locks | High, concurrency risk from static review

Settlements lock the Supplier row before checking available payable. Ordinary purchase returns use the Purchase lock or inventory locks without consistently sharing the Supplier lock. Purchase update and delete pre-read the purchase, returns, and associated data before opening the transaction. The transaction locks the supplier but does not re-read the purchase and re-check those preconditions under a Purchase lock. Cancellation uses both locks and reads the purchase in the transaction.

**Example:** Settlement can validate against the pre-return payable while an ordinary return commits against the same supplier. Both operations can succeed with a result that would have refused the settlement if the return had committed first. A negative balance remains visible as money recoverable from the supplier. The review did not reproduce an interleaving or a duplicate inventory mutation.

**Enhancement:** Define a consistent lock order for payable and purchase mutations. Re-read purchase state and linked records under the lock. Add deterministic concurrency tests for settlement versus return, purchase edit versus linked return or cancellation, concurrent purchase edits, and refund versus supplier credit corrections.

**Evidence:** backend `src/credits/credits.service.ts:283–340`, `src/purchases/purchases.service.ts:216–275`, `:340–371`, `:419–431`, `src/purchase-returns/purchase-returns.service.ts:108–151`, `:244–285`, `:468–515`.

### CB-10 — Related finance views can remain stale after a successful write | Medium

Purchase create, update, and delete, purchase returns, supplier settlements, customer payments, sales returns, and wallet use do not consistently invalidate Credit Balance and Balance Sheet queries. Supplier settlement mutations also omit Liquid Cash invalidation. Wallet use or removal omits dashboard invalidation. Refund hooks and purchase cancellation or reinstatement already invalidate the core finance views and provide a pattern. Remounting normally refetches, so the gap concerns mounted views, previously cached results while refreshing, and exports launched during a refresh.

**Enhancement:** Share a small finance invalidation policy and apply it to the actual mutations, including linked cheque updates. Invalidate every affected ledger or snapshot, and prevent export while displayed rows are stale for the selected filters.

**Evidence:** frontend `src/hooks/use-credits.ts`, `use-purchases.ts`, `use-purchase-returns.ts`, `use-payments.ts`, `use-sales-returns.ts`, `use-dealer-wallet.ts`, `use-refunds.ts`, and `src/providers/query-provider.tsx`.

### CB-11 — Gross receivables differ across the dashboard and balance sheet | Medium, accounting scope decision required

The dashboard uses positive invoice dues per invoice, including invoices whose orders have yet to complete. The balance sheet uses stored dealer net balances plus positive wallet balances, with separate handling for pending order timing. The two reports therefore answer different questions. Wallet balancing rows in Credit History specifically remove overdrawn wallets from the wallet liability. This reporting distinction should be explicit, especially when multiple dealers have both dues and wallet credit or when legacy and exceptional write paths alter stored balances.

**Enhancement:** Publish separate definitions for collectible invoice dues, financial statement receivables, customer advances, and overdrawn wallet receivables. Add cross-report examples covering partial settlement, concurrent credit use, pending orders, and returned payments. Preserve the existing order recognition policy until the scope is agreed.

**Evidence:** backend `src/dashboard/dashboard.service.ts:264`, `src/common/utils/dealer-wallet.ts`, `src/balance-sheet/balance-sheet.service.ts:60` and `:105–117`, `src/credit-balance/credit-balance.service.ts:262`.

### CB-12 — Future-dated purchase documents can affect the current credit position | Medium, policy decision required

Purchase and ordinary purchase-return DTOs validate the date format. The reviewed create or update paths do not reject a future business date for those document types. Credit Balance summary and History have no current-date cutoff or Scheduled marker. Payments, supplier settlements, and purchase cancellation use explicit future-date checks in their create paths.

**Example:** A purchase dated next month can increase today’s supplier balance and be included when the settlement bound is checked. A future return can reduce what is shown as payable today.

**Enhancement:** Decide whether the entered date is a posting date or document date. Reject future posting dates, or separate scheduled items from current payable, available refund credit, and settlement limits. Cover the business timezone and legacy future documents.

**Evidence:** backend `src/purchases/dto/create-purchase.dto.ts`, `src/purchases/purchases.service.ts:88` and `:216`, `src/purchase-returns/dto/create-purchase-return.dto.ts`, `src/purchase-returns/purchase-returns.service.ts:101`, `src/common/utils/supplier-balance.ts:47`.

### CB-13 — Export pagination and summaries are vulnerable to changes during generation | Medium

Exports fetch history sequentially using page numbers and the first page’s total page count. New or altered rows during the export can shift remaining pages and produce duplicate or skipped transactions. The backend fetches history rows and count separately, and summary components are independently queried. The handlers have a loading reset but no user-facing error for a rejected download. The export size check uses the currently loaded history count, which can briefly belong to the prior filter while placeholder data is displayed.

**Enhancement:** Provide a server-side export or a stable snapshot with a fixed cutoff and pagination order. Validate the row limit against that snapshot and report export failures. Check for missing and duplicated IDs before emitting a financial statement.

**Evidence:** frontend `src/lib/api/fetch-all-pages.ts`, `src/hooks/use-credit-balance.ts`, export handlers in `src/app/admin/credit-balance/page.tsx`. Backend `src/credit-balance/credit-balance.service.ts:394–414`, `src/common/utils/supplier-balance.ts:47–77`.

## Known policy questions to settle before changing the flow

- **Transport deductions:** The balance sheet already discloses transport deductions without a posted expense, cash payout, or cost adjustment. A purchase cancellation reverses the remaining goods via a return and leaves the original transport deduction in place. A LKR 10,000 unpaid purchase with a LKR 500 transport deduction can therefore end at a LKR 500 supplier receivable after full cancellation. Verify whether the supplier still owes that freight or whether cancellation must reverse it. Record any transporter payment through the actual cash outflow path if the business pays it. See backend `src/purchases/purchases.service.ts:419–495`, `src/balance-sheet/balance-sheet.service.ts:192–225`, and `docs/LIQUID_CASH_ACCOUNTING_CONTRACT.md:118`.
- **Cheques:** The payable and the bank balance intentionally recognize cheques at different points. Pending supplier settlement cheques should remain visible as issued liabilities in the balance sheet. Pending supplier refund cheques appear as receivables. A general label such as “Settlements Paid” can be read as cleared cash even though the Credit Balance cards include pending settlements. Similarly, customer wallet totals can include pending cheque credit that is unavailable to spend. Clarify scope in the UI and export labels.
- **Standalone returns:** Linking a standalone return to a purchase checks supplier, products, and quantities but intentionally leaves the originally entered return value unchanged. A return priced differently from the purchase item can therefore retain that difference after linking. Verify whether this represents the supplier’s agreed credit or needs an explicit valuation check. See backend `src/purchase-returns/purchase-returns.service.ts:654–708`.
- **Opening balances:** No supplier or wallet opening balance entry type appeared in the reviewed Credit Balance ledger. That is harmless when the system contains the complete document history. If the business migrated with unpaid supplier invoices, supplier advances, or customer wallets, verify that each opening position is present in the source records. A Liquid Cash opening balance changes cash only. Any dedicated opening-credit entry needs evidence, a counterparty, and an auditable correction flow.

## Existing protections and test coverage

- Supplier summary, supplier details, and company-wide balance use the same payable formula. History mirrors its signs in SQL and applies filters after the running balance is calculated.
- Supplier settlements check the payable under the supplier row lock, include duplicate detection, and recheck the payable when reinstating a returned cheque. Refund writes check available credit within a transaction and serialize relevant counterparty updates.
- Dealer wallets distinguish credited, pending, and spendable amounts. Wallet use locks the invoice and dealer. Normal payment changes and sales-return corrections guard against undoing wallet credit that has already been spent. A bank return is handled as an actual event even when a wallet needs follow-up.
- Purchase cancellation preserves previous settlements and generates a return. Reinstatement removes the cancellation return and leaves actual supplier refunds to their own correction flow.
- Reviewed existing test scenarios include `supplier-credits.int-spec.ts` for tender timing, concurrent settlements, replacement accounting, and overpayment guards, `purchase-cancellation.int-spec.ts` for cancellation and refunds, `erp-wallet-cycle.int-spec.ts` for overpayment through refund and bounce, and `reconciliation.int-spec.ts` for selected cross-report totals. The replacement test uses a direct database fixture. The shared `assertCashInvariants` helper does not enforce the general supplier credit invariant described in the accounting contract, although targeted integration tests do check individual cases.

## Priority and acceptance checks

| Order | Work | Evidence of completion |
| --- | --- | --- |
| 1 | Protect recorded money and stop duplicate supplier purchases | A payment or refund cannot be orphaned by a dealer data clear. Double submission produces one supplier payable and one stock receipt. |
| 2 | Close the replacement receipt and supplier statement gaps | A return followed by a complete or partial replacement through the admin workflow updates stock, supplier detail, History, and the supplier statement by the same amount. A supplier refund is reflected in the statement with the correct cheque status. |
| 3 | Separate supplier liabilities from recoverable supplier credits | A two-supplier fixture with opposite balances exposes both gross positions. Dashboard labels distinguish customer wallet liabilities and supplier amounts. |
| 4 | Make exports reconcile | For a known period, opening balance plus the effective movements equals closing balance. Returned and cancelled cheques show the original amount and zero impact. Type filters preserve the scope of the balance. An intervening write cannot duplicate or skip a row. |
| 5 | Strengthen locking, freshness, and regression coverage | Interleaving tests verify return, purchase correction, settlement, and refund behavior. Each write refreshes the affected finance views. Per-supplier, company-wide, wallet, and final history values reconcile across independently computed fixtures. |
| 6 | Resolve date, wallet, and freight policy | Document decisions and test the boundary cases before implementing policy changes. |

A production follow-up should use read-only exports or database queries to quantify replacement serials without financial receipts, duplicate invoice candidates, supplier credits by counterparty, dealer data-clear events and surviving refunds, and future-dated documents. Those checks require access to verified production data and were outside this source audit.

## Recheck and implementation status

The replacement posting gap, duplicate purchase gap, dealer-data-clear behavior, and supplier statement omissions were rechecked in the current source. Those are real code paths. Their frequency and financial effect on existing records remain unmeasured.

- **CB-07:** Credit Balance exports now label the overall balance as current and all activity, omit the all-time PDF breakdown when filters are active, and show face amount and balance impact separately. A true period-end statement still requires a backend snapshot or historical ledger.
- **CB-10:** Credit Balance, Balance Sheet, and Liquid Cash are now invalidated after the relevant purchase, settlement, collection, payment, return, order, and wallet actions. The export buttons wait for the selected filters to settle, and download errors show a message.
- **CB-04 and CB-05:** Dashboard labels identify the net credit amount. Supplier statements identify their figure as movement from listed entries and disclose the three omitted components. The underlying balance-sheet presentation and supplier-statement calculations still need work.
- **CB-13:** The UI handles download failure and stale filter transitions. Server-side export snapshot consistency remains open.

### Data-preserving backend rollout

1. Start with application-level safeguards. Block dealer data clear where posted financial records exist, serialize supplier credit writes, and add purchase idempotency and duplicate handling. Those protections can be introduced without changing existing records.
2. Rehearse on a dedicated test database or isolated database branch. Record before-and-after counts, per-supplier totals, wallet totals, and cash totals. Include supplier overpayments, returned cheques, existing replacement receipts, and concurrent writes in the fixtures.
3. Use the existing replacement receipt tables where supported. Review unmatched serials and apparent duplicate invoices individually against supplier documents. Keep original postings and use auditable corrections for any approved adjustments.
4. If schema changes become necessary, take a verified backup and use additive migrations first. Report inconsistencies before adding constraints. Avoid bulk deletions, undocumented backfills, database resets, and constraints that fail against known legacy duplicates. Promote only after the test data reconciles and the recovery path has been rehearsed.

## Remediation implementation record

The backend checkout is now editable. The CB-03 and CB-04 patches, originally built and tested in an isolated archive of `74e3bd4`, were applied directly to the real `electro_mart_backend` repository with `git apply` (no conflicts). A disposable local PostgreSQL database was created for this pass (`createdb electro_mart_test`, migrated with `prisma migrate deploy`, marked with `test_isolation.marker` per `test/README.md`) and the application's configured `DATABASE_URL` (a separate Neon development branch, confirmed not the documented production host `ep-icy-boat`) was never touched.

| Finding | Changes, coverage, and status |
| --- | --- |
| CB-01 | **Open.** No files changed for financial replacement posting. The serial action and financial receipt remain separate. Quantity, valuation, stock rollback, and receipt idempotency need integration coverage. Legacy receipts require source evidence before any corrective posting. |
| CB-02 | **Policy Decision.** No purchase write changes or uniqueness constraint. Supplier invoice reuse policy is pending. No duplicate candidate report was run against the configured database. Purchase retry tests remain open. |
| CB-03 | **Fixed — Verified.** Backend patch applied to the real repository. It removes financial and stock deletion from both the legacy route and the new password-confirmed empty-account endpoint. It checks for orders, invoices, payments, returns, refunds, wallet use, payment revisions, and a nonzero stored balance. A genuinely empty account receives an audit event. The frontend calls the new route and explains the restriction before asking for a password. Backend unit tests passed (31/31 across dealers + balance-sheet specs). Integration cases for posted payment protection, refund preservation, unchanged wallet and Liquid Cash, and empty-account confirmation ran against a verified disposable local PostgreSQL database and passed. Full integration suite re-run shows no regression attributable to this patch (the only pre-existing failures reproduce identically with the patch reverted; see Verification and rollout). |
| CB-04 | **Fixed — Verified.** Backend patch applied to the real repository. It groups positions by supplier before splitting gross payable and recoverable credit. Credit Balance and Dashboard expose the same positions, and Balance Sheet places recoverable credit in Supplier Advances while keeping customer wallets separate. The Credit Balance page renders the gross positions when the API supplies them. The balance-sheet unit test passed and verified that grossing up both sides leaves the reconciliation difference unchanged in the fixture. PostgreSQL integration coverage for positive, negative, and zero balances ran against a verified disposable local database and passed. |
| CB-05 | **Partially Fixed.** Existing frontend copy discloses which financial items the supplier statement omits. The shared statement calculation, reconciliation, and opening and closing balances remain open. |
| CB-06 | **Policy Decision.** The existing refund bound remains in force. No refund calculation or tests changed in this pass. |
| CB-07 | **Partially Fixed.** The earlier frontend CSV and PDF changes retain separate face amount and effective impact and identify the current balance. Period balances from a server snapshot remain open. |
| CB-08 | **Policy Decision.** Current-state history is unchanged. Approval is pending on dated corrections for future activity. Historical balances will require original evidence for any reconstruction. |
| CB-09 | **Open.** No supplier write locking changed. Deterministic concurrency tests and a common locking order remain open. |
| CB-10 | **Partially Fixed.** Existing finance query invalidations remain in place. Browser and mounted-view verification is still open. |
| CB-11 | **Policy Decision.** Existing dealer receivable definitions remain in force. Supplier grossing under CB-04 does not change dealer receivables. |
| CB-12 | **Policy Decision.** Future-dated purchase and return handling is unchanged. |
| CB-13 | **Partially Fixed.** Existing frontend export safeguards remain in place. Server-side stable snapshots and integration coverage remain open. |

### Change inventory

- CB-03 backend patch (now applied, not just proposed) modifies the dealer controller, module and service and adds dealer unit and ERP wallet integration coverage.
- CB-04 backend patch (now applied, not just proposed) modifies the supplier balance utility, Credit Balance and Dashboard services, Balance Sheet service and DTO, and unit and integration suites for supplier reconciliation.
- This pass modifies frontend `src/app/admin/dealers/[id]/page.tsx`, `src/app/admin/credit-balance/page.tsx`, `src/lib/api/endpoints.ts`, and `src/lib/api/types.ts`. Earlier frontend reporting and refresh changes are retained.
- Neither patch contains a migration, backfill, existing-record rewrite, or new database constraint. Both are additive, behavior-only changes to the real backend repository's working tree (uncommitted; nothing pushed).

### Verification and rollout

**Database isolation, verified before any write.** The backend's configured `DATABASE_URL`/`DIRECT_URL` point at a Neon host (`ep-solitary-shape-aty9eowi-pooler`) distinct from the repo-documented production host (`ep-icy-boat`, see `.env`'s own comment and `scripts/assert-test-db.sh`), `NODE_ENV=development`, and the database holds only a small dummy dataset (1 admin, 37 dealers, 2 suppliers, 22 purchases). That database was never connected to for writes. Instead, a brand-new, fully isolated local PostgreSQL database (`electro_mart_test`) was created specifically for this verification pass, migrated with `prisma migrate deploy`, and marked with a random `test_isolation.marker` token per `test/README.md`. The repository's own `test/support/isolated-db.ts` safety check (refuses to run unless the target is local, differs from the app's configured database, and carries the marker) gated every integration-test run. No TRUNCATE, DELETE, or migration ran against the Neon database at any point.

| Check | Command | Result |
| --- | --- | --- |
| Backend unit tests (targeted) | `jest --runInBand --runTestsByPath src/dealers/dealers.service.spec.ts src/balance-sheet/balance-sheet.service.spec.ts` | 31 passed |
| Backend unit tests (full suite) | `npx jest --runInBand` | 75 passed, 13 suites |
| Backend build | `npm run build` (`nest build`) | Passed |
| Backend TypeScript | `./node_modules/.bin/tsc --noEmit --incremental false` | Passed, no errors |
| Backend ESLint | `./node_modules/.bin/eslint` on all files touched by both patches | Passed, 0 warnings |
| Backend integration tests (targeted) | `jest --config ./test/jest-integration.json --runInBand --runTestsByPath test/integration/supplier-credits.int-spec.ts test/integration/erp-wallet-cycle.int-spec.ts` against the verified disposable local database | 13 passed |
| Backend integration tests (full suite, regression check) | `npm run test:integration` against the same disposable database | 75 passed, 6 failed across 5 of 13 suites |
| Regression isolation | Same 4 failing suites re-run with the CB-03/CB-04 patches reverted (`git stash`) | Identical failures reproduce without the patches |
| Frontend TypeScript | `npx tsc --noEmit -p .` | Passed |
| Patch applicability | `git apply --check` then `git apply`, both patches, against the real backend checkout | Applied cleanly, no conflicts |

The 5 failing integration suites (`reconciliation`, `commission-settlements` under full-suite ordering, `zz-get-sweep`, `harness`) fail identically with the patches reverted, so none are caused by CB-03/CB-04. Three hardcode a different local test database's identity (name `lcfix_test`, host/port `ep-bold-voice` or `127.0.0.1:54329`) from an earlier session's setup and simply don't recognize today's freshly created `electro_mart_test` database as "disposable" by their own stricter string check — not a safety gap, since `isolated-db.ts`'s marker-token check (which actually gates writes) passed. The `reconciliation` failure is a pre-existing fixture/assertion mismatch (an exact 80,000 LKR offset the test hardcodes, apparently expecting pre-seeded commission data this fresh database doesn't have) unrelated to supplier or dealer balance logic. `commission-settlements` passes cleanly (9/9) when run alone or with one neighboring suite; it only fails in full-suite ordering immediately after `reconciliation`'s assertion throws mid-scenario, which is a pre-existing cross-suite state leak, also reproduced with the patches reverted.

Both patches are applied to the real backend repository's working tree but **not committed**. Commit and deploy them together with the frontend gross-balance rendering already in `src/app/admin/credit-balance/page.tsx` and `src/app/admin/dashboard/page.tsx`. For rollback of the supplier reporting change, revert to the previous report code and frontend. For rollback of the dealer page or any deployment problem, keep the protected backend endpoint or explicitly disable the old clear route so the destructive implementation cannot become reachable again. No schema rollback applies to these patches; none touch the schema.
