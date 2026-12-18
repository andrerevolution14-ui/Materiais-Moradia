import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  changeAvailability,
  customerSelections,
  defaultAllowed,
  roomCatalog,
  validateSelection,
  viewFor,
} from '../lib/catalog.server.js';
import { matchingRooms } from '../lib/materials.js';
import { restoreDrafts } from '../lib/visit.js';

const visit = () => ({ slug: 'teste', name: 'Teste', allowed: defaultAllowed(), selections: {} });
const group = (data, room, part) =>
  data.rooms.find((r) => r.id === room)?.groups.find((g) => g.part === part);
const available = (session, room, product, on) => ({
  ...session,
  allowed: changeAvailability(session, { room, product, on }),
});

test('As sessões antigas recebem o catálogo atualizado e respeitam as exclusões explícitas por divisão', () => {
  const room = 'wc-comum',
    product = 'piso-carrara',
    part = 'floor-wet';
  for (const allowed of [{}, { [room]: [] }, defaultAllowed()]) {
    const session = { ...visit(), allowed };
    const initial = structuredClone(session);
    assert.ok(validateSelection(session, room, part, product));
    const off = available(session, room, product, false);
    const customer = viewFor(off);
    assert.ok(!group(customer, room, part).products.some((p) => p.id === product));
    assert.equal(validateSelection(off, room, part, product), false);
    assert.ok(validateSelection(off, 'wc-suite', part, product));
    assert.deepEqual(
      matchingRooms(customer.rooms, 'wc-suite', part, product).map((r) => r.id),
      ['wc-servico'],
    );
    assert.equal(
      group(viewFor(off, { admin: true }), room, part).products.find((p) => p.id === product).allowed,
      false,
    );
    assert.deepEqual(
      restoreDrafts(customer.rooms, { [room + '/' + part]: { id: product, before: null } }),
      {},
    );
    const on = available(off, room, product, true);
    assert.ok(validateSelection(on, room, part, product));
    assert.deepEqual(viewFor(on), viewFor(session));
    assert.deepEqual(session, initial);
  }
});

test('Uma referência desativada é consultável no resumo e recuperável sem mudar a escolha gravada', () => {
  const previous = 'wardrobe-classic#embutido';
  const session = { ...visit(), selections: { suite: { wardrobe: previous } } };
  const off = available(session, 'suite', 'wardrobe-classic', false);
  const customer = viewFor(off);
  assert.deepEqual(customerSelections(off), { suite: {} });
  assert.equal(customer.archived.length, 1);
  assert.match(customer.archived[0].title, /Classic.*Embutido/);
  assert.equal(validateSelection(off, 'suite', 'wardrobe', 'wardrobe-classic'), false);
  assert.equal(validateSelection(off, 'suite', 'wardrobe', previous), false);
  assert.equal(validateSelection(off, 'suite', 'wardrobe', null), false);
  assert.ok(validateSelection(off, 'suite', 'wardrobe', 'wardrobe-raso'));
  assert.equal(
    viewFor(off, { admin: true }).rooms.find((r) => r.id === 'suite').selection.wardrobe,
    previous,
  );
  assert.equal(off.selections.suite.wardrobe, previous);
  assert.deepEqual(viewFor(available(off, 'suite', 'wardrobe-classic', true)), viewFor(session));
});

test('O último material desativado também retira a amostra original desse grupo', () => {
  let session = visit();
  const room = 'cozinha',
    part = 'worktop';
  const original = group(viewFor(session), room, part).originalId;
  session.selections[room] = { [part]: original };
  for (const id of roomCatalog(room).find((g) => g.part === part).products) {
    session = available(session, room, id, false);
  }
  assert.equal(group(viewFor(session), room, part), undefined);
  assert.equal(validateSelection(session, room, part, original), false);
  assert.equal(validateSelection(session, room, part, null), false);
  assert.ok(group(viewFor(session, { admin: true }), room, part).products.every((p) => !p.allowed));
  assert.equal(viewFor(session).archived.length, 1);
  assert.equal(validateSelection(session, 'hall', 'floor-dry', null), false);
});

test('A resposta do comprador exclui dados de gestão, incluindo nas opções antigas e simuladas', () => {
  const session = { ...visit(), notes: 'Interno', selections: { sala: { 'floor-dry': 'floor-lagos' } } };
  const privateFields = new Set([
    'allowed',
    '$disabled',
    'notes',
    'price',
    'priceKind',
    'extra',
    'limit',
    'available',
    'unit',
    'supplier',
    'url',
    'delta',
    'adminNote',
    'history',
  ]);
  const checkPublic = (entry) => {
    if (!entry || typeof entry !== 'object') return;
    for (const [key, value] of Object.entries(entry)) {
      assert.ok(!privateFields.has(key), key);
      checkPublic(value);
    }
  };
  const customer = viewFor(session);
  checkPublic(customer);
  assert.ok(!Object.hasOwn(customer, 'name'));
  assert.equal(group(customer, 'sala', 'floor-dry').previousProduct.id, 'floor-lagos');
  const admin = viewFor(session, { admin: true });
  assert.equal(admin.notes, session.notes);
  assert.equal(admin.name, session.name);
  assert.ok(group(admin, 'cozinha', 'handle').products.some((p) => 'price' in p && p.allowed));
  assert.deepEqual(viewFor(session), customer);
});

test('Só um consultor pode alterar a disponibilidade e apenas com dados válidos', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'atelier-catalog-'));
  const settings = {
    DATABASE_URL: '',
    POSTGRES_URL: '',
    VERCEL: '',
    DATA_FILE: join(dir, 'store.json'),
    ADMIN_PASSWORD: randomUUID(),
    SESSION_SECRET: randomUUID(),
  };
  const old = Object.fromEntries(Object.keys(settings).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  });
  Object.assign(process.env, settings);
  const { store } = await import('../lib/server/store.js');
  const { makeCookie } = await import('../lib/server/auth.js');
  const route = await import('../app/api/admin/sessions/[slug]/route.js');
  const { PUT } = await import('../app/api/s/[slug]/selection/route.js');
  const cookie = makeCookie().split(';')[0];
  const call = (method, body, slug = 'teste', admin = true) =>
    route[method](
      new Request('https://example.test/api/admin/sessions/' + slug, {
        method,
        headers: { 'content-type': 'application/json', ...(admin ? { cookie } : {}) },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ slug }) },
    );
  const room = 'cozinha',
    product = 'bancada-verde',
    part = 'worktop';
  const allow = { room, product, on: false };
  const first = await store.createSession({ ...visit(), selections: { [room]: { [part]: product } } });
  assert.equal((await call('PATCH', { allow }, 'teste', false)).status, 401);
  assert.equal((await call('GET', undefined, 'teste', false)).status, 401);
  assert.equal((await call('DELETE', undefined, 'teste', false)).status, 401);
  assert.equal((await call('PATCH', { allow }, 'ausente')).status, 404);
  assert.equal((await call('DELETE', undefined, 'ausente')).status, 404);
  for (const payload of [
    {},
    { allow: null },
    { allow: { ...allow, on: 'false' } },
    { allow: { ...allow, room: 'hall' } },
    { allow: { ...allow, product: 'urban-branco-30' } },
    { allow: { ...allow, product: 'cuba-oval' } },
    { allow: { ...allow, product: 'original-cozinha-worktop' } },
    { allow, selections: {} },
    { notes: 'a\0b' },
    { notes: 'a'.repeat(2001) },
    { name: '  ' },
    { action: 'reset-selections', confirm: 'teste', generation: first.generation, allow },
  ]) {
    assert.equal((await call('PATCH', payload)).status, 400);
  }
  assert.deepEqual(await store.getSession('teste'), first);
  assert.equal((await call('PATCH', { allow })).status, 200);
  const blocked = await store.getSession('teste');
  assert.deepEqual(blocked.selections, first.selections);
  assert.equal(validateSelection(blocked, room, part, product), false);
  const choose = (key, value, before = null) =>
    PUT(
      new Request('https://example.test/api/s/teste/selection', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ room, part: key, product: value, before, generation: first.generation }),
      }),
      { params: Promise.resolve({ slug: 'teste' }) },
    );
  assert.equal((await choose(part, product)).status, 400);
  assert.equal((await choose(part, null)).status, 400);
  const other = await choose('handle', 'kitchen-85470478');
  assert.equal(other.status, 200);
  const data = await other.json();
  assert.equal(data.selections[room][part], undefined);
  assert.equal(data.archived.length, 1);
  assert.equal((await store.getSession('teste')).selections[room][part], product);
  const admin = await (await call('GET')).json();
  assert.equal(group(admin, room, part).products.find((p) => p.id === product).allowed, false);
  assert.equal((await call('PATCH', { allow: { ...allow, on: true } })).status, 200);
  const restored = viewFor(await store.getSession('teste'));
  assert.equal(restored.archived.length, 0);
  assert.deepEqual(restored.rooms.find((r) => r.id === room).selection, {
    [part]: product,
    handle: 'kitchen-85470478',
  });
});
