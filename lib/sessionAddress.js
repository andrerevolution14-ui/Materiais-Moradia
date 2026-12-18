export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export const RESERVED = new Set(['admin', 'api', '_next', 'legacy', 'static', 'public', '3d']);
const fold = (input) => input.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export const slugify = (s) =>
  fold(String(s))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

// Normalize a single path segment. Reject embedded separators and malformed
// escapes instead of accidentally admitting another customer's address.
export function sessionSlug(segment) {
  if (typeof segment !== 'string') return null;
  let decoded;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return null;
  }
  const slug = fold(decoded).replace(/[\s\u200b-\u200d\ufeff]+/gu, '');
  return SLUG.test(slug) && !RESERVED.has(slug) ? slug : null;
}
