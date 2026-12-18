import { randomUUID } from 'node:crypto';
import { requestDecision } from '../changeRequests.js';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// Local compatibility for Node runtimes without SQLite. Single process only.
export function fileStore() {
  const file = resolve(/*turbopackIgnore: true*/ process.env.DATA_FILE || '.data/store.json');
  let chain = Promise.resolve();
  const load = async () => {
    try {
      const data = JSON.parse(await readFile(/*turbopackIgnore: true*/ file, 'utf8'));
      // A slug is a user-defined key. Never look up inherited object properties.
      data.sessions = Object.assign(Object.create(null), data.sessions);
      data.requests ??= [];
      return data;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return { sessions: Object.create(null), requests: [] };
    }
  };
  // A failed operation must not poison future reads. Publish completed writes
  // with an atomic rename so interruption cannot truncate the previous file.
  const tx = (fn, write = true) => {
    const operation = chain.then(async () => {
      const db = await load();
      const out = await fn(db);
      if (write) {
        const temp = file + '.' + randomUUID() + '.tmp';
        await mkdir(resolve(file, '..'), { recursive: true, mode: 0o700 });
        try {
          await writeFile(temp, JSON.stringify(db, null, 1), { mode: 0o600, flag: 'wx' });
          await rename(temp, file);
        } finally {
          await unlink(temp).catch(() => {});
        }
      }
      return out;
    });
    chain = operation.catch(() => {});
    return operation;
  };
  const now = () => new Date().toISOString();
  return {
    kind: 'file',
    getSession: (slug) =>
      tx((db) => (Object.hasOwn(db.sessions, slug) ? db.sessions[slug] : null), false),
    listSessions: () =>
      tx(
        (db) => Object.values(db.sessions).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        false,
      ),
    createSession: (s) =>
      tx((db) =>
        db.sessions[s.slug]
          ? null
          : (db.sessions[s.slug] = {
              notes: '',
              selections: {},
              ...s,
              generation: randomUUID(),
              createdAt: now(),
              updatedAt: now(),
            }),
      ),
    updateSession: (slug, p, expectedAllowed) =>
      tx((db) => {
        const s = db.sessions[slug];
        if (!s || (expectedAllowed && JSON.stringify(s.allowed) !== JSON.stringify(expectedAllowed)))
          return null;
        for (const k of ['name', 'notes', 'allowed']) if (p[k] !== undefined) s[k] = p[k];
        s.updatedAt = now();
        return s;
      }),
    resetSelections: (slug, generation) =>
      tx((db) => {
        const s = db.sessions[slug];
        if (!s || (s.generation ?? '') !== generation) return null;
        const at = now();
        for (const [room, group] of Object.entries(s.selections))
          for (const [part, before] of Object.entries(group)) {
            if (before != null)
              (db.history ??= []).unshift({ slug, room, part, before, after: null, at });
          }
        s.selections = {};
        s.generation = randomUUID();
        s.updatedAt = at;
        return s;
      }),
    setSelection: (slug, room, part, id, generation, expected) =>
      tx((db) => {
        const s = db.sessions[slug];
        if (!s || (generation !== undefined && (s.generation ?? '') !== generation)) return null;
        const group = (s.selections[room] ??= {}),
          before = group[part] ?? null;
        if (
          expected &&
          ((before !== expected.previous && before !== id) ||
            JSON.stringify(s.allowed) !== JSON.stringify(expected.allowed))
        )
          return null;
        if (id === null) delete group[part];
        else group[part] = id;
        s.updatedAt = now();
        if (before !== id)
          (db.history ??= []).unshift({ slug, room, part, before, after: id, at: s.updatedAt });
        return s;
      }),
    listSelectionHistory: (slug) =>
      tx((db) => (db.history || []).filter((r) => r.slug === slug).slice(0, 250), false),
    deleteSession: (slug) =>
      tx((db) => {
        delete db.sessions[slug];
        db.history = (db.history || []).filter((r) => r.slug !== slug);
        db.requests = db.requests.filter((r) => r.slug !== slug);
      }),
    addRequest: (slug, x) =>
      tx((db) => {
        const session = Object.hasOwn(db.sessions, slug) && db.sessions[slug];
        const id = x.id || randomUUID();
        const existing = db.requests.find((r) => r.id === id);
        const total = db.requests.reduce((n, r) => n + Number(r.slug === slug), 0);
        const decision = requestDecision(session, x, existing, total);
        if (decision) return decision;
        const r = {
          id,
          slug,
          room: x.room,
          scene: x.scene ?? null,
          text: x.text,
          status: 'novo',
          adminNote: '',
          createdAt: now(),
        };
        db.requests.unshift(r);
        session.updatedAt = r.createdAt;
        return { ...r, created: true };
      }),
    listRequests: (slug) => tx((db) => db.requests.filter((r) => r.slug === slug), false),
    openRequestCounts: () =>
      tx((db) => {
        const counts = new Map();
        for (const r of db.requests)
          if (r.status === 'novo') counts.set(r.slug, (counts.get(r.slug) || 0) + 1);
        return counts;
      }, false),
    updateRequest: (id, p) =>
      tx((db) => {
        const r = db.requests.find((x) => x.id === id);
        if (!r) return null;
        if (p.status !== undefined) r.status = p.status;
        if (p.adminNote !== undefined) r.adminNote = p.adminNote;
        return r;
      }),
  };
}
