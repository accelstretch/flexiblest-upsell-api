# Zero Tension member-library checkout

PayPro product 140729 is a separate USD77 one-time member-library purchase.
It grants existing Kajabi offer 2150621466 using the existing activation URL.
Product 133573 and its USD57 funnel pricing/reporting remain unchanged.

The signed IPN handler excludes 140729 by product ID before any upsell or
advertising classification, including allowlisted diagnostic tests. The financial
wrapper independently excludes it before Cometly custom events. No new keys or
credentials are required. The checkout must use the standard hosted template,
with no Cometly or Meta pixels or redirect through the advertising funnel.

Every live notification reads the latest authenticated PayPro order snapshot.
It must match the order, email and sole product; test orders never grant access.
Redis stores source member_library and current net/refund balance amounts at
paypro:member-library:v1:order:ORDER_ID. These records are internal only.
PayPro remains the authoritative financial record. Existing Kajabi grant
idempotency is reused; a busy grant requests a retry.

## Shared-offer refund safety

Kajabi's revoke webhook revokes the whole offer, not an individual PayPro
purchase. New-product refunds/chargebacks therefore retain access and enqueue
an access review in Redis set paypro:member-library:v1:access-review, with a
structured warning in runtime logs. A persistent hashed-customer protection
marker also prevents a later 133573 refund from revoking a library purchaser's
shared offer. Review and reconcile remaining independent entitlements before
any manual revocation. This is intentionally conservative: revocation for these
cases is not automated. Partial refunds also enter review. No payment/refund
transaction is initiated by this handler.

## Verification

Run node --test tests/*.test.mjs. Tests use synthetic identities, mocked PayPro,
Redis and Kajabi, prohibit new-product advertising requests, exercise duplicate
and worker deliveries, signatures, test mode, refunds, delayed notifications,
shared-offer protection, and financial wrapper exclusion.
