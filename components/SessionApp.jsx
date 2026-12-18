'use client';
import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import dynamic from 'next/dynamic';
import {wetTiles,screens,matchingRooms,lacquer} from '../lib/materials';
import {modelFinish} from '../lib/modelFinishes';
import {viewFor} from '../lib/views';
import Pano from './Pano';
import SelectionSummary from './SelectionSummary';
import OriginalSample from './OriginalSample';
import {selectionKey as pkey, draftScope, selected, renderSelection, withDraft, restoreDrafts, visitIndex, viewProgress} from '../lib/visit';
import RoomRequests,{RequestShortcut} from './RoomRequests';
import {SHOWN, isShown, sceneById, FLOOR_ORDER, panoUrl, thumbUrl, maskUrl} from '../lib/scenes';
import MASKS from '../data/masks.json';
import VARIANTS from '../data/variants.json';
import ELEMENTS from '../data/elements.json';
import IAV from '../data/ia-variants.json';
import scope from '../data/scope.json';
import {atticLayers,atticAim,atticLabels,atticPoint} from '../lib/attic';
import {fitKitchenDoor, fitKitchenLever, kitchenDoorKey, kitchenLeverKey, kitchenLever, kitchenDoorLayer} from '../lib/kitchenDoor';
import {doorPalette,doorBase} from '../lib/doorFinishes';
import {diningCamera,diningViews,diningLabels,diningPoint,diningAim,diningLayers} from '../lib/dining';
import {bathHandles, handlePreview, suiteDoor, doorAim, suiteDoorLayers} from '../lib/suiteDoors';
import {basinModels, bathroomLayers, bathroomParts, bathroomPoint, isInsetBasin, screenModels, screenPreview, showerModels} from '../lib/suiteBathroom';
import {mainBathGroups,mainBathLayers,mainBathPoint} from '../lib/mainBathroom';
import {compose, composeHD, hdSupported, maskFocus, maskPoint} from '../lib/panoCompose';
import {productColor} from '../lib/colors';
import {vanityModels, vanityPreview, wcAnchor, wcLayers, wcParts} from '../lib/wcSocial';
import {flushWardrobe, suiteWardrobeLayer, wardrobeAim, wardrobeModels, wardrobePoint, wardrobePreview, builtInWardrobe, wardrobeChoice, wardrobeDescription} from '../lib/suiteWardrobe';
const Casa3D = dynamic(() => import('./Casa3D'), {ssr: false});

const baseId = id => id && id.split('#')[0];
const isVinyl = p => p?.id.startsWith('vinil-');
const floorNames = {
  'vinil-areia':'Praia Areia', 'vinil-fume':'Carvalho fumado', 'vinil-cacau':'Cacau',
  'junia-nat340':'Junia', 'floor-newcastle':'Newcastle', 'floor-okera':'Okera',
};
function FloorSample({product:p}) {
  const id=p.id;
  const laminate=p.part==='floor-dry' && !isVinyl(p);
  const src=laminate ? '/catalog/previews/sotao-'+id+'.webp' : p.thumb;
  return <>
    <img alt="" src={src}/>
    <span><b>{floorNames[id] || p.title}</b><small>{isVinyl(p) ? p.color : laminate ? p.color.replace(/^Carvalho /,'') : p.brand}</small></span>
  </>;
}

function FloorInfo({chosen,rid}) {
  return <div className="finish-note" aria-live="polite">
    {chosen && <strong>{chosen.title} · {chosen.brand}</strong>}
    {chosen && <div>{[chosen.ref && 'Ref. '+chosen.ref,chosen.format].filter(Boolean).join(' · ')}</div>}
    {isVinyl(chosen) && <div className="floor-description">{chosen.description}</div>}
    {rid==='sala' ? 'A sala e a cozinha partilham o mesmo pavimento.' :
      !chosen ? 'Escolhe uma amostra para comparar os acabamentos.' : null}
  </div>;
}
const variantMask = (scene, part, index) => maskUrl(scene, part+'@'+index+
  (scene === 'suite' && part === 'floor-dry' ? '-suite' : ''));
const label = id => { const s = sceneById[id]; return s ? `${s.title}${s.detail && s.title !== s.detail ? ' · ' + s.detail : ''}` : id; };

// The kitchen drawer sits outside the visible canvas during comparison.
// Both returns fit between ±0.52 rad, regardless of the finish selected.
function fitKitchenSurface(width,height,worktop=false) {
  const scale = Math.min(1, width / height / 1.4473684);
  const tx = Math.max(.64, .29 * width / height);
  return {yaw:.159, pitch:worktop ? -.18 : -.067, fov:Math.max(68, 360 / Math.PI * Math.atan(tx / scale))};
}
const fitKitchenWall = (w,h) => fitKitchenSurface(w,h);
const fitKitchenWorktop = (w,h) => fitKitchenSurface(w,h,true);

function kitchenFinishLabel(p) {
  if (p.part === 'wall-tile') return p.title.replace(/ 30 × 60$| · parede$/, '');
  return p.title.replace(/^Silestone · Et /, '').replace('Finsa · branco mate','Branco mate').replace('Amazona · efeito carvalho','Carvalho');
}

function MaterialPreview({product, kitchenWall, wcWalls, vanity, wardrobe, fitted, screen, lever}) {
  const [index, setIndex] = useState(0);
  const sources = vanity ? [vanityPreview(product.id)] : [...new Set([
    lever && handlePreview(product.id),
    screen && screenPreview(product.id),
    wardrobe && wardrobePreview(product.id,fitted),
    kitchenWall && IAV.cozinha['wall-tile'].images[product.id]?.replace('/pano/ia/cozinha/', '/catalog/previews/'),
    product.part === 'worktop' && `/catalog/previews/worktop--${product.id}.webp`,
    product.part === 'floor-wet' && `/catalog/previews/wc-f2-${product.id}.webp`,
    wcWalls && `/catalog/previews/wc-social-${product.id}.webp`,
    product.thumb, product.image,
  ].filter(Boolean))];
  const src = sources[index];
  if (!src && vanity) {
    const rgb=wcParts['bath-furniture'].colors[product.id];
    if (rgb) return <span className="noimg" aria-hidden="true" style={{background:'rgb('+rgb.join(',')+')'}}/>;
  }
  if (!src) return <span className="noimg">Sem imagem</span>;
  return <img key={src} src={src} alt="" loading={wcWalls || vanity || wardrobe || screen || lever ? 'eager' : 'lazy'}
    onError={() => setIndex(index + 1)}/>;
}

  /* Grupos de materiais desta vista: componentes da divisão + um por divisão dona de cada elemento visível (ex.: cada
     porta) + componentes de outra divisão que se veem aqui (ex.: o chão da sala visto da cozinha). Cada grupo sabe a
     máscara onde aparece nesta vista, para pôr a bolinha em cima do elemento. */
function groupsForScene(data,scene) {
    const sceneId = scene.id, V = VARIANTS[sceneId], ELS = ELEMENTS[sceneId] || [];
    const elParts = new Set(ELS.map(e => e.part)), dining = diningViews[sceneId];
    const suite = sceneId === 'suite', attic = scene.room === 'sotao';
    const ensuite = sceneId === 'banho_suite', bathroom = sceneId === 'wc_social' || ensuite;
    if (!data) return [];
    const out = [], rm = data.rooms.find(r => r.id === scene.room), keys = MASKS[sceneId] || [];
    if (sceneId === 'wc_f2' && rm) return mainBathGroups(rm);
    if (dining && rm) return rm.groups.filter(g=>dining.parts[g.part]).map(g=>({
      key:g.part,rid:rm.id,g,label:diningLabels[g.part],anchor:diningPoint(sceneId,g.part)
    }));
    if (attic && rm) return rm.groups.map(g=>({
      key:g.part,rid:rm.id,g,label:atticLabels[g.part],anchor:atticPoint(sceneId,g.part)
    }));
    if (rm) for (const g of rm.groups) {
      const handle = g.part === 'door-handle' && suiteDoor(sceneId,rm.id,g.part);
      if (handle) {
        // Use the same key on both sides of the bathroom. The bedroom's
        // plain door-handle key belongs to the separate corridor door.
        const key = handle.leaf ? pkey(rm.id,g.part) : g.part;
        out.push({key,rid:rm.id,g,label:handle.label,anchor:handle.point});
        continue;
      }
      if (elParts.has(g.part) || (V && !V.parts[g.part] && !IAV[sceneId]?.[g.part])) continue;
      const ia = IAV[sceneId]?.[g.part];
      const anchor = suite && g.part === 'wardrobe' ? wardrobePoint : null;
      out.push({key: g.part, rid: rm.id, g, label: g.label, anchor, mask: ia ? maskUrl(sceneId, ia.mask) : keys.includes(g.part) ? maskUrl(sceneId, g.part) : null});
    }
    for (const owner of [...new Set(ELS.map(e => e.owner))]) for (const part of new Set(ELS.filter(e => e.owner === owner).map(e => e.part))) {
      const r = data.rooms.find(x => x.id === owner), g = r?.groups.find(x => x.part === part), e = ELS.find(x => x.owner === owner && x.part === part);
      const ia = IAV[sceneId]?.[`${part}~${e.k}`];
      const door = suiteDoor(sceneId,owner,part);
      if (g) out.push({key: `${owner}/${part}`, rid: owner, g, label: (door?.label || (owner === scene.room ? 'Porta interior' : 'Porta da sala'))+' · cor',
        anchor: door?.point, mask: maskUrl(sceneId, ia ? ia.mask : `${part}~${e.k}`)});
      if (part === 'interior-door' && owner !== scene.room) {
        const handle = sceneId==='cozinha' && owner==='sala' ? kitchenLever : suiteDoor(sceneId, owner, 'door-handle');
        const group = r?.groups.find(x => x.part === 'door-handle');
        if (handle && group) out.push({key:pkey(owner,group.part), rid:owner, g:group, label:handle.label, anchor:handle.point});
      }
    }
    for (const k of keys) if (k.includes('/') && IAV[sceneId]?.[k]) {
      const [rid, part] = k.split('/'), r = data.rooms.find(x => x.id === rid), g = r?.groups.find(x => x.part === part);
      if (g && rid !== scene.room && !out.some(o => o.key === k)) out.push({key: k, rid, g, label: k==='sala/floor-dry' ? 'Pavimento · sala e cozinha' : `${g.label} · ${r.label}`, mask: maskUrl(sceneId, IAV[sceneId][k].mask)});
    }
    if (bathroom) return out.map(item => {
      const part = item.g.part, spec = ensuite ? bathroomParts[part] : wcParts[part];
      const anchor = ensuite ? bathroomPoint(part) ?? item.anchor : wcAnchor(part);
      return {...item, anchor, finish:spec, label:spec?.label || item.label};
    });
    // The dining room owns the continuous floor visible in the kitchen.
    if (sceneId === 'cozinha') {
      const ownerFloor = out.find(item => item.key === 'sala/floor-dry');
      if (ownerFloor) return [ownerFloor, ...out.filter(item => item !== ownerFloor)];
    }
    return out;
}

/* Experiência do cliente: a moradia em 360°, em ecrã inteiro, com o catálogo dentro da vista.
   As escolhas são por divisão e ficam guardadas na sessão: ao mudar de vista, tudo o que foi escolhido mantém-se aplicado. */
export default function SessionApp({slug, requestScene}) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  // Never start the customer visit from a fragment left by an earlier visit.
  const [sceneId, setSceneId] = useState(requestScene ?? SHOWN[0].id);
  const [panel, setPanel] = useState(null), [open, setOpen] = useState(null), [colors, setColors] = useState({});
  const [frame, setFrame] = useState({scene:null, canvas:null, v:0}), [busy, setBusy] = useState(true), [renderError, setRenderError] = useState(''), [retry, setRetry] = useState(0), [msg, setMsg] = useState('');
  const [aim, setAim] = useState(null), [original, setOriginal] = useState(false), [clean, setClean] = useState(false);
  const [pending, setPending] = useState({}), [registering, setRegistering] = useState(null);
  const saving = useRef(false);
  const scopeKey = draftScope(slug,data?.generation);
  const draftKey = 'domaine:acabamentos:' + scopeKey;
  const canvasRef = useRef(null), [hd, setHd] = useState(null);
  const [painted,setPainted]=useState(0);
  const compositionQueue = useRef(Promise.resolve());
  useEffect(() => setHd(hdSupported()), []);

  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const r = await fetch('/api/s/' + slug, {cache:'no-store', signal:controller.signal});
      const j = await r.json();
      if (controller.signal.aborted) return;
      if (!r.ok) { setError(j.error || 'Sessão não encontrada.'); return; }
      if (j.slug !== slug) { setError('O endereço não corresponde à sessão recebida.'); return; }
      let raw;
      const key='domaine:acabamentos:'+draftScope(slug,j.generation);
      try { raw = JSON.parse(sessionStorage.getItem(key) ?? localStorage.getItem(key)); } catch {}
      setPending(restoreDrafts(j.rooms,raw));
      setData(j);
    }
    load().catch(() => { if (!controller.signal.aborted) setError('Não foi possível carregar a sessão.'); });
    return () => controller.abort();
  }, [slug, reload]);
  useEffect(() => {
    if (data?.slug !== slug) return;
    // The per-tab copy protects in-progress comparisons. A second copy
    // restores unfinished work when the shortcut is closed and reopened.
    for(const name of ['sessionStorage','localStorage'])try{
      const storage=window[name];
      if(Object.keys(pending).length)storage.setItem(draftKey,JSON.stringify(pending));
      else storage.removeItem(draftKey);
    }catch{} // Private browsing can disable either store.
  }, [pending, draftKey, slug, data?.slug]);

  const navigate = useCallback((id, group = null) => {
    if (!isShown(id)) return;
    setSceneId(id); setOpen(group); setAim(null); setOriginal(false); setClean(false);
    setPanel(group ? 'materiais' : null);
  }, []);
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has('pedido')) url.searchParams.delete('pedido');
    url.hash = sceneId;
    if (url.href !== location.href) history.replaceState(history.state, '', url.href);
  }, [sceneId]);
  useEffect(() => {
    const on = () => navigate(location.hash.slice(1));
    const restore = event => {
      if (event.persisted) location.reload();
    };
    addEventListener('hashchange', on);
    addEventListener('pageshow', restore);
    return () => {
      removeEventListener('hashchange', on);
      removeEventListener('pageshow', restore);
    };
  }, [navigate]);
  useEffect(() => {
    const escape = e => {
      if (e.key !== 'Escape') return;
      if (original) setOriginal(false);
      else if (clean) setClean(false);
      else setPanel(null);
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [original,clean]);
  useEffect(() => { setOriginal(false); setClean(false); }, [sceneId,panel,open]);

  const scene = sceneById[sceneId];
  const products = useMemo(() => {
    const m = new Map();
    data?.rooms.forEach(r => r.groups.forEach(g => {
      if (g.previousProduct) m.set(g.previousProduct.id, g.previousProduct);
      g.products.forEach(p => m.set(p.id,p));
    }));
    return m;
  }, [data]);
  const roomOf = id => data?.rooms.find(r => r.id === id);

  const saved = (rid, part) => roomOf(rid)?.selection?.[part] || null;
  const dining = diningViews[sceneId];
  const initialView = useMemo(() => dining ? diningCamera(scene.view) : {
    ...scene.view, verticalCorrection:scene.room.startsWith('wc-') ? .42 : .64,
  }, [dining,scene]);
  const shownSel = (rid,part) => {
    const owner = roomOf(rid);
    return owner ? selected(owner,part,pending) : null;
  };
  const effective = (rid,part) => renderSelection(roomOf(rid),part,pending,original);
  const ELS = ELEMENTS[sceneId] || [], elParts = new Set(ELS.map(e => e.part));

  /* Cor de cada produto escolhido (ou em pré-visualização). */
  useEffect(() => {
    if (!data) return; let live = true;
    const need = new Set(); data.rooms.forEach(r => Object.values(r.selection).forEach(id => id && need.add(baseId(id))));
    Object.values(pending).forEach(p => p.id && need.add(baseId(p.id)));
    need.forEach(id => { if (colors[id] === undefined && products.get(id)) productColor(products.get(id)).then(hex => { if (live) setColors(c => c[id] !== undefined ? c : {...c, [id]: hex || null}); }); });
    return () => { live = false; };
  }, [data, products, pending]);

  /* Composição da vista: renders fotorrealistas onde existem (data/variants.json), cor sobre máscara no resto.
     Elementos com dono (portas) usam a escolha da divisão dona; os restantes componentes, a da divisão da vista
     (ou a de outra divisão nas máscaras "divisão/componente", ex.: o chão da sala visto da cozinha). */
  const V = VARIANTS[sceneId];
  const suite = sceneId === 'suite';
  const editingKitchenWall = sceneId === 'cozinha' && panel === 'materiais' && open === 'wall-tile';
  const editingKitchenWorktop = sceneId === 'cozinha' && panel === 'materiais' && open === 'worktop';
  const editingKitchenDoor = sceneId === 'cozinha' && panel === 'materiais' && (open === kitchenDoorKey || open === kitchenLeverKey);
  const editingWardrobe = suite && panel === 'materiais' && open === 'wardrobe';
  const attic = scene.room === 'sotao';
  const compare = attic || !!dining;
  const otherView = dining?.other || (sceneId === 'sotao_bilhar' ? 'sotao_chegada' : 'sotao_bilhar');
  const compareAim = dining ? diningAim : atticAim;
  const ensuite = sceneId === 'banho_suite', principal = sceneId === 'wc_f2';
  const bathroom = sceneId === 'wc_social' || ensuite || principal;
  const doorView = suite || ensuite;
  const activeDoor = doorView && panel === 'materiais' &&
    (open === 'door-handle' || open?.endsWith('/door-handle') || open?.endsWith('/interior-door'));
  const layers = useMemo(() => {
    if (!data) return [];
    if (principal) return mainBathLayers(part => baseId(effective(scene.room,part)));
    if (compare) return (dining ? diningLayers : atticLayers)(sceneId,part=>baseId(effective(scene.room,part)));
    const vl = [];
    if (suite) {
      const choice=shownSel(scene.room,'wardrobe');
      const layer=!original && suiteWardrobeLayer(choice);
      if (layer) vl.push(layer);
    }
    if (V) for (const [part, spec] of Object.entries(V.parts)) {
      if (elParts.has(part) || (suite && part === 'wardrobe')) continue;
      const n = spec.renders[baseId(effective(scene.room, part))];
      if (n) vl.push({mask: variantMask(sceneId, part, n), variant: V.images[n - 1]});
    }
    for (const e of ELS) {
      const id = effective(e.owner, e.part); if (!id) continue;
      const spec = V?.parts[e.part];
      if (spec) { const n = spec.renders[baseId(id)]; if (n && e.renders[n]) vl.push({mask: maskUrl(sceneId, e.renders[n]), variant: V.images[n - 1]}); }
    }
    // materiais com imagem própria nesta vista: fotos refeitas por IA (scripts/ia-variant.mjs) e texturas renderizadas
    // (scripts/texture-render.mjs). Chave: componente, "divisão/componente" ou porta "componente~k" (com a divisão dona).
    // "none": imagem usada só quando nada está escolhido (ex.: repõe a torneira original, apagada da foto base).
    for (const [k, ia] of Object.entries(IAV[sceneId] || {})) {
      const part = ia.part || k.split('/').pop().split('~')[0], rid = ia.owner || (k.includes('/') ? k.split('/')[0] : scene.room);
      const sel = effective(rid, part), img = sel ? ia.images[baseId(sel)] : ia.none;
      if (sceneId === 'cozinha' && pkey(rid,part) === kitchenDoorKey) {
        // Use the finished door for the initial view without saving a choice.
        const layer = kitchenDoorLayer(baseId(sel) || 'porta-lisa-carvalho');
        if (layer) {
          vl.push({...layer,lever:baseId(effective(rid,'door-handle'))});
          continue;
        }
      }
      // Keep one leaf, frame and cutout for every colour. The suite
      // uses its own cropped pieces (including the 360° seam).
      if (part === 'interior-door' && doorView) continue;
      if (part === 'interior-door' && sceneId==='wc_social' && sel) {
        vl.push({mask:maskUrl(sceneId,ia.mask),variant:ia.images[doorBase(sel)],source:doorBase(sel),color:baseId(sel)});
        continue;
      }
      if (img) {
        const withWall = ia.wallMask && effective(rid, 'wall-tile');
        const mask = withWall ? ia.wallMask : ia.masks?.[baseId(sel)] || ia.mask;
        const variant = withWall && ia.wallImages?.[baseId(sel)];
        vl.push({mask:maskUrl(sceneId, mask), variant:variant || img});
      }
    }
    if (sceneId === 'wc_social') vl.push(...wcLayers(part => baseId(effective(scene.room, part))));
    if (ensuite) vl.push(...bathroomLayers(part => baseId(effective(scene.room,part)), {
      ...scope.options,
      'bath-furniture':Object.keys(vanityModels),basin:Object.keys(basinModels),
      'shower-screen':Object.keys(screens),'floor-wet':Object.keys(wetTiles),
      // Include legacy wall finishes for existing sessions, even if the
      // finish is no longer offered in the picker.
      'wall-tile': Object.keys(IAV[sceneId]['wall-tile'].images),
    }));
    if (doorView) vl.push(...suiteDoorLayers(sceneId, effective, {
      'interior-door':doorPalette,
      'door-handle':scope.options['door-handle'],
    }));
    return vl;
  }, [data?.rooms, original, sceneId, pending]);
  const key = data ? sceneId + JSON.stringify(layers) : null;
  /* Retain the current image until a complete replacement is ready. Canceled selections never publish.
     A single queue also prevents several large decodes/compositions competing on mobile. */
  useEffect(() => {
    if (!key || hd===null) return;
    let live = true;
    canvasRef.current ||= document.createElement('canvas');
    const show = (canvas,width) => {
      if (!live || !canvas) return false;
      setFrame(f => ({scene:sceneId,canvas,width,v:f.v+1}));
      return true;
    };
    setBusy(true); setRenderError('');
    compositionQueue.current = compositionQueue.current.catch(() => {}).then(async () => {
      if (!live) return;
      const url=panoUrl(sceneId);
      try {
        // Request the best supported texture first. Never publish a low-resolution
        // frame while a higher quality render is being prepared.
        for (const width of [5760,4096,2048].filter(n=>n<=hd)) {
          try {
            const image=await composeHD(url,layers,canvasRef.current,()=>live,width);
            if(!live || show(image,width))return;
            break; // Missing source. Retrying the same URL at another size cannot help.
          } catch (error) {
            if(!live)return;
            if(error instanceof Error && error.message.startsWith('Não foi possível'))break;
          }
        }
        if(!live)return;
        const fallback=await compose(url,layers,canvasRef.current,()=>live);
        if(!live)return;
        if(!show(fallback,0))throw new Error('Não foi possível carregar esta vista.');
        if(hd)setRenderError('A imagem de alta resolução não carregou. Tente novamente.');
      } catch (e) {
        if (live) setRenderError(e?.message?.startsWith('Não foi possível') ? e.message : 'Não foi possível atualizar o material.');
      } finally { if (live) setBusy(false); }
    });
    return () => { live = false; };
  }, [key, hd, retry]);

  /* Ao escolher um material, a câmara vira-se para o elemento. Se não aparecer nesta vista, muda para uma vista onde apareça. */
  function maskFor(id, rid, part, product) {
    const els = ELEMENTS[id] || [], el = els.find(e => e.owner === rid && e.part === part);
    if (el) { const n = VARIANTS[id]?.parts[part]?.renders[product]; return maskUrl(id, n && el.renders[n] ? el.renders[n] : `${part}~${el.k}`); }
    if (els.some(e => e.part === part)) return null;
    const Vs = VARIANTS[id];
    const entries = Object.entries(IAV[id] || {}).filter(([k, ia]) => (ia.part || k.split('/').pop().split('~')[0]) === part && (ia.owner || (k.includes('/') ? k.split('/')[0] : sceneById[id].room)) === rid);
    const ia = entries.find(([, ia]) => ia.images[product])?.[1] || entries[0]?.[1];
    if (ia) return maskUrl(id, ia.masks?.[baseId(product)] || ia.mask);
    if (Vs && sceneById[id].room === rid && Vs.parts[part]) { const n = Vs.parts[part].renders[product]; return n ? variantMask(id, part, n) : maskUrl(id, part); }
    const keys = MASKS[id] || [];
    if (sceneById[id].room === rid && keys.includes(part)) return maskUrl(id, part);
    if (keys.includes(`${rid}/${part}`)) return maskUrl(id, `${rid}--${part}`);
    return null;
  }
  async function aimAt(rid, part, product, canceled) {
    if (sceneId === 'cozinha' && [kitchenDoorKey,kitchenLeverKey].includes(pkey(rid,part))) {
      setAim({fit:part === 'door-handle' ? fitKitchenLever : fitKitchenDoor, scene:sceneId, rid, part});
      return;
    }
    if (sceneId === 'cozinha' && (part === 'wall-tile' || part === 'worktop')) {
      setAim({fit:part === 'worktop' ? fitKitchenWorktop : fitKitchenWall, scene:sceneId, rid, part});
      return;
    }
    if (compare && rid === scene.room) {
      setAim({...compareAim(sceneId,part),scene:sceneId,rid,part});
      return;
    }
    const door = suiteDoor(sceneId,rid,part);
    if (door) {
      setAim({...doorAim(door), scene:sceneId, rid, part});
      return;
    }
    if (suite && part === 'wardrobe') {
      setAim({...wardrobeAim, scene:sceneId, rid, part});
      return;
    }
    if (bathroom && rid === scene.room) {
      const anchor = principal ? mainBathPoint(part) : ensuite ? bathroomPoint(part) : wcAnchor(part);
      if (anchor) {
        const view = principal && part==='floor-wet' ? {yaw:.14,pitch:-1.04}
          : principal && part==='wall-tile' ? {yaw:.09,pitch:-.12}
          : principal && (part==='shower-screen' || part==='shower-tap') ? {yaw:.37,pitch:-.11}
          : ensuite && part==='shower-screen' ? {yaw:-.31,pitch:-.13}
          : ensuite && part==='shower-tap' ? {yaw:-.35,pitch:0} : anchor;
        setAim({...view, scene:sceneId, rid, part});
      }
      else setAim(null);
      return;
    }
    const order = [sceneId, ...SHOWN.filter(s => s.id !== sceneId && s.room === rid).map(s => s.id)];
    for (const id of order) {
      const url = maskFor(id, rid, part, product); if (!url) continue;
      const f = await maskFocus(url); if (canceled()) return; if (!f) continue;
      if (id !== sceneId) setSceneId(id);
      setAim({yaw:f.yaw,pitch:f.pitch,scene:id,rid,part});
      return;
    }
  }

  function choose(rid, part, product, installation) {
    if (saving.current) return;
    const current=shownSel(rid,part);
    const next=rid==='suite' && part==='wardrobe'
      ? wardrobeChoice(product,installation ?? builtInWardrobe(current)) : product;
    const id = !original && installation===undefined && (part==='wardrobe' ? current : baseId(current))===next ? null : next;
    setPending(p => withDraft(p,roomOf(rid),part,id));
    setOriginal(false); setMsg('');
  }
  function revert(key) {
    if (saving.current) return;
    setPending(p => { const next = {...p}; delete next[key]; return next; });
    setOriginal(false); setMsg('');
  }
  // Persist only explicit changes, using the same validation as a single save.
  // A partial failure leaves every unconfirmed choice in the draft for retry.
  async function register(keys, changes = pending) {
    if (saving.current || !keys.length) return;
    saving.current = true;
    setMsg('');
    try {
      for (const key of keys) {
        const [room,part] = key.split('/'), product = changes[key].id;
        setRegistering(key);
        const res = await fetch('/api/s/' + slug + '/selection', {
          method:'PUT', headers:{'content-type':'application/json'},
          body:JSON.stringify({room,part,product,before:changes[key].before,generation:data.generation}), signal:AbortSignal.timeout(20000)
        });
        const j = await res.json();
        if (!res.ok || j.slug !== slug || !j.selections || (j.selections[room]?.[part] || null) !== product) {
          setMsg(j.error || 'Não foi possível confirmar a escolha. Tente novamente.');
          return;
        }
        setData(d => ({...d,archived:j.archived??d.archived,rooms:d.rooms.map(r => ({...r,selection:j.selections[r.id] || {}}))}));
        setPending(p => { const next = {...p}; delete next[key]; return next; });
      }
      setSaveNotice({scene:sceneId,multiple:keys.length>1});
    } catch {
      setMsg('Falha ao guardar. As alterações por confirmar continuam disponíveis. Tente novamente.');
    } finally { saving.current = false; setRegistering(null); }
  }

  const catalog = useMemo(() => Object.fromEntries(SHOWN.map(view =>
    [view.id, groupsForScene(data,view)])), [data?.rooms]);
  const index = useMemo(() => visitIndex(SHOWN, catalog), [catalog]);
  const groups = catalog[sceneId];
  const [points, setPoints] = useState([]);
  useEffect(() => {
    let live = true;
    setPoints([]);
    Promise.all(groups.filter(x => (x.anchor || x.mask) && !x.finish?.menuOnly).map(async x => {
      const p = x.anchor || await maskPoint(x.mask);
      return p && {key:x.key, label:x.label, ...p};
    })).then(ps => { if (live) setPoints(ps.filter(Boolean)); });
    return () => { live = false; };
  }, [groups]);
  const openGroupInfo = groups.find(x => x.key === open);
  const currentKey = openGroupInfo && pkey(openGroupInfo.rid,openGroupInfo.g.part);
  const currentDraft = pending[currentKey];
  const [saveNotice,setSaveNotice]=useState(null);
  useEffect(()=>setSaveNotice(null),[sceneId]);
  const {count:registered,next}=viewProgress(SHOWN,sceneId,groups,data?.rooms||[],pending);
  const mayAdvance=!registering && (registered>=2 || (saveNotice?.scene===sceneId&&saveNotice.multiple));
  const nextName=next && (next.title===scene.title?next.detail:next.title);
  const nextLabel=next?'Próxima vista · '+nextName:'Ver resumo';
  const advance=()=>next?navigate(next.id):setPanel('resumo');
  const canKeepOriginal = openGroupInfo?.g.originalId && !currentDraft &&
    !saved(openGroupInfo.rid,openGroupInfo.g.part);
  function keepOriginal() {
    if (!canKeepOriginal || saving.current) return;
    const {rid,g} = openGroupInfo;
    const value=g.originalId;
    const changes = withDraft(pending,roomOf(rid),g.part,value);
    setPending(changes);
    register([currentKey], changes);
  }
  useEffect(() => {
    if (panel !== 'materiais' || !open) return;
    const group = document.querySelector('.drawer .group.open'), list = document.querySelector('.drawer .groups');
    if (group && list) list.scrollTop += group.getBoundingClientRect().top - list.getBoundingClientRect().top;
  }, [open,panel,sceneId]);
  // Aim only on entry. Keeping the same camera when testing another finish
  // lets the customer examine details without losing a manual pan or zoom.
  useEffect(() => {
    setAim(null);
    if (panel !== 'materiais' || !openGroupInfo) return;
    let canceled = false;
    const {rid,g} = openGroupInfo;
    const id = requestAnimationFrame(() => aimAt(rid,g.part,baseId(shownSel(rid,g.part)),()=>canceled));
    return () => { canceled = true; cancelAnimationFrame(id); };
  }, [panel,open,sceneId,!!openGroupInfo]);

  function openGroup(key) {
    setOriginal(false); setPanel('materiais'); setOpen(key);
  }

  if (error) return <Center><h1>Sessão indisponível</h1><p>{error}</p><button className="btn" onClick={()=>{setError('');setReload(v=>v+1);}}>Tentar novamente</button></Center>;
  if (!data) return <VisitLoader/>;
  const drafts = Object.keys(pending);
  const position = SHOWN.indexOf(scene);
  const stepView = offset => navigate(SHOWN[(position + offset + SHOWN.length) % SHOWN.length].id);
  const canCompare = original || groups.some(({g,rid,anchor,mask,finish}) =>
    (anchor || mask || finish) && effective(rid,g.part));
  const chosenCount = data.rooms.reduce((n,r) =>
    n + r.groups.filter(g=>r.selection[g.part]).length,data.archived?.length || 0);
  const changingRoom = frame.scene !== sceneId;
  const loadingScene = changingRoom || painted===0;
  const showPoints = !clean && !original && !loadingScene && (!panel || panel === 'materiais');
  const masked = new Set((MASKS[sceneId] || []).filter(k => !k.includes('/') || k.startsWith(scene.room + '/')).map(k => k.split('/').pop()));

  const swatch = (sel, finish) => {
    const rgb = finish?.colors?.[sel] ?? bathHandles[sel]?.swatch;
    return rgb ? 'rgb(' + rgb.join(',') + ')' : colors[sel];
  };
  return <div className="experience" data-scene={sceneId} data-full-bath={(ensuite || principal) || undefined} data-clean={clean || undefined} data-panel={panel || undefined} data-original={original || undefined} data-compare={compare || undefined} data-kitchen-detail={editingKitchenDoor ? 'door' : editingKitchenWall ? 'wall' : editingKitchenWorktop ? 'worktop' : undefined} data-wardrobe={editingWardrobe || undefined} data-suite-door={activeDoor ? open : undefined}>
    <Pano source={changingRoom ? null : frame.canvas} version={frame.v} onPaint={setPainted} view={initialView}
      target={!clean && aim?.scene === sceneId && panel === 'materiais' && open ? aim : null}
      minFov={frame.width && !changingRoom ? 68 : 80} insetPanel={panel !== null}
      exportName={clean && !busy && !loadingScene && !renderError ? 'Domaine-XXV-'+sceneId+'-'+(original?'original':'selecao') : null}
      hotspots={showPoints && !panel ? scene.hotspots.filter(h => isShown(h.target)) : []}
      points={showPoints ? points.map(p => {
        const x = groups.find(g => g.key === p.key), sel = x && shownSel(x.rid,x.g.part);
        return {...p,active:open===p.key && !!panel,color:sel ? swatch(baseId(sel),x.finish) : null};
      }) : []}
      onPoint={openGroup} onHotspot={navigate} labelFor={label}/>
    {loadingScene && !renderError && <VisitLoader/>}
    <div className="render-feedback" role="status" aria-live="polite">
      {renderError ? <><span>{renderError}</span><button onClick={() => setRetry(n => n + 1)}>Tentar novamente</button></> : busy && !loadingScene ? <span>A preparar o acabamento…</span> : null}
    </div>

    <header className="topbar">
      <a className="mark" href="/">DOMAINE <i>XXV</i></a>
      <div className="where"><small>{scene.floor}</small><b>{scene.title}</b>{scene.detail && <span>{scene.detail}</span>}</div>
      <nav className="actions">
        {[['vistas', 'Vistas'], ['materiais', 'Materiais'], ['resumo', 'Resumo'], ['pedidos', 'Pedidos'], ['modelo', 'Modelo 3D']].map(([id, t]) =>
          <button key={id} aria-pressed={panel === id} onClick={() => setPanel(p => p === id ? null : id)}>{id==='modelo'?<><span className="model-label">Modelo </span>3D</>:t}{id==='resumo' && !!drafts.length && <span className="draft-badge" aria-label={drafts.length+' por guardar'}>{drafts.length}</span>}</button>)}
      </nav>
    </header>

    {panel === 'materiais' && <aside className="drawer" aria-label="Materiais da divisão">
      <div className="drawer-head"><div><small>Materiais</small><h2>{scene.title}</h2></div>
        {compare && isShown(otherView) && <button className="compare-view" onClick={()=>open ? navigate(otherView,open) : setSceneId(otherView)}>{dining?.compare || (sceneId==='sotao_bilhar'?'Ver do patamar':'Ver do bilhar')} <span aria-hidden="true">↗</span></button>}
        <button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      {msg && <p className="err" role="alert">{msg}</p>}
      {(() => {
        if (!groups.length) return <p className="muted">Esta vista não tem materiais para escolher.</p>;
        return <div className="groups">{groups.map(({key, rid, g, label, finish}) => {
          const spec = V?.parts[g.part], ownImages = IAV[sceneId]?.[key]?.images;
          const wardrobe = suite && g.part === 'wardrobe';
          const initial = products.get(g.originalId);
          const available = g.products.filter(p => !p.sample && (wardrobe ? Object.hasOwn(wardrobeModels,p.id)
            : compare || !spec || p.id === spec.base || spec.renders[p.id] || ownImages?.[p.id]));
          const floor = g.part==='floor-dry';
          const opts = g.part==='floor-dry' ? [...available.filter(isVinyl), ...available.filter(p=>!isVinyl(p))] : available;
          const wcFloor = bathroom && g.part === 'floor-wet';
          const wcTiles = wcFloor || (bathroom && g.part === 'wall-tile');
          const kitchenWall = sceneId === 'cozinha' && g.part === 'wall-tile';
          const kitchenSurface = kitchenWall || (sceneId === 'cozinha' && g.part === 'worktop');
          const screen = (ensuite || principal) && g.part === 'shower-screen';
          const shower = (ensuite || principal) && g.part === 'shower-tap';
          const basinGroup = bathroom && g.part === 'basin';
          const basin = bathroom && basinModels[baseId(shownSel(rid, 'basin'))];
          const vanity = bathroom && g.part === 'bath-furniture';
          const door = g.part === 'interior-door';
          const lever = g.part === 'door-handle';
          const toilet = bathroom && g.part === 'toilet';
          const seat = bathroom && g.part === 'toilet-seat';
          const sel = shownSel(rid,g.part), sv = saved(rid,g.part), isPending = !!pending[pkey(rid,g.part)];
          const choice = products.get(baseId(sel));
          const roomsToMatch=matchingRooms(data.rooms,rid,g.part,choice?.id)
            .filter(r=>shownSel(r.id,g.part)!==choice.id);
          const activeId = baseId(sel) || g.originalId;
          const chosen = products.get(activeId);
          const previousOnly = chosen && chosen.id===g.previousProduct?.id;
          const isOpen = open === key, shown = compare || door || lever || !!finish || elParts.has(g.part) || masked.has(g.part) || !!V || rid !== scene.room;
          const model = wardrobe && chosen && wardrobeModels[chosen.id];
          const fitted = wardrobe && builtInWardrobe(sel);
          const firstSample = wardrobe && initial ? {src:wardrobePreview(initial.id,fitted)} : initial?.sample;
          return <section key={key} className={'group' + (isOpen ? ' open' : '')}>
            <button className="group-head" onClick={() => isOpen ? setOpen(null) : openGroup(key)} aria-expanded={isOpen}>
              <span className="dot" style={{background: swatch(activeId, finish) || 'transparent'}}>
                {choice?.sample && <OriginalSample sample={firstSample}/>}
              </span>
              <span className="gl"><b>{label}</b><small>{choice ? (wardrobe ? wardrobeDescription(sel) : choice.title) : isPending ? 'Remover escolha' : initial ? 'Original · '+initial.title : 'Por escolher'}{isPending && <em> · por guardar</em>}{!shown ? ' · só no catálogo' : ''}</small></span><span className="chev">{isOpen ? '−' : '+'}</span>
            </button>
            {isOpen && <div className={basinGroup ? 'options basin-options' : floor ? 'options floor-options' : wcTiles || kitchenWall ? 'options wall-options' : door ? 'options door-options' : wardrobe ? 'options wardrobe-options' : 'options'}>
              {previousOnly && <div className="finish-note" role="status"><strong>{chosen.title} · escolha anterior</strong>Esta referência continua guardada. Já não está disponível na simulação. Só muda se guardares outra opção.</div>}
              {wardrobe && <div role="group" aria-label="Montagem do roupeiro" className="wardrobe-installation">
                {[false,true].map(value=><button key={String(value)} type="button" aria-pressed={fitted===value}
                  disabled={!!registering} onClick={()=>choose(rid,g.part,activeId,value)}>
                  {value ? 'Embutido' : 'Sem embutir'}
                </button>)}
              </div>}
              {initial?.sample && <button className="option original-option" aria-pressed={activeId === initial.id}
                disabled={!!registering} onClick={() => choose(rid,g.part,initial.id)}>
                <OriginalSample sample={firstSample}/>
                <span><small>Original</small><b>{initial.title}</b></span>
              </button>}
              {opts.map((p,index) => <Fragment key={p.id}>
                {basinGroup && (index===0 || isInsetBasin(p.id)!==isInsetBasin(opts[index-1].id)) &&
                  <div className="basin-title">{isInsetBasin(p.id) ? 'De embutir' : 'De pousar'}</div>}
                {g.part==='floor-dry' && (index===0 || isVinyl(p)!==isVinyl(opts[index-1])) &&
                  <div className="floor-title">{isVinyl(p) ? 'Vinílicos' : 'Laminados'}</div>}
                <button className={wardrobe && p.id === flushWardrobe ? 'option flush-wardrobe' : 'option'} aria-pressed={activeId === p.id}
                disabled={!!registering} onClick={() => choose(rid, g.part, p.id)}>
                {p.id === g.originalId && <em className="original-tag">Original</em>}
                {floor ? <FloorSample product={p}/> : door
                  ? <img src={p.thumb} alt=""/>
                  : <MaterialPreview product={p} kitchenWall={kitchenWall} wcWalls={wcTiles && !wcFloor} vanity={vanity} wardrobe={wardrobe} fitted={fitted} screen={screen || shower || basinGroup} lever={lever}/>}
                {floor ? null : door
                  ? <span><b>{p.color.replace(/ lacado$/i,'')}</b><small>{p.finish}</small></span>
                  : lacquer[p.id] ? <span><b>{p.title}</b><small>{p.description}</small></span>
                  : kitchenSurface
                  ? <span><b>{kitchenFinishLabel(p)}</b><small>{kitchenWall ? p.format : !p.ref ? 'Simulação' : p.brand.split(' / ')[0]}</small></span>
                  : compare && !lever
                  ? <span><b>{p.title.replace(/^(Artens |Luxens |Porta |Rodapé )/,'').split(' · ')[0]}</b><small>{p.color}</small></span>
                  : lever && bathHandles[p.id]
                  ? <span><b>{bathHandles[p.id].name}</b><small>{bathHandles[p.id].finish}</small></span>
                  : screen && screenModels[p.id]
                  ? <span><b>{screenModels[p.id].name}</b><small>{screenModels[p.id].height} cm</small></span>
                  : shower && showerModels[p.id]
                  ? <span><b>{showerModels[p.id].name} · {p.color}</b><small>{showerModels[p.id].control}</small></span>
                  : basinGroup && basinModels[p.id]
                  ? <span><b>{basinModels[p.id].name}</b><small>{basinModels[p.id].inset || basinModels[p.id].shape || p.color}</small></span>
                  : wardrobe && wardrobeModels[p.id]
                  ? <span><b>{wardrobeModels[p.id].name}</b><small>{wardrobeModels[p.id].finish}</small></span>
                  : vanity && vanityModels[p.id]
                  ? <span><b>{vanityModels[p.id].name}</b><small>{vanityModels[p.id].layout}</small></span>
                  : <span><b>{wcTiles ? p.title.replace(/ (?:30|60) × 60$| · (?:parede|pavimento)$/, '') : toilet ? p.title.split(' · ')[0] : p.title}</b>
                    <small>{wcFloor ? p.description+' · '+p.format : wcTiles ? [p.description,p.format].filter(Boolean).join(' · ') : toilet ? p.color+' · '+p.format.split(' × ')[1]+' cm' : <>{p.brand}{p.color ? ` · ${p.color}` : ''}</>}</small>
                  </span>}
              </button></Fragment>)}
              {door ? <div className="finish-note" aria-live="polite">
                {attic ? 'A cor aplica-se às duas portas do sótão.' :
                  rid==='wc-suite' ? 'A cor aplica-se aos dois lados da porta da casa de banho.' :
                  'O modelo da porta mantém-se em todas as cores.'}{rid!=='wc-suite' && ' O puxador é escolhido à parte.'}
              </div> : chosen?.sample && !wardrobe ? <div className="finish-note original-note">
                Acabamento da visita inicial. Referência a confirmar com o consultor.
              </div> : <>
              {kitchenSurface && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.ref
                  ? <>{chosen.brand} · Ref. {chosen.ref} · {chosen.format.split(' · ')[0]}</>
                  : <>{chosen.title} · {(chosen.description||chosen.format).toLowerCase()} · simulação</>}</strong>}
                {chosen?.id === g.previousProduct?.id && g.previousProduct && 'Escolha anterior guardada. '}
                {chosen && !chosen.ref ? chosen.detail : kitchenWall
                  ? chosen ? 'Peças de altura inteira, recortadas à medida.' : 'Escolhe uma cerâmica ou uma placa contínua para a parede.'
                  : chosen?.color || 'Escolhe um acabamento para o ver na bancada.'}
              </div>}
              {screen && <div className="finish-note" aria-live="polite">
                <strong>{chosen?.title}</strong>{screens[chosen?.id]?.detail} Medidas e fixação a confirmar em obra.
              </div>}
              {shower && <div className="finish-note" aria-live="polite">
                {showerModels[chosen?.id] && <strong>{chosen.brand} · Ref. {chosen.ref} · {showerModels[chosen.id].height}</strong>}
                Simulação da coluna com chuveiro superior e de mão. Altura e ligações a confirmar em obra.
              </div>}
              {basinGroup && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand}{chosen.ref && ' · Ref. '+chosen.ref}{basin &&
                  <> · {basin.inset ? chosen.format.split(' · ')[0] : basin.shape || 'Ø '+basin.diameter+' cm'}</>}</strong>}
                {!basin ? 'Escolhe um lavatório para o veres no móvel.' :
                  basin.inset ? <>{chosen.color}. {basin.under ? 'Montagem sob tampo a confirmar com o fabricante.' : 'Confirma as medidas e o encaixe no móvel.'}</> :
                  ensuite && basin.enlarged ? 'Cuba de pousar ampliada na simulação.' : 'Cuba de pousar sobre o tampo.'}
              </div>}
              {wardrobe && <div className="finish-note" aria-live="polite">
                <strong>{model?.layout || 'Madeira com portas de abrir'}</strong>
                {fitted ? 'Parede lateral em pladur branco, do chão ao teto. Medidas a confirmar em obra.'
                  : 'Lateral visível no acabamento do roupeiro.'}
                {model && chosen.ref && <><br/>Referência de acabamento · {chosen.brand} {chosen.ref}</>}
              </div>}
              {lever && !attic && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · Ref. {chosen.ref} · {chosen.color}</strong>}
                {rid==='wc-suite' ? 'O puxador é visível nos dois lados da porta.' : 'O puxador mantém-se quando mudas a cor da porta.'}
              </div>}
              {floor && !previousOnly && <FloorInfo chosen={chosen} rid={rid}/>}
              {compare && !floor && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{[chosen.brand,chosen.ref && 'Ref. '+chosen.ref,chosen.format].filter(Boolean).join(' · ')}</strong>}
                {lever ? 'A escolha aplica-se às duas portas do sótão.' :
                  'Podes comparar o acabamento nas duas vistas antes de o guardar.'}
              </div>}
              {vanity && <div className="finish-note" aria-live="polite">
                {chosen && <><strong>{vanityModels[chosen.id]?.layout} · {chosen.format}</strong>
                  {chosen.brand}{chosen.ref && ' · Ref. '+chosen.ref}<br/></>}
                {chosen && chosen.id !== 'movel-avoreli-verde'
                  ? 'Montagem suspensa simulada. Confirma com o fornecedor se este modelo permite fixação à parede sem pés.'
                  : 'Móvel suspenso. O lavatório pode ser escolhido à parte.'}
              </div>}
              {wcTiles && !previousOnly && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{[chosen.brand,chosen.ref,chosen.format?.split(' · ')[0]].filter(Boolean).join(' · ')}</strong>}
                {wcFloor ? chosen?.description : chosen?.description || 'Revestimento de 120 × 120 cm.'}
              </div>}
              {toilet && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · {chosen.ref} · {chosen.format}</strong>}
                Simulação do modelo suspenso.
              </div>}
              {seat && <p className="finish-note">A simulação adapta o tampo à sanita. Confirma a forma e as fixações com o fornecedor.</p>}
              {finish && !wcTiles && !screen && !shower && !basinGroup && !lever && !vanity && !toilet && !seat && <div className="finish-note">
                {(ensuite || principal) && chosen && <strong>{chosen.brand} · Ref. {chosen.ref} · {chosen.format}</strong>}
                Simulação do acabamento na peça atual. A forma e as medidas variam conforme o modelo.
              </div>}
              </>}
              {!shown && <div className="finish-note">Esta opção fica no resumo, sem simulação nesta vista.</div>}
              {!!roomsToMatch.length && <button className="match-rooms" disabled={!!registering || original} onClick={()=>{
                setPending(drafts=>roomsToMatch.reduce((all,r)=>withDraft(all,r,g.part,choice.id),drafts));
                setMsg('');
              }}>
                Aplicar às outras divisões
                <small>{roomsToMatch.map(r=>r.label).join(' · ')}</small>
              </button>}
              {sv && !isPending && <p className="registered">✓ Escolha guardada</p>}
            </div>}
          </section>;
        })}</div>;
      })()}
      {drafts.length>(currentDraft?1:0) && <button className="save-batch" disabled={busy || !!renderError || !!registering || original}
        onClick={()=>register(drafts)}>{registering?'A guardar…':'Guardar todas as alterações ('+drafts.length+')'}</button>}
      {mayAdvance && !currentDraft && <button className="advance-view" onClick={advance}>{nextLabel} <span aria-hidden="true">→</span></button>}
      {currentDraft ? <div className="choice-actions">
        <button className="revert" disabled={!!registering} onClick={()=>revert(currentKey)}>Desfazer</button>
        <button className="register" disabled={busy || !!renderError || !!registering || original} onClick={()=>register([currentKey])}>
          {registering === currentKey ? 'A guardar…' : currentDraft.id ? 'Guardar escolha' : 'Confirmar remoção'}
        </button>
      </div> : <div className={canKeepOriginal ? 'original-actions' : undefined}>
        <RequestShortcut compact count={data.requests.filter(r=>r.room===scene.room).length} onClick={()=>setPanel('pedidos')}/>
        {canKeepOriginal && <button className="btn" disabled={busy || !!renderError || !!registering || original} onClick={keepOriginal}>
          Guardar original
        </button>}
      </div>}
    </aside>}

    {panel === 'vistas' && <aside className="drawer wide">
      <div className="drawer-head"><div><small>A moradia</small><h2>Vistas</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      {FLOOR_ORDER.filter(f => SHOWN.some(s => s.floor === f)).map(f => <section key={f} className="floor"><h3>{f}</h3><div className="thumbs">{SHOWN.filter(s => s.floor === f).map(s =>
        <button key={s.id} aria-pressed={s.id === sceneId} onClick={() => navigate(s.id)}><img src={thumbUrl(s.id)} alt="" loading="lazy"/><span>{s.title}<small>{s.detail}</small></span></button>)}</div></section>)}
    </aside>}

    {panel === 'resumo' && <SelectionSummary data={data} products={products} pending={pending} index={index} navigate={navigate}
      onContinue={next?advance:()=>setPanel('modelo')} nextLabel={next?nextLabel:'Ver em 3D'} error={msg} saving={!!registering} save={()=>register(drafts)} revert={revert}
      onClose={()=>setPanel(null)}/>}
    <RoomRequests key={scopeKey} scopeKey={scopeKey} data={data} slug={slug} scene={scene} panel={panel}
      onOpen={()=>setPanel('pedidos')} onClose={()=>setPanel(null)}
      onSent={request=>setData(d=>({...d,requests:[request,...d.requests.filter(r=>r.id!==request.id)]}))}/>
    {panel === 'modelo' && <div className="sheet model-sheet">
      <div className="drawer-head"><div><small>Informativo</small><h2>Modelo 3D</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      <Model data={data} colors={colors} pending={pending} roomId={scene.room} index={index} navigate={navigate} products={products}/>
    </div>}

    {(!panel || panel === 'materiais') && <div className="visit-tools">
      <button className="visibility" aria-pressed={clean} aria-label={clean ? 'Mostrar controlos' : 'Ocultar pontos e controlos'} title={clean ? 'Mostrar controlos' : 'Ocultar pontos e controlos'} onClick={()=>setClean(v=>!v)}>
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>{clean && <path d="M3 3l18 18"/>}
        </svg>
      </button>
      {canCompare && <div className="compare-finish" role="group" aria-label="Comparar acabamentos">
        <button aria-pressed={original} onClick={()=>setOriginal(true)}>Original</button>
        <button aria-pressed={!original} onClick={()=>setOriginal(false)}>Seleção</button>
      </div>}
    </div>}
    {!panel && SHOWN.length > 1 && <div className="view-stepper">
      <button aria-label="Vista anterior" onClick={()=>stepView(-1)}>‹</button>
      <button onClick={()=>setPanel('vistas')} aria-label="Ver todas as vistas">{String(position+1).padStart(2,'0')} / {String(SHOWN.length).padStart(2,'0')}</button>
      <button aria-label="Vista seguinte" onClick={()=>stepView(1)}>›</button>
    </div>}
    <footer className="status">
      <span>{chosenCount===1?'1 escolha guardada':chosenCount+' escolhas guardadas'}{!!drafts.length && ' · '+drafts.length+' por guardar'}</span>
      <span className="hint">Arrasta para explorar · Toca num ponto para escolher materiais</span>
    </footer>
  </div>;
}

function VisitLoader(){
  return <div className="visit-loading" role="status" aria-live="polite">
    <div><span className="mark">DOMAINE <i>XXV</i></span>
      <span className="loading-track" aria-hidden="true"/>
      <span>A preparar a visita 360°</span>
    </div>
  </div>;
}

function Center({children}) { return <div className="center">{children}</div>; }

function Model({data, colors, pending, roomId, index, navigate, products}) {
  const [room,setRoom]=useState(roomId);
  const camera=useMemo(()=>viewFor(room),[room]);
  const finishes=useMemo(()=>{
    const result={};
    for(const r of data.rooms)for(const {part} of r.groups){
      const id=baseId(renderSelection(r,part,pending));
      const finish=modelFinish(part,id,colors[id]);
      if(finish)result[pkey(r.id,part)]=finish;
    }
    return result;
  },[data,colors,pending]);
  const suite=data.rooms.find(r=>r.id==='suite'),wardrobe=suite&&selected(suite,'wardrobe',pending);
  const view=SHOWN.find(v=>v.room===room);
  const items=[...index.entries()].filter(([key,{group:{rid,g}}])=>(
    !view||rid===room||room==='cozinha'&&rid==='sala'&&['floor-dry','interior-door','door-handle'].includes(g.part)||room==='suite'&&rid==='wc-suite'&&g.part==='interior-door'
  )&&(pending[key]?pending[key].id:data.rooms.find(r=>r.id===rid)?.selection[g.part]));
  return <>
    <div className="model-nav">
      <select aria-label="Divisão no modelo 3D" value={room} onChange={e=>setRoom(e.target.value)}>
        <option value="exterior">Moradia completa</option>
        {data.rooms.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
      {view && <button onClick={()=>navigate(view.id)}>Explorar em 360° ↗</button>}
    </div>
    <div className="model"><Casa3D finishes={finishes} fittedWardrobe={!!suite && builtInWardrobe(wardrobe)}
      detailRoom={room} cutY={room==='wc-servico'?142:room==='sotao'?785:camera.cut} focus={camera}/></div>
    <p className="muted">O modelo aproxima os acabamentos nas superfícies disponíveis. Abre a vista 360° para confirmar cada peça e o respetivo formato.</p>
    <div className="model-choices">{items.map(([key,{view,group}])=>{
      const id=selected(data.rooms.find(r=>r.id===group.rid),group.g.part,pending);
      const p=products.get(baseId(id));
      return <button key={key} onClick={()=>navigate(view.id,group.key)}>
        <small>{room==='exterior' && view.title+' · '}{group.label}{pending[key]?' · por guardar':''}</small>
        <span>{group.g.part==='wardrobe'?wardrobeDescription(id):p?.title} ↗</span>
      </button>;
    })}</div>
  </>;
}
