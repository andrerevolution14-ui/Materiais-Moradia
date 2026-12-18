import { randomUUID } from 'node:crypto';
import { maxSessionRequests, requestDecision } from '../changeRequests.js';

// Acquire the same transaction lock before additive DDL on concurrent cold starts.
const SCHEMA = [
  "SELECT pg_advisory_xact_lock(hashtext('atelier.schema'))",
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

export function postgresStore(sql) {
  let ready;
  const init = () => {
    // All schema changes run in one transaction on a cold start.
    ready ??= sql.transaction(SCHEMA.map((statement) => sql.query(statement))).catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };
  const q = async (text, params = []) => {
    await init();
    return sql.query(text, params);
  };
  const toSession = (r) =>
    r && {
      slug: r.slug,
      name: r.name,
      generation: r.generation,
      notes: r.notes,
      allowed: r.allowed,
      selections: r.selections,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  const toRequest = (r) => ({
    id: r.id,
    slug: r.slug,
    room: r.room,
    scene: r.scene,
    text: r.text,
    status: r.status,
    adminNote: r.admin_note,
    createdAt: r.created_at,
  });
  return {
    kind: 'postgres',
    async getSession(slug) {
      return toSession((await q('SELECT * FROM sessions WHERE slug=$1', [slug]))[0]);
    },
    async listSessions() {
      return (
        await q('SELECT slug,name,selections,updated_at FROM sessions ORDER BY updated_at DESC')
      ).map(toSession);
    },
    async createSession(s) {
      const r = await q(
        'INSERT INTO sessions (slug,name,notes,allowed,selections,generation) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING *',
        [
          s.slug,
          s.name,
          s.notes || '',
          JSON.stringify(s.allowed),
          JSON.stringify(s.selections || {}),
          randomUUID(),
        ],
      );
      return toSession(r[0]);
    },
    async updateSession(slug, p, expectedAllowed) {
      const r = await q(
        `UPDATE sessions SET name=COALESCE($2,name), notes=COALESCE($3,notes), allowed=COALESCE($4,allowed),
        updated_at=clock_timestamp() WHERE slug=$1 AND ($5::jsonb IS NULL OR allowed=$5::jsonb) RETURNING *`,
        [
          slug,
          p.name ?? null,
          p.notes ?? null,
          p.allowed ? JSON.stringify(p.allowed) : null,
          expectedAllowed ? JSON.stringify(expectedAllowed) : null,
        ],
      );
      return toSession(r[0]);
    },
    async resetSelections(slug, expectedGeneration) {
      // Reset only the current selections. Keep the customer's catalogue,
      // requests, notes and each prior choice in the consultant's audit log.
      const rows = await q(
        `WITH prior AS (
        SELECT slug,selections FROM sessions WHERE slug=$1 AND generation=$2 FOR UPDATE
      ), saved AS (
        UPDATE sessions s SET selections='{}'::jsonb, generation=$3, updated_at=clock_timestamp()
        FROM prior p WHERE s.slug=p.slug RETURNING s.*, p.selections AS previous
      ), logged AS (
        INSERT INTO selection_history(slug,room,part,before_id,after_id)
        SELECT saved.slug, r.key, choice.key, choice.value, NULL
        FROM saved CROSS JOIN LATERAL jsonb_each(saved.previous) r
        CROSS JOIN LATERAL jsonb_each_text(r.value) choice WHERE choice.value IS NOT NULL
      ) SELECT * FROM saved`,
        [slug, expectedGeneration, randomUUID()],
      );
      return toSession(rows[0]);
    },
    async setSelection(slug, room, part, productId, generation, expected) {
      // Lock the customer's row first so concurrent changes see the real prior value.
      // The decision and its history succeed or roll back as one statement.
      const r = await q(
        `WITH prior AS (
        SELECT slug, selections #>> ARRAY[$2::text,$3::text] AS prev
        FROM sessions WHERE slug=$1 AND generation=$5
          AND ($6::jsonb IS NULL OR (allowed=$6::jsonb AND (
            selections #>> ARRAY[$2::text,$3::text] IS NOT DISTINCT FROM $7::text
            OR selections #>> ARRAY[$2::text,$3::text] IS NOT DISTINCT FROM $4::text)))
        FOR UPDATE
      ), saved AS (
        UPDATE sessions s SET selections=jsonb_set(s.selections, ARRAY[$2::text],
          CASE WHEN $4::text IS NULL THEN coalesce(s.selections -> $2::text,'{}'::jsonb) - $3::text
          ELSE coalesce(s.selections -> $2::text,'{}'::jsonb) || jsonb_build_object($3::text,$4::text) END,true),
          updated_at=clock_timestamp() FROM prior p WHERE s.slug=p.slug RETURNING s.*,p.prev
      ), logged AS (
        INSERT INTO selection_history(slug,room,part,before_id,after_id)
        SELECT slug,$2::text,$3::text,prev,$4::text FROM saved WHERE prev IS DISTINCT FROM $4::text
      ) SELECT * FROM saved`,
        [
          slug,
          room,
          part,
          productId,
          generation ?? '',
          expected ? JSON.stringify(expected.allowed) : null,
          expected?.previous ?? null,
        ],
      );
      return toSession(r[0]);
    },
    async listSelectionHistory(slug) {
      return q(
        `SELECT room,part,before_id AS "before",after_id AS "after",recorded_at AS "at"
        FROM selection_history WHERE slug=$1 ORDER BY id DESC LIMIT 250`,
        [slug],
      );
    },
    async deleteSession(slug) {
      await q('DELETE FROM sessions WHERE slug=$1', [slug]);
    },
    async addRequest(slug, x) {
      await init();
      const id = x.id || randomUUID();
      // Separate statements give the quota check a fresh snapshot after
      // waiting for an earlier submission. Neon sends the batch in one trip.
      const [, rows] = await sql.transaction(
        [
          sql.query("SELECT pg_advisory_xact_lock(hashtext('atelier.request'),hashtext($1))", [slug]),
          sql.query(
            `WITH target AS (
          SELECT slug,generation FROM sessions WHERE slug=$2 FOR UPDATE
        ), quota AS (
          SELECT count(*)::int AS total FROM change_requests WHERE slug=$2
        ), inserted AS (
          INSERT INTO change_requests(id,slug,room,scene,text)
          SELECT $1::uuid,t.slug,$3,$4,$5 FROM target t CROSS JOIN quota
          WHERE ($6::text IS NULL OR t.generation=$6) AND quota.total<$7::int
          ON CONFLICT (id) DO NOTHING RETURNING *
        ), touched AS (
          UPDATE sessions SET updated_at=clock_timestamp() WHERE slug IN (SELECT slug FROM inserted)
        )
        SELECT t.slug,t.generation,quota.total,to_jsonb(i) AS saved,to_jsonb(r) AS previous
        FROM target t CROSS JOIN quota
        LEFT JOIN inserted i ON i.slug=t.slug
        LEFT JOIN change_requests r ON r.slug=t.slug AND r.id=$1::uuid`,
            [id, slug, x.room, x.scene ?? null, x.text, x.generation ?? null, maxSessionRequests],
          ),
        ],
        { isolationLevel: 'ReadCommitted' },
      );
      const row = rows[0];
      if (row?.saved) return { ...toRequest(row.saved), created: true };
      const previous = row?.previous && toRequest(row.previous);
      return requestDecision(row, x, previous, row?.total) ?? { error: 'conflict' };
    },
    async listRequests(slug) {
      return (
        await q('SELECT * FROM change_requests WHERE slug=$1 ORDER BY created_at DESC', [slug])
      ).map(toRequest);
    },
    async openRequestCounts() {
      const rows = await q(
        "SELECT slug, count(*)::int AS total FROM change_requests WHERE status='novo' GROUP BY slug",
      );
      return new Map(rows.map((r) => [r.slug, r.total]));
    },
    async updateRequest(id, p) {
      const r = await q(
        'UPDATE change_requests SET status=COALESCE($2,status), admin_note=COALESCE($3,admin_note) WHERE id=$1 RETURNING *',
        [id, p.status ?? null, p.adminNote ?? null],
      );
      return r[0] ? toRequest(r[0]) : null;
    },
  };
}
