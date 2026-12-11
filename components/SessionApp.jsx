'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import dynamic from 'next/dynamic';
import Pano from './Pano';
import {SCENES, SHOWN, isShown, sceneById, FLOOR_ORDER, panoUrl, thumbUrl, maskUrl} from '../lib/scenes';
import MASKS from '../data/masks.json';
import VARIANTS from '../data/variants.json';
import ELEMENTS from '../data/elements.json';
import IAV from '../data/ia-variants.json';
import {compose, composeHD, hdSupported, maskFocus, maskPoint} from '../lib/panoCompose';
import {productColor} from '../lib/colors';
const Casa3D = dynamic(() => import('./Casa3D'), {ssr: false});

const baseId = id => id && id.split('#')[0];
const customHex = id => id && id.includes('#') ? '#' + id.split('#')[1] : null;
const label = id => { const s = sceneById[id]; return s ? `${s.title}${s.detail && s.title !== s.detail ? ' · ' + s.detail : ''}` : id; };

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
  const products = useMemo(() => { const m = new Map(); data?.rooms.forEach(r => r.groups.forEach(g => g.products.forEach(p => m.set(p.id, p)))); return m; }, [data]);
  const roomOf = id => data?.rooms.find(r => r.id === id);

  /* Escolhas por elemento. Cada elemento pertence a uma divisão (a porta entre o corredor e a suíte é da suíte; ver
     scripts/door-elements.mjs e data/elements.json). Escolher só pré-visualiza nesta vista; "Registar" grava a escolha
     na divisão dona e, a partir daí, o elemento aparece assim em todas as vistas onde se vê. */
  const [pending, setPending] = useState({}), [registering, setRegistering] = useState(null);   // pending: {"<divisão>/<componente>": {id, scene}}
  const pkey = (rid, part) => `${rid}/${part}`;
  const saved = (rid, part) => roomOf(rid)?.selection?.[part] || null;
  const shownSel = (rid, part) => { const p = pending[pkey(rid, part)]; return p && p.scene === sceneId ? p.id : saved(rid, part); };
  const effective = (rid, part) => focus && focus.rid === rid && focus.part === part ? focus.id : shownSel(rid, part);   // focus: pré-visualização ao passar o rato
  const ELS = ELEMENTS[sceneId] || [], elParts = new Set(ELS.map(e => e.part));

  /* Cor de cada produto escolhido (ou em pré-visualização). */
  useEffect(() => {
    if (!data) return; let live = true;
    const need = new Set(); data.rooms.forEach(r => Object.values(r.selection).forEach(id => id && !customHex(id) && need.add(id)));
    Object.values(pending).forEach(p => p.id && !customHex(p.id) && need.add(p.id)); if (focus) need.add(focus.id);
    need.forEach(id => { if (colors[id] === undefined && products.get(id)) productColor(products.get(id)).then(hex => { if (live) setColors(c => c[id] !== undefined ? c : {...c, [id]: hex || null}); }); });
    return () => { live = false; };
  }, [data, focus, products, pending]);

  /* Composição da vista: renders fotorrealistas onde existem (data/variants.json), cor sobre máscara no resto.
     Elementos com dono (portas) usam a escolha da divisão dona; os restantes componentes, a da divisão da vista
     (ou a de outra divisão nas máscaras "divisão/componente", ex.: o chão da sala visto da cozinha). */
  const V = VARIANTS[sceneId];
  const layers = useMemo(() => {
    if (!data) return [];
    const vl = [], tl = [];
    const tint = (mask, id) => { const hex = id && (customHex(id) || colors[id]); if (hex) tl.push({mask, hex}); };
    if (V) for (const [part, spec] of Object.entries(V.parts)) {
      if (elParts.has(part)) continue;
      const n = spec.renders[baseId(effective(scene.room, part))]; if (n) vl.push({mask: maskUrl(sceneId, `${part}@${n}`), variant: V.images[n - 1]});
    }
    for (const e of ELS) {
      const id = effective(e.owner, e.part); if (!id) continue;
      const spec = V?.parts[e.part];
      if (spec) { const n = spec.renders[baseId(id)]; if (n && e.renders[n]) vl.push({mask: maskUrl(sceneId, e.renders[n]), variant: V.images[n - 1]}); }
    }
    // materiais com imagem própria nesta vista: fotos refeitas por IA (scripts/ia-variant.mjs) e texturas renderizadas
    // (scripts/texture-render.mjs). Chave: componente, "divisão/componente" ou porta "componente~k" (com a divisão dona).
    // Nada é pintado por cima: um material sem imagem nesta vista deixa a foto como está.
    // "none": imagem usada só quando nada está escolhido (ex.: repõe a torneira original, apagada da foto base).
    for (const [k, ia] of Object.entries(IAV[sceneId] || {})) {
      const part = ia.part || k.split('/').pop().split('~')[0], rid = ia.owner || (k.includes('/') ? k.split('/')[0] : scene.room);
      const sel = effective(rid, part), img = sel ? ia.images[baseId(sel)] : ia.none;
      if (img) vl.push({mask: maskUrl(sceneId, ia.masks?.[baseId(sel)] || ia.mask), variant: img});
    }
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
    if (Vs && sceneById[id].room === rid && Vs.parts[part]) { const n = Vs.parts[part].renders[product]; return maskUrl(id, n ? `${part}@${n}` : part); }
    const keys = MASKS[id] || [];
    if (sceneById[id].room === rid && keys.includes(part)) return maskUrl(id, part);
    if (keys.includes(`${rid}/${part}`)) return maskUrl(id, `${rid}--${part}`);
    return null;
  }
  async function aimAt(rid, part, product) {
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

  function choose(rid, part, product, force) {
    const cur = shownSel(rid, part);
    const next = !force && baseId(cur) === product ? null : (!force && product === 'paint-custom' ? 'paint-custom#d9d2c5' : product);
    setPending(p => ({...p, [pkey(rid, part)]: {id: next, scene: sceneId}})); setMsg('');
    if (!force) aimAt(rid, part, baseId(next) || baseId(cur));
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
    if (rm) for (const g of rm.groups) {
      if (elParts.has(g.part) || (V && !V.parts[g.part] && !IAV[sceneId]?.[g.part])) continue;
      const ia = IAV[sceneId]?.[g.part];
      out.push({key: g.part, rid: rm.id, g, label: g.label, mask: ia ? maskUrl(sceneId, ia.mask) : keys.includes(g.part) ? maskUrl(sceneId, g.part) : null});
    }
    for (const owner of [...new Set(ELS.map(e => e.owner))]) for (const part of new Set(ELS.filter(e => e.owner === owner).map(e => e.part))) {
      const r = data.rooms.find(x => x.id === owner), g = r?.groups.find(x => x.part === part), e = ELS.find(x => x.owner === owner && x.part === part);
      const ia = IAV[sceneId]?.[`${part}~${e.k}`];
      if (g) out.push({key: `${owner}/${part}`, rid: owner, g, label: `${g.label} · ${r.label}`, mask: maskUrl(sceneId, ia ? ia.mask : `${part}~${e.k}`)});
    }
    for (const k of keys) if (k.includes('/') && IAV[sceneId]?.[k]) {
      const [rid, part] = k.split('/'), r = data.rooms.find(x => x.id === rid), g = r?.groups.find(x => x.part === part);
      if (g && rid !== scene.room && !out.some(o => o.key === k)) out.push({key: k, rid, g, label: `${g.label} · ${r.label}`, mask: maskUrl(sceneId, IAV[sceneId][k].mask)});
    }
    return out;
  }, [data, sceneId]);
  const [points, setPoints] = useState([]);
  useEffect(() => {
    let live = true;
    Promise.all(groups.filter(x => x.mask).map(x => maskPoint(x.mask).then(p => p && {key: x.key, label: x.label, ...p}))).then(ps => { if (live) setPoints(ps.filter(Boolean)); });
    return () => { live = false; };
  }, [groups]);
  useEffect(() => {
    if (panel !== 'materiais' || !open) return;
    const group = document.querySelector('.drawer .group.open'), list = document.querySelector('.drawer .groups');
    if (group && list) list.scrollTo({top: list.scrollTop + group.getBoundingClientRect().top - list.getBoundingClientRect().top, behavior: 'instant'});
  }, [open, panel]);
  function openGroup(key) {
    setPanel('materiais'); setOpen(key);
    const group = groups.find(g => g.key === key);
    if (group) requestAnimationFrame(() => aimAt(group.rid, group.g.part, baseId(shownSel(group.rid, group.g.part))));
  }

  if (error) return <Center><h1>Sessão indisponível</h1><p>{error}</p></Center>;
  if (!data) return <Center><div className="spinner"/></Center>;
  const chosenCount = data.rooms.reduce((n, r) => n + Object.values(r.selection).filter(Boolean).length, 0);
  const masked = new Set((MASKS[sceneId] || []).filter(k => !k.includes('/') || k.startsWith(scene.room + '/')).map(k => k.split('/').pop()));

  return <div className="experience">
    <Pano source={renderedScene.current === sceneId ? frame.canvas : null} version={frame.v} view={scene.view} target={aim?.scene === sceneId ? aim : null} minFov={sharpOn === sceneId ? 68 : 80} insetPanel={panel !== null} hotspots={scene.hotspots.filter(h => isShown(h.target))} points={points.map(p => { const x = groups.find(g => g.key === p.key), sel = x && shownSel(x.rid, x.g.part); return {...p, active: open === p.key && panel === 'materiais', color: sel ? customHex(sel) || colors[sel] : null}; })} onPoint={openGroup} onHotspot={id => { setSceneId(id); setFocus(null); setAim(null); setLocked(false); }} labelFor={label}/>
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
      <div className="drawer-head"><div><small>Materiais</small><h2>{room?.title || room?.label || 'Exterior'}</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      {msg && <p className="err">{msg}</p>}
      {(() => {
        if (!groups.length) return <p className="muted">Esta vista não tem materiais para escolher.</p>;
        return <div className="groups">{groups.map(({key, rid, g, label}) => {
          const spec = V?.parts[g.part], opts = spec ? g.products.filter(p => p.id === spec.base || spec.renders[p.id]) : g.products;
          const sel = shownSel(rid, g.part), sv = saved(rid, g.part), pend = pending[pkey(rid, g.part)], isPending = !!pend && pend.scene === sceneId && pend.id !== sv;
          const chosen = products.get(baseId(sel)), isOpen = open === key, shown = elParts.has(g.part) || masked.has(g.part) || !!V || rid !== scene.room;
          return <section key={key} className={'group' + (isOpen ? ' open' : '')}>
            <button className="group-head" onClick={() => isOpen ? setOpen(null) : openGroup(key)} aria-expanded={isOpen}>
              <span className="dot" style={{background: customHex(sel) || colors[sel] || 'transparent'}}/>
              <span className="gl"><b>{label}</b><small>{chosen ? chosen.title : 'Por escolher'}{isPending ? ' · por registar' : ''}{!shown ? ' · não visível nesta vista' : ''}</small></span><span className="chev">{isOpen ? '−' : '+'}</span>
            </button>
            {isOpen && <div className="options">{opts.map(p => <button key={p.id} className="option" aria-pressed={baseId(sel) === p.id}
                onClick={() => { setFocus(null); choose(rid, g.part, p.id); }}>
                {p.thumb ? <img src={p.thumb} alt="" loading="lazy"/> : <span className="noimg"/>}<span><b>{p.title}</b><small>{p.brand}{p.color ? ` · ${p.color}` : ''}</small></span></button>)}
              {g.products.some(p => p.id === 'paint-custom') && <label className="picker">Cor à escolha<input type="color" value={customHex(sel) || '#d9d2c5'} onChange={e => choose(rid, g.part, 'paint-custom#' + e.target.value.slice(1), true)}/></label>}
              {isPending
                ? <button className="register" disabled={busy || !!renderError || registering === pkey(rid, g.part)} onClick={() => register(rid, g.part)}>{registering === pkey(rid, g.part) ? 'A registar…' : 'Registar'}<small>{sel ? `${chosen?.title || 'Esta escolha'} em todas as vistas onde aparece` : 'Remover esta escolha'}</small></button>
                : sv ? <p className="registered">✓ Registado · aparece em todas as vistas onde se vê</p> : null}
            </div>}
          </section>;
        })}</div>;
      })()}
    </aside>}

    {panel === 'vistas' && <aside className="drawer wide">
      <div className="drawer-head"><div><small>A moradia</small><h2>Vistas</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      {FLOOR_ORDER.filter(f => SHOWN.some(s => s.floor === f)).map(f => <section key={f} className="floor"><h3>{f}</h3><div className="thumbs">{SHOWN.filter(s => s.floor === f).map(s =>
        <button key={s.id} aria-pressed={s.id === sceneId} onClick={() => { setSceneId(s.id); setFocus(null); setAim(null); setLocked(false); }}><img src={thumbUrl(s.id)} alt="" loading="lazy"/><span>{s.title}<small>{s.detail}</small></span></button>)}</div></section>)}
    </aside>}

    {panel === 'resumo' && <Summary data={data} products={products} onClose={() => setPanel(null)}/>}
    {panel === 'pedidos' && <Requests data={data} slug={slug} room={room} onSent={load} onClose={() => setPanel(null)}/>}
    {panel === 'modelo' && <div className="sheet">
      <div className="drawer-head"><div><small>Informativo</small><h2>Modelo 3D</h2></div><button className="x" onClick={() => setPanel(null)} aria-label="Fechar">×</button></div>
      <div className="model"><Model data={data} colors={colors}/></div>
      <p className="muted">Vista técnica da moradia com as cores das suas escolhas. Não é um render: serve para ver a casa no conjunto.</p>
    </div>}

    <footer className="status"><span>{chosenCount === 1 ? '1 escolha guardada' : `${chosenCount} escolhas guardadas`}</span><span className="hint">Arraste para olhar · clique nos círculos para mudar de divisão</span></footer>
  </div>;
}

function Center({children}) { return <div className="center">{children}</div>; }

function Summary({data, products, onClose}) {
  return <div className="sheet">
    <div className="drawer-head"><div><small>A sua seleção</small><h2>Resumo</h2></div><button className="x" onClick={onClose} aria-label="Fechar">×</button></div>
    <div className="summary">{data.rooms.map(r => <section key={r.id}><h3>{r.title}</h3><dl>{r.groups.map(g => { const id = r.selection[g.part], p = products.get(baseId(id)); return <div key={g.part}><dt>{g.label}</dt><dd>{p ? <>{p.title}{customHex(id) && <> · {customHex(id)}</>}<small>{p.brand}{p.ref ? ' · ' + p.ref : ''}</small></> : <span className="muted">Por escolher</span>}</dd></div>; })}</dl></section>)}</div>
    <p className="muted">As escolhas ficam guardadas neste endereço. Simulação visual: confirme sempre com as amostras físicas.</p>
  </div>;
}

function Requests({data, slug, room, onSent, onClose}) {
  const [text, setText] = useState(''), [sending, setSending] = useState(false), [msg, setMsg] = useState('');
  async function send(e) {
    e.preventDefault(); setSending(true); setMsg('');
    const res = await fetch(`/api/s/${slug}/requests`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({room: room?.id || 'exterior', text})});
    const j = await res.json(); setSending(false);
    if (!res.ok) { setMsg(j.error || 'Não foi possível enviar.'); return; }
    setText(''); setMsg('Pedido enviado ao seu consultor.'); onSent();
  }
  return <div className="sheet narrow">
    <div className="drawer-head"><div><small>Fora do catálogo</small><h2>Pedidos de alteração</h2></div><button className="x" onClick={onClose} aria-label="Fechar">×</button></div>
    <form onSubmit={send}><p className="muted">Descreva o que pretende mudar{room ? <> em <b>{room.label}</b></> : ''}: uma divisória, mover uma porta, outro acabamento. O pedido segue tal como o escrever.</p>
      <textarea value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="Ex.: no sótão, uma divisória em pladur para criar um escritório." required/>
      <div className="row"><button className="btn" disabled={sending || text.trim().length < 5}>{sending ? 'A enviar…' : 'Enviar pedido'}</button>{msg && <span className={/enviado/.test(msg) ? 'ok' : 'err'}>{msg}</span>}</div></form>
    <div className="reqs">{data.requests.length ? data.requests.map(r => <div key={r.id}><span className="pill">{r.status}</span><small>{new Date(r.createdAt).toLocaleDateString('pt-PT')}</small><p>{r.text}</p></div>) : <p className="muted">Ainda não enviou pedidos.</p>}</div>
  </div>;
}

function Model({data, colors}) {
  const tints = {}; for (const r of data.rooms) for (const [part, id] of Object.entries(r.selection)) { const hex = id && (customHex(id) || colors[id]); if (hex) (tints[r.id] ??= {})[part] = hex; }
  return <Casa3D tints={tints} focus={{position: [1700, 1000, 900], target: [430, 250, -480]}}/>;
}
