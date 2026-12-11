/* Composição de um panorama com os materiais escolhidos.
   Para cada componente com máscara (PNG em tons de cinzento, branco = zona do componente):
   - se existir uma variante fotorrealista (imagem IA alinhada), copia-a dentro da máscara;
   - senão, aplica a cor do produto mantendo a luz do render: cor_nova × (luminância do pixel / luminância média da zona).
   Assim mantêm-se as sombras, reflexos e o veio da madeira ou do mármore originais. */
const images = new Map(), pixels = new Map();
export function loadImage(url) {
  if (!images.has(url)) images.set(url, new Promise(res => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = url; }));
  return images.get(url);
}
async function data(url, w, h) {
  const key = `${url}@${w}x${h}`;
  if (!pixels.has(key)) pixels.set(key, loadImage(url).then(img => {
    if (!img) return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', {willReadFrequently: true});
    g.drawImage(img, 0, 0, w, h); return g.getImageData(0, 0, w, h).data;
  }));
  return pixels.get(key);
}
const toLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const LIN = Float32Array.from({length: 256}, (_, i) => toLin(i));
const toSrgb = v => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hexLin = hex => [1, 3, 5].map(i => LIN[parseInt(hex.slice(i, i + 2), 16)]);

/* layers: [{mask: url, hex?: '#rrggbb', variant?: url, strength?: 0..1}] */
/* live(): falso quando já foi pedida outra composição — a antiga não pode desenhar por cima da nova no mesmo canvas. */
export async function compose(baseUrl, layers, canvas, live = () => true) {
  const base = await loadImage(baseUrl); if (!base || !live()) return null;
  const w = base.naturalWidth, h = base.naturalHeight;
  const c = canvas || document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(base, 0, 0);
  if (!layers.length) return c;
  const img = g.getImageData(0, 0, w, h), px = img.data, src = Uint8ClampedArray.from(px);
  for (const L of layers) {
    const m = await data(L.mask, w, h); if (!m) continue;
    if (L.variant) {
      const v = await data(L.variant, w, h); if (!v) continue;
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
  if (!live()) return null;
  g.putImageData(img, 0, 0);
  return c;
}

/* Onde está um componente no panorama: centro da máscara (yaw/pitch, em radianos, mesma convenção do Pano)
   e meia-extensão angular (ex na horizontal, ey na vertical), para a câmara apontar e aproximar até caber. */
const focusCache = new Map();
export function maskFocus(url) {
  if (!focusCache.has(url)) focusCache.set(url, data(url, 444, 222).then(m => {
    if (!m) return null;
    const W = 444, H = 222, pts = [];
    let cx = 0, cy = 0, sp = 0, n = 0;
    for (let y = 0; y < H; y++) {
      const pitch = (0.5 - (y + 0.5) / H) * Math.PI, cw = Math.cos(pitch);
      for (let x = 0; x < W; x++) {
        const a = m[(y * W + x) * 4] / 255; if (a < 0.5) continue;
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
    const W = 444, H = 222, D = new Float32Array(W * H), BIG = 1e9;
    for (let p = 0; p < W * H; p++) D[p] = m[p * 4] >= 128 ? BIG : 0;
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
export const hdSupported = () => {
  try { const g = document.createElement('canvas').getContext('webgl'); return !!g && g.getParameter(g.MAX_TEXTURE_SIZE) >= 5760 && 'filter' in CanvasRenderingContext2D.prototype; }
  catch { return false; }
};
const alphaMasks = new Map(), means = new Map();
function alphaMask(url) {
  if (!alphaMasks.has(url)) alphaMasks.set(url, loadImage(url).then(img => {
    if (!img) return null;
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i];
    g.putImageData(d, 0, 0); return c;
  }));
  return alphaMasks.get(url);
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
let tmpCanvas;
export async function composeHD(baseUrl, layers, canvas, live = () => true) {
  const base = await loadImage(hdUrl(baseUrl)); if (!base) return null;
  const ready = (await Promise.all(layers.map(async L => {
    const m = await alphaMask(L.mask); if (!m) return null;
    if (L.variant) { const v = await loadImage(hdUrl(L.variant)) || await loadImage(L.variant); return v && {...L, m, v}; }
    if (L.hex) { const mean = await meanLum(baseUrl, L.mask); return mean && {...L, m, mean}; }
    return null;
  }))).filter(Boolean);
  if (!live()) return null;
  const W = base.naturalWidth, H = base.naturalHeight;
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d'); g.drawImage(base, 0, 0);
  tmpCanvas ||= document.createElement('canvas'); tmpCanvas.width = W; tmpCanvas.height = H;
  const t = tmpCanvas.getContext('2d');
  for (const L of ready) {
    t.globalCompositeOperation = 'source-over'; t.globalAlpha = 1; t.filter = 'none'; t.clearRect(0, 0, W, H);
    if (L.v) t.drawImage(L.v, 0, 0, W, H);
    else {
      t.filter = `grayscale(1) brightness(${(1 / L.mean ** (1 / 2.2)).toFixed(4)})`; t.drawImage(base, 0, 0); t.filter = 'none';
      t.globalCompositeOperation = 'multiply'; t.fillStyle = L.hex; t.fillRect(0, 0, W, H);
    }
    t.globalCompositeOperation = 'destination-in'; t.globalAlpha = L.strength ?? 1; t.drawImage(L.m, 0, 0, W, H);
    g.drawImage(tmpCanvas, 0, 0);
  }
  return canvas;
}
