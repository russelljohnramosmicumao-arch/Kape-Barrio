# KBR Virtual Stamp Card — staged foundation, NOT READY FOR DEPLOYMENT

Updated 2026-12-21: the fifth paid drink unlocks a 10% discount handled manually by staff using the existing discount button on the highest-priced eligible drink in the transaction. Do not automatically deduct or stack a discount. The fifth paid drink still earns a stamp; the tenth card slot is a free drink after nine paid stamps. Multiple unredeemed completed cards stay available. Manual milestone display/claim and prevention of duplicate claims must be integrated before launch.

Approved 2026-12-21: nine paid drinks earn any eligible free drink; every paid drink including a promotional drink earns one stamp as well as normal points; all beverage categories including soda, floats and budget drinks. Food and ice cream do not qualify. Add-ons are paid at normal rates. The whole card expires six calendar months after its first credited stamp, including completed-but-unused cards. Excess stamps begin a new card. QR-only redemption is handled by an authorized signed-in barista. No historical orders or points migration; launch date starts future earning.

## Prepared
- Independent stable random UUID card identifiers; no login credentials or customer personal data in QR.
- Customer-owned snapshot, server-side staff scanner resolution; private tables, RLS, explicit RPC permissions.
- Per-order/per-unit immutable award identity, customer lock, six-month calendar expiry, carryover, cancellation revocation and pay-later zero-balance check.
- Staged customer summary and scanner support; the existing QR/short code remains available during migration. New QR is displayed only when launch is enabled.
- A NULL launch timestamp disables all award hooks. Never change that timestamp for the live database until integration and testing are complete.

## Known gaps / deployment gates
1. Implement free-drink redemption in the actual POS transaction, with a server-authorized reservation linked to the chosen eligible unit, server-validated base-price discount, paid extras, no combined point/stamp redemption, and atomic commit on paid/completed order. Never use a standalone 'consume reward' button. Test retries, concurrent checkouts, cancellation/abandonment, offline queue and stock/cash/receipt consistency. No redemption RPC is exposed in this draft.
2. Decide treatment of a cancelled purchase whose stamp was already used for a free drink; this draft pauses further earning in this case rather than silently issuing further rewards. Implement auditable owner resolution/debt workflow and refund/expiry policy for cancelled redemption orders.
3. Verify promo checkout really expands bundles into qualifying paid units for all promo kinds. Ensure order-level reward discounts cannot award stamps for fully subsidized drinks. Confirm category allowlist for future categories.
4. Add manager analytics and revocation/rotation workflow. During compatibility period legacy QR and manual codes derived from auth ID still work, so rotation does not fully revoke older representations until legacy paths are retired. The new card QR is not a login credential. Screenshots are transferable; scan-only redemption accepts this risk.
5. Security hardening remains: enforce strong passwords, temporary-password and reset-session protections across auth and transaction RPCs, verified phone ownership, review leaked-password protection and other security advisories. Existing owner/employee roles and balances remain untouched.
6. Wallet publishing/signing setup (Apple, Google, Samsung) and production pass refresh services remain separate.
7. Full QR visual design, production deployment preview and all DB and POS integration tests are pending. Do not deploy this branch as a finished feature.

## Running tests
`node --test stamp-card/contract.test.mjs`: frontend contract/illustrative progress and validation.
SQL regression: apply 001 to an isolated Supabase database using reviewed migration tooling, then run 002. Requires existing KBR schema and auth. No production test purchases.
Mandatory DB scenarios with synthetic customers: non-staff access denied, customer A/B isolation; repeated scan, duplicate unit, simultaneous purchases; regular, discounted and multi-drink promo; zero-price/food/cancelled/points redemption excluded; pending and partial Pay Later no stamps, final settlement awards once; online signed-in and guest claim; cancelled pending/completed purchase; exact expiry boundary and month-end; zero prior stamps with launch cutoff; 9/10/18/20 paid drinks; no impact on existing KBR Points; staff scans new and legacy QR; scanner and account cache versions upgrade; atomic redemption and reversal after POS implementation.

## Local database testing (2026-12-21)
Run `npm ci && npm test` inside this directory. The pinned PGlite dependency
runs the real PostgreSQL engine locally in WASM on a **synthetic fixture**, not
on production. Both SQL files execute, including actual stamp triggers. The
fixture models relevant table shapes, claims and legacy link behavior only;
Supabase Auth, all existing production triggers/RPCs, real promo expansion,
concurrent database sessions, receipts and checkout redemption still need
staging/end-to-end validation. No real customer data is copied.

Production read-only aggregate checks confirmed completed receipt units have
category and stable unit IDs suitable for reconciliation; no historical
order-level reward discounts were present, so the discount-allocation edge
case still requires synthetic and real POS testing before launch.

## Payment reminder update
The payment modal uses a compact keypad and adjacent on-demand QR camera on tablet/desktop, stacked on narrow phones. Phone, new 12-digit membership number (prefix 8), and legacy 12-character code use the same field; registration remains phone-only. The numeric ID and QR identify an account, not authorize redemption or sign-in. Both issuance and staff-only lookup are staged, not deployed. Camera permission/device checks and live POS end-to-end tests are still required.
