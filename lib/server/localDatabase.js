import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { requestDecision } from '../changeRequests.js';

// Local only. Import the old file once, including existing selections and
// consultant notes. Never write back to the original JSON or reimport deletions.
export function sqliteStore(DatabaseSync) {
  const legacy = resolve(/*turbopackIgnore: true*/ process.env.DATA_FILE || '.data/store.json');
  const file = legacy.replace(/\.json$/i, '') + '.sqlite';
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const now = () => new Date().toISOString();
  const insertSession = (s) =>
    db.prepare('INSERT INTO sessions(slug, data) VALUES (?,?)').run(s.slug, JSON.stringify(s));
  const insertRequest = (r) =>
    db
      .prepare(
        `INSERT INTO change_requests(id,slug,room,scene,text,status,adminNote,createdAt)
    VALUES(?,?,?,?,?,?,?,?)`,
      )
      .run(
        r.id,
        r.slug,
        r.room ?? null,
        r.scene ?? null,
        r.text,
        r.status || 'novo',
        r.adminNote || '',
        r.createdAt || now(),
      );
  transaction(() => {
    if (db.prepare('PRAGMA user_version').get().user_version) return;
    db.exec(`CREATE TABLE sessions(slug TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE change_requests(
        id TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES sessions(slug) ON DELETE CASCADE,
        room TEXT, scene TEXT, text TEXT NOT NULL, status TEXT NOT NULL, adminNote TEXT NOT NULL, createdAt TEXT NOT NULL
      );
      CREATE INDEX requests_by_session ON change_requests(slug,createdAt DESC);`);
    let source;
    try {
      source = readFileSync(/*turbopackIgnore: true*/ legacy, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (source !== undefined) {
      const db0 = JSON.parse(source);
      for (const s of Object.values(db0.sessions)) insertSession(s);
      for (const r of db0.requests || []) insertRequest(r);
    }
    db.exec('PRAGMA user_version=1');
  });
  db.exec(`CREATE TABLE IF NOT EXISTS selection_history (
    id INTEGER PRIMARY KEY, slug TEXT NOT NULL REFERENCES sessions(slug) ON DELETE CASCADE,
    room TEXT NOT NULL, part TEXT NOT NULL, prev TEXT, product TEXT, at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS history_by_session ON selection_history(slug,id DESC);`);
  const getSession = (slug) => {
    const row = db.prepare('SELECT data FROM sessions WHERE slug=?').get(slug);
    return row ? JSON.parse(row.data) : null;
  };
  const save = (s) => {
    s.updatedAt = now();
    db.prepare('UPDATE sessions SET data=? WHERE slug=?').run(JSON.stringify(s), s.slug);
    return s;
  };
  return {
    kind: 'sqlite',
    getSession,
    listSessions: () =>
      db
        .prepare("SELECT data FROM sessions ORDER BY json_extract(data,'$.updatedAt') DESC")
        .all()
        .map((row) => JSON.parse(row.data)),
    createSession: (input) =>
      transaction(() => {
        if (getSession(input.slug)) return null;
        const s = {
          notes: '',
          selections: {},
          ...input,
          generation: randomUUID(),
          createdAt: now(),
          updatedAt: now(),
        };
        insertSession(s);
        return s;
      }),
    updateSession: (slug, patch, expectedAllowed) =>
      transaction(() => {
        const s = getSession(slug);
        if (!s) return null;
        if (expectedAllowed && JSON.stringify(s.allowed) !== JSON.stringify(expectedAllowed))
          return null;
        for (const k of ['name', 'notes', 'allowed']) if (patch[k] !== undefined) s[k] = patch[k];
        return save(s);
      }),
    resetSelections: (slug, generation) =>
      transaction(() => {
        const s = getSession(slug);
        if (!s || (s.generation ?? '') !== generation) return null;
        const insert = db.prepare(
          'INSERT INTO selection_history(slug,room,part,prev,product,at) VALUES (?,?,?,?,NULL,?)',
        );
        const at = now();
        for (const [room, group] of Object.entries(s.selections))
          for (const [part, before] of Object.entries(group)) {
            if (before != null) insert.run(slug, room, part, before, at);
          }
        s.selections = {};
        s.generation = randomUUID();
        return save(s);
      }),
    setSelection: (slug, room, part, id, generation, expected) =>
      transaction(() => {
        const s = getSession(slug);
        if (!s || (generation !== undefined && (s.generation ?? '') !== generation)) return null;
        const group = (s.selections[room] ??= {});
        const before = group[part] ?? null;
        if (
          expected &&
          ((before !== expected.previous && before !== id) ||
            JSON.stringify(s.allowed) !== JSON.stringify(expected.allowed))
        )
          return null;
        if (before !== id)
          db.prepare(
            'INSERT INTO selection_history(slug,room,part,prev,product,at) VALUES (?,?,?,?,?,?)',
          ).run(slug, room, part, before, id, now());
        if (id === null) delete group[part];
        else group[part] = id;
        return save(s);
      }),
    listSelectionHistory: (slug) =>
      db
        .prepare(
          `SELECT room,part,prev AS "before",product AS "after",at
      FROM selection_history WHERE slug=? ORDER BY id DESC LIMIT 250`,
        )
        .all(slug),
    deleteSession: (slug) => db.prepare('DELETE FROM sessions WHERE slug=?').run(slug),
    addRequest: (slug, x) =>
      transaction(() => {
        const session = getSession(slug);
        const id = x.id || randomUUID();
        const existing = db.prepare('SELECT * FROM change_requests WHERE id=?').get(id);
        const { total } = db
          .prepare('SELECT count(*) AS total FROM change_requests WHERE slug=?')
          .get(slug);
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
        insertRequest(r);
        save(session);
        return { ...r, created: true };
      }),
    listRequests: (slug) =>
      db
        .prepare('SELECT * FROM change_requests WHERE slug=? ORDER BY createdAt DESC,rowid DESC')
        .all(slug),
    openRequestCounts: () =>
      new Map(
        db
          .prepare(
            "SELECT slug, count(*) AS total FROM change_requests WHERE status='novo' GROUP BY slug",
          )
          .all()
          .map((r) => [r.slug, r.total]),
      ),
    updateRequest: (id, p) =>
      db
        .prepare(
          'UPDATE change_requests SET status=coalesce(?,status),adminNote=coalesce(?,adminNote) WHERE id=? RETURNING *',
        )
        .get(p.status ?? null, p.adminNote ?? null, id),
  };
}
