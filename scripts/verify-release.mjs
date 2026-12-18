// Run against a compiled Next.js build. No credentials, storage or ports
// are inherited from a deployed or developer instance.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const temp = await mkdtemp(join(tmpdir(), 'domaine-verify-'));
const admin = randomUUID(),
  key = randomUUID();
let server, cookie, local;
async function start() {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  local = 'http://127.0.0.1:' + port;
  server = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', port],
    {
      env: {
        PATH: process.env.PATH,
        HOME: temp,
        ADMIN_PASSWORD: admin,
        SESSION_SECRET: key,
        DATABASE_URL: '',
        POSTGRES_URL: '',
        VERCEL: '',
        DATA_FILE: join(temp, 'local.json'),
        NEXT_TELEMETRY_DISABLED: '1',
        NODE_ENV: 'production',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  );
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('O servidor de ensaio terminou antes da verificação.');
    try {
      if ((await fetch(local)).ok) return;
    } catch {}
    await delay(200);
  }
  throw new Error('Tempo esgotado ao iniciar o servidor de ensaio.');
}

async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, 'exit');
  server.kill();
  await exited;
}

async function checkPage(path) {
  const res = await fetch(local + path);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.ok(!res.headers.has('x-powered-by'));
  const policy = res.headers.get('content-security-policy');
  const nonce = policy?.match(/'nonce-([^']+)'/)?.[1];
  assert.ok(nonce && !policy.includes("'unsafe-eval'"));
  const text = await res.text();
  const scripts = [...text.matchAll(/<script[^>]*>/g)];
  assert.ok(scripts.length > 0 && scripts.every(([tag]) => tag.includes('nonce="' + nonce + '"')));
  return text;
}

function checkPublicResponse(value) {
  const internal = new Set([
    'notes',
    'supplier',
    'adminNote',
    'price',
    'priceKind',
    'priceLabel',
    'limit',
    'budget',
    'delta',
    'estimateBasis',
    'extra',
    'allowed',
    'available',
    'history',
    'url',
    'checked',
  ]);
  JSON.stringify(value, (key, v) => {
    assert.ok(!internal.has(key), 'Campo de gestão na resposta a um cliente: ' + key);
    return v;
  });
  assert.ok(!JSON.stringify(value).includes('Nota reservada de ensaio'));
}

async function checkBundles() {
  const root = '.next/static';
  const files = await readdir(root, { recursive: true });
  assert.ok(files.some((f) => f.endsWith('.js')));
  for (const file of files) {
    assert.ok(!file.endsWith('.map'), 'Mapa de código público: ' + file);
    if (!file.endsWith('.js')) continue;
    const source = await readFile(join(root, file), 'utf8');
    for (const marker of [
      'DATABASE_URL',
      'ADMIN_PASSWORD',
      'SESSION_SECRET',
      'selection_history',
      'change_requests',
      '@neondatabase/serverless',
      'priceVisible',
      'estimateBasis',
      'priceKind',
      'packagePrice',
    ]) {
      assert.ok(!source.includes(marker), 'Conteúdo de servidor na distribuição pública: ' + file);
    }
  }
}

async function api(path, method = 'GET', body, status = 200, auth = false) {
  const response = await fetch(local + '/api/' + path, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: local,
      ...(auth ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (response.headers.has('set-cookie')) {
    const header = response.headers.get('set-cookie');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(header.includes(flag));
    cookie = header.split(';')[0];
  }
  assert.equal(response.status, status, path + ' ' + response.status + ' ' + (data.error || ''));
  assert.ok(response.headers.get('cache-control')?.includes('no-store'));
  assert.match(response.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
  if (status >= 400) {
    assert.ok(data.error);
    assert.match(data.code, /^[a-z_]+$/);
  }
  if (path.startsWith('s/')) checkPublicResponse(data);
  return data;
}

try {
  await checkBundles();
  await start();
  await api('admin/sessions', 'GET', undefined, 401);
  await api('admin/login', 'POST', { password: admin });
  for (const name of ['Inês', 'Mário']) {
    const { slug } = await api('admin/sessions', 'POST', { name }, 201, true);
    assert.ok(['ines', 'mario'].includes(slug));
    await api('admin/sessions', 'POST', { name }, 409, true);
  }
  const home = await checkPage('/');
  const first = await checkPage('/teste');
  const secondVisit = await checkPage('/teste');
  assert.notEqual(first.match(/nonce="([^"]+)"/)?.[1], secondVisit.match(/nonce="([^"]+)"/)?.[1]);
  await checkPage('/admin');
  await checkPage('/3d');
  assert.ok(home.includes('domaine-xxv-materiais.jpg') && home.includes('favicon.ico?v=2'));
  const client = await api('s/ines');
  const second = await api('s/mario');
  const generations = { ines: client.generation, mario: second.generation };
  for (const [name, slug] of [
    ['IN%20%C3%8AS', 'ines'],
    ['InEs', 'ines'],
    ['mÁRiO', 'mario'],
    ['m%61rio', 'mario'],
    ['%20MARIO%20', 'mario'],
  ]) {
    const page = await fetch(local + '/' + name);
    assert.ok(page.ok);
    assert.equal(decodeURIComponent(new URL(page.url).pathname), '/' + slug);
    const html = await page.text();
    assert.ok(
      html.includes('A preparar a visita 360°') &&
        html.includes('/pano/hd/cozinha-natural-v5-modulos.webp'),
    );
    assert.equal((await api('s/' + name)).slug, slug);
  }
  assert.notEqual(generations.ines, generations.mario);
  assert.deepEqual(Object.keys(client).sort(), ['archived', 'generation', 'requests', 'rooms', 'slug']);
  assert.equal(client.rooms.length, 7);
  const room = 'cozinha',
    part = 'cabinet-front';
  const products = client.rooms
    .find((r) => r.id === room)
    .groups.find((g) => g.part === part)
    .products.filter((p) => !p.sample)
    .map((p) => p.id);
  assert.ok(products.length >= 3);
  const save = (who, product) =>
    api('s/' + who + '/selection', 'PUT', { room, part, product, generation: generations[who] });
  await Promise.all([save('ines', products[0]), save('mario', products[1])]);
  await save('ines', products[2]);
  await save('ines', products[2]);
  await api('s/ines/selection', 'PUT', { room, part }, 400);
  await api(
    's/ines/selection',
    'PUT',
    { room, part, product: products[0], generation: client.generation, before: products[1] },
    409,
  );
  const item = {
    room,
    scene: 'cozinha',
    text: 'Pedido de ensaio',
    id: randomUUID(),
    generation: client.generation,
  };
  await api('s/ines/requests', 'POST', item, 201);
  await api('s/ines/requests', 'POST', item, 200);
  await api(
    'admin/requests/' + item.id,
    'PATCH',
    { adminNote: 'Nota reservada de ensaio', status: 'em análise' },
    200,
    true,
  );
  await stop();
  await start();
  for (const [who, n, idx] of [
    ['ines', 2, 2],
    ['mario', 1, 1],
  ]) {
    const c = await api('s/' + who);
    assert.equal(c.slug, who);
    assert.equal(c.rooms.find((r) => r.id === room).selection[part], products[idx]);
    assert.ok(!('notes' in c) && !('history' in c));
    assert.equal(c.requests.length, n - 1);
    checkPublicResponse(c);
    if (who === 'ines') assert.equal(c.requests[0].status, 'em análise');
    await api('admin/sessions/' + who, 'GET', undefined, 401);
    const d = await api('admin/sessions/' + who, 'GET', undefined, 200, true);
    assert.equal(d.history.length, n);
    assert.equal(d.history[n - 1].before, 'Sem escolha');
    assert.ok(d.history[0].at);
    if (n === 2) assert.equal(d.history[0].before, d.history[1].after);
  }
  await save('ines', null);
  const list = (await api('admin/sessions', 'GET', undefined, 200, true)).sessions;
  assert.equal(list.find((x) => x.slug === 'ines').chosen, 0);
  assert.equal(list.find((x) => x.slug === 'mario').chosen, 1);
  const reset = { action: 'reset-selections', confirm: 'mario', generation: second.generation };
  await api('admin/sessions/mario', 'PATCH', reset, 401);
  await api('admin/sessions/mario', 'PATCH', { ...reset, confirm: 'ines' }, 400, true);
  await api('admin/sessions/mario', 'PATCH', reset, 200, true);
  await api('admin/sessions/mario', 'PATCH', reset, 409, true);
  const updated = await api('s/mario');
  assert.ok(updated.rooms.every((r) => Object.keys(r.selection).length === 0));
  assert.equal(updated.archived.length, 0);
  assert.notEqual(second.generation, updated.generation);
  await api(
    's/mario/selection',
    'PUT',
    { room, part, product: products[0], generation: second.generation },
    409,
  );
  await api('s/mario/selection', 'PUT', { room, part, product: products[0] }, 409);
  const after = await api('admin/sessions/mario', 'GET', undefined, 200, true);
  assert.equal(after.history[0].after, 'Sem escolha');
  assert.ok(after.history[0].before !== after.history[0].after);
  generations.mario = updated.generation;
  await save('mario', products[1]);
  assert.equal((await api('s/mario')).rooms.find((r) => r.id === room).selection[part], products[1]);
  assert.equal((await api('s/ines')).generation, client.generation);
  await api('admin/login', 'POST', { logout: true }, 200, true);
  await api('admin/sessions', 'GET', undefined, 401, true);
  console.log(
    'Verificação concluída. Distribuição pública, páginas, catálogo, sessões e persistência validados.',
  );
} finally {
  await stop();
  await rm(temp, { recursive: true, force: true });
}
