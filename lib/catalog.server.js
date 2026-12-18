import {wallIds,marbleWalls,extraBowls,extraCabinets,additions,wetTiles,formatTile,screens,cabinetIds,lacquer,preview,woodDoors} from './materials.js';
import inventory from '../data/products.json' with {type:'json'};
import rooms from '../data/rooms.json' with {type:'json'};
import roomProducts from '../data/room-products.json' with {type:'json'};
import scope from '../data/scope.json' with {type:'json'};
import {originalOption} from './originals.js';
import {isFixedPart} from './finishes.js';
import {isPaintPart} from './plaster.js';
import {doorColors,kitchenDoorSample} from './kitchenDoor.js';
import {doorPalette} from './doorFinishes.js';
import {wardrobeDescription,wardrobeModel,wardrobeModels,wardrobePreview,flushWardrobe,builtInWardrobe} from './suiteWardrobe.js';

const legacy = new Map(inventory.map(p=>[p.id,p]));
const products = [...inventory,...additions].filter(p => !isFixedPart(p.part));
export const byId = new Map(products.map(p => [p.id, p]));
export const roomList = rooms.rooms.map(room => ({
  ...room, parts: room.parts.filter(part => !isFixedPart(part,room.id)),
}));
export const roomById = new Map(roomList.map(r => [r.id, r]));
export const partLabels = Object.fromEntries(products.filter(p=>p.partLabel).map(p => [p.part, p.partLabel]));
const local = path => (path ? '/catalog/' + path.replace(/^assets\//, '') : null);
const small = p => (p.media?.preview ? local(`${p.media.preview.base}-640.webp`) : local(p.thumb));
const optionsFor = (roomId, part) =>
  part==='wall-tile'&&roomId.startsWith('wc-')?wallIds:
  part==='basin'?[...Object.keys(extraBowls),...scope.options.basin]:
  part==='bath-furniture'?[...Object.keys(extraCabinets),...scope.options[part]]:
  part==='floor-wet' ? Object.keys(wetTiles) :
  part==='shower-screen'?Object.keys(screens):
  part==='cabinet-front'?cabinetIds:
  part === 'interior-door' ? doorPalette :
  scope.roomOptions?.[roomId]?.[part] ?? scope.options?.[part];

/** Produtos de uma divisão, agrupados por componente (part). */
export function roomCatalog(roomId) {
  const room = roomById.get(roomId);
  if (!room) return null;
  if (scope.rooms?.length && !scope.rooms.includes(roomId)) return [];
  const inRoom = new Set(roomProducts[roomId] || []);
  return room.parts.map(part => {
    // Doors share finishes, not supplier models, across all rooms.
    if (part === 'interior-door') return {part,label:'Cor da porta interior',products:doorPalette};
    const ids = products.filter(p => p.part === part && (inRoom.has(p.id)||additions.some(a=>a.id===p.id))).map(p => p.id), pick = optionsFor(roomId,part);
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
  if (p.part === 'interior-door' && Object.hasOwn(doorColors,id)) {
    const thumb = kitchenDoorSample(id);
    return {id,part:p.part,title:p.color,color:p.color,finish:woodDoors.includes(id)?'Madeira':'Lacado',thumb,image:thumb,swatch:doorColors[id]};
  }
  if (Object.hasOwn(marbleWalls,id))return {id,part:p.part,title:p.title,brand:p.brand,format:p.format,description:p.description,thumb:preview(id),image:preview(id)};
  if (Object.hasOwn(screens,id))return {id,part:p.part,title:screens[id].name,description:screens[id].detail,format:p.format,thumb:'/catalog/previews/banho-suite-'+id+'.webp',image:'/catalog/previews/banho-suite-'+id+'.webp',brand:p.brand,ref:p.ref};
  if (Object.hasOwn(wetTiles,id))return {id,part:p.part,title:p.title.split(' · ')[0].replace(' 60 × 60',''),brand:'Simulação',ref:'',format:formatTile(id),description:wetTiles[id].source?'Polido':'Mate',thumb:preview(id),image:preview(id)};
  if (Object.hasOwn(lacquer,id))return {id,part:p.part,title:lacquer[id][0],brand:p.brand,ref:p.ref,format:p.format,description:id==='kitchen-79941204'?'Branco neutro':'Lacado mate',thumb:preview(id),image:preview(id)};
  return { id: p.id, part: p.part, title: id===flushWardrobe ? 'Roupeiro lacado mate' : p.title, brand: p.brand, ref: p.ref, description: p.description, detail: p.detail,
    format: p.format, color: p.color, colorFamily: p.colorFamily,
    thumb: Object.hasOwn(wardrobeModels,id) ? wardrobePreview(id,builtInWardrobe(id)) : small(p), image: local(p.image) };
}

/** Vista de administração: acrescenta preço e desvio face ao plafond unitário. */
export function adminProduct(id) {
  const p = byId.get(id);
  if (!p) return null;
  if (p.part === 'interior-door') return publicProduct(id);
  return { ...publicProduct(id), price: p.price, unit: p.unit, limit: p.limit, priceKind: p.priceKind, extra: !!p.extra,
    available: p.available !== false, supplier: p.supplier, url: p.url, notes: p.notes,
    delta: p.price != null && p.limit != null ? Math.round((p.price - p.limit) * 100) / 100 : null };
}

// Ignore retired choices without rewriting historical sessions. A previously
// saved grooved oak door now denotes its natural oak colour only.
export function activeSelections(selections) {
  return Object.fromEntries(Object.entries(selections).map(([id, parts]) => {
    const active = {...parts};
    for (const part of Object.keys(active)) if (isFixedPart(part,id)) delete active[part];
    // Legacy products are kept on disk. They no longer load as a different choice.
    if(active['floor-dry']==='vinil-espinha')delete active['floor-dry'];
    if(active['shower-screen']&&!active['shower-screen'].startsWith('original-')&&!Object.hasOwn(screens,active['shower-screen']))delete active['shower-screen'];
    if (active['interior-door'] === 'porta-berna-natural') active['interior-door'] = 'porta-lisa-carvalho';
    return [id, active];
  }));
}

export function allowedFor(session,roomId){
  return session.allowed[roomId] || [];
}

// Keep a read-only record of earlier decisions even after a category is
// fixed. Only send the display label, never the internal inventory row.
export function historicChoice(room,part,id){
  const [base] = (id || '').split('#');
  const product=byId.get(base) || legacy.get(base);
  if(!id)return 'Sem escolha';
  if(part==='wardrobe'&&wardrobeModel(id))return wardrobeDescription(id);
  if(base.startsWith('original-'))return 'Original da visita';
  return product?.part===part ? product.title : 'Referência anterior';
}
export function archivedChoices(session){
  const active=activeSelections(session.selections);
  return Object.entries(session.selections).flatMap(([room,parts])=>
    Object.entries(parts).filter(([part,id])=>id && !isPaintPart(part) && !active[room]?.[part]).map(([part,id])=>({
      room:roomById.get(room)?.label||room, label:legacy.get(id)?.partLabel||partLabels[part]||part,
      title:historicChoice(room,part,id),
    })));
}

// Paint was already fixed in the previous release. Keep its legacy values
// in storage without counting them as current or archived buyer decisions.
export function selectionCount(session){
  return Object.values(session.selections).reduce((total,parts)=>
    total+Object.entries(parts).filter(([part,id])=>id && !isPaintPart(part)).length,0);
}

export function viewFor(session, { admin = false } = {}) {
  const make = admin ? adminProduct : publicProduct;
  const selections = activeSelections(session.selections);
  const rooms = roomList.map(room => {
    const allowed = new Set([...allowedFor(session,room.id), ...scoped(room.id)]);
    const groups = (roomCatalog(room.id) || []).map(g => {
      // Show a retired choice under its original name, without offering it
      // to another buyer or silently changing the specification.
      const saved = selections[room.id]?.[g.part]?.split('#')[0];
      const previous = byId.get(saved)?.part===g.part && !g.products.includes(saved);
      const options = g.products.filter(id => admin || allowed.has(id)).map(id => {
        const product={...make(id),allowed:allowed.has(id)};
        if(g.part==='wall-tile' && room.id==='cozinha'){
          const slab=id.endsWith('-ouro');
          product.title=product.title.replace(/ 30 × 60| · parede/g,'');
          product.format=slab?'Placa contínua':'120 × 120 cm';
          product.detail=slab?'Placa contínua, recortada à medida.':'Peças de 120 × 120 cm recortadas à altura da bancada.';
          product.brand='Simulação';product.ref='';product.price=null;
        }
        if(g.part==='wall-tile' && room.id.startsWith('wc-')){
          product.format='120 × 120 cm';product.title=product.title.replace(/ 30 × 60| · parede/g,'');
          product.brand='Simulação';product.ref='';product.price=null;
        }
        return product;
      });
      const original = originalOption(room.id, g.part);
      if (original?.sample && options.some(p => p.allowed)) options.unshift({...original, allowed:true});
      return {
        part: g.part, label: g.label,
        ...(previous ? {previousProduct: make(saved)} : {}),
        originalId: options.find(p => p.id === original?.id)?.id,
        products: options,
      };
    }).filter(g => g.products.length);
    return { id: room.id, label: room.label, title: room.title, groups, selection: selections[room.id] || {} };
  }).filter(r => r.groups.length);
  return {slug:session.slug,name:session.name,generation:session.generation??'',...(admin?{notes:session.notes||''}:{}),rooms,archived:archivedChoices(session)};
}

export function validateSelection(session, roomId, part, productId) {
  const room = roomById.get(roomId);
  if (!room || !room.parts.includes(part)) return false;
  if (productId === null) return true;
  // An older session can still allow a finish that has since left the room's catalogue.
  const group = roomCatalog(roomId)?.find(g => g.part === part);
  if (!group) return false;
  const allowed = id => !!optionsFor(roomId, part) || allowedFor(session,roomId).includes(id);
  if(roomId==='suite' && part==='wardrobe'){
    productId=wardrobeModel(productId);
    if(!productId)return false;
  }
  const original = originalOption(roomId, part);
  if (original?.sample && original.id === productId) return group.products.some(allowed);
  return group.products.includes(productId) && allowed(productId);
}
