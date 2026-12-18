import { SHOWN } from './scenes.js';
import { selectionKey } from './visit.js';
import { builtInWardrobe, wardrobeDescription, wardrobePreview } from './suiteWardrobe.js';

// Sala e sótão têm duas vistas cada. A primeira fixa a ordem da divisão no resumo.
const roomsInOrder = SHOWN.filter(
  (view, index) => SHOWN.findIndex((other) => other.room === view.room) === index,
);

function describe(group, value) {
  if (!value) return null;
  const id = value.split('#')[0];
  const product =
    group.products.find((p) => p.id === id) ??
    (group.previousProduct?.id === id ? group.previousProduct : null);
  if (!product || group.part !== 'wardrobe') return product;
  const src = wardrobePreview(id, builtInWardrobe(value));
  return {
    ...product,
    title: wardrobeDescription(value) || product.title,
    thumb: src,
    sample: product.sample && { src },
  };
}

// Os dois lados da porta da casa de banho pertencem ao mesmo vão.
// O pavimento da cozinha prolonga-se pela sala, sem uma segunda escolha.
const sharedLabels = {
  'sala/floor-dry': 'Pavimento · sala e cozinha',
  'wc-suite/interior-door': 'Porta entre o quarto e a casa de banho',
};

function reviewRow(room, group, drafts, index) {
  const key = selectionKey(room.id, group.part);
  const item = index.get(key);
  const saved = room.selection[group.part] ?? null;
  const draft = drafts[key];
  if (!item && !saved && !draft) return null;
  const id = draft ? draft.id : saved;
  const initial = describe(group, group.originalId);
  const product = describe(group, id);
  const row = {
    key,
    item,
    id,
    saved,
    initial,
    product,
    label: sharedLabels[key] ?? item?.group.label ?? group.label,
    // A frente original embutida em pladur mantém a referência da madeira,
    // mas a montagem faz parte da decisão e altera o desenho do roupeiro.
    original: !!id && id === group.originalId,
    retired: !!id && group.previousProduct?.id === id.split('#')[0],
  };
  if (!draft) return row;
  const changedElsewhere = saved !== draft.before && saved !== id;
  const previous = describe(group, saved);
  const before = saved ? previous?.title || 'Escolha anterior' : initial?.title || 'Sem escolha';
  const after = id ? product?.title || 'Escolha proposta' : initial?.title || 'Sem escolha';
  const action = !id ? 'Retirar a escolha' : row.original ? 'Confirmar o original' : 'Proposta';
  return {
    ...row,
    comparison: {
      before,
      after,
      action,
      changedElsewhere,
      source: saved ? 'Guardado' : initial ? 'Original' : 'Na visita',
    },
  };
}

export function selectionSummary(rooms, drafts, index, onlyChanges = false) {
  const sections = [];
  let saved = 0,
    changes = 0,
    total = 0;
  for (const view of roomsInOrder) {
    const room = rooms.find((r) => r.id === view.room);
    if (!room) continue;
    const rows = room.groups.map((group) => reviewRow(room, group, drafts, index)).filter(Boolean);
    const confirmed = rows.filter((row) => row.saved).length;
    const pending = rows.filter((row) => row.comparison);
    saved += confirmed;
    changes += pending.length;
    total += rows.length;
    const visible = onlyChanges ? pending : rows;
    if (!visible.length) continue;
    const notes = [];
    if (visible.some((row) => row.key === 'suite/wardrobe' && builtInWardrobe(row.id)))
      notes.push(
        'O roupeiro fica entre a parede e o remate em pladur branco. Confirme a largura do vão em obra.',
      );
    if (visible.some((row) => row.key === 'sala/floor-dry' && row.comparison))
      notes.push('O mesmo pavimento continua até à cozinha. Basta guardar esta escolha uma vez.');
    if (visible.some((row) => row.key === 'sotao/floor-dry' && row.comparison))
      notes.push('Esta escolha inclui os degraus de acesso ao sótão e o patamar.');
    sections.push({
      room: view.room,
      title: view.room === 'sotao' ? 'Sótão' : view.title,
      rows: visible,
      confirmed,
      notes,
    });
  }
  return { sections, saved, changes, total };
}
