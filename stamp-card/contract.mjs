// Shared frontend QR contract (no personal information or login credential).
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export function parseCardQr(value) {
  const match = new RegExp('^KBR-CARD:('+UUID+')$','i').exec(String(value??'').trim());
  return match ? 'KBR-CARD:'+match[1].toLowerCase() : null;
}
// Presentation only; server snapshot and redemption are authoritative.
export function cardStatus(card, now=Date.now()) {
  if (card.redeemedAt) return 'redeemed';
  if (!Number.isFinite(Date.parse(card.expiresAt)) || Date.parse(card.expiresAt)<=now) return 'expired';
  return Number(card.stamps)>=9?'ready':'collecting';
}
export function groupStamps(count) {
  if (!Number.isSafeInteger(count)||count<0) throw new TypeError('Invalid stamp count');
  return {ready:Math.floor(count/9),remaining:count%9};
}
