import {randomUUID} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {neon} from '@neondatabase/serverless';
import {sqliteStore} from './localDatabase.js';

/* Neon em produção. SQLite local em Node 22.13+ e compatibilidade com instalações anteriores. */
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sessions (slug text PRIMARY KEY, name text NOT NULL, notes text NOT NULL DEFAULT '',
    allowed jsonb NOT NULL DEFAULT '{}', selections jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS change_requests (id uuid PRIMARY KEY, slug text NOT NULL REFERENCES sessions(slug) ON DELETE CASCADE,
    room text, scene text, text text NOT NULL, status text NOT NULL DEFAULT 'novo', admin_note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS selection_history (
    id bigserial PRIMARY KEY, slug text NOT NULL REFERENCES sessions(slug) ON DELETE CASCADE,
    room text NOT NULL, part text NOT NULL, before_id text, after_id text,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp())`,
  'CREATE INDEX IF NOT EXISTS history_by_session ON selection_history(slug, id DESC)',
  "ALTER TABLE sessions ADD COLUMN IF NOT EXISTS generation text NOT NULL DEFAULT ''",
  'ALTER TABLE change_requests ADD COLUMN IF NOT EXISTS scene text',
  'CREATE INDEX IF NOT EXISTS requests_by_session ON change_requests(slug, created_at DESC)',
];

function neonStore() {
  const sql = neon(url);
  let ready;
  const init = () => (ready ||= (async () => { for (const s of SCHEMA) await sql.query(s); })().catch(e => { ready = null; throw e; }));
  const q = async (text, params = []) => { await init(); return sql.query(text, params); };
  const toSession = r => r && ({ slug: r.slug, name: r.name, generation: r.generation, notes: r.notes, allowed: r.allowed, selections: r.selections, createdAt: r.created_at, updatedAt: r.updated_at });
  const toRequest = r => ({ id: r.id, slug: r.slug, room: r.room, scene: r.scene, text: r.text, status: r.status, adminNote: r.admin_note, createdAt: r.created_at });
  return {
    kind: 'neon',
    async getSession(slug) { return toSession((await q('SELECT * FROM sessions WHERE slug=$1', [slug]))[0]); },
    async listSessions() { return (await q('SELECT * FROM sessions ORDER BY updated_at DESC')).map(toSession); },
    async createSession(s) {
      const r = await q('INSERT INTO sessions (slug,name,notes,allowed,selections,generation) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING *',
        [s.slug, s.name, s.notes || '', JSON.stringify(s.allowed), JSON.stringify(s.selections || {}),randomUUID()]);
      return toSession(r[0]);
    },
    async updateSession(slug, p) {
      const r = await q(`UPDATE sessions SET name=COALESCE($2,name), notes=COALESCE($3,notes), allowed=COALESCE($4,allowed),
        selections=COALESCE($5,selections), updated_at=now() WHERE slug=$1 RETURNING *`,
        [slug, p.name ?? null, p.notes ?? null, p.allowed ? JSON.stringify(p.allowed) : null, p.selections ? JSON.stringify(p.selections) : null]);
      return toSession(r[0]);
    },
    async resetSelections(slug, expectedGeneration) {
      // Reset only the current selections. Keep the customer's catalogue,
      // requests, notes and each prior choice in the consultant's audit log.
      const rows = await q(`WITH prior AS (
        SELECT slug,selections FROM sessions WHERE slug=$1 AND generation=$2 FOR UPDATE
      ), saved AS (
        UPDATE sessions s SET selections='{}'::jsonb, generation=$3, updated_at=clock_timestamp()
        FROM prior p WHERE s.slug=p.slug RETURNING s.*, p.selections AS previous
      ), logged AS (
        INSERT INTO selection_history(slug,room,part,before_id,after_id)
        SELECT saved.slug, r.key, choice.key, choice.value, NULL
        FROM saved CROSS JOIN LATERAL jsonb_each(saved.previous) r
        CROSS JOIN LATERAL jsonb_each_text(r.value) choice WHERE choice.value IS NOT NULL
      ) SELECT * FROM saved`, [slug,expectedGeneration,randomUUID()]);
      return toSession(rows[0]);
    },
    async setSelection(slug, room, part, productId, generation) {
      // Lock the customer's row first so concurrent changes see the real prior value.
      // The decision and its history succeed or roll back as one statement.
      const r = await q(`WITH prior AS (
        SELECT slug, selections #>> ARRAY[$2::text,$3::text] AS prev FROM sessions WHERE slug=$1 AND generation=$5 FOR UPDATE
      ), saved AS (
        UPDATE sessions s SET selections=jsonb_set(s.selections, ARRAY[$2::text],
          CASE WHEN $4::text IS NULL THEN coalesce(s.selections -> $2::text,'{}'::jsonb) - $3::text
          ELSE coalesce(s.selections -> $2::text,'{}'::jsonb) || jsonb_build_object($3::text,$4::text) END,true),
          updated_at=clock_timestamp() FROM prior p WHERE s.slug=p.slug RETURNING s.*,p.prev
      ), logged AS (
        INSERT INTO selection_history(slug,room,part,before_id,after_id)
        SELECT slug,$2::text,$3::text,prev,$4::text FROM saved WHERE prev IS DISTINCT FROM $4::text
      ) SELECT * FROM saved`, [slug, room, part, productId, generation ?? '']);
      return toSession(r[0]);
    },
    async listSelectionHistory(slug) {
      return q(`SELECT room,part,before_id AS "before",after_id AS "after",recorded_at AS "at"
        FROM selection_history WHERE slug=$1 ORDER BY id DESC LIMIT 250`, [slug]);
    },
    async deleteSession(slug) { await q('DELETE FROM sessions WHERE slug=$1', [slug]); },
    async addRequest(slug, x) {
      const id=x.id || randomUUID();
      const r = await q(`WITH inserted AS (
        INSERT INTO change_requests(id,slug,room,scene,text) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (id) DO NOTHING RETURNING *
      ), touched AS (
        UPDATE sessions SET updated_at=now() WHERE slug=$2 AND EXISTS (SELECT 1 FROM inserted)
      ) SELECT * FROM inserted`, [id, slug, x.room, x.scene ?? null, x.text]);
      const row=r[0] || (await q('SELECT * FROM change_requests WHERE slug=$1 AND id=$2',[slug,id]))[0];
      return row ? toRequest(row) : null;
    },
    async listRequests(slug) { return (await q('SELECT * FROM change_requests WHERE slug=$1 ORDER BY created_at DESC', [slug])).map(toRequest); },
    async openRequestCounts() {
      const rows=await q("SELECT slug, count(*)::int AS total FROM change_requests WHERE status='novo' GROUP BY slug");
      return new Map(rows.map(r=>[r.slug,r.total]));
    },
    async updateRequest(id, p) {
      const r = await q('UPDATE change_requests SET status=COALESCE($2,status), admin_note=COALESCE($3,admin_note) WHERE id=$1 RETURNING *', [id, p.status ?? null, p.adminNote ?? null]);
      return r[0] ? toRequest(r[0]) : null;
    },
  };
}

function fileStore() {
  const file = resolve(/*turbopackIgnore: true*/ process.env.DATA_FILE || '.data/store.json');
  let chain = Promise.resolve();
  const load = async () => { try { return JSON.parse(await readFile(/*turbopackIgnore: true*/ file, 'utf8')); } catch (error) { if(error.code!=='ENOENT')throw error; return { sessions: {}, requests: [] }; } };
  const tx = fn => (chain = chain.then(async () => { const db = await load(); const out = await fn(db); await mkdir(resolve(file, '..'), { recursive: true }); await writeFile(file, JSON.stringify(db, null, 1)); return out; }));
  const now = () => new Date().toISOString();
  return {
    kind: 'file',
    getSession: slug => tx(db => db.sessions[slug] || null),
    listSessions: () => tx(db => Object.values(db.sessions).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))),
    createSession: s => tx(db => db.sessions[s.slug] ? null : (db.sessions[s.slug] = { notes: '', selections: {}, ...s, generation:randomUUID(), createdAt: now(), updatedAt: now() })),
    updateSession: (slug, p) => tx(db => { const s = db.sessions[slug]; if (!s) return null; for (const k of ['name', 'notes', 'allowed', 'selections']) if (p[k] !== undefined) s[k] = p[k]; s.updatedAt = now(); return s; }),
    resetSelections: (slug, generation) => tx(db => {
      const s=db.sessions[slug];
      if(!s || (s.generation??'')!==generation)return null;
      const at=now();
      for(const [room,group] of Object.entries(s.selections))for(const [part,before] of Object.entries(group)){
        if(before!=null)(db.history??=[]).unshift({slug,room,part,before,after:null,at});
      }
      s.selections={}; s.generation=randomUUID(); s.updatedAt=at;
      return s;
    }),
    setSelection: (slug, room, part, id, generation) => tx(db => {
      const s=db.sessions[slug];
      if(!s || (generation!==undefined && (s.generation??'')!==generation))return null;
      const group=s.selections[room]??={}, before=group[part]??null;
      if(id===null)delete group[part]; else group[part]=id;
      s.updatedAt=now();
      if(before!==id)(db.history??=[]).unshift({slug,room,part,before,after:id,at:s.updatedAt});
      return s;
    }),
    listSelectionHistory: slug => tx(db => (db.history||[]).filter(r=>r.slug===slug).slice(0,250)),
    deleteSession: slug => tx(db => { delete db.sessions[slug]; db.history=(db.history||[]).filter(r=>r.slug!==slug); db.requests = db.requests.filter(r => r.slug !== slug); }),
    addRequest: (slug, x) => tx(db => {
      const old=db.requests.find(r=>r.id===x.id);
      if(old)return old.slug===slug?old:null;
      const r={id:x.id||randomUUID(),slug,room:x.room,scene:x.scene??null,text:x.text,status:'novo',adminNote:'',createdAt:now()};
      db.requests.unshift(r);
      db.sessions[slug].updatedAt=r.createdAt;
      return r;
    }),
    listRequests: slug => tx(db => db.requests.filter(r => !slug || r.slug === slug)),
    openRequestCounts: () => tx(db => {
      const counts=new Map();
      for(const r of db.requests)if(r.status==='novo')counts.set(r.slug,(counts.get(r.slug)||0)+1);
      return counts;
    }),
    updateRequest: (id, p) => tx(db => { const r = db.requests.find(x => x.id === id); if (!r) return null; if (p.status !== undefined) r.status = p.status; if (p.adminNote !== undefined) r.adminNote = p.adminNote; return r; }),
  };
}

/* Criado só no primeiro uso, para o build não falhar quando as variáveis ainda não estão definidas. */
let impl;
const get = () => {
  if (impl) return impl;
  if (!url && process.env.VERCEL) throw Object.assign(new Error('DATABASE_URL (Neon) não está definido.'), { status: 503 });
  if(url)return (impl=neonStore());
  const sqlite=process.getBuiltinModule?.('node:sqlite');
  return (impl = sqlite ? sqliteStore(sqlite.DatabaseSync) : fileStore());
};
export const store = new Proxy({}, { get: (_, key) => (...args) => get()[key](...args) });
