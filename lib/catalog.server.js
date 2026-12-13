import products from '../data/products.json';
import rooms from '../data/rooms.json';
import roomProducts from '../data/room-products.json';
import scope from '../data/scope.json';

export const byId = new Map(products.map(p => [p.id, p]));
export const roomList = rooms.rooms;
export const roomById = new Map(roomList.map(r => [r.id, r]));
export const partLabels = Object.fromEntries(products.map(p => [p.part, p.partLabel]));
const local = path => (path ? '/catalog/' + path.replace(/^assets\//, '') : null);
const small = p => (p.media?.preview ? local(`${p.media.preview.base}-640.webp`) : local(p.thumb));
const optionsFor = (roomId, part) => scope.roomOptions?.[roomId]?.[part] ?? scope.options?.[part];

/** Produtos de uma divisão, agrupados por componente (part). */
export function roomCatalog(roomId) {
  const room = roomById.get(roomId);
  if (!room) return null;
  if (scope.rooms?.length && !scope.rooms.includes(roomId)) return [];
  const inRoom = new Set(roomProducts[roomId] || []);
  return room.parts.map(part => {
    const ids = products.filter(p => p.part === part && inRoom.has(p.id)).map(p => p.id), pick = optionsFor(roomId,part);
    // âmbito (data/scope.json): só as opções escolhidas para a apresentação, por essa ordem
    return {part, label: partLabels[part] || part, products: pick ? pick.filter(id => ids.includes(id)) : ids};
  }).filter(g => g.products.length);
}

/** Seleção inicial do catálogo do cliente: apenas opções dentro do plafond e disponíveis. */
export function defaultAllowed() {
  const out = {};
  for (const room of roomList) {
    out[room.id] = (roomCatalog(room.id) || []).flatMap(g => g.products)
      .filter(id => { const p = byId.get(id); return !p.extra && p.available !== false; });
  }
  return out;
}

/** Opções do âmbito (data/scope.json): ficam disponíveis ao cliente mesmo que a sessão não as tenha na lista. */
const scoped = roomId => (roomCatalog(roomId) || []).filter(g => optionsFor(roomId,g.part)).flatMap(g => g.products);

/** Vista pública (cliente): sem preços, plafonds nem notas internas. */
export function publicProduct(id) {
  const p = byId.get(id);
  if (!p) return null;
  return { id: p.id, part: p.part, title: p.title, brand: p.brand, ref: p.ref, description: p.description, detail: p.detail,
    format: p.format, color: p.color, colorFamily: p.colorFamily, thumb: small(p), image: local(p.image) };
}

/** Vista de administração: acrescenta preço e desvio face ao plafond unitário. */
export function adminProduct(id) {
  const p = byId.get(id);
  if (!p) return null;
  return { ...publicProduct(id), price: p.price, unit: p.unit, limit: p.limit, priceKind: p.priceKind, extra: !!p.extra,
    available: p.available !== false, supplier: p.supplier, url: p.url, notes: p.notes,
    delta: p.price != null && p.limit != null ? Math.round((p.price - p.limit) * 100) / 100 : null };
}

export function viewFor(session, { admin = false } = {}) {
  const make = admin ? adminProduct : publicProduct;
  const rooms = roomList.map(room => {
    const allowed = new Set([...(session.allowed[room.id] || []), ...scoped(room.id)]);
    const groups = (roomCatalog(room.id) || []).map(g => {
      // Keep the original label and image in saved kitchens without offering
      // discontinued options in the picker or changing a client's selection.
      const saved = session.selections[room.id]?.[g.part];
      const previous = room.id === 'cozinha' && g.part === 'wall-tile' &&
        !g.products.includes(saved) && ['urban-branco-30', 'certeca-bali-grafite'].includes(saved);
      return {
        part: g.part, label: g.label,
        ...(previous ? {previousProduct: make(saved)} : {}),
        products: g.products.filter(id => admin || allowed.has(id)).map(id => ({ ...make(id), allowed: allowed.has(id) })),
      };
    }).filter(g => g.products.length);
    return { id: room.id, label: room.label, title: room.title, groups, selection: session.selections[room.id] || {} };
  }).filter(r => r.groups.length);
  return { slug: session.slug, name: session.name, notes: session.notes || '', rooms };
}

export function validateSelection(session, roomId, part, productId) {
  const room = roomById.get(roomId);
  if (!room || !room.parts.includes(part)) return false;
  if (productId === null) return true;
  const [id, hex] = productId.split('#');  // cor à escolha: "paint-custom#rrggbb"
  if (hex !== undefined && !(id === 'paint-custom' && /^[0-9a-f]{6}$/i.test(hex))) return false;
  // An older session can still allow a finish that has since left the room's catalogue.
  const group = roomCatalog(roomId)?.find(g => g.part === part);
  return !!group?.products.includes(id) && (!!optionsFor(roomId, part) || (session.allowed[roomId] || []).includes(id));
}
