import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sqliteStore } from '../lib/server/localDatabase.js';
import { slugify, sessionSlug } from '../lib/sessionAddress.js';
import { sessionPath, renderSelection, draftScope } from '../lib/visit.js';
import { viewFor, defaultAllowed, selectionCount } from '../lib/catalog.server.js';

test('O endereço digitado pelo cliente coincide com o criado pelo consultor', () => {
  for (const name of ['Inês', 'Ângelo', 'MÁRÍO']) assert.equal(sessionPath(name), '/' + slugify(name));
});

test('As escolhas e o histórico pertencem só ao cliente, incluindo após reabrir a aplicação', (t) => {
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  if (!sqlite) return t.skip('SQLite requer Node 22.13+');
  const dir = mkdtempSync(join(tmpdir(), 'atelier-')),
    original = process.env.DATA_FILE;
  process.env.DATA_FILE = join(dir, 'store.json');
  t.after(() => {
    if (original === undefined) delete process.env.DATA_FILE;
    else process.env.DATA_FILE = original;
    rmSync(dir, { recursive: true, force: true });
  });
  const a = sqliteStore(sqlite.DatabaseSync);
  for (const slug of ['a', 'b']) a.createSession({ name: slug, slug, allowed: {} });
  a.setSelection('a', 'suite', 'wardrobe', 'primeiro');
  a.setSelection('b', 'suite', 'wardrobe', 'outro');
  a.setSelection('a', 'suite', 'wardrobe', 'segundo');
  a.setSelection('a', 'suite', 'wardrobe', 'segundo');
  a.setSelection('a', 'suite', 'wardrobe', null);
  const reopened = sqliteStore(sqlite.DatabaseSync);
  assert.deepEqual(
    reopened.listSelectionHistory('a').map((r) => [r.before, r.after]),
    [
      ['segundo', null],
      ['primeiro', 'segundo'],
      [null, 'primeiro'],
    ],
  );
  assert.equal(reopened.getSession('b').selections.suite.wardrobe, 'outro');
  assert.equal(reopened.listSelectionHistory('b').length, 1);
  assert.equal(reopened.getSession('a').selections.suite.wardrobe, undefined);
  assert.equal(reopened.setSelection('ausente', 'suite', 'wardrobe', 'teste'), null);
  reopened.deleteSession('a');
  assert.equal(reopened.listSelectionHistory('a').length, 0);
  assert.equal(reopened.listSelectionHistory('b').length, 1);
});

test('O catálogo novo conserva os registos anteriores e só o consultor vê notas internas', () => {
  const s = {
    slug: 'a',
    name: 'A',
    notes: 'Privado',
    allowed: defaultAllowed(),
    selections: {
      cozinha: { 'floor-wet': 'urban-bege-60' },
      sala: { 'floor-dry': 'floor-lagos', 'wall-paint': 'paint-sage' },
    },
  };
  const copy = structuredClone(s);
  const data = viewFor(s);
  assert.ok(!('notes' in data));
  assert.equal(viewFor(s, { admin: true }).notes, s.notes);
  assert.equal(data.archived.length, 1);
  assert.equal(selectionCount(s), 2);
  const sala = data.rooms.find((r) => r.id === 'sala');
  const floor = sala.groups.find((g) => g.part === 'floor-dry');
  assert.equal(sala.selection['floor-dry'], 'floor-lagos');
  assert.equal(floor.previousProduct?.id, 'floor-lagos');
  assert.equal(renderSelection(sala, 'floor-dry', {}), null);
  assert.ok(!floor.products.some((p) => p.id === 'floor-lagos'));
  assert.deepEqual(copy, s);
});

test('A identidade da aplicação inclui os ícones de instalação e o favicon', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest'));
  for (const { src, sizes } of [
    ...manifest.icons,
    { src: '/icons/apple-touch-icon.png', sizes: '180x180' },
  ]) {
    const png = readFileSync('public' + src.split('?')[0]);
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
  }
  assert.equal(readFileSync('public/favicon.ico').readUInt16LE(4), 4);
});

test('Nomes, links copiados e acentos decompostos identificam a mesma sessão', () => {
  for (const name of ['André', 'Bento', 'Mário', 'Ângela']) {
    const slug = slugify(name);
    for (const input of [
      name.toUpperCase(),
      name.toLowerCase(),
      name.normalize('NFD'),
      encodeURIComponent(name),
      name.split('').join(' '),
    ]) {
      assert.equal(sessionSlug(input), slug);
      assert.equal(sessionPath('  ' + input + '  '), '/' + slug);
      assert.equal(sessionPath('https://example.test/' + input + '/#cozinha'), '/' + slug);
    }
  }
  for (const bad of [
    '%',
    '%2Fnome',
    'ÁDMIN',
    'A P I',
    'outra%2Fsessao',
    '../foo',
    'a?b',
    'ab#cd',
    '%00',
  ])
    assert.equal(sessionSlug(bad), null);
});

test('A reposição é individual, conserva o histórico e impede gravações de separadores anteriores', (t) => {
  const sqlite = process.getBuiltinModule?.('node:sqlite');
  if (!sqlite) return t.skip('SQLite requer Node 22.13+');
  const dir = mkdtempSync(join(tmpdir(), 'reset-')),
    file = process.env.DATA_FILE;
  process.env.DATA_FILE = join(dir, 'local.json');
  t.after(() => {
    if (file === undefined) delete process.env.DATA_FILE;
    else process.env.DATA_FILE = file;
    rmSync(dir, { recursive: true, force: true });
  });
  const db = sqliteStore(sqlite.DatabaseSync);
  const a = db.createSession({
    name: 'A',
    slug: 'a',
    notes: 'interno',
    allowed: defaultAllowed(),
    selections: { cozinha: { 'floor-wet': 'urban-bege-60' }, sala: { 'floor-dry': 'floor-lagos' } },
  });
  const b = db.createSession({
    name: 'B',
    slug: 'b',
    allowed: {},
    selections: { suite: { porta: 'natural' } },
  });
  const next = db.resetSelections('a', a.generation);
  assert.notEqual(draftScope('a', next.generation), draftScope('a', a.generation));
  assert.notEqual(draftScope('a', next.generation), draftScope('a'));
  assert.equal(next.notes, a.notes);
  assert.deepEqual(next.allowed, a.allowed);
  assert.deepEqual(next.selections, {});
  assert.equal(viewFor(next).archived.length, 0);
  assert.ok(viewFor(next).rooms.every((room) => Object.keys(room.selection).length === 0));
  assert.equal(db.listSelectionHistory('a').length, 2);
  assert.ok(db.listSelectionHistory('a').every((row) => row.before && row.after === null));
  assert.equal(db.setSelection('a', 'sala', 'floor-dry', 'antigo', a.generation), null);
  assert.equal(db.resetSelections('a', a.generation), null);
  assert.ok(db.setSelection('a', 'sala', 'floor-dry', 'novo', next.generation));
  assert.deepEqual(db.getSession('b'), b);
  assert.equal(db.listSelectionHistory('b').length, 0);
});
