/* Composição de um panorama com os materiais escolhidos.
   Para cada componente com máscara (PNG em tons de cinzento, branco = zona do componente):
   - se existir uma variante fotorrealista (imagem IA alinhada), copia-a dentro da máscara;
   - senão, aplica a cor do produto mantendo a luz do render: cor_nova × (luminância do pixel / luminância média da zona).
   Assim mantêm-se as sombras, reflexos e o veio da madeira ou do mármore originais. */
import {BudgetCache, panoramaWidth, maskThreshold} from './panoQuality.js';
import {alignWcWall,drawWhiteCeiling,drawFinish,toiletPatches,toiletRect,vanityPatch,vanityRect,wcBasinPatches,wcBasinRect} from './wcSocial.js';
import {wardrobeRect,wardrobePatch} from './suiteWardrobe.js';
import {bathHandles,doorPatch,doorRects} from './suiteDoors.js';
import {doorSurface,neutralDoor,tintDoorPixels} from './doorFinishes.js';
import {bathroomPatch,bathroomRect} from './suiteBathroom.js';
import {mainBathRect} from './mainBathroom.js';
import {atticRect} from './attic.js';
import {diningRect,diningCamera,diningViews} from './dining.js';
import {balanceBathroom} from './bathroomLight.js';
import {plasterScene,applyPlaster} from './plaster.js';
import {atelierUrl} from './atelier.js';
import {kitchenDoorRect,tintKitchenLever} from './kitchenDoor.js';
const atelierRects = {mainBath:mainBathRect, attic:atticRect, dining:diningRect, kitchenDoor:()=>kitchenDoorRect};
const hasWcFloor = layers => layers.some(l => l.mask === '/pano/masks/wc_social/ia--floor-wet.png');

async function finishes(g,base,layers,w,h,live) {
  const patches=toiletPatches(layers), vanity=vanityPatch(layers);
  // The cabinet goes behind the independently selected basin and tap.
  const drawPatch=(img,{left,top,width,height},surface={})=>{
    const sx=w/5760,sy=h/2880;
    g.imageSmoothingQuality='high';
    const swatch=bathHandles[surface.lever]?.swatch;
    if (!swatch && (!surface.color || surface.color===neutralDoor)) {
      g.drawImage(img,left*sx,top*sy,width*sx,height*sy);
      return;
    }
    // Work on a copy: the same decoded patch is reused by every colour.
    const c=document.createElement('canvas');
    c.width=img.naturalWidth || img.width; c.height=img.naturalHeight || img.height;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    try {
      ctx.drawImage(img,0,0);
      if (swatch) tintKitchenLever(ctx,swatch);
      else {
        const pixels=ctx.getImageData(0,0,c.width,c.height);
        tintDoorPixels(pixels.data,surface.color,surface.product);
        ctx.putImageData(pixels,0,0);
      }
      g.drawImage(c,left*sx,top*sy,width*sx,height*sy);
    } finally { c.width=c.height=1; }
  };
  const wardrobe=layers.find(l=>l.finish==='suite-wardrobe');
  if (wardrobe) {
    const image=await loadImage(wardrobePatch(wardrobe));
    if (!live()) return;
    if (!image) throw new Error('Não foi possível carregar o roupeiro.');
    drawPatch(image,wardrobeRect);
  }
  if (vanity) {
    const img=await loadImage(vanity);
    if (!live()) return;
    if (!img) throw new Error('Não foi possível carregar o móvel.');
    drawPatch(img,vanityRect);
  }
  const inset=wcBasinPatches(layers);
  for (const layer of layers) {
    if (!layer.finish || layer.finish==='bath-furniture' || layer.finish==='suite-wardrobe') continue;
    if (inset.length && layer.finish==='basin') {
      for (const url of inset) {
        const img=await loadImage(url);
        if (!live()) return;
        if (!img) throw new Error('Não foi possível carregar o lavatório.');
        drawPatch(img,wcBasinRect);
      }
      continue;
    }
    if (atelierRects[layer.finish]) {
      const rect=atelierRects[layer.finish](layer.scene,layer.part);
      const surface=layer.finish==='attic' && layer.part==='interior-door' ? doorSurface(layer) : layer;
      const img=await loadImage(atelierUrl(surface),surface.lever ? rect.width : Math.ceil(rect.width*w/5760));
      if (!live()) return;
      if (!img) throw new Error('Não foi possível carregar o acabamento escolhido.');
      drawPatch(img,rect,surface);
      continue;
    }
    if (layer.finish==='suite-bath') {
      const img=await loadImage(bathroomPatch(layer.part,layer.product,layer.behind),w);
      if (!live()) return;
      if (!img) throw new Error('Não foi possível carregar o acabamento da casa de banho.');
      drawPatch(img,bathroomRect(layer.part));
      continue;
    }
    if (layer.finish==='suite-door') {
      const surface=doorSurface(layer);
      const img=await loadImage(doorPatch(surface.piece,surface.product));
      if (!live()) return;
      if (!img) throw new Error('Não foi possível carregar o acabamento da porta.');
      drawPatch(img,doorRects[layer.piece],surface);
      continue;
    }
    if (patches.length && (layer.finish==='toilet'||layer.finish==='toilet-seat')) continue;
    drawFinish(g,base,layer,w,h);
  }
  if (!patches.length) return;
  const overlays=await Promise.all(patches.map(url=>loadImage(url)));
  if (!live()) return;
  if (overlays.some(img=>!img)) throw new Error('Não foi possível carregar a sanita.');
  for (const img of overlays) drawPatch(img,toiletRect);
}
// Keep exactly one prepared room. A single HD finish would otherwise evict
// the panorama and force another full plaster pass on every comparison.
const currentRoom = new BudgetCache(64 * 1024 * 1024, 1);
const images = new BudgetCache(80 * 1024 * 1024, 28), pendingImages = new Map();
const pixels = new BudgetCache(24 * 1024 * 1024, 32);
export function loadImage(url, maxWidth = Infinity) {
  const key = Number.isFinite(maxWidth) ? `${url}@${maxWidth}` : url;
  const scene=plasterScene(url);
  const social = url === '/pano/wc_social.webp' || url === '/pano/hd/wc_social.webp';
  const cache = scene || social ? currentRoom : images;
  const cached = cache.get(key); if (cached) return Promise.resolve(cached);
  if (!pendingImages.has(key)) {
    const photo = new Promise(resolve => {
      const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
      if (scene || social) img.fetchPriority='high';
      const timeout=setTimeout(()=>{ img.onload=img.onerror=null; img.removeAttribute('src'); resolve(null); },18000);
      img.onload = () => { clearTimeout(timeout); resolve(img); };
      img.onerror = () => { clearTimeout(timeout); resolve(null); };
      img.src = url;
    });
    // Load only the current room's mask, in parallel with its panorama.
    const map=scene && loadImage('/pano/plaster/'+scene+'.png');
    const job = Promise.all([photo,map]).then(([img,mask]) => {
      if (!img || (scene && !mask)) return null;
      let decoded = img;
      // Preparar o acabamento fixo uma vez por resolução, antes das escolhas.
      if (social || mask || img.naturalWidth > maxWidth) {
        decoded = document.createElement('canvas'); decoded.width = Math.min(maxWidth,img.naturalWidth);
        decoded.height = Math.round(decoded.width * img.naturalHeight / img.naturalWidth);
        const ctx = decoded.getContext('2d',{willReadFrequently:social || !!mask});
        ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, decoded.width, decoded.height);
        if (social) drawWhiteCeiling(ctx,decoded.width,decoded.height);
        balanceBathroom(ctx,social?'wc_social':scene);
        if (mask) applyPlaster(ctx,mask,diningViews[scene] ? diningCamera({}).balance : undefined);
      }
      return cache.set(key, decoded, (decoded.naturalWidth || decoded.width) * (decoded.naturalHeight || decoded.height) * 4);
    }).finally(()=>pendingImages.delete(key));
    pendingImages.set(key, job);
  }
  return pendingImages.get(key);
}
async function data(url, w, h) {
  const key = `${url}@${w}x${h}`, cached = pixels.get(key); if (cached) return cached;
  const img = await loadImage(url); if (!img) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true});
  try { g.drawImage(img, 0, 0, w, h); return pixels.set(key, g.getImageData(0, 0, w, h).data, w * h * 4); }
  finally { c.width = c.height = 1; }
}
const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const LIN = Float32Array.from({length: 256}, (_, i) => toLin(i));
const toSrgb = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hexLin = hex => [1, 3, 5].map(i => LIN[parseInt(hex.slice(i, i + 2), 16)]);

/* layers: [{mask: url, hex?: '#rrggbb', variant?: url, strength?: 0..1}] */
/* live(): falso quando já foi pedida outra composição — a antiga não pode desenhar por cima da nova no mesmo canvas. */
export async function compose(baseUrl, layers, canvas, live = () => true) {
  const base = await loadImage(baseUrl); if (!base || !live()) return null;
  if (!layers.length) return base;
  const w = base.naturalWidth || base.width, h = base.naturalHeight || base.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true});
  g.drawImage(base,0,0);
  if (layers.every(layer=>atelierRects[layer.finish])) {
    await finishes(g,base,layers,w,h,live);
    return commit(c,canvas,live);
  }
  if (hasWcFloor(layers)) alignWcWall(g,w,h);
  const img = g.getImageData(0, 0, w, h), px = img.data, src = Uint8ClampedArray.from(px);
  for (const L of layers) {
    if (L.finish) continue;
    const m = await data(L.mask, w, h); if (!live()) { c.width = c.height = 1; return null; } if (!m) throw new Error('Não foi possível carregar o recorte do material.');
    if (L.variant) {
      const source = await data(L.variant, w, h); if (!live()) { c.width = c.height = 1; return null; } if (!source) throw new Error('Não foi possível carregar o acabamento.');
      const v = L.color ? source.slice() : source;
      if (L.color) tintDoorPixels(v,L.color,L.source);
      for (let i = 0; i < px.length; i += 4) { const a = m[i] / 255; if (a) for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - a) + v[i + k] * a; }
      continue;
    }
    if (!L.hex) continue;
    let sum = 0, n = 0;
    for (let i = 0; i < px.length; i += 16) { const a = m[i]; if (a > 128) { sum += 0.2126 * LIN[src[i]] + 0.7152 * LIN[src[i + 1]] + 0.0722 * LIN[src[i + 2]]; n++; } }
    if (!n) continue;
    const mean = sum / n, t = hexLin(L.hex), s = L.strength ?? 1;
    for (let i = 0; i < px.length; i += 4) {
      const a = m[i] / 255 * s; if (!a) continue;
      const r = LIN[src[i]], gg = LIN[src[i + 1]], b = LIN[src[i + 2]], shade = (0.2126 * r + 0.7152 * gg + 0.0722 * b) / mean;
      const hi = Math.max(0, shade - 1.25) * 0.5;  // realces especulares ficam claros
      for (let k = 0; k < 3; k++) { const o = toSrgb(Math.min(1, t[k] * shade + hi)); px[i + k] = px[i + k] * (1 - a) + o * a; }
    }
  }
  g.putImageData(img, 0, 0);
  await finishes(g,base,layers,w,h,live);
  return commit(c, canvas, live);
}

/* Onde está um componente no panorama: centro da máscara (yaw/pitch, em radianos, mesma convenção do Pano)
   e meia-extensão angular (ex na horizontal, ey na vertical), para a câmara apontar e aproximar até caber. */
const focusCache = new Map();
export function maskFocus(url) {
  if (!focusCache.has(url)) focusCache.set(url, data(url, 444, 222).then(m => {
    if (!m) return null;
    const W = 444, H = 222, pts = [], threshold = maskThreshold(m) / 255;
    let cx = 0, cy = 0, sp = 0, n = 0;
    for (let y = 0; y < H; y++) {
      const pitch = (0.5 - (y + 0.5) / H) * Math.PI, cw = Math.cos(pitch);
      for (let x = 0; x < W; x++) {
        const a = m[(y * W + x) * 4] / 255; if (a < threshold) continue;
        const yaw = ((x + 0.5) / W - 0.5) * 2 * Math.PI, wt = a * cw;
        cx += wt * Math.cos(yaw); cy += wt * Math.sin(yaw); sp += wt * pitch; n += wt; pts.push(yaw, pitch, wt);
      }
    }
    if (!n) return null;
    const yaw = Math.atan2(cy, cx), pitch = sp / n;
    let vx = 0, vy = 0;
    for (let i = 0; i < pts.length; i += 3) { const d = Math.atan2(Math.sin(pts[i] - yaw), Math.cos(pts[i] - yaw)) * Math.cos(pts[i + 1]), e = pts[i + 1] - pitch; vx += pts[i + 2] * d * d; vy += pts[i + 2] * e * e; }
    return {yaw, pitch, ex: 2 * Math.sqrt(vx / n), ey: 2 * Math.sqrt(vy / n)};
  }));
  return focusCache.get(url);
}

/* Ponto onde pôr a bolinha de um elemento: o píxel da máscara mais afastado das bordas (bem dentro do elemento,
   mesmo em máscaras em várias partes, como as paredes). Distância de chanfro em 444×222; as linhas perto dos polos
   contam menos (estão esticadas na equiretangular). */
const pointCache = new Map();
export function maskPoint(url) {
  if (!pointCache.has(url)) pointCache.set(url, data(url, 444, 222).then(m => {
    if (!m) return null;
    const W = 444, H = 222, D = new Float32Array(W * H), BIG = 1e9, threshold = maskThreshold(m);
    for (let p = 0; p < W * H; p++) D[p] = m[p * 4] >= threshold ? BIG : 0;
    const at = (x, y) => y < 0 || y >= H ? 0 : D[y * W + (x + W) % W];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (D[p]) D[p] = Math.min(D[p], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4); }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const p = y * W + x; if (D[p]) D[p] = Math.min(D[p], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4); }
    let best = -1, bp = -1;
    for (let p = 0; p < W * H; p++) { const y = p / W | 0, v = D[p] * Math.cos((0.5 - (y + 0.5) / H) * Math.PI); if (v > best) { best = v; bp = p; } }
    if (best <= 0) return null;
    return {yaw: ((bp % W + 0.5) / W - 0.5) * 2 * Math.PI, pitch: (0.5 - ((bp / W | 0) + 0.5) / H) * Math.PI};
  }));
  return pointCache.get(url);
}

/* Composição HD (panoramas ampliados em public/pano/hd/, 5760×2880).
   Usa operações de canvas aceleradas pela GPU em vez de percorrer os 16,6 Mpx em JavaScript:
   - variante fotorrealista: desenha a variante HD e recorta-a pela máscara (destination-in);
   - cor: tons de cinzento × brilho (normalizado pela luminância média da zona, calculada na versão pequena) × cor (multiply).
   Carrega tudo primeiro e só depois desenha, de uma vez, para que composições sobrepostas não se misturem. */
export const hdUrl = url => url.replace('/pano/', '/pano/hd/');
export function hdSupported() {
  let g;
  try {
    g = document.createElement('canvas').getContext('webgl');
    // A touch screen alone says nothing about texture size (notably on iPad).
    const constrained = navigator.deviceMemory && navigator.deviceMemory <= 4;
    return g ? panoramaWidth(g.getParameter(g.MAX_TEXTURE_SIZE), constrained) : 0;
  } catch { return 0; }
  finally { g?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
const alphaMasks = new BudgetCache(24 * 1024 * 1024, 24), means = new Map();
async function alphaMask(url, maxWidth) {
  const key = `${url}@${maxWidth}`, cached = alphaMasks.get(key); if (cached) return cached;
  const img = await loadImage(url, maxWidth); if (!img) return null;
  const c = document.createElement('canvas'); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
  const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i];
  g.putImageData(d, 0, 0); return alphaMasks.set(key, c, c.width * c.height * 4);
}
function commit(staging, canvas, live) {
  if (!live()) { staging.width = staging.height = 1; return null; }
  if (!canvas) return staging;
  canvas.width = staging.width; canvas.height = staging.height;
  canvas.getContext('2d').drawImage(staging, 0, 0);
  staging.width = staging.height = 1;
  return canvas;
}
function meanLum(baseUrl, mask) {
  const key = baseUrl + '|' + mask;
  if (!means.has(key)) means.set(key, Promise.all([data(baseUrl, 444, 222), data(mask, 444, 222)]).then(([b, m]) => {
    if (!b || !m) return null; let s = 0, n = 0;
    for (let i = 0; i < m.length; i += 4) if (m[i] > 128) { s += 0.2126 * LIN[b[i]] + 0.7152 * LIN[b[i + 1]] + 0.0722 * LIN[b[i + 2]]; n++; }
    return n ? s / n : null;
  }));
  return means.get(key);
}
export async function composeHD(baseUrl, layers, canvas, live = () => true, maxWidth = 5760) {
  const base = await loadImage(hdUrl(baseUrl), maxWidth); if (!base || !live()) return null;
  if (!layers.length) return base;
  const W = base.naturalWidth || base.width, H = base.naturalHeight || base.height;
  const staging = document.createElement('canvas'), scratch = document.createElement('canvas');
  staging.width = W; staging.height = H;
  if (layers.some(layer=>!layer.finish)) { scratch.width=W; scratch.height=H; }
  const g = staging.getContext('2d'), t = scratch.getContext('2d');
  g.imageSmoothingQuality = t.imageSmoothingQuality = 'high';
  try {
    g.drawImage(base, 0, 0, W, H);
    if (hasWcFloor(layers)) alignWcWall(g,W,H);
    // Sequential decoding bounds peak memory on iPad. No incomplete frame is ever published.
    for (const L of layers) {
      if (!live()) return null;
      if (L.finish) continue;
      const m = await alphaMask(L.mask, maxWidth); if (!live()) return null;
      if (!m) throw new Error('Não foi possível carregar o recorte do material.');
      t.globalCompositeOperation = 'source-over'; t.globalAlpha = 1; t.clearRect(0, 0, W, H);
      if (L.variant) {
        const v = await loadImage(hdUrl(L.variant), maxWidth) || await loadImage(L.variant);
        if (!live()) return null;
        if (!v) throw new Error('Não foi possível carregar o acabamento.');
        t.drawImage(v, 0, 0, W, H);
        if (L.color && L.color!==neutralDoor) {
          // Only the social WC door uses a full panorama. Read its occupied
          // region before masking, keeping the lever and its shadow intact.
          const x=Math.floor(W*3820/5760), y=Math.floor(H*232/2880);
          const pixels=t.getImageData(x,y,Math.ceil(W*1810/5760),Math.ceil(H*2508/2880));
          tintDoorPixels(pixels.data,L.color,L.source);
          t.putImageData(pixels,x,y);
        }
      } else if (L.hex) {
        // Photographic layers do not depend on Canvas.filter (not present on older Safari).
        if (!('filter' in t)) throw new Error('Este navegador não suporta a simulação de cor.');
        const mean = await meanLum(baseUrl, L.mask); if (!live()) return null;
        if (!mean) throw new Error('Não foi possível preparar a cor.');
        t.filter = `grayscale(1) brightness(${(1 / mean ** (1 / 2.2)).toFixed(4)})`;
        t.drawImage(base, 0, 0, W, H); t.filter = 'none';
        t.globalCompositeOperation = 'multiply'; t.fillStyle = L.hex; t.fillRect(0, 0, W, H);
      } else continue;
      t.globalCompositeOperation = 'destination-in'; t.globalAlpha = L.strength ?? 1;
      t.drawImage(m, 0, 0, W, H); g.drawImage(scratch, 0, 0);
    }
    await finishes(g,base,layers,W,H,live);
    return commit(staging, canvas, live);
  } finally { staging.width = staging.height = scratch.width = scratch.height = 1; }
}
