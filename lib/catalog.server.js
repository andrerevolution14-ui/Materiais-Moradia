import {
  wallIds,
  marbleWalls,
  extraBowls,
  extraCabinets,
  additions,
  wetTiles,
  formatTile,
  screens,
  cabinetIds,
  lacquer,
  preview,
  woodDoors,
} from './materials.js';
import inventory from '../data/products.json' with { type: 'json' };
import rooms from '../data/rooms.json' with { type: 'json' };
import roomProducts from '../data/room-products.json' with { type: 'json' };
import scope from '../data/scope.json' with { type: 'json' };
import { originalOption } from './originals.js';
import { isFixedPart } from './finishes.js';
import { isPaintPart } from './plaster.js';
import { doorColors, kitchenDoorSample } from './kitchenDoor.js';
import { doorPalette } from './doorFinishes.js';
import {
  wardrobeDescription,
  wardrobeModel,
  wardrobeModels,
  wardrobePreview,
  flushWardrobe,
  builtInWardrobe,
} from './suiteWardrobe.js';

const legacy = new Map(inventory.map((p) => [p.id, p]));
const products = [...inventory, ...additions].filter((p) => !isFixedPart(p.part));
export const byId = new Map(products.map((p) => [p.id, p]));
export const roomList = rooms.rooms.map((room) => ({
  ...room,
  parts: room.parts.filter((part) => !isFixedPart(part, room.id)),
}));
export const roomById = new Map(roomList.map((r) => [r.id, r]));
export const partLabels = Object.fromEntries(
  products.filter((p) => p.partLabel).map((p) => [p.part, p.partLabel]),
);
const local = (path) => (path ? '/catalog/' + path.replace(/^assets\//, '') : null);
const small = (p) => (p.media?.preview ? local(`${p.media.preview.base}-640.webp`) : local(p.thumb));
const optionsFor = (roomId, part) =>
  part === 'wall-tile' && roomId.startsWith('wc-')
    ? wallIds
    : part === 'basin'
      ? [...Object.keys(extraBowls), ...scope.options.basin]
      : part === 'bath-furniture'
        ? [...Object.keys(extraCabinets), ...scope.options[part]]
        : part === 'floor-wet'
          ? Object.keys(wetTiles)
          : part === 'shower-screen'
            ? Object.keys(screens)
            : part === 'cabinet-front'
              ? cabinetIds
              : part === 'interior-door'
                ? doorPalette
                : (scope.roomOptions?.[roomId]?.[part] ?? scope.options?.[part]);

// This index depends only on the versioned catalogue. Never cache a customer's
// permissions or saved choices here, including when two visits share a server.
const addedIds = new Set(additions.map((p) => p.id));
function indexRoom(room) {
  const roomId = room.id;
  if (scope.rooms?.length && !scope.rooms.includes(roomId)) return [];
  const inRoom = new Set(roomProducts[roomId] || []);
  return room.parts
    .map((part) => {
      // Doors share finishes, not supplier models, across all rooms.
      if (part === 'interior-door')
        return { part, label: 'Cor da porta interior', products: doorPalette };
      const ids = products
        .filter((p) => p.part === part && (inRoom.has(p.id) || addedIds.has(p.id)))
        .map((p) => p.id);
      const pick = optionsFor(roomId, part);
      // âmbito (data/scope.json): só as opções escolhidas para a apresentação, por essa ordem
      return {
        part,
        label: partLabels[part] || part,
        products: pick ? pick.filter((id) => ids.includes(id)) : ids,
      };
    })
    .filter((g) => g.products.length);
}
const catalogues = new Map(
  roomList.map((room) => {
    const groups = indexRoom(room).map((group) =>
      Object.freeze({
        ...group,
        products: Object.freeze([...group.products]),
      }),
    );
    return [room.id, Object.freeze(groups)];
  }),
);
export function roomCatalog(roomId) {
  return catalogues.get(roomId) ?? null;
}

function includedByDefault(id) {
  const product = byId.get(id);
  return !!product && !product.extra && product.available !== false;
}

/** Seleção inicial do catálogo do cliente: apenas opções dentro do plafond e disponíveis. */
export function defaultAllowed() {
  const out = {};
  for (const room of roomList) {
    out[room.id] = roomCatalog(room.id)
      .flatMap((g) => g.products)
      .filter(includedByDefault);
  }
  return out;
}

// Older sessions may predate a room or a new finish. An absent ID in those
// lists is ambiguous, so explicit exclusions live separately in the same JSON.
const list = (value) => (Array.isArray(value) ? value : []);
function permissionsFor(session, roomId) {
  const allowed = new Set(list(session.allowed?.[roomId]));
  for (const group of roomCatalog(roomId) || []) {
    if (!optionsFor(roomId, group.part)) continue;
    for (const id of group.products) if (includedByDefault(id)) allowed.add(id);
  }
  for (const id of list(session.allowed?.$disabled?.[roomId])) allowed.delete(id);
  return allowed;
}

export function changeAvailability(session, change) {
  if (
    !change ||
    typeof change !== 'object' ||
    Array.isArray(change) ||
    Object.keys(change).some((key) => !['room', 'product', 'on'].includes(key))
  )
    return null;
  const { room, product, on } = change;
  if (typeof on !== 'boolean' || !roomCatalog(room)?.some((g) => g.products.includes(product)))
    return null;
  const allowed = session.allowed || {};
  const granted = new Set(list(allowed[room]));
  const disabled = new Set(list(allowed.$disabled?.[room]));
  if (on) {
    granted.add(product);
    disabled.delete(product);
  } else {
    granted.delete(product);
    disabled.add(product);
  }
  return {
    ...allowed,
    [room]: [...granted],
    $disabled: { ...allowed.$disabled, [room]: [...disabled] },
  };
}

/** Vista pública (cliente): sem preços, plafonds nem notas internas. */
export function publicProduct(id) {
  const p = byId.get(id);
  if (!p) return null;
  if (p.part === 'interior-door' && Object.hasOwn(doorColors, id)) {
    const thumb = kitchenDoorSample(id);
    return {
      id,
      part: p.part,
      title: p.color,
      color: p.color,
      finish: woodDoors.includes(id) ? 'Madeira' : 'Lacado',
      thumb,
      image: thumb,
      swatch: doorColors[id],
    };
  }
  if (Object.hasOwn(marbleWalls, id))
    return {
      id,
      part: p.part,
      title: p.title,
      brand: p.brand,
      format: p.format,
      description: p.description,
      thumb: preview(id),
      image: preview(id),
    };
  if (Object.hasOwn(screens, id))
    return {
      id,
      part: p.part,
      title: screens[id].name,
      description: screens[id].detail,
      format: p.format,
      thumb: '/catalog/previews/banho-suite-' + id + '.webp',
      image: '/catalog/previews/banho-suite-' + id + '.webp',
      brand: p.brand,
      ref: p.ref,
    };
  if (Object.hasOwn(wetTiles, id))
    return {
      id,
      part: p.part,
      title: p.title.split(' · ')[0].replace(' 60 × 60', ''),
      brand: 'Simulação',
      ref: '',
      format: formatTile(id),
      description: wetTiles[id].source ? 'Polido' : 'Mate',
      thumb: preview(id),
      image: preview(id),
    };
  if (Object.hasOwn(lacquer, id))
    return {
      id,
      part: p.part,
      title: lacquer[id][0],
      brand: p.brand,
      ref: p.ref,
      format: p.format,
      description: id === 'kitchen-79941204' ? 'Branco neutro' : 'Lacado mate',
      thumb: preview(id),
      image: preview(id),
    };
  return {
    id: p.id,
    part: p.part,
    title: id === flushWardrobe ? 'Roupeiro lacado mate' : p.title,
    brand: p.brand,
    ref: p.ref,
    description: p.description,
    detail: p.detail,
    format: p.format,
    color: p.color,
    colorFamily: p.colorFamily,
    thumb: Object.hasOwn(wardrobeModels, id) ? wardrobePreview(id, builtInWardrobe(id)) : small(p),
    image: local(p.image),
  };
}

/** Vista de administração: acrescenta preço e desvio face ao plafond unitário. */
export function adminProduct(id) {
  const p = byId.get(id);
  if (!p) return null;
  if (p.part === 'interior-door') return publicProduct(id);
  return {
    ...publicProduct(id),
    price: p.price,
    unit: p.unit,
    limit: p.limit,
    priceKind: p.priceKind,
    extra: !!p.extra,
    available: p.available !== false,
    supplier: p.supplier,
    url: p.url,
    notes: p.notes,
    delta: p.price != null && p.limit != null ? Math.round((p.price - p.limit) * 100) / 100 : null,
  };
}

// Ignore retired choices without rewriting historical sessions. A previously
// saved grooved oak door now denotes its natural oak colour only.
export function activeSelections(selections) {
  return Object.fromEntries(
    Object.entries(selections).map(([id, parts]) => {
      const active = { ...parts };
      for (const part of Object.keys(active)) if (isFixedPart(part, id)) delete active[part];
      // Legacy products are kept on disk. They no longer load as a different choice.
      if (active['floor-dry'] === 'vinil-espinha') delete active['floor-dry'];
      if (
        active['shower-screen'] &&
        !active['shower-screen'].startsWith('original-') &&
        !Object.hasOwn(screens, active['shower-screen'])
      )
        delete active['shower-screen'];
      if (active['interior-door'] === 'porta-berna-natural')
        active['interior-door'] = 'porta-lisa-carvalho';
      return [id, active];
    }),
  );
}

// Only known, selectable categories belong in the public selection. Keep the
// reference of a retired product when there are alternatives to show, but
// report a suppressed choice only as a historical label.
export function customerSelections(session) {
  const selections = activeSelections(session.selections);
  const result = {};
  for (const [room, parts] of Object.entries(selections)) {
    const groups = roomCatalog(room);
    if (!groups?.length) continue;
    const allowed = permissionsFor(session, room);
    const chosen = {};
    for (const { part, products } of groups) {
      const saved = parts[part];
      if (!saved || typeof saved !== 'string' || !products.some((id) => allowed.has(id))) continue;
      const id = part === 'wardrobe' ? wardrobeModel(saved) : saved;
      if (!id || list(session.allowed?.$disabled?.[room]).includes(id)) continue;
      const current = products.includes(id);
      const original = originalOption(room, part);
      const retired = !current && byId.get(id)?.part === part;
      if ((current && allowed.has(id)) || (original?.sample && original.id === id) || retired) {
        chosen[part] = saved;
      }
    }
    result[room] = chosen;
  }
  return result;
}

// Keep a read-only record of earlier decisions even after a category is
// fixed. Only send the display label, never the internal inventory row.
export function historicChoice(room, part, id) {
  const [base] = (id || '').split('#');
  const product = byId.get(base) || legacy.get(base);
  if (!id) return 'Sem escolha';
  if (part === 'wardrobe' && wardrobeModel(id)) return wardrobeDescription(id);
  if (base.startsWith('original-')) {
    const original = originalOption(room, part);
    return original?.id === id && original.title ? original.title + ' · original' : 'Original da visita';
  }
  return product?.part === part ? product.title : 'Referência anterior';
}
export function archivedChoices(session, active = customerSelections(session)) {
  return Object.entries(session.selections).flatMap(([room, parts]) =>
    Object.entries(parts)
      .filter(([part, id]) => id && !isPaintPart(part) && !active[room]?.[part])
      .map(([part, id]) => ({
        room: roomById.get(room)?.label || 'Divisão anterior',
        label: legacy.get(id)?.partLabel || partLabels[part] || 'Acabamento anterior',
        title: historicChoice(room, part, id),
      })),
  );
}

// Paint was already fixed in the previous release. Keep its legacy values
// in storage without counting them as current or archived buyer decisions.
export function selectionCount(session) {
  return Object.values(session.selections).reduce(
    (total, parts) =>
      total + Object.entries(parts).filter(([part, id]) => id && !isPaintPart(part)).length,
    0,
  );
}

export function viewFor(session, { admin = false } = {}) {
  const make = admin ? adminProduct : publicProduct;
  const selections = admin ? activeSelections(session.selections) : customerSelections(session);
  const rooms = roomList
    .map((room) => {
      const allowed = permissionsFor(session, room.id);
      const groups = (roomCatalog(room.id) || [])
        .map((g) => {
          // Show a retired choice under its original name, without offering it
          // to another buyer or silently changing the specification.
          const saved = selections[room.id]?.[g.part]?.split('#')[0];
          const previous = byId.get(saved)?.part === g.part && !g.products.includes(saved);
          const options = g.products
            .filter((id) => admin || allowed.has(id))
            .map((id) => {
              const product = make(id);
              if (admin) product.allowed = allowed.has(id);
              if (g.part === 'wall-tile') {
                const kitchen = room.id === 'cozinha';
                const slab = kitchen && id.endsWith('-ouro');
                product.title = product.title.replace(/ 30 × 60| · parede/g, '');
                product.format = slab ? 'Placa contínua' : '120 × 120 cm';
                if (kitchen) {
                  product.detail = slab
                    ? 'Placa contínua, recortada à medida.'
                    : 'Peças de 120 × 120 cm recortadas à altura da bancada.';
                }
                product.brand = 'Simulação';
                product.ref = '';
                if (admin) product.price = null;
              }
              return product;
            });
          const original = originalOption(room.id, g.part);
          if (original?.sample && g.products.some((id) => allowed.has(id))) {
            options.unshift(admin ? { ...original, allowed: true } : original);
          }
          return {
            part: g.part,
            label: g.label,
            ...(previous ? { previousProduct: make(saved) } : {}),
            originalId: options.find((p) => p.id === original?.id)?.id,
            products: options,
          };
        })
        .filter((g) => g.products.length);
      return {
        id: room.id,
        label: room.label,
        title: room.title,
        groups,
        selection: selections[room.id] || {},
      };
    })
    .filter((r) => r.groups.length);
  return {
    slug: session.slug,
    generation: session.generation ?? '',
    ...(admin ? { name: session.name, notes: session.notes || '' } : {}),
    rooms,
    archived: archivedChoices(session, selections),
  };
}

export function validateSelection(session, roomId, part, productId) {
  const group = roomCatalog(roomId)?.find((g) => g.part === part);
  if (!group) return false;
  const permissions = permissionsFor(session, roomId);
  const allowed = (id) => permissions.has(id);
  if (!group.products.some(allowed)) return false;
  if (productId === null) {
    // A hidden choice cannot be removed by replaying a previous draft.
    return !session.selections?.[roomId]?.[part] || !!customerSelections(session)[roomId]?.[part];
  }
  if (roomId === 'suite' && part === 'wardrobe') {
    productId = wardrobeModel(productId);
    if (!productId) return false;
  }
  const original = originalOption(roomId, part);
  if (original?.sample && original.id === productId) return true;
  return group.products.includes(productId) && allowed(productId);
}
