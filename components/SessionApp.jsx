'use client';
import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import dynamic from 'next/dynamic';
import Pano from './Pano';
import RoomRequests,{RequestShortcut} from './RoomRequests';
import {SCENES, SHOWN, isShown, sceneById, FLOOR_ORDER, panoUrl, thumbUrl, maskUrl} from '../lib/scenes';
import MASKS from '../data/masks.json';
import VARIANTS from '../data/variants.json';
import ELEMENTS from '../data/elements.json';
import IAV from '../data/ia-variants.json';
import scope from '../data/scope.json';
import {atticLayers,atticAim,atticLabels,atticPoint} from '../lib/attic';
import {fitKitchenDoor, kitchenDoorKey, kitchenDoorLayer, kitchenDoorSample} from '../lib/kitchenDoor';
import {diningCamera,diningViews,diningLabels,diningPoint,diningAim,diningLayers} from '../lib/dining';
import {bathHandles, handlePreview, suiteDoor, doorAim, suiteDoorLayers} from '../lib/suiteDoors';
import {basinModels, bathroomLayers, bathroomParts, bathroomPoint, isInsetBasin, lowBasinTap, screenModels, screenPreview, showerModels} from '../lib/suiteBathroom';
import {compose, composeHD, hdSupported, maskFocus, maskPoint} from '../lib/panoCompose';
import {productColor} from '../lib/colors';
import {vanityModels, vanityPreview, wcAnchor, wcLayers, wcParts} from '../lib/wcSocial';
import {flushWardrobe, suiteWardrobeLayer, wardrobeAim, wardrobeModels, wardrobePoint, wardrobePreview} from '../lib/suiteWardrobe';
const Casa3D = dynamic(() => import('./Casa3D'), {ssr: false});

const baseId = id => id && id.split('#')[0];
const isVinyl = p => p?.id.startsWith('vinil-');
const floorNames = {
  'vinil-areia':'Praia Areia', 'vinil-espinha':'Botânico', 'vinil-cacau':'Cacau',
  'junia-nat340':'Junia', 'floor-newcastle':'Newcastle', 'floor-okera':'Okera',
  'urban-bege-60':'Urban Bege', 'certeca-compacto-pavimento':'Compacto Branco', 'certeca-gaia-cinza':'Gaia Cinza'
};
function FloorSample({product:p}) {
  const id=p.id;
  const laminate=p.part==='floor-dry' && !isVinyl(p);
  const src=laminate ? '/catalog/previews/sotao-'+id+'.webp' : p.thumb;
  return <>
    <img alt="" src={src}/>
    <span><b>{floorNames[id] || p.title}</b><small>{isVinyl(p) ? (id==='vinil-espinha' ? 'Espinha de peixe' : p.color) : laminate ? p.color.replace(/^Carvalho /,'') : p.brand}</small></span>
  </>;
}

function FloorInfo({chosen,rid}) {
  return <div className="finish-note" aria-live="polite">
    {chosen && <strong>{chosen.title} · {chosen.brand}</strong>}
    {chosen && <div>{[chosen.ref && 'Ref. '+chosen.ref,chosen.format].filter(Boolean).join(' · ')}</div>}
    {isVinyl(chosen) && <div className="floor-description">{chosen.description}</div>}
    {rid==='sala' ? 'A sala e a cozinha partilham o mesmo pavimento.' :
      chosen?.part==='floor-wet' ? 'Simulação com juntas a cada 60 cm.' :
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

function MaterialPreview({product, kitchenWall, wcWalls, vanity, door, wardrobe, screen, lever}) {
  const [index, setIndex] = useState(0);
  const sources = vanity ? [vanityPreview(product.id)] : [...new Set([
    lever && handlePreview(product.id),
    screen && screenPreview(product.id),
    wardrobe && wardrobePreview(product.id),
    kitchenWall && IAV.cozinha['wall-tile'].images[product.id]?.replace('/pano/ia/cozinha/', '/catalog/previews/'),
    product.part === 'worktop' && `/catalog/previews/worktop--${product.id}.webp`,
    wcWalls && `/catalog/previews/wc-social-${product.id}.webp`,
    product.thumb, product.image,
  ].filter(Boolean))];
  const src = sources[index];
  if (!src && vanity) {
    const rgb=wcParts['bath-furniture'].colors[product.id];
    if (rgb) return <span className="noimg" aria-hidden="true" style={{background:'rgb('+rgb.join(',')+')'}}/>;
  }
  if (!src) return <span className="noimg">Sem imagem</span>;
  return <img key={src} src={src} alt="" loading={wcWalls || vanity || door || wardrobe || screen || lever ? 'eager' : 'lazy'}
    onError={() => setIndex(index + 1)}/>;
}

/* Experiência do cliente: a moradia em 360°, em ecrã inteiro, com o catálogo dentro da vista.
   As escolhas são por divisão e ficam guardadas na sessão: ao mudar de vista, tudo o que foi escolhido mantém-se aplicado. */
export default function SessionApp({slug}) {
  const [data, setData] = useState(null), [error, setError] = useState('');
  const [sceneId, setSceneId] = useState(() => (typeof location !== 'undefined' && isShown(location.hash.slice(1))) ? location.hash.slice(1) : SHOWN[0].id);
  const [panel, setPanel] = useState(null), [focus, setFocus] = useState(null), [open, setOpen] = useState(null), [colors, setColors] = useState({});
  const [frame, setFrame] = useState({canvas: null, v: 0}), [busy, setBusy] = useState(true), [renderError, setRenderError] = useState(''), [retry, setRetry] = useState(0), [msg, setMsg] = useState('');
  const [aim, setAim] = useState(null), [locked, setLocked] = useState(false);
  const canvasRef = useRef(null), hdRef = useRef(null), hdScene = useRef(null), [hd, setHd] = useState(false), [sharpOn, setSharpOn] = useState(null);
  const renderedScene = useRef(null), compositionQueue = useRef(Promise.resolve());
  useEffect(() => setHd(hdSupported()), []);

  const load = useCallback(async () => {
    const r = await fetch(`/api/s/${slug}`, {cache: 'no-store'}); const j = await r.json();
    if (!r.ok) { setError(j.error || 'Sessão não encontrada.'); return; }
    setData(j);
  }, [slug]);
  useEffect(() => { load().catch(() => setError('Não foi possível carregar a sessão.')); }, [load]);
  useEffect(() => { if (location.hash.slice(1) !== sceneId) history.replaceState(null, '', '#' + sceneId); }, [sceneId]);
  useEffect(() => { const on = () => { const h = location.hash.slice(1); if (isShown(h)) { setSceneId(h); setFocus(null); setAim(null); setLocked(false); } }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);

  const scene = sceneById[sceneId], room = data?.rooms.find(r => r.id === scene.room);
  const products = useMemo(() => {
    const m = new Map();
    data?.rooms.forEach(r => r.groups.forEach(g => {
      if (g.previousProduct) m.set(g.previousProduct.id, g.previousProduct);
      g.products.forEach(p => m.set(p.id,p));
    }));
    return m;
  }, [data]);
  const roomOf = id => data?.rooms.find(r => r.id === id);

  /* Escolhas por elemento. Cada elemento pertence a uma divisão (a porta entre o corredor e a suíte é da suíte; ver
     scripts/door-elements.mjs e data/elements.json). Escolher permite comparar antes de gravar. "Registar" grava a escolha
     na divisão dona e, a partir daí, o elemento aparece assim em todas as vistas onde se vê. */
  const [pending, setPending] = useState({}), [registering, setRegistering] = useState(null);   // pending: {"<divisão>/<componente>": {id, scene}}
  const pkey = (rid, part) => `${rid}/${part}`;
  const saved = (rid, part) => roomOf(rid)?.selection?.[part] || null;
  const dining = diningViews[sceneId];
  const initialView = useMemo(() => dining ? diningCamera(scene.view) : scene.view, [dining,scene]);
  // The kitchen also shows the dining room floor, owned by "sala".
  const previewHere = (rid,p) => p && (p.scene === sceneId ||
    (rid === 'sotao' && scene.room === rid) ||
    (rid === 'sala' && (dining || sceneId === 'cozinha') && (diningViews[p.scene] || p.scene === 'cozinha')));
  const shownSel = (rid, part) => { const p = pending[pkey(rid, part)]; return previewHere(rid,p) ? p.id : saved(rid, part); };
  const effective = (rid, part) => focus && focus.rid === rid && focus.part === part ? focus.id : shownSel(rid, part);   // focus: pré-visualização ao passar o rato
  const ELS = ELEMENTS[sceneId] || [], elParts = new Set(ELS.map(e => e.part));

  /* Cor de cada produto escolhido (ou em pré-visualização). */
  useEffect(() => {
    if (!data) return; let live = true;
    const need = new Set(); data.rooms.forEach(r => Object.values(r.selection).forEach(id => id && need.add(id)));
    Object.values(pending).forEach(p => p.id && need.add(p.id)); if (focus) need.add(focus.id);
    need.forEach(id => { if (colors[id] === undefined && products.get(id)) productColor(products.get(id)).then(hex => { if (live) setColors(c => c[id] !== undefined ? c : {...c, [id]: hex || null}); }); });
    return () => { live = false; };
  }, [data, focus, products, pending]);

  /* Composição da vista: renders fotorrealistas onde existem (data/variants.json), cor sobre máscara no resto.
     Elementos com dono (portas) usam a escolha da divisão dona; os restantes componentes, a da divisão da vista
     (ou a de outra divisão nas máscaras "divisão/componente", ex.: o chão da sala visto da cozinha). */
  const V = VARIANTS[sceneId];
  const suite = sceneId === 'suite';
  const editingKitchenWall = sceneId === 'cozinha' && panel === 'materiais' && open === 'wall-tile';
  const editingKitchenWorktop = sceneId === 'cozinha' && panel === 'materiais' && open === 'worktop';
  const editingKitchenDoor = sceneId === 'cozinha' && panel === 'materiais' && open === kitchenDoorKey;
  const editingWardrobe = suite && panel === 'materiais' && open === 'wardrobe';
  const attic = scene.room === 'sotao';
  const compare = attic || !!dining;
  const otherView = dining?.other || (sceneId === 'sotao_bilhar' ? 'sotao_chegada' : 'sotao_bilhar');
  const compareAim = dining ? diningAim : atticAim;
  const ensuite = sceneId === 'banho_suite';
  const bathroom = sceneId === 'wc_social' || ensuite;
  const doorView = suite || ensuite;
  const activeDoor = doorView && panel === 'materiais' &&
    (open === 'door-handle' || open?.endsWith('/door-handle') || open?.endsWith('/interior-door'));
  const layers = useMemo(() => {
    if (!data) return [];
    if (compare) return (dining ? diningLayers : atticLayers)(sceneId,part=>baseId(effective(scene.room,part)));
    const vl = [];
    if (suite) {
      const selected = part => baseId(effective(scene.room, part));
      const wardrobe = suiteWardrobeLayer(selected('wardrobe'), selected('floor-dry'));
      if (wardrobe) vl.push(wardrobe);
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
        if (layer) { vl.push(layer); continue; }
      }
      if (img) {
        const productMask = ia.masks?.[baseId(sel)];
        const withWall = productMask && ia.wallMask && effective(rid, 'wall-tile');
        vl.push({mask:maskUrl(sceneId, withWall ? ia.wallMask : productMask || ia.mask), variant:img});
      }
    }
    if (sceneId === 'wc_social') vl.push(...wcLayers(part => baseId(effective(scene.room, part))));
    if (ensuite) vl.push(...bathroomLayers(part => baseId(effective(scene.room,part)), {
      ...scope.options,
      // Include legacy wall finishes for existing sessions, even if the
      // finish is no longer offered in the picker.
      'wall-tile': Object.keys(IAV[sceneId]['wall-tile'].images),
    }));
    if (doorView) vl.push(...suiteDoorLayers(sceneId, effective, {
      'interior-door':scope.roomOptions[scene.room]['interior-door'],
      'door-handle':scope.options['door-handle'],
    }));
    return vl;
  }, [data, focus, colors, sceneId, products, pending]);
  const key = sceneId + JSON.stringify(layers);
  /* Retain the current image until a complete replacement is ready. Canceled selections never publish.
     A single queue also prevents several large decodes/compositions competing on mobile. */
  useEffect(() => {
    let live = true;
    canvasRef.current ||= document.createElement('canvas'); hdRef.current ||= document.createElement('canvas');
    const show = (c, sharp = false) => {
      if (!live || !c) return false;
      renderedScene.current = sceneId;
      if (sharp) { hdScene.current = sceneId; setSharpOn(sceneId); }
      setFrame(f => ({canvas: c, v: f.v + 1})); return true;
    };
    setBusy(true); setRenderError('');
    compositionQueue.current = compositionQueue.current.catch(() => {}).then(async () => {
      if (!live) return;
      try {
        const sameHD = hd && hdScene.current === sceneId;
        if (!sameHD) {
          hdScene.current = null; setSharpOn(null);
          const preview = await compose(panoUrl(sceneId), layers, canvasRef.current, () => live);
          if (!show(preview)) { if (live) throw new Error('Não foi possível carregar esta vista.'); return; }
        }
        if (hd && live) {
          const detailed = await composeHD(panoUrl(sceneId), layers, hdRef.current, () => live, hd);
          if (!show(detailed, true) && live) {
            // The chosen material still has to appear if its HD source is unavailable.
            if (sameHD) show(await compose(panoUrl(sceneId), layers, canvasRef.current, () => live));
            hdScene.current = null; setSharpOn(null);
            setRenderError('A imagem de alta resolução não carregou. Tente novamente.');
          }
        }
      } catch (e) {
        if (live) setRenderError(e.message || 'Não foi possível atualizar o material.');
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
  async function aimAt(rid, part, product) {
    if (sceneId === 'cozinha' && pkey(rid,part) === kitchenDoorKey) {
      setAim({fit:fitKitchenDoor, scene:sceneId, rid, part});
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
      const anchor = ensuite ? bathroomPoint(part) : wcAnchor(part);
      if (anchor) {
        const view = ensuite && part==='shower-screen' ? {yaw:-.31,pitch:-.13}
          : ensuite && part==='shower-tap' ? {yaw:-.35,pitch:0} : anchor;
        setAim({...view, scene:sceneId, rid, part});
      }
      else setAim(null);
      return;
    }
    const order = [sceneId, ...SHOWN.filter(s => s.id !== sceneId && s.room === rid).map(s => s.id), ...SHOWN.filter(s => s.room !== rid && (ELEMENTS[s.id] || []).some(e => e.owner === rid)).map(s => s.id)];
    for (const id of order) {
      const url = maskFor(id, rid, part, product); if (!url) continue;
      const f = await maskFocus(url); if (!f) continue;
      const d = document.querySelector('.drawer')?.getBoundingClientRect(), side = d && d.width < innerWidth * 0.7;
      const inset = d ? (side ? {right: innerWidth - d.left} : {bottom: innerHeight - d.top}) : {};
      if (id !== sceneId) setSceneId(id);
      setAim({...f, inset, scene: id, rid, part, at: Date.now()});
      return;
    }
  }

  function choose(rid, part, product) {
    const cur = shownSel(rid, part);
    const next = baseId(cur) === product ? null : product;
    setPending(p => ({...p, [pkey(rid, part)]: {id: next, scene: sceneId}})); setMsg('');
    const keepView = (compare || bathroom || part==='floor-dry' || editingKitchenWall || editingKitchenWorktop || editingKitchenDoor || editingWardrobe || activeDoor) &&
      aim?.scene === sceneId && aim.rid === rid && aim.part === part;
    if (!keepView) aimAt(rid, part, baseId(next) || baseId(cur));
  }
  async function register(rid, part) {
    const k = pkey(rid, part), p = pending[k]; if (!p) return;
    setRegistering(k); setMsg('');
    const res = await fetch(`/api/s/${slug}/selection`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({room: rid, part, product: p.id})});
    const j = await res.json().catch(() => ({}));
    setRegistering(null);
    if (!res.ok) { setMsg(j.error || 'Não foi possível registar.'); return; }
    setData(d => ({...d, rooms: d.rooms.map(r => ({...r, selection: j.selections[r.id] || {}}))}));
    setPending(x => { const y = {...x}; delete y[k]; return y; });
  }

  /* Grupos de materiais desta vista: componentes da divisão + um por divisão dona de cada elemento visível (ex.: cada
     porta) + componentes de outra divisão que se veem aqui (ex.: o chão da sala visto da cozinha). Cada grupo sabe a
     máscara onde aparece nesta vista, para pôr a bolinha em cima do elemento. */
  const groups = useMemo(() => {
    if (!data) return [];
    const out = [], rm = data.rooms.find(r => r.id === scene.room), keys = MASKS[sceneId] || [];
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
      out.push({key: g.part, rid: rm.id, g, label: sceneId==='cozinha' && g.part==='floor-wet' ? 'Cerâmica · cozinha' : g.label, anchor, mask: ia ? maskUrl(sceneId, ia.mask) : keys.includes(g.part) ? maskUrl(sceneId, g.part) : null});
    }
    for (const owner of [...new Set(ELS.map(e => e.owner))]) for (const part of new Set(ELS.filter(e => e.owner === owner).map(e => e.part))) {
      const r = data.rooms.find(x => x.id === owner), g = r?.groups.find(x => x.part === part), e = ELS.find(x => x.owner === owner && x.part === part);
      const ia = IAV[sceneId]?.[`${part}~${e.k}`];
      const door = suiteDoor(sceneId,owner,part);
      if (g) out.push({key: `${owner}/${part}`, rid: owner, g, label: door?.label || `${g.label} · ${r.label}`,
        anchor: door?.point, mask: maskUrl(sceneId, ia ? ia.mask : `${part}~${e.k}`)});
      if (part === 'interior-door' && owner !== scene.room) {
        const handle = suiteDoor(sceneId, owner, 'door-handle');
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
    // Lead with the floor visible in this panorama, before the separate kitchen tile selection.
    if (sceneId === 'cozinha') {
      const ownerFloor = out.find(item => item.key === 'sala/floor-dry');
      if (ownerFloor) return [ownerFloor, ...out.filter(item => item !== ownerFloor)];
    }
    return out;
  }, [data, sceneId]);
  const [points, setPoints] = useState([]);
  useEffect(() => {
    let live = true;
    Promise.all(groups.filter(x => (x.anchor || x.mask) && !x.finish?.menuOnly).map(async x => {
      const p = x.anchor || await maskPoint(x.mask);
      return p && {key:x.key, label:x.label, ...p};
    })).then(ps => { if (live) setPoints(ps.filter(Boolean)); });
    return () => { live = false; };
  }, [groups]);
  // Re-align the group after its product details and registration button
  // enlarge the scroll range near the end of the list.
  const openGroupInfo = groups.find(x => x.key === open);
  const activeSelection = openGroupInfo && (compare || ensuite || editingWardrobe || ['basin','floor-dry','floor-wet','interior-door','door-handle'].includes(openGroupInfo.g.part))
    ? shownSel(openGroupInfo.rid, openGroupInfo.g.part) : null;
  useEffect(() => {
    if (panel !== 'materiais' || !open) return;
    const group = document.querySelector('.drawer .group.open'), list = document.querySelector('.drawer .groups');
    if (!group || !list) return;
    let top = group.getBoundingClientRect().top;
    const options = group.querySelector('.basin-options, .wardrobe-options');
    const register = options?.querySelector('.register');
    if (register) {
      // Keep both rows and the action above the fixed footer on phones.
      const requiredTop = register.getBoundingClientRect().bottom + 6 - list.clientHeight;
      if (requiredTop > top) top = Math.max(requiredTop, options.getBoundingClientRect().top);
    }
    list.scrollTo({top: list.scrollTop + top - list.getBoundingClientRect().top, behavior: 'instant'});
  }, [open, panel, activeSelection]);
  function openGroup(key) {
    setPanel('materiais'); setOpen(key);
    const group = groups.find(g => g.key === key);
    if (group) requestAnimationFrame(() => aimAt(group.rid, group.g.part, baseId(shownSel(group.rid, group.g.part))));
  }

  if (error) return <Center><h1>Sessão indisponível</h1><p>{error}</p></Center>;
  if (!data) return <Center><div className="spinner"/></Center>;
  const chosenCount = data.rooms.reduce((n, r) => n + Object.values(r.selection).filter(Boolean).length, 0);
  const masked = new Set((MASKS[sceneId] || []).filter(k => !k.includes('/') || k.startsWith(scene.room + '/')).map(k => k.split('/').pop()));

  const swatch = (sel, finish) => {
    const rgb = finish?.colors?.[sel] ?? bathHandles[sel]?.swatch;
    return rgb ? 'rgb(' + rgb.join(',') + ')' : colors[sel];
  };
  return <div className="experience" data-scene={sceneId} data-compare={compare || undefined} data-kitchen-detail={editingKitchenDoor ? 'door' : editingKitchenWall ? 'wall' : editingKitchenWorktop ? 'worktop' : undefined} data-wardrobe={editingWardrobe || undefined} data-suite-door={activeDoor ? open : undefined}>
    <Pano source={renderedScene.current === sceneId ? frame.canvas : null} version={frame.v} view={initialView} target={aim?.scene === sceneId && (!(bathroom || compare) || panel === 'materiais' && open) ? aim : null} minFov={sharpOn === sceneId ? 68 : 80} insetPanel={panel !== null} hotspots={scene.hotspots.filter(h => isShown(h.target))} points={points.map(p => { const x = groups.find(g => g.key === p.key), sel = x && shownSel(x.rid, x.g.part); return {...p, active: (open === p.key || (bathroom && open === 'toilet-seat' && p.key === 'toilet')) && panel === 'materiais', color: sel ? swatch(sel, x.finish) : null}; })} onPoint={openGroup} onHotspot={id => { setSceneId(id); setOpen(null); setFocus(null); setAim(null); setLocked(false); }} labelFor={label}/>
    {busy && renderedScene.current !== sceneId && <div className="veil"><div className="spinner"/></div>}
    <div className="render-feedback" role="status" aria-live="polite">
      {renderError ? <><span>{renderError}</span><button onClick={() => setRetry(n => n + 1)}>Tentar novamente</button></> : busy ? <span>A preparar o acabamento…</span> : null}
    </div>

    <header className="topbar">
      <a className="mark" href="/">DOMAINE <i>XXV</i></a>
      <div className="where"><small>{scene.floor}</small><b>{scene.title}</b>{scene.detail && <span>{scene.detail}</span>}</div>
      <nav className="actions">
        {[['vistas', 'Vistas'], ['materiais', 'Materiais'], ['resumo', 'Resumo'], ['pedidos', 'Pedidos'], ['modelo', 'Modelo 3D']].map(([id, t]) =>
          <button key={id} aria-pressed={panel === id} onClick={() => setPanel(p => p === id ? null : id)}>{t}</button>)}
      </nav>
    </header>

    {panel === 'materiais' && <aside className="drawer">
      <div className="drawer-head"><div><small>Materiais</small><h2>{dining ? scene.title : room?.title || room?.label || 'Exterior'}</h2></div>
        {compare && isShown(otherView) && <button className="compare-view" onClick={()=>{
          setSceneId(otherView); setFocus(null);
          setAim(openGroupInfo ? {...compareAim(otherView,open),scene:otherView,rid:scene.room,part:open} : null);
        }}>{dining?.compare || (sceneId==='sotao_bilhar'?'Ver do patamar':'Ver do bilhar')} <span aria-hidden="true">↗</span></button>}
        <button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      {msg && <p className="err">{msg}</p>}
      {(() => {
        if (!groups.length) return <p className="muted">Esta vista não tem materiais para escolher.</p>;
        return <div className="groups">{groups.map(({key, rid, g, label, finish}) => {
          const spec = V?.parts[g.part], ownImages = IAV[sceneId]?.[key]?.images;
          const wardrobe = suite && g.part === 'wardrobe';
          const available = wardrobe ? g.products.filter(p => Object.hasOwn(wardrobeModels,p.id))
            : !compare && spec ? g.products.filter(p => p.id === spec.base || spec.renders[p.id] || ownImages?.[p.id]) : g.products;
          const floor = g.part==='floor-dry' || (bathroom && g.part==='floor-wet');
          const opts = g.part==='floor-dry' ? [...available.filter(isVinyl), ...available.filter(p=>!isVinyl(p))] : available;
          const wcWalls = bathroom && g.part === 'wall-tile';
          const kitchenWall = sceneId === 'cozinha' && g.part === 'wall-tile';
          const kitchenSurface = kitchenWall || (sceneId === 'cozinha' && g.part === 'worktop');
          const kitchenDoor = sceneId === 'cozinha' && key === kitchenDoorKey;
          const screen = ensuite && g.part === 'shower-screen';
          const shower = ensuite && g.part === 'shower-tap';
          const basinGroup = bathroom && g.part === 'basin';
          const basin = bathroom && basinModels[baseId(shownSel(rid, 'basin'))];
          const basinTap = basin && g.part === 'basin-tap';
          const vanity = bathroom && g.part === 'bath-furniture';
          const door = (attic || sceneId === 'wc_social' || doorView) && g.part === 'interior-door';
          const lever = (attic || (doorView && rid === 'wc-suite')) && g.part === 'door-handle';
          const toilet = bathroom && g.part === 'toilet';
          const seat = bathroom && g.part === 'toilet-seat';
          const sel = shownSel(rid, g.part), sv = saved(rid, g.part), pend = pending[pkey(rid, g.part)], isPending = previewHere(rid,pend) && pend.id !== sv;
          const chosen = products.get(baseId(sel)), isOpen = open === key, shown = compare || door || lever || !!finish || elParts.has(g.part) || masked.has(g.part) || !!V || rid !== scene.room;
          const model = wardrobe && chosen && wardrobeModels[chosen.id];
          return <section key={key} className={'group' + (isOpen ? ' open' : '')}>
            <button className="group-head" onClick={() => isOpen ? setOpen(null) : openGroup(key)} aria-expanded={isOpen}>
              <span className="dot" style={{background: swatch(sel, finish) || 'transparent'}}/>
              <span className="gl"><b>{label}</b><small>{chosen ? chosen.title : 'Por escolher'}{isPending ? ' · por registar' : ''}{!shown ? ' · não visível nesta vista' : ''}</small></span><span className="chev">{isOpen ? '−' : '+'}</span>
            </button>
            {isOpen && <div className={basinGroup ? 'options basin-options' : floor ? 'options floor-options' : wcWalls || kitchenWall ? 'options wall-options' : door || kitchenDoor ? 'options door-options' : wardrobe ? 'options wardrobe-options' : 'options'}>
              {opts.map((p,index) => <Fragment key={p.id}>
                {basinGroup && (index===0 || isInsetBasin(p.id)!==isInsetBasin(opts[index-1].id)) &&
                  <div className="basin-title">{isInsetBasin(p.id) ? 'De embutir' : 'De pousar'}</div>}
                {g.part==='floor-dry' && (index===0 || isVinyl(p)!==isVinyl(opts[index-1])) &&
                  <div className="floor-title">{isVinyl(p) ? <>Vinílicos <span>Quick-Step</span></> : 'Laminados'}</div>}
                <button className={wardrobe && p.id === flushWardrobe ? 'option flush-wardrobe' : 'option'} aria-pressed={baseId(sel) === p.id}
                onClick={() => { setFocus(null); choose(rid, g.part, p.id); }}>
                {floor ? <FloorSample product={p}/> : kitchenDoor
                  ? <img src={kitchenDoorSample(p.id)} alt=""/>
                  : <MaterialPreview product={p} kitchenWall={kitchenWall} wcWalls={wcWalls} vanity={vanity} door={door} wardrobe={wardrobe} screen={screen || shower || basinGroup} lever={lever}/>}
                {floor ? null : kitchenDoor
                  ? <span><b>{p.color}</b></span>
                  : kitchenSurface
                  ? <span><b>{kitchenFinishLabel(p)}</b><small>{!p.ref ? 'Simulação' : kitchenWall ? (p.description === 'Brilhante' ? 'Brilhante' : 'Mate') : p.brand.split(' / ')[0]}</small></span>
                  : compare && !lever
                  ? <span><b>{p.title.replace(/^(Artens |Luxens |Porta |Rodapé )/,'').split(' · ')[0]}</b><small>{p.color}</small></span>
                  : lever && bathHandles[p.id]
                  ? <span><b>{bathHandles[p.id].name}</b><small>{bathHandles[p.id].finish}</small></span>
                  : screen && screenModels[p.id]
                  ? <span><b>{screenModels[p.id].name} · {screenModels[p.id].finish}</b><small>{p.format.split(' · ')[0]}</small></span>
                  : shower && showerModels[p.id]
                  ? <span><b>{showerModels[p.id].name} · {p.color}</b><small>{showerModels[p.id].control}</small></span>
                  : basinGroup && basinModels[p.id]
                  ? <span><b>{basinModels[p.id].name}</b><small>{basinModels[p.id].inset || p.color}</small></span>
                  : wardrobe && wardrobeModels[p.id]
                  ? <span><b>{wardrobeModels[p.id].name}</b><small>{wardrobeModels[p.id].finish}</small></span>
                  : door ? <span><b>{p.brand.replace(/^Série /, '')}</b><small>{p.color}</small></span>
                  : vanity && vanityModels[p.id]
                  ? <span><b>{vanityModels[p.id].name}</b><small>{p.color}</small></span>
                  : <span><b>{wcWalls ? p.title.replace(/ 30 × 60$| · parede$/, '') : toilet ? p.title.split(' · ')[0] : p.title}</b>
                    <small>{wcWalls ? (p.description === 'Brilhante' ? 'Brilhante' : 'Mate') : toilet ? p.color+' · '+p.format.split(' × ')[1]+' cm' : <>{p.brand}{p.color ? ` · ${p.color}` : ''}</>}</small>
                  </span>}
              </button></Fragment>)}
              {kitchenDoor && <div className="finish-note" aria-live="polite">
                {chosen?.ref ? <strong>{chosen.title} · Ref. {chosen.ref}</strong>
                  : chosen ? <strong>{chosen.color} · {chosen.description}</strong> : null}
                {!chosen ? 'Pré-visualização em carvalho natural. Escolhe uma cor para comparar.' :
                  !chosen.ref ? 'Cor simulada. Confirma a amostra e a disponibilidade com o fornecedor.' : 'Porta lisa com o mesmo puxador em todas as cores.'}
              </div>}
              {kitchenSurface && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.ref
                  ? <>{chosen.brand} · Ref. {chosen.ref} · {chosen.format.split(' · ')[0]}</>
                  : <>{chosen.title} · {chosen.description.toLowerCase()} · simulação</>}</strong>}
                {chosen?.id === g.previousProduct?.id && g.previousProduct && 'Escolha anterior guardada. '}
                {chosen && !chosen.ref ? chosen.detail : kitchenWall
                  ? chosen ? 'Quatro peças de altura inteira na simulação. Juntas ilustrativas.' : 'Escolhe uma cerâmica ou uma placa contínua para a parede.'
                  : chosen?.color || 'Escolhe um acabamento para o ver na bancada.'}
              </div>}
              {screen && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · Ref. {chosen.ref} · {chosen.format}</strong>}
                Painel fixo em vidro transparente, com entrada à esquerda. Medidas e fixação a confirmar em obra.
              </div>}
              {shower && <div className="finish-note" aria-live="polite">
                {showerModels[chosen?.id] && <strong>{chosen.brand} · Ref. {chosen.ref} · {showerModels[chosen.id].height}</strong>}
                Simulação da coluna com chuveiro superior e de mão. Altura e ligações a confirmar em obra.
              </div>}
              {(basinGroup || basinTap) && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · Ref. {chosen.ref}{basinGroup && basin &&
                  <> · {basin.inset ? chosen.format.split(' · ')[0] : 'Ø '+basin.diameter+' cm'}</>}</strong>}
                {basinGroup && (!basin ? 'Escolhe um lavatório para o veres no móvel.' :
                  basin.inset ? <>{chosen.color}. {basin.under ? 'Montagem sob tampo a confirmar com o fabricante.' : 'Confirma as medidas e o encaixe no móvel.'}</> :
                  ensuite && basin.enlarged ? 'Cuba de pousar ampliada na simulação.' : 'Cuba de pousar sobre o tampo.')}
                {basin && !basin.inset && ensuite && baseId(shownSel(rid,'basin-tap'))===lowBasinTap
                  ? ' A BauEdge S é baixa para esta cuba. A imagem mostra uma torneira alta cromada de referência.'
                  : basinTap && (ensuite ? 'Confirma a altura e o alcance da bica antes da instalação.' :
                    'Nesta vista, a torneira de parede mostra o acabamento escolhido. Confirma a montagem com o fornecedor.')}
              </div>}
              {wardrobe && <div className="finish-note" aria-live="polite">
                <strong>{model ? model.layout : 'Roupeiro à medida, do chão ao teto'}</strong>
                {chosen?.id === flushWardrobe ? 'Do chão ao teto, sem laterais salientes. Profundidade do vão a confirmar em obra.'
                  : model ? <>Simulação à medida · Dimensões a confirmar em obra<br/>
                  Referência de acabamento · {chosen.brand} {chosen.ref}</>
                  : 'Escolhe um acabamento para o roupeiro da suíte.'}
              </div>}
              {lever && !attic && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · Ref. {chosen.ref} · {chosen.color}</strong>}
                {chosen ? 'Ao registar, o puxador aparece nos dois lados da porta.' : 'Escolhe um puxador para ver a porta fechada.'}
              </div>}
              {floor && <FloorInfo chosen={chosen} rid={rid}/>}
              {compare && !floor && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{[chosen.brand,chosen.ref && 'Ref. '+chosen.ref,chosen.format].filter(Boolean).join(' · ')}</strong>}
                {dining && g.part==='window'?'Perfil em antracite. Os estores mantêm o acabamento original.':
                  g.part==='window'?'Simulação da cor do perfil nas duas janelas de teto.':
                  door || lever ? 'A escolha aplica-se às duas portas do sótão.' :
                  'Podes comparar o acabamento nas duas vistas antes de o registar.'}
              </div>}
              {door && !attic && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.format} · Ref. {chosen.ref}</strong>}
                {rid === 'wc-suite' ? (shownSel(rid,'door-handle')
                  ? 'O acabamento aplica-se aos dois lados da porta. Podes mudar o puxador em separado.'
                  : 'O acabamento aplica-se aos dois lados da porta. Escolhe um puxador para a ver fechada.')
                  : chosen?.id === 'porta-berna-natural'
                  ? 'Carvalho natural com quatro frisos horizontais. Confirme a cor na amostra do fornecedor.'
                  : 'O acabamento aplica-se à porta e ao aro. O puxador é escolhido à parte.'}
              </div>}
              {vanity && <div className="finish-note" aria-live="polite">
                {chosen && <><strong>{vanityModels[chosen.id]?.layout} · {chosen.format}</strong>
                  {chosen.brand} · Ref. {chosen.ref}<br/></>}
                {chosen && chosen.id !== 'movel-avoreli-verde'
                  ? 'Montagem suspensa simulada. Confirma com o fornecedor se este modelo permite fixação à parede sem pés.'
                  : 'Móvel suspenso. O lavatório e a torneira podem ser escolhidos à parte.'}
              </div>}
              {wcWalls && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · {chosen.ref} · {chosen.format.split(' · ')[0]}</strong>}
                Simulação com juntas a cada 60 cm.
              </div>}
              {toilet && <div className="finish-note" aria-live="polite">
                {chosen && <strong>{chosen.brand} · {chosen.ref} · {chosen.format}</strong>}
                Simulação do modelo suspenso. O tampo pode ser escolhido à parte.
              </div>}
              {seat && <p className="finish-note">A simulação adapta o tampo à sanita. Confirma a forma e as fixações com o fornecedor.</p>}
              {finish && !screen && !shower && !basinGroup && !basinTap && !vanity && !toilet && !seat && <div className="finish-note">
                {ensuite && chosen && <strong>{chosen.brand} · Ref. {chosen.ref} · {chosen.format}</strong>}
                Simulação do acabamento na peça atual. A forma e as medidas variam conforme o modelo.
              </div>}
              {isPending
                ? <button className="register" disabled={busy || !!renderError || registering === pkey(rid, g.part)} onClick={() => register(rid, g.part)}>{registering === pkey(rid, g.part) ? 'A registar…' : 'Registar'}<small>{sel ? `${chosen?.title || 'Esta escolha'} em todas as vistas onde aparece` : 'Remover esta escolha'}</small></button>
                : sv ? <p className="registered">✓ Registado · aparece em todas as vistas onde se vê</p> : null}
            </div>}
          </section>;
        })}</div>;
      })()}
      <RequestShortcut compact count={data.requests.filter(r=>r.room===scene.room).length} onClick={()=>setPanel('pedidos')}/>
    </aside>}

    {panel === 'vistas' && <aside className="drawer wide">
      <div className="drawer-head"><div><small>A moradia</small><h2>Vistas</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      {FLOOR_ORDER.filter(f => SHOWN.some(s => s.floor === f)).map(f => <section key={f} className="floor"><h3>{f}</h3><div className="thumbs">{SHOWN.filter(s => s.floor === f).map(s =>
        <button key={s.id} aria-pressed={s.id === sceneId} onClick={() => { setSceneId(s.id); setOpen(null); setFocus(null); setAim(null); setLocked(false); }}><img src={thumbUrl(s.id)} alt="" loading="lazy"/><span>{s.title}<small>{s.detail}</small></span></button>)}</div></section>)}
    </aside>}

    {panel === 'resumo' && <Summary data={data} products={products} onClose={() => setPanel(null)}/>}
    <RoomRequests key={slug} data={data} slug={slug} scene={scene} panel={panel}
      onOpen={()=>setPanel('pedidos')} onClose={()=>setPanel(null)}
      onSent={request=>setData(d=>({...d,requests:[request,...d.requests.filter(r=>r.id!==request.id)]}))}/>
    {panel === 'modelo' && <div className="sheet">
      <div className="drawer-head"><div><small>Informativo</small><h2>Modelo 3D</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      <div className="model"><Model data={data} colors={colors}/></div>
      <p className="muted">Vista técnica da moradia com as cores das suas escolhas. Não é um render: serve para ver a casa no conjunto.</p>
    </div>}

    <footer className="status"><span>{chosenCount === 1 ? '1 escolha guardada' : `${chosenCount} escolhas guardadas`}</span><span className="hint">{bathroom ? 'Arraste para olhar · toque nos círculos para escolher acabamentos' : 'Arraste para olhar · clique nos círculos para mudar de divisão'}</span></footer>
  </div>;
}

function Center({children}) { return <div className="center">{children}</div>; }

function Summary({data, products, onClose}) {
  return <div className="sheet">
    <div className="drawer-head"><div><small>A sua seleção</small><h2>Resumo</h2></div><button className="x" onClick={onClose} aria-label="Fechar">×</button></div>
    <div className="summary">{data.rooms.map(r => <section key={r.id}><h3>{r.title}</h3><dl>{r.groups.map(g => { const id = r.selection[g.part], p = products.get(baseId(id)); return <div key={g.part}><dt>{g.label}</dt><dd>{p ? <>{p.title}<small>{p.brand}{p.ref ? ' · ' + p.ref : ''}</small></> : <span className="muted">Por escolher</span>}</dd></div>; })}</dl></section>)}</div>
    <p className="muted">As escolhas ficam guardadas neste endereço. Simulação visual: confirme sempre com as amostras físicas.</p>
  </div>;
}

function Model({data, colors}) {
  const tints = {}; for (const r of data.rooms) for (const [part, id] of Object.entries(r.selection)) { const hex = id && colors[id]; if (hex) (tints[r.id] ??= {})[part] = hex; }
  return <Casa3D tints={tints} focus={{position: [1700, 1000, 900], target: [430, 250, -480]}}/>;
}
