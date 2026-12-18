import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { neon } from '@neondatabase/serverless';

// Bursts of edits are normal when someone confirms several rooms at once.
const budgets = {
  login: { seconds: 300, max: 10 },
  visit: { seconds: 60, max: 90 },
  edit: { seconds: 60, max: 180 },
  request: { seconds: 60, max: 20 },
};

// Trust the platform's client address only on Vercel. Local development uses
// a single device budget and never trusts arbitrary forwarded addresses.
const localKey = randomBytes(32);
function bucket(request, kind) {
  const ip = process.env.VERCEL && request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim();
  const address = ip && isIP(ip) ? ip : 'local';
  const secret = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || localKey;
  return createHmac('sha256', secret)
    .update('rate/v1:' + kind + ':' + address)
    .digest('hex');
}

const memory = new Map();
function localCount(key, end) {
  const old = memory.get(key);
  const hits = old?.end === end ? old.hits + 1 : 1;
  memory.set(key, { end, hits });
  return hits;
}

const database = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export function postgresCounter(sql) {
  let ready;
  return async (key, end) => {
    ready ??= sql
      .transaction([
        sql.query("SELECT pg_advisory_xact_lock(hashtext('atelier.schema'))"),
        sql.query(`CREATE TABLE IF NOT EXISTS api_rate_limits (
    bucket text PRIMARY KEY, expires bigint NOT NULL, hits integer NOT NULL
  )`),
      ])
      .catch((error) => {
        ready = null;
        throw error;
      });
    await ready;
    // Never move the window backwards if two instances straddle a boundary.
    const [row] = await sql.query(
      `INSERT INTO api_rate_limits AS limits (bucket,expires,hits)
    VALUES ($1,$2,1) ON CONFLICT (bucket) DO UPDATE SET
      hits=CASE WHEN limits.expires < EXCLUDED.expires THEN 1 ELSE limits.hits+1 END,
      expires=greatest(limits.expires,EXCLUDED.expires)
    RETURNING hits`,
      [key, end],
    );
    if (Math.random() < 0.01) {
      await sql.query('DELETE FROM api_rate_limits WHERE expires < extract(epoch FROM now()) - 3600');
    }
    return row.hits;
  };
}

let count;
export async function enforceBudget(request, kind, now = Math.floor(Date.now() / 1000)) {
  count ??= database ? postgresCounter(neon(database)) : localCount;
  const { seconds, max } = budgets[kind];
  const end = now - (now % seconds) + seconds;
  const key = bucket(request, kind);
  const hits = await count(key, end);
  return hits > max ? end - now : 0;
}
