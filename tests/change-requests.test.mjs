import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  requestInput,
  sameRequest,
  publicRequest,
  requestLocation,
  maxSessionRequests,
} from '../lib/changeRequests.js';
import { sqliteStore } from '../lib/server/localDatabase.js';
const views = [
  { room: 'cozinha', id: 'cozinha', title: 'Cozinha' },
  { room: 'sotao', id: 'sotao_bilhar', title: 'Zona de bilhar' },
  { room: 'sotao', id: 'sotao_chegada', title: 'Patamar' },
];
const example = {
  room: 'cozinha',
  scene: 'cozinha',
  text: 'Gostava de uma ilha na cozinha.\nCom dois bancos.',
  id: randomUUID(),
};

test('O pedido identifica a vista e a divisão certas, mesmo se o catálogo não tiver produtos', () => {
  assert.deepEqual(requestInput({ ...example, text: ' ' + example.text + ' ' }, views), example);
  for (const field of [
    { room: null },
    { room: 'outra' },
    { scene: 'sotao_bilhar' },
    { text: '    ' },
    { text: 'a'.repeat(2001) },
    { id: 'invalid' },
    { text: 42 },
    { generation: null },
    { generation: 2 },
    { generation: 'x'.repeat(65) },
  ]) {
    assert.ok(requestInput({ ...example, ...field }, views).error);
  }
  assert.equal(requestInput({ ...example, scene: undefined }, views).scene, null);
  assert.equal(requestInput({ ...example, generation: '' }, views).generation, '');
  assert.equal(requestInput({ ...example, id: example.id.toUpperCase() }, views).id, example.id);
  assert.ok(requestInput({ ...example, text: 'a'.repeat(2000) }, views).text);
  assert.equal(
    requestLocation({ room: 'sotao', scene: 'sotao_bilhar' }, [{ id: 'sotao', title: 'Sótão' }], views),
    'Sótão · Zona de bilhar',
  );
  assert.equal(requestLocation({ room: 'sotao' }, [{ id: 'sotao', title: 'Sótão' }], views), 'Sótão');
  assert.equal(requestLocation({ room: null }, [], views), 'Geral');
});
test('A resposta ao cliente não contém notas do consultor', () => {
  const r = publicRequest({
    ...example,
    slug: 'demo',
    status: 'novo',
    createdAt: '2026-12-13',
    adminNote: 'Interna',
  });
  assert.deepEqual(r, { ...example, status: 'novo', createdAt: '2026-12-13' });
  assert.ok(sameRequest(r, example));
  assert.ok(!sameRequest(r, { ...example, scene: 'sotao_chegada' }));
});
const sqlite = process.getBuiltinModule?.('node:sqlite');
test(
  'SQLite mantém os dados antigos, separa clientes e não duplica o pedido ao repetir o envio',
  { skip: !sqlite },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'domaine-requests-'));
    const original = process.env.DATA_FILE;
    process.env.DATA_FILE = join(dir, 'store.json');
    t.after(() => {
      if (original === undefined) delete process.env.DATA_FILE;
      else process.env.DATA_FILE = original;
      rmSync(dir, { recursive: true, force: true });
    });
    const a = {
      slug: 'a',
      name: 'A',
      selections: { cozinha: { frente: 'branco' } },
      allowed: {},
      updatedAt: new Date().toISOString(),
    };
    const old = JSON.stringify({
      sessions: { a },
      requests: [{ slug: 'a', room: null, id: randomUUID(), text: 'Pedido geral', status: 'novo' }],
    });
    writeFileSync(process.env.DATA_FILE, old);
    const db = sqliteStore(sqlite.DatabaseSync);
    assert.ok(existsSync(join(dir, 'store.sqlite')));
    assert.deepEqual(db.getSession('a'), a);
    db.createSession({ slug: 'b', name: 'B', allowed: {} });
    const first = db.addRequest('a', example);
    assert.equal(db.addRequest('a', example).id, first.id);
    assert.equal(db.listRequests('a').length, 2);
    assert.equal(db.openRequestCounts().get('a'), 2);
    assert.equal(db.listRequests('b').length, 0);
    db.updateRequest(first.id, { status: 'em análise', adminNote: 'Interna' });
    assert.equal(db.openRequestCounts().get('a'), 1);
    db.setSelection('a', 'cozinha', 'puxador', 'preto');
    const reopened = sqliteStore(sqlite.DatabaseSync);
    const saved = reopened.listRequests('a').find((r) => r.id === first.id);
    assert.equal(saved.status, 'em análise');
    assert.equal(saved.adminNote, 'Interna');
    assert.equal(saved.text, example.text);
    assert.deepEqual(reopened.getSession('a').selections.cozinha, {
      frente: 'branco',
      puxador: 'preto',
    });
    assert.equal(readFileSync(process.env.DATA_FILE, 'utf8'), old);
    reopened.deleteSession('a');
    assert.equal(sqliteStore(sqlite.DatabaseSync).listRequests('a').length, 0);
    assert.equal(db.listSessions().length, 1);
  },
);

test(
  'A geração, a quota e a repetição do pedido são verificadas na mesma operação',
  { skip: !sqlite },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'domaine-requests-'));
    const original = process.env.DATA_FILE;
    process.env.DATA_FILE = join(dir, 'store.json');
    t.after(() => {
      if (original === undefined) delete process.env.DATA_FILE;
      else process.env.DATA_FILE = original;
      rmSync(dir, { recursive: true, force: true });
    });
    const db = sqliteStore(sqlite.DatabaseSync);
    const second = sqliteStore(sqlite.DatabaseSync);
    const a = db.createSession({ slug: 'a', name: 'A', allowed: {} });
    const b = db.createSession({ slug: 'b', name: 'B', allowed: {} });
    const input = { ...example, generation: a.generation };
    assert.deepEqual(db.addRequest('missing', input), { error: 'missing' });
    const [first, replay] = await Promise.all(
      [db, second].map(async (handle) => handle.addRequest('a', input)),
    );
    assert.equal(first.created, true);
    assert.equal(replay.created, false);
    assert.equal(first.id, replay.id);
    assert.deepEqual(db.addRequest('a', { ...input, text: 'Pedido diferente' }), { error: 'conflict' });
    assert.deepEqual(second.addRequest('b', { ...input, generation: b.generation }), {
      error: 'conflict',
    });
    assert.equal(db.listRequests('b').length, 0);

    assert.equal(maxSessionRequests, 50);
    for (let i = 1; i < maxSessionRequests - 1; i++) {
      assert.ok(db.addRequest('a', { ...input, id: randomUUID() }).created);
    }
    const last = [db, second].map((handle) => handle.addRequest('a', { ...input, id: randomUUID() }));
    assert.equal(last[0].created, true);
    assert.deepEqual(last[1], { error: 'limit' });
    assert.equal(db.addRequest('a', input).created, false);
    assert.equal(db.listRequests('a').length, maxSessionRequests);
    assert.ok(db.addRequest('b', { ...input, id: randomUUID(), generation: b.generation }).created);

    const change = { ...input, id: randomUUID(), generation: b.generation };
    const renewed = db.resetSelections('b', b.generation);
    assert.deepEqual(second.addRequest('b', change), { error: 'stale' });
    assert.ok(second.addRequest('b', { ...change, generation: renewed.generation }).created);
    assert.equal(db.listRequests('b').length, 2);
  },
);
