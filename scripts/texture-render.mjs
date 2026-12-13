/* Renderiza um material numa vista 360° a partir da sua imagem de textura (public/textures/<produto>.jpg, ver
   scripts/make-textures.mjs), em vez de pintar uma cor por cima. A luz da foto original fica: sombras, sol, reflexos
   suaves (luminância da foto, desfocada para tirar o desenho do material antigo) multiplicam a textura, em luz linear.

   node scripts/texture-render.mjs <vista> <chave> <modo> <produto> [<produto> ...]
     chave: o componente ("floor-wet"), um componente de outra divisão ("sala/floor-dry") ou uma porta ("interior-door~0")
     modo:  floor  → plano do chão: a textura assenta no chão em perspetiva real (tamanho real das réguas/peças)
            paint  → parede pintada: a cor da tinta com a luz (e a cor da luz) da foto
            door   → folha de porta: a textura da folha esticada entre as quatro arestas da porta
            wall   → revestimento de parede: grelha de peças em cada parede (distância de cada coluna pelo rodapé)
   env: H (altura da câmara, m; 1,6), ANGLE (graus; rumo das réguas, por omissão medido no chão da foto), OWNER (divisão
        dona, para portas), MASK (máscara de origem, por omissão a da chave)
   → public/pano/ia/<vista>/<chave>--<produto>.webp, public/pano/hd/ia/…, máscara ia--<chave> e entrada em data/ia-variants.json */
import sharp from 'sharp';
import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'node:fs';

const [scene, key, mode, ...products] = process.argv.slice(2);
const file = key.replace('/', '--'), part = key.split('/').pop().split('~')[0];
const H = +(process.env.H ?? 1.6);
const maskName = process.env.MASK || file;
// Versioned assets keep previous renders available and invalidate browser caches.
const suffix = process.env.SUFFIX || '';
const outMaskName = `ia--${file}${suffix}`;
mkdirSync(`public/pano/ia/${scene}`, {recursive: true}); mkdirSync(`public/pano/hd/ia/${scene}`, {recursive: true});
const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const srgb = v => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
const dir = (x, y, W, Hh) => { const yaw = ((x + 0.5) / W - 0.5) * 2 * Math.PI, pitch = (0.5 - (y + 0.5) / Hh) * Math.PI; return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; };

// ---- textura com pirâmide de mip (para não cintilar ao longe)
async function loadTex(id) {
  const meta = JSON.parse(readFileSync(`public/textures/${id}.json`, 'utf8'));
  let img = sharp(`public/textures/${id}.jpg`).removeAlpha(), {width: w0, height: h0} = await img.metadata();
  const levels = [];
  for (let w = w0, h = h0; w >= 8 && h >= 8; w >>= 1, h >>= 1) {
    const d = await sharp(`public/textures/${id}.jpg`).removeAlpha().resize(w, h).raw().toBuffer(), f = new Float32Array(w * h * 3);
    for (let i = 0; i < f.length; i++) f[i] = lin[d[i]];
    levels.push({w, h, f});
  }
  return {meta, levels};
}
function sampleLevel(L, u, v, wrap = true) {
  if (wrap) { u -= Math.floor(u); v -= Math.floor(v); } else { u = Math.min(0.9999, Math.max(0, u)); v = Math.min(0.9999, Math.max(0, v)); }
  const x = u * L.w - 0.5, y = v * L.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (xx, yy, k) => { xx = ((xx % L.w) + L.w) % L.w; yy = wrap ? ((yy % L.h) + L.h) % L.h : Math.min(L.h - 1, Math.max(0, yy)); return L.f[(yy * L.w + xx) * 3 + k]; };
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++) o[k] = (at(x0, y0, k) * (1 - fx) + at(x0 + 1, y0, k) * fx) * (1 - fy) + (at(x0, y0 + 1, k) * (1 - fx) + at(x0 + 1, y0 + 1, k) * fx) * fy;
  return o;
}
function sample(T, u, v, texels, wrap = true) {
  const lod = Math.max(0, Math.min(T.levels.length - 1, Math.log2(Math.max(1, texels))));
  const lo = Math.floor(lod), hi = Math.min(lo + 1, T.levels.length - 1), f = lod - lo;
  const a = sampleLevel(T.levels[lo], u, v, wrap);
  if (!f) return a;
  const b = sampleLevel(T.levels[hi], u, v, wrap);
  return a.map((v, k) => v * (1 - f) + b[k] * f);
}
// The floor footprint is elongated at grazing angles. Isotropic mip selection
// blurs the grain in both directions. Filter only along its actual long axis.
function sampleFloor(T, u, v, dx, dy) {
  const W = T.levels[0].w, H = T.levels[0].h;
  const ax = dx[0] * W, ay = dx[1] * H, bx = dy[0] * W, by = dy[1] * H;
  const xx = ax * ax + bx * bx, yy = ay * ay + by * by, xy = ax * ay + bx * by;
  const major = Math.sqrt(Math.max(0, (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2));
  const minor = Math.abs(ax * by - ay * bx) / Math.max(major, 1e-8);
  const footprint = Math.max(1, minor, major / 8), taps = Math.max(1, Math.min(8, Math.ceil(major / footprint)));
  if (taps === 1) return sample(T, u, v, footprint);
  const angle = .5 * Math.atan2(2 * xy, xx - yy), du = Math.cos(angle) * major / W, dv = Math.sin(angle) * major / H;
  const color = [0, 0, 0];
  for (let i = 0; i < taps; i++) {
    const offset = (i + .5) / taps - .5, c = sample(T, u + du * offset, v + dv * offset, footprint);
    for (let k = 0; k < 3; k++) color[k] += c[k] / taps;
  }
  return color;
}

// ---- máscara e luz da foto (na resolução pequena, para os parâmetros)
const MW = 1774, MH = 887;
const M0 = await sharp(`public/pano/masks/${scene}/${maskName}.png`).greyscale().resize(MW, MH).extractChannel(0).raw().toBuffer();
const B0 = await sharp(`public/pano/${scene}.webp`).removeAlpha().resize(MW, MH).raw().toBuffer();

// paredes desta vista (segmentação), para calibrar a luz; centro do elemento em yaw
let wallRef = null;
{ const f = [`work/seg/${scene}90-wall.png`, `work/seg/${scene}-wall.png`].find(existsSync);
  if (f) { const m = await sharp(f).extractChannel(0).resize(MW, MH).raw().toBuffer(); let cx = 0, cz = 0;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (M0[y * MW + x] >= 128) { const yaw = ((x + 0.5) / MW - 0.5) * 2 * Math.PI; cx += Math.sin(yaw); cz += Math.cos(yaw); }
    wallRef = {m, yaw: Math.atan2(cx, cz)}; } }
// rumo das réguas do chão da foto (tensor de estrutura numa vista de cima à volta da câmara)
function floorAngle() {
  const N = 400, R = 3, G = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const X = (i / N * 2 - 1) * R, Z = (j / N * 2 - 1) * R, d = [X, -H, Z], n = Math.hypot(...d);
    const yaw = Math.atan2(d[0], d[2]), pitch = Math.asin(d[1] / n), x = Math.round((0.5 + yaw / (2 * Math.PI)) * MW - 0.5), y = Math.round((0.5 - pitch / Math.PI) * MH - 0.5);
    const p = ((y * MW) + ((x % MW) + MW) % MW);
    G[j * N + i] = M0[p] > 128 ? B0[p * 3] + B0[p * 3 + 1] + B0[p * 3 + 2] : NaN;
  }
  let sxx = 0, syy = 0, sxy = 0;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const gx = G[j * N + i + 1] - G[j * N + i - 1], gy = G[(j + 1) * N + i] - G[(j - 1) * N + i]; if (Number.isNaN(gx) || Number.isNaN(gy) || Math.abs(gx) + Math.abs(gy) > 120) continue; sxx += gx * gx; syy += gy * gy; sxy += gx * gy; }
  // direção do gradiente dominante = perpendicular às réguas; as réguas correm ao longo da outra
  return 0.5 * Math.atan2(2 * sxy, sxx - syy) + Math.PI / 2;
}
const angle = process.env.ANGLE !== undefined ? +process.env.ANGLE * Math.PI / 180 : mode === 'floor' ? floorAngle() : 0;
if (mode === 'floor') console.log('rumo das réguas', (angle * 180 / Math.PI).toFixed(1) + '°');

// porta: as quatro arestas no plano tangente centrado na porta (retas 3D → retas neste plano)
let doorFit = null;
if (mode === 'door') {
  let cx = 0, cz = 0, sp = 0, n = 0;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const a = M0[y * MW + x]; if (a < 128) continue; const d = dir(x, y, MW, MH); cx += d[0]; cz += d[2]; sp += Math.asin(d[1]); n++; }
  const yaw0 = Math.atan2(cx, cz), pitch0 = sp / n, cy = Math.cos(yaw0), sy = Math.sin(yaw0), cp = Math.cos(pitch0), spp = Math.sin(pitch0);
  const inv = d => { const c1 = cy * d[0] - sy * d[2], h1 = sy * d[0] + cy * d[2], l = cp * d[1] - spp * h1, z = spp * d[1] + cp * h1; return z > 0.05 ? [c1 / z, l / z] : null; };
  const pts = [];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (M0[y * MW + x] >= 128) { const r = inv(dir(x, y, MW, MH)); if (r) pts.push(r); }
  const bx = [Infinity, -Infinity], by = [Infinity, -Infinity];
  for (const p of pts) { if (p[0] < bx[0]) bx[0] = p[0]; if (p[0] > bx[1]) bx[1] = p[0]; if (p[1] < by[0]) by[0] = p[1]; if (p[1] > by[1]) by[1] = p[1]; }
  // extremos por faixa e reta ajustada (ignora as faixas com menos pontos, onde há móveis à frente)
  const fit = (axis, side) => {
    const NB = 40, lo = axis ? bx[0] : by[0], hi = axis ? bx[1] : by[1], ex = new Array(NB).fill(null);
    for (const p of pts) { const t = axis ? p[0] : p[1], b = Math.min(NB - 1, Math.floor((t - lo) / (hi - lo) * NB)), v = axis ? p[1] : p[0]; if (ex[b] === null || (side > 0 ? v > ex[b] : v < ex[b])) ex[b] = v; }
    const xs = [], ys = []; for (let b = 3; b < NB - 3; b++) if (ex[b] !== null) { xs.push(lo + (b + 0.5) / NB * (hi - lo)); ys.push(ex[b]); }
    // reta robusta: mediana dos declives entre pares, depois mediana dos cortes
    const sl = []; for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) sl.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
    sl.sort((a, b) => a - b); const m = sl[sl.length >> 1] || 0, cs = xs.map((x, i) => ys[i] - m * x).sort((a, b) => a - b);
    // o lado tapado (móveis) puxa para dentro: fica o extremo mais exterior das retas candidatas
    return {m, c: side > 0 ? cs[Math.floor(cs.length * 0.85)] : cs[Math.floor(cs.length * 0.15)]};
  };
  doorFit = {inv, L: fit(false, -1), R: fit(false, 1), T: fit(true, 1), B: fit(true, -1)};
}

// ---- revestimento de parede: distância de cada coluna até à parede, pela linha de baixo da máscara (rodapé/bancada)
let wallDist = null, wallPlanes = null;
if (mode === 'wall') {
  wallDist = new Float32Array(MW).fill(NaN);
  // onde o chão encontra a parede: o píxel de chão mais alto de cada coluna (segmentação); sem ela, o fundo da máscara
  const fl = [`work/seg/${scene}-floor.png`, `work/seg/${scene}90-floor.png`].filter(existsSync);
  const F = fl.length ? await sharp(fl[0]).extractChannel(0).resize(MW, MH).raw().toBuffer() : null;
  if (fl[1]) { const F2 = await sharp(fl[1]).extractChannel(0).resize(MW, MH).raw().toBuffer(); for (let p = 0; p < MW * MH; p++) if (F2[p] > F[p]) F[p] = F2[p]; }
  for (let x = 0; x < MW; x++) {
    let yb = -1;
    if (F) { for (let y = Math.floor(MH * 0.52); y < MH; y++) if (F[y * MW + x] > 128) { yb = y; break; } }
    else for (let y = MH - 1; y >= 0; y--) if (M0[y * MW + x] >= 128) { yb = y; break; }
    if (yb < 0) continue; const pitch = (0.5 - (yb + 0.5) / MH) * Math.PI; if (pitch < -0.05) wallDist[x] = H / Math.tan(-pitch);
  }
  // pontos de contacto chão-parede na planta (X, Z), por ordem de rumo; simplificados em segmentos retos (cada parede
  // é um plano vertical): Douglas-Peucker com tolerância de 6 cm
  const pts = []; for (let x = 0; x < MW; x += 2) { const D = wallDist[x]; if (Number.isNaN(D) || D > 12) continue; const yaw = ((x + 0.5) / MW - 0.5) * 2 * Math.PI; pts.push({x, X: Math.sin(yaw) * D, Z: Math.cos(yaw) * D}); }
  const dp = (a, b, out) => { let bi = -1, bd = 0; const A = pts[a], B = pts[b], dx = B.X - A.X, dz = B.Z - A.Z, L = Math.hypot(dx, dz) || 1e-6;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i].X - A.X) * dz - (pts[i].Z - A.Z) * dx) / L; if (d > bd) { bd = d; bi = i; } }
    if (bd > 0.06 && bi > a) { dp(a, bi, out); dp(bi, b, out); } else out.push([a, b]); };
  const segs = []; if (pts.length > 4) dp(0, pts.length - 1, segs);
  // ajusta cada segmento por mínimos quadrados aos seus pontos (mais estável que os extremos)
  const planes = segs.filter(([a, b]) => b - a >= 4).map(([a, b]) => {
    let mx = 0, mz = 0; const n = b - a + 1; for (let i = a; i <= b; i++) { mx += pts[i].X; mz += pts[i].Z; } mx /= n; mz /= n;
    let sxx = 0, szz = 0, sxz = 0; for (let i = a; i <= b; i++) { const ux = pts[i].X - mx, uz = pts[i].Z - mz; sxx += ux * ux; szz += uz * uz; sxz += ux * uz; }
    const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), tx = Math.cos(th), tz = Math.sin(th);
    return {x0: pts[a].x, x1: pts[b].x, mx, mz, tx, tz, nx: -tz, nz: tx};
  });
  wallPlanes = planes;
  console.log('paredes (planos)', planes.length);
  const out = new Float32Array(MW).fill(NaN);
  for (let x = 0; x < MW; x++) { const v = []; for (let d = -25; d <= 25; d++) { const q = wallDist[(x + d + MW) % MW]; if (!Number.isNaN(q)) v.push(q); } if (v.length > 5) { v.sort((a, b) => a - b); out[x] = v[v.length >> 1]; } }
  for (let x = 0; x < MW; x++) if (Number.isNaN(out[x])) { for (let d = 1; d < MW / 2; d++) { const a = out[(x + d) % MW], b = out[(x - d + MW) % MW]; if (!Number.isNaN(a) || !Number.isNaN(b)) { out[x] = Number.isNaN(a) ? b : Number.isNaN(b) ? a : (a + b) / 2; break; } } }
  wallDist = out;
}

// ---- renderização numa largura
async function render(T, W, srcPano, out) {
  const Hh = W / 2, s = W / MW;
  const base = await sharp(srcPano).removeAlpha().resize(W, Hh).raw().toBuffer();
  // MASKHD=<png>: máscara afinada em alta resolução (recortes exatos); a luz é calculada só com o chão verdadeiro, sem
  // as pernas/objetos claros da folga (senão ficam auréolas claras à volta deles)
  const M = process.env.MASKHD ? await sharp(process.env.MASKHD).greyscale().resize(W, Hh).extractChannel(0).raw().toBuffer()
    : await sharp(M0, {raw: {width: MW, height: MH, channels: 1}}).resize(W, Hh).extractChannel(0).raw().toBuffer();
  const Lb = Buffer.alloc(W * Hh); for (let p = 0; p < W * Hh; p++) Lb[p] = (base[p * 3] * 54 + base[p * 3 + 1] * 183 + base[p * 3 + 2] * 19) >> 8;
  const sig = {floor: +(process.env.SIG || 4), paint: 1.6, door: 3, wall: +(process.env.SIG || 10)}[mode] * s;
  // objetos escuros dentro da superfície (placa do autoclismo, interruptores, puxadores, juntas): ficam como na foto e não
  // entram na média da luz (senão deixam uma auréola escura à volta)
  const Lbig = await sharp(Lb, {raw: {width: W, height: Hh, channels: 1}}).blur(Math.max(0.3, 10 * s)).extractChannel(0).raw().toBuffer();
  // KEEPMASK=<png>: só aí ficam os escuros da foto (ex.: o puxador), fora dela tudo recebe o material novo
  const KM = process.env.KEEPMASK ? await sharp(process.env.KEEPMASK).greyscale().resize(W, Hh).extractChannel(0).raw().toBuffer() : null;
  const keep = new Uint8Array(W * Hh); if (mode !== 'floor' || process.env.KEEPDARK) for (let p = 0; p < W * Hh; p++) if (M[p] && Lb[p] < Lbig[p] * (KM ? +(process.env.KEEPT ?? 0.62) : mode === 'door' ? 0.62 : 0.55) && (!KM || KM[p] > 128)) keep[p] = 1;   // no chão, as sombras escuras recebem o chão novo (escurecido)
  // luz: média ponderada só com píxeis da superfície (convolução normalizada)
  const Wt = Buffer.alloc(W * Hh), LW = Buffer.alloc(W * Hh);
  for (let p = 0; p < W * Hh; p++) if (M[p] >= 128 && !keep[p]) { Wt[p] = 255; LW[p] = Lb[p]; }
  const bl = async b => sharp(b, {raw: {width: W, height: Hh, channels: 1}}).blur(Math.max(0.3, sig)).extractChannel(0).raw().toBuffer();
  const [LWb, Wtb, Lplain] = await Promise.all([bl(LW), bl(Wt), bl(Lb)]);
  const Lp = Buffer.alloc(W * Hh); for (let p = 0; p < W * Hh; p++) Lp[p] = Wtb[p] > 8 ? Math.min(255, Math.round(LWb[p] / Wtb[p] * 255)) : Lplain[p];
  // Filter nadir lighting on the ground plane, not in equirectangular pixels.
  // Longitude is undefined at the pole: a horizontal image blur leaves a radial seam there.
  if (mode === 'floor') {
    const N = 512, R = 2.2, shade = Buffer.alloc(N * N), weight = Buffer.alloc(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const X = ((i + .5) / N * 2 - 1) * R, Z = ((j + .5) / N * 2 - 1) * R;
      const u = Math.min(W - 1, Math.floor((.5 + Math.atan2(X, Z) / (2 * Math.PI)) * W));
      const v = Math.min(Hh - 1, Math.floor((.5 + Math.atan2(H, Math.hypot(X, Z)) / Math.PI) * Hh));
      const p = v * W + u, q = j * N + i;
      if (M[p] >= 128) { shade[q] = Lp[p]; weight[q] = 255; }
    }
    const blurGround = b => sharp(b, {raw: {width: N, height: N, channels: 1}}).blur(N * .28 / (2 * R)).extractChannel(0).raw().toBuffer();
    const [Sg, Wg] = await Promise.all([blurGround(shade), blurGround(weight)]);
    const groundLight = (i, j) => { const p = Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i)); return Wg[p] > 4 ? Sg[p] / Wg[p] * 255 : null; };
    for (let y = Hh / 2 | 0; y < Hh; y++) {
      const pitch = (.5 - (y + .5) / Hh) * Math.PI, radius = H / Math.tan(-pitch);
      if (radius > 1.9) continue;
      const t = Math.min(1, Math.max(0, (1.9 - radius) / 1.1)), mix = t * t * (3 - 2 * t);
      for (let x = 0; x < W; x++) {
        const yaw = ((x + .5) / W - .5) * 2 * Math.PI;
        const gx = (Math.sin(yaw) * radius / R + 1) * N / 2 - .5, gz = (Math.cos(yaw) * radius / R + 1) * N / 2 - .5;
        const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
        const values = [groundLight(ix, iz), groundLight(ix + 1, iz), groundLight(ix, iz + 1), groundLight(ix + 1, iz + 1)];
        if (values.some(v => v === null)) continue;
        const value = (values[0] * (1 - fx) + values[1] * fx) * (1 - fz) + (values[2] * (1 - fx) + values[3] * fx) * fz;
        const p = y * W + x; Lp[p] = Math.round(Lp[p] * (1 - mix) + value * mix);
      }
    }
  }
  // Recover the existing contact shadows close to furniture and skirting.
  // Broad illumination smoothing must not make chair/table feet float. Limit
  // this to dark residuals near the material edge, away from the broken nadir.
  if (mode === 'floor' && process.env.FLOOR_CONTACT === '1') {
    const blur = (b, sigma) => sharp(b, {raw: {width: W, height: Hh, channels: 1}}).blur(sigma).extractChannel(0).raw().toBuffer();
    const [fineL, fineW, edge] = await Promise.all([blur(LW, Math.max(.3, .65 * s)), blur(Wt, Math.max(.3, .65 * s)), blur(M, 5 * s)]);
    for (let y = Hh / 2 | 0; y < Hh; y++) {
      const pitch = (.5 - (y + .5) / Hh) * Math.PI, radius = H / Math.tan(-pitch);
      const radial = Math.max(0, Math.min(1, (radius - .25) / .4));
      if (!radial) continue;
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        if (M[p] < 128 || fineW[p] < 20) continue;
        const detail = Math.min(255, fineL[p] / fineW[p] * 255);
        const proximity = Math.min(1, (255 - edge[p]) / 60);
        // A dead band rejects small wood grain contrasts, keeping only shadows.
        const shadow = Math.max(0, Lp[p] - detail - 5);
        Lp[p] = Math.max(0, Math.round(Lp[p] - shadow * proximity * radial));
      }
    }
  }
  // On the two stair flights the sharp changes in light are the risers.
  // Preserve them and fade back to the smooth ground plane at the landing.
  if (mode === 'floor' && process.env.FLOOR_STEPS === '1') {
    for (let y = Hh >> 1; y < Hh; y++) {
      for (let x = Math.floor(420 * s); x < 1270 * s; x++) {
        const p = y * W + x;
        if (!M[p]) continue;
        const weight = .96 * Math.max(0, Math.min(1, (x / s - 420) / 50, (1270 - x / s) / 60, (874 - y / s) / 15));
        Lp[p] = Math.round(Lp[p] + (Lb[p] - Lp[p]) * weight);
      }
    }
  }
  const RGBp = mode === 'paint' ? await sharp(base, {raw: {width: W, height: Hh, channels: 3}}).blur(Math.max(0.3, 6 * s)).raw().toBuffer() : null;
  // luz de referência: mediana da luminância (linear) dentro da máscara
  const ls = []; for (let p = 0; p < W * Hh; p += 7) if (M[p] >= 128) ls.push(lin[Lp[p]]); ls.sort((a, b) => a - b);
  let Lref = ls[Math.floor(ls.length * 0.55)] || 0.5, light = [1, 1, 1];
  // calibração pela luz das paredes brancas à volta (segmentação "wall"): um material branco (albedo ~0,85) à mesma luz
  // fica tão claro como essas paredes, e com a mesma cor de luz (o sol da tarde é quente)
  if (wallRef && mode !== 'paint') {
    const sx = W / MW; const ws = [[], [], [], []];
    for (let y = 0; y < Hh; y += 3) for (let x = 0; x < W; x += 3) {
      const q = Math.floor(y / sx) * MW + Math.floor(x / sx); if (wallRef.m[q] < 160) continue;
      const yaw = ((x + 0.5) / W - 0.5) * 2 * Math.PI, dy = Math.abs(Math.atan2(Math.sin(yaw - wallRef.yaw), Math.cos(yaw - wallRef.yaw))); if (dy > 0.9) continue;
      const p = y * W + x; ws[3].push(lin[Lp[p]]); for (let k = 0; k < 3; k++) ws[k].push(lin[base[p * 3 + k]]);
    }
    if (ws[3].length > 200) {
      const med = a => { a.sort((x, y) => x - y); return a[Math.floor(a.length * 0.5)]; }, Lw = med(ws[3].slice());
      const mean = a => a.reduce((x, y) => x + y, 0) / a.length, mL = mean(ws[3]);
      light = [0, 1, 2].map(k => mean(ws[k]) / mL);
      Lref = Lw / 0.85;
      console.log('luz das paredes', Lw.toFixed(3), light.map(v => v.toFixed(2)).join(' '));
    }
  }
  let tintRef = [1, 1, 1];
  if (mode === 'floor' && process.env.FLOOR_ALBEDO) {
    Lref = +process.env.FLOOR_ALBEDO;
    light = (process.env.FLOOR_LIGHT || '1,1,1').split(',').map(Number);
  }
  if (RGBp) { const r = [[], [], []]; for (let p = 0; p < W * Hh; p += 7) if (M[p] >= 128) { const l = lin[Lp[p]] || 1e-4; for (let k = 0; k < 3; k++) r[k].push(lin[RGBp[p * 3 + k]] / l); } tintRef = r.map(a => { a.sort((x, y) => x - y); return a[a.length >> 1] || 1; }); }
  // tinta: a parede da foto é branca (albedo ~0,85): a luz é Lp/0,85; a tinta (albedo c) fica c·Lp/0,85
  const paintK = Lref / 0.85;
  const o = Buffer.from(base), ca = Math.cos(angle), sa = Math.sin(angle), dA = 2 * Math.PI / W;
  const tw = T.meta.w, th = T.meta.h, TW = T.levels[0].w;
  // Match a texture scan to the room exposure before converting back to sRGB.
  const exposure = 2 ** (T.meta.exposureEV ?? 0);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, a = M[p] / 255; if (!a || keep[p]) continue;
    const d = dir(x, y, W, Hh); let c;
    if (mode === 'floor') {
      if (d[1] > -0.02) continue;
      const t = H / -d[1], X = d[0] * t, Z = d[2] * t, u = (X * ca + Z * sa) / tw, v = (-X * sa + Z * ca) / th;
      const radius = Math.hypot(X, Z), yaw = Math.atan2(X, Z), sy = Math.sin(yaw), cy = Math.cos(yaw);
      const dr = H / (d[1] * d[1]) * dA;
      const dx = [(radius * cy * ca - radius * sy * sa) * dA / tw, (-radius * cy * sa - radius * sy * ca) * dA / th];
      const dy = [(sy * ca + cy * sa) * dr / tw, (-sy * sa + cy * ca) * dr / th];
      c = sampleFloor(T, u, v, dx, dy);
    } else if (mode === 'paint') {
      c = sample(T, x / W * 8, y / Hh * 4, 1);
    } else if (mode === 'wall') {
      // plano da parede desta coluna (o segmento que a cobre, ou o mais próximo em rumo); interseção exata do raio
      const xm = Math.floor(x / s); let P = null, best = 1e9;
      for (const q of wallPlanes || []) { const dd = xm < q.x0 ? q.x0 - xm : xm > q.x1 ? xm - q.x1 : 0; if (dd < best) { best = dd; P = q; } }
      let u, v, dist;
      if (P) { const den = d[0] * P.nx + d[2] * P.nz; const t = ((P.mx) * P.nx + (P.mz) * P.nz) / (Math.abs(den) < 1e-4 ? 1e-4 : den);
        dist = Math.abs(t); const X = d[0] * t, Z = d[2] * t, Yw = d[1] * t + H; u = ((X - P.mx) * P.tx + (Z - P.mz) * P.tz) / tw; v = (3 - Yw) / th; }
      else { const D = wallDist[xm], yaw = (x + 0.5) / W * 2 * Math.PI, pitch = (0.5 - (y + 0.5) / Hh) * Math.PI; dist = D; u = yaw * D / tw; v = (H - D * Math.tan(pitch)) / th; }
      c = sample(T, u, v, dist * dA / tw * TW);
    } else if (mode === 'door') {
      const r = doorFit.inv(d); if (!r) continue;
      const lx = doorFit.L.m * r[1] + doorFit.L.c, rx = doorFit.R.m * r[1] + doorFit.R.c, ty = doorFit.T.m * r[0] + doorFit.T.c, by = doorFit.B.m * r[0] + doorFit.B.c;
      const u = (r[0] - lx) / (rx - lx), v = (ty - r[1]) / (ty - by);
      // puxador, fechadura e juntas escuras da porta da foto ficam (são mais escuros que a folha à volta)
      c = sample(T, u, v, 1, false);
    }
    const sh = lin[Lp[p]] * exposure / Lref;
    for (let k = 0; k < 3; k++) {
      let v = c[k] * sh;
      if (RGBp) v *= (lin[RGBp[p * 3 + k]] / (lin[Lp[p]] || 1e-4)) * paintK;   // cor da luz da foto (quente) e brilho: as paredes da foto são brancas (~0,85)
      else v *= light[k];
      // The browser applies the component mask once. Pre-blending it here too
      // would retain a rim of the old wood around chair legs and skirting.
      const coverage = process.env.LAYER === '1' ? 1 : a;
      o[p * 3 + k] = Math.round(base[p * 3 + k] * (1 - coverage) + srgb(v) * coverage);
    }
  }
  await sharp(o, {raw: {width: W, height: Hh, channels: 3}}).webp({quality: +(process.env.QUALITY || 88), effort: 5}).toFile(out);
}

const IAV = existsSync('data/ia-variants.json') ? JSON.parse(readFileSync('data/ia-variants.json', 'utf8')) : {};
const entry = ((IAV[scene] ??= {})[key] = {part, ...(process.env.OWNER ? {owner: process.env.OWNER} : {}), mask: outMaskName, images: {}});
const textureOverrides = JSON.parse(process.env.TEXTURES || '{}');
for (const id of products) {
  const textureId = textureOverrides[id] || id;
  const T = await loadTex(textureId);
  const name = `${file}--${textureId}${suffix}.webp`;
  // Regenerate a single registered asset without replacing sibling options,
  // including combined variants where the doors use the original render.
  const url = process.env.ASSET || `/pano/ia/${scene}/${name}`;
  const hd = 'public' + url.replace('/pano/', '/pano/hd/');
  await render(T, 5760, process.env.BASEHD || `public/pano/hd/${scene}.webp`, hd);
  // Both tiers share exactly the same geometry, lighting and mask boundaries.
  await sharp(hd).resize(MW, MH).webp({quality: 88, effort: 5}).toFile('public' + url);
  entry.images[id] = url;
  console.log(scene, key, id);
}
if (process.env.ASSET) process.exit(0);
const finalMask = process.env.MASKHD
  ? sharp(await sharp(process.env.MASKHD).greyscale().extractChannel(0).png().toBuffer())
  : sharp(M0, {raw: {width: MW, height: MH, channels: 1}});
await finalMask.png().toFile(`public/pano/masks/${scene}/${outMaskName}.png`);
writeFileSync('data/ia-variants.json', JSON.stringify(IAV, null, 1) + '\n');
