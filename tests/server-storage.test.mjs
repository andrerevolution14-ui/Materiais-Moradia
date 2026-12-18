import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { postgresStore } from '../lib/server/postgres.js';
import { sqliteStore } from '../lib/server/localDatabase.js';
import { fileStore } from '../lib/server/fileStore.js';

// Same bound queries as production. PGlite runs PostgreSQL in-process,
// including DDL, jsonb, row locks and transaction rollback.
function localSql(pg) {
  function query(text, values = []) {
    const run = async (client) => (await client.query(text, values)).rows;
    return { run, then: (ok, fail) => run(pg).then(ok, fail) };
  }
  async function transaction(queries) {
    return pg.transaction(async (client) => {
      const result = [];
      for (const statement of queries) result.push(await statement.run(client));
      return result;
    });
  }
  return { query, transaction };
}

async function setup(t, adapter) {
  if (adapter === 'postgres') {
    const pg = new PGlite();
    t.after(() => pg.close());
    return postgresStore(localSql(pg));
  }
  const folder = await mkdtemp(join(tmpdir(), 'domaine-test-'));
  const old = process.env.DATA_FILE;
  process.env.DATA_FILE = join(folder, 'data.json');
  t.after(async () => {
    if (old === undefined) delete process.env.DATA_FILE;
    else process.env.DATA_FILE = old;
    await rm(folder, { recursive: true, force: true });
  });
  return adapter === 'sqlite'
    ? sqliteStore(process.getBuiltinModule('node:sqlite').DatabaseSync)
    : fileStore();
}

for (const adapter of ['postgres', 'sqlite', 'json']) {
  const skip = adapter === 'sqlite' && !process.getBuiltinModule?.('node:sqlite');
  test(adapter + ' · escolhas simultâneas, alteração do catálogo e reposição', { skip }, async (t) => {
    const db = await setup(t, adapter);
    const slug = 'teste',
      allowed = { sala: ['madeira', 'pedra'] };
    const first = await db.createSession({ slug, name: 'Teste', allowed, selections: {} });
    assert.ok(first.generation);
    const save = (value, previous) =>
      db.setSelection(slug, 'sala', 'piso', value, first.generation, { previous, allowed });
    const results = await Promise.all([save('madeira', null), save('pedra', null)]);
    assert.equal(results.filter(Boolean).length, 1);
    const current = (await db.getSession(slug)).selections.sala.piso;
    assert.ok(await save(current, null), 'retry of a completed write');
    assert.equal((await db.listSelectionHistory(slug)).length, 1);
    const next = current === 'madeira' ? 'pedra' : 'madeira';
    assert.ok(await save(next, current));
    await db.updateSession(slug, { allowed: { sala: [next] } }, allowed);
    assert.ok(
      !(await db.updateSession(slug, { allowed: { sala: [] } }, allowed)),
      'stale consultant must not erase the next catalogue',
    );
    assert.ok(!(await save(current, next)), 'availability changed before confirmation');
    const before = await db.getSession(slug);
    assert.equal(before.selections.sala.piso, next);
    const message = {
      room: 'sala',
      scene: 'sala_jantar',
      text: 'Pedido de ensaio',
      generation: first.generation,
      id: randomUUID(),
    };
    const sent = await db.addRequest(slug, message);
    assert.equal(sent.created, true);
    assert.equal((await db.addRequest(slug, message)).created, false);
    assert.equal((await db.addRequest(slug, { ...message, text: 'Alterado' })).error, 'conflict');
    assert.equal((await db.openRequestCounts()).get(slug), 1);
    await db.updateRequest(sent.id, { adminNote: 'Interna', status: 'aprovado' });
    const reset = await db.resetSelections(slug, first.generation);
    assert.deepEqual(reset.selections, {});
    assert.notEqual(reset.generation, first.generation);
    assert.ok(!(await save(current, next)));
    assert.equal((await db.addRequest(slug, { ...message, id: randomUUID() })).error, 'stale');
    assert.equal((await db.listSelectionHistory(slug)).length, 3);
    assert.equal((await db.listRequests(slug))[0].adminNote, 'Interna');
    assert.equal((await db.listSessions()).length, 1);
    await db.deleteSession(slug);
    assert.equal((await db.listRequests(slug)).length, 0);
    assert.equal((await db.listSelectionHistory(slug)).length, 0);
    const named = await db.createSession({
      slug: 'constructor',
      name: 'Ensaio',
      allowed,
      selections: {},
    });
    assert.equal(named.slug, 'constructor');
    assert.equal((await db.getSession(named.slug)).name, 'Ensaio');
    await db.deleteSession(named.slug);
  });
}

test('PostgreSQL partilha o limite entre instâncias e conserva a janela mais recente', async (t) => {
  const { postgresCounter } = await import('../lib/server/rateLimit.js');
  const pg = new PGlite();
  t.after(() => pg.close());
  const a = postgresCounter(localSql(pg));
  const b = postgresCounter(localSql(pg));
  const end = Math.floor(Date.now() / 1000) + 60;
  assert.equal(await a('A', end), 1);
  assert.equal(await b('A', end), 2);
  assert.equal(await a('B', end), 1);
  assert.equal(await b('A', end + 60), 1);
  assert.equal(await a('A', end), 2);
  assert.equal(await b('A', end + 60), 3);
});
