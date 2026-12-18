import { sessionSlug } from './sessionAddress.js';
import { isFixedPart } from './finishes.js';
import { wardrobeModel } from './suiteWardrobe.js';

// Shared elements (e.g. a door seen from both sides) belong to one room.
export const selectionKey = (room, part) => room + '/' + part;
export const selected = (room, part, drafts) => {
  if (isFixedPart(part, room.id)) return null;
  const draft = drafts[selectionKey(room.id, part)];
  return draft ? draft.id : room.selection[part] || null;
};

// An explicit original counts as a choice. Only the renderer treats it
// like the untouched panorama, including the default tap and handle layers.
export function renderSelection(room, part, drafts, compareOriginal = false) {
  if (!room || compareOriginal) return null;
  const id = selected(room, part, drafts);
  const group = room.groups.find((g) => g.part === part);
  if (id && group?.previousProduct?.id === id.split('#')[0]) return null;
  return id === group?.originalId ? null : id;
}

export function withDraft(drafts, room, part, id) {
  if (isFixedPart(part, room.id)) return drafts;
  const before = room.selection[part] || null;
  const next = { ...drafts },
    key = selectionKey(room.id, part);
  if (id === before) delete next[key];
  else next[key] = { id, before };
  return next;
}

// Only restore still available choices, and never shadow a newer server value.
export function restoreDrafts(rooms, raw) {
  const result = {};
  for (const room of rooms)
    for (const group of room.groups) {
      if (isFixedPart(group.part, room.id)) continue;
      const key = selectionKey(room.id, group.part);
      const item = raw?.[key],
        saved = room.selection[group.part] || null;
      if (!item || saved !== item.before || saved === item.id) continue;
      const model = key === 'suite/wardrobe' ? wardrobeModel(item.id) : item.id;
      if (item.id === null || (model && group.products.some((p) => p.id === model)))
        result[key] = { id: item.id, before: saved };
    }
  return result;
}

// A material may be reachable from several panoramas. Prefer its own room.
export function visitIndex(views, groupsByScene) {
  const items = new Map();
  for (const view of views)
    for (const group of groupsByScene[view.id]) {
      const key = selectionKey(group.rid, group.g.part);
      const existing = items.get(key);
      if (!existing || (existing.view.room !== group.rid && view.room === group.rid))
        items.set(key, { view, group });
    }
  return items;
}

// Progress follows the tour, including consecutive viewpoints of the same room.
export function viewProgress(views, sceneId, groups, rooms, drafts) {
  const pos = views.findIndex((v) => v.id === sceneId);
  const keys = new Set(groups.map(({ rid, g }) => selectionKey(rid, g.part)));
  const count = [...keys].filter((key) => {
    const [rid, part] = key.split('/');
    return !drafts[key] && !!rooms.find((r) => r.id === rid)?.selection?.[part];
  }).length;
  return { count, next: pos >= 0 ? views[pos + 1] : null };
}

export function draftScope(slug, generation) {
  return generation ? slug + ':' + generation : slug;
}

export function sessionPath(input) {
  // A pasted address identifies the session, not the last room visited.
  if (typeof input !== 'string') return null;
  const slug = sessionSlug(input.trim().split(/[?#]/, 1)[0].replace(/\/+$/, '').split('/').pop());
  return slug ? '/' + slug : null;
}
