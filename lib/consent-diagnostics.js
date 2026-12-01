// Browser-reported diagnostics only. Never used as authorization or sent to ad platforms.
const statuses = new Set(["cmp_not_ready", "receipt_invalid", "stored_marketing_granted", "stored_marketing_denied", "no_stored_choice", "internal", "outside_banner_region", "gpc_denied", "diagnostic_error"]);
const states = new Set(["allowed", "not_allowed", "denied", "unknown", "internal", "outside_banner_region"]);
function date(value) {
  if (typeof value !== 'string' || value.length > 40) return '';
  const n = Date.parse(value);
  return Number.isFinite(n) && n > 0 && n <= Date.now() + 300000 ? new Date(n).toISOString() : '';
}
export function sanitizeConsentDiagnostics(value = {}) {
  const receipt = typeof value.fs_consent_receipt_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.fs_consent_receipt_id) ? value.fs_consent_receipt_id : '';
  const result = {
    fs_attribution_origin: value.fs_attribution_origin === 'consented_sales_referrer_v3' ? value.fs_attribution_origin : '',
    fs_marketing_state: states.has(value.fs_marketing_state) ? value.fs_marketing_state : '',
    fs_consent_status: statuses.has(value.fs_consent_status) ? value.fs_consent_status : '',
    fs_consent_receipt_id: receipt,
    fs_consent_receipt_at: receipt ? date(value.fs_consent_receipt_at) : '',
    fs_consent_snapshot_at: date(value.fs_consent_snapshot_at)
  };
  return statuses.has(value.fs_consent_status) ? result : {};
}
const recoveryReasons = new Set(['recovery_order_id_mismatch', 'recovery_order_items_unverified', 'recovery_order_amount_unverified', 'recovery_custom_fields_unverified', 'recovery_session_metadata_missing', 'recovery_time_budget', 'recovery_event_age_requires_review', 'recovery_charge_requires_review']);
export function recoveryReviewReason(error) {
  return recoveryReasons.has(error?.message) ? error.message : 'unexpected_error';
}
