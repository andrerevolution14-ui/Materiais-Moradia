import {SLUG, RESERVED} from './server/http.js';
import {isPaintPart} from './plaster.js';

// Shared elements (e.g. a door seen from both sides) belong to one room.
export const selectionKey = (room, part) => room + '/' + part;
export const selected = (room, part, drafts) => {
  if (isPaintPart(part)) return null;
  const draft = drafts[selectionKey(room.id, part)];
  return draft ? draft.id : room.selection[part] || null;
};

// An explicit original counts as a choice. Only the renderer treats it
// like the untouched panorama, including the default tap and handle layers.
export function renderSelection(room, part, drafts, compareOriginal = false) {
  if (!room || compareOriginal) return null;
  const id = selected(room, part, drafts);
  return id === room.groups.find(g => g.part === part)?.originalId ? null : id;
}

export function withDraft(drafts, room, part, id) {
  if (isPaintPart(part)) return drafts;
  const before = room.selection[part] || null;
  const next = {...drafts}, key = selectionKey(room.id, part);
  if (id === before) delete next[key];
  else next[key] = {id, before};
  return next;
}

// Only restore still available choices, and never shadow a newer server value.
export function restoreDrafts(rooms, raw) {
  const result = {};
  for (const room of rooms) for (const group of room.groups) {
    if (isPaintPart(group.part)) continue;
    const key = selectionKey(room.id, group.part);
    const item = raw?.[key], saved = room.selection[group.part] || null;
    if (!item || saved !== item.before || saved === item.id) continue;
    if (item.id === null || group.products.some(p => p.id === item.id))
      result[key] = {id:item.id, before:saved};
  }
  return result;
}

// A material may be reachable from several panoramas. Prefer its own room.
export function visitIndex(views, groupsByScene) {
  const items = new Map();
  for (const view of views) for (const group of groupsByScene[view.id]) {
    const key = selectionKey(group.rid, group.g.part);
    const existing = items.get(key);
    if (!existing || (existing.view.room !== group.rid && view.room === group.rid))
      items.set(key, {view, group});
  }
  return items;
}

export function sessionPath(input) {
  const [address, hash] = input.trim().split('#');
  const slug = address.split('?')[0].replace(/\/+$/, '').split('/').pop().toLowerCase();
  if (!SLUG.test(slug) || RESERVED.has(slug)) return null;
  return '/' + slug + (/^[a-z0-9_]+$/.test(hash || '') ? '#' + hash : '');
}
