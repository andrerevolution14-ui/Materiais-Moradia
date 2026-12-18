import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultAllowed, historicChoice, viewFor } from '../lib/catalog.server.js';
import { selectionSummary } from '../lib/selectionSummary.js';
import { visitIndex, withDraft } from '../lib/visit.js';
import { SHOWN } from '../lib/scenes.js';
import { originalWardrobe, wardrobeChoice } from '../lib/suiteWardrobe.js';

function visit(selections = {}) {
  const { rooms } = viewFor({ slug: 'teste', allowed: defaultAllowed(), selections });
  const room = (id) => rooms.find((item) => item.id === id);
  const items = Object.fromEntries(
    SHOWN.map((view) => [
      view.id,
      room(view.room).groups.map((g) => ({ rid: view.room, g, key: g.part, label: g.label })),
    ]),
  );
  const sharedFloor = items.sala_jantar.find((item) => item.key === 'floor-dry');
  items.cozinha.push({ ...sharedFloor, key: 'sala/floor-dry' });
  const index = visitIndex(SHOWN, items);
  const review = (drafts = {}, filter = false) => selectionSummary(rooms, drafts, index, filter);
  return { room, review };
}

test('O pavimento contínuo aparece uma vez, mesmo com três vistas e a cozinha em primeiro lugar', () => {
  const { room, review } = visit();
  const floor = withDraft({}, room('sala'), 'floor-dry', 'vinil-fume');
  const summary = review(floor);
  assert.equal(summary.sections.length, 7);
  assert.equal(summary.saved, 0);
  assert.equal(summary.changes, 1);
  const floors = summary.sections
    .flatMap((section) => section.rows)
    .filter((row) => row.key === 'sala/floor-dry');
  assert.equal(floors.length, 1);
  assert.equal(floors[0].item.view.id, 'sala_jantar');
  assert.equal(floors[0].comparison.before, 'Carvalho Junia');
  assert.equal(floors[0].comparison.after, 'Carvalho fumado');
  assert.match(floors[0].label, /sala e cozinha/);
  const filtered = review(floor, true);
  assert.equal(filtered.sections.length, 1);
  assert.equal(filtered.sections[0].rows.length, 1);
  assert.match(filtered.sections[0].notes[0], /cozinha/);
});

test('A frente original embutida em pladur é uma nova montagem', () => {
  const { room, review } = visit({ suite: { wardrobe: originalWardrobe } });
  const fitted = wardrobeChoice(originalWardrobe, true);
  const choice = withDraft({}, room('suite'), 'wardrobe', fitted);
  const { sections, saved, changes } = review(choice, true);
  const [row] = sections[0].rows;
  assert.equal(saved, 1);
  assert.equal(changes, 1);
  assert.equal(row.original, false);
  assert.match(row.comparison.before, /Sem embutir/);
  assert.match(row.comparison.after, /Embutido/);
  assert.match(sections[0].notes[0], /pladur/);
  assert.notEqual(row.initial.sample.src, row.product.sample.src);
  assert.equal(historicChoice('suite', 'wardrobe', fitted), row.comparison.after);
});

test('Retirar a escolha e confirmar a bancada original têm o mesmo aspeto, mas decisões diferentes', () => {
  const { room, review } = visit({ cozinha: { worktop: 'bancada-nogueira' } });
  const compare = (id) =>
    review(withDraft({}, room('cozinha'), 'worktop', id), true).sections[0].rows[0];
  const cleared = compare(null);
  const confirmed = compare('original-cozinha-worktop');
  assert.equal(cleared.comparison.before, 'Nogueira');
  assert.equal(cleared.comparison.after, 'Pedra escura');
  assert.equal(cleared.comparison.after, confirmed.comparison.after);
  assert.equal(cleared.comparison.action, 'Retirar a escolha');
  assert.equal(confirmed.comparison.action, 'Confirmar o original');
  assert.equal(cleared.original, false);
  assert.equal(confirmed.original, true);
  assert.equal(historicChoice('cozinha', 'worktop', confirmed.id), 'Pedra escura · original');
  assert.equal(visit().review().saved, 0);
  assert.equal(visit({ cozinha: { worktop: confirmed.id } }).review().saved, 1);
});

test('O filtro não inclui decisões de outras divisões nem o aviso de um roupeiro já confirmado', () => {
  const { room, review } = visit({
    suite: { wardrobe: 'wardrobe-raso' },
    cozinha: { worktop: 'bancada-nogueira' },
  });
  const change = withDraft({}, room('suite'), 'floor-dry', 'vinil-fume');
  const { sections, saved, changes } = review(change, true);
  assert.equal(saved, 2);
  assert.equal(changes, 1);
  assert.deepEqual(
    sections.map((s) => s.room),
    ['suite'],
  );
  assert.deepEqual(sections[0].notes, []);
  assert.equal(sections[0].rows[0].comparison.source, 'Original');
});

test('Uma gravação noutro dispositivo mantém a proposta identificada e o material atual visível', () => {
  const { room, review } = visit({ cozinha: { worktop: 'bancada-nogueira' } });
  const change = withDraft({}, room('cozinha'), 'worktop', 'bancada-verde');
  room('cozinha').selection.worktop = 'bancada-preto-mate';
  const [{ comparison }] = review(change, true).sections[0].rows;
  assert.equal(comparison.changedElsewhere, true);
  assert.equal(comparison.before, 'Preto mate');
  assert.equal(comparison.after, 'Verde bosque');
  assert.equal(change['cozinha/worktop'].before, 'bancada-nogueira');
});

test('Os degraus e o patamar são uma única alteração, independente do pavimento da suíte', () => {
  const { room, review } = visit();
  const choice = withDraft({}, room('sotao'), 'floor-dry', 'vinil-cacau');
  const { sections } = review(choice, true);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].title, 'Sótão');
  assert.match(sections[0].notes[0], /degraus/);
  assert.equal(sections[0].rows[0].comparison.before, 'Madeira e degraus originais');
});
