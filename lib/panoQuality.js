/* Keep decoded images bounded: compressed WebP size is not its memory cost. */
export class BudgetCache {
  constructor(budget, maxEntries = 48) { this.budget = budget; this.maxEntries = maxEntries; this.entries = new Map(); this.bytes = 0; }
  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key); this.entries.set(key, entry); return entry.value;
  }
  set(key, value, bytes = 0) {
    this.delete(key); this.entries.set(key, {value, bytes}); this.bytes += bytes;
    while (this.bytes > this.budget || this.entries.size > this.maxEntries) this.delete(this.entries.keys().next().value);
    return value;
  }
  delete(key) { const entry = this.entries.get(key); if (entry) this.bytes -= entry.bytes; this.entries.delete(key); }
}

/* Safari does not need Canvas.filter for photographic material overlays. */
export function panoramaWidth(maxTextureSize, constrained = false) {
  const limit = Math.min(maxTextureSize || 0, constrained ? 4096 : 5760);
  return limit >= 4096 ? 4096 + (limit >= 5760 ? 1664 : 0) : limit >= 2048 ? 2048 : 0;
}

export function maskThreshold(mask) {
  let peak = 0;
  for (let i = 0; i < mask.length; i += 4) peak = Math.max(peak, mask[i]);
  // Thin hardware remains selectable after the navigation mask is downsampled.
  return Math.max(8, Math.min(128, peak * 0.5));
}
