/* Projeta de volta para um panorama 360° uma foto em perspetiva (ex.: uma porta refeita no Higgsfield a partir de um recorte
   feito com scripts/element-photo.mjs), esbatendo as bordas para se fundir com o resto da vista.
   node scripts/photo-into-pano.mjs <panorama> <foto> <saída.webp> <json>
     json: {"yaw","pitch","ty","ow","oh"}  → recorte original (element-photo.mjs imprime yaw/pitch/ty; ow×oh = tamanho do recorte)
           {"a","bx","by"}                → foto = a·recorte + (bx, by), em píxeis (encaixe medido com work/align.mjs)
           {"width"}                      → largura da saída (opcional; por omissão a do panorama)
           {"feather"}                    → largura do esbatimento, fração do recorte (por omissão 0,06)
           {"mask"}                       → se indicado, grava também a máscara da zona colada (PNG 1774×887) neste caminho
   A máscara é a zona do recorte com bordas esbatidas; com "minus" (PNG em tons de cinzento) subtrai-se essa zona (ex.: o chão). */
import sharp from 'sharp';

const [pano, photo, out, cfg] = process.argv.slice(2);
const c = JSON.parse(cfg), F = c.feather ?? 0.06;
const P = await sharp(pano).removeAlpha().raw().toBuffer({resolveWithObject: true});
const W = c.width || P.info.width, H = W / 2;
const base = W === P.info.width ? P.data : await sharp(pano).removeAlpha().resize(W, H, {kernel: 'lanczos3'}).raw().toBuffer();
const Q = await sharp(photo).removeAlpha().raw().toBuffer({resolveWithObject: true});
const QW = Q.info.width, QH = Q.info.height, S = Q.data;
const tx = c.ty * c.ow / c.oh, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);

// peso de uma direção: 0 fora do recorte, 1 no interior, rampa suave na faixa F junto às bordas (e às bordas da foto)
function weight(d) {
  const c1 = cy * d[0] - sy * d[2], h1 = sy * d[0] + cy * d[2];           // desfaz o yaw
  const l = cp * d[1] - sp * h1, z = sp * d[1] + cp * h1;                 // desfaz o pitch
  if (z <= 0.05) return null;
  const sx = c1 / z / tx; let syy = l / z / c.ty, top = false;
  // {"extendTop": f} → acima do recorte (até f do seu meio-alto), repete a primeira linha da foto: tapa tiras finas que
  // ficaram de fora do recorte (ex.: o topo de um armário liso); a máscara do componente limita até onde isto chega
  if (c.extendTop && syy >= 1 && syy < 1 + c.extendTop) { syy = 0.999; top = true; }
  if (Math.abs(sx) >= 1 || Math.abs(syy) >= 1) return null;
  const u = (sx + 1) / 2 * c.ow, v = (1 - syy) / 2 * c.oh, qx = c.a * u + c.bx, qy = Math.max(top ? 1 : 0, c.a * v + c.by);
  if (qx < 0 || qy < 0 || qx >= QW - 1 || qy >= QH - 1) return null;
  const e = Math.min(1 - Math.abs(sx), top ? 1 : 1 - Math.abs(syy), qx / QW * 2, top ? 1 : qy / QH * 2, (QW - 1 - qx) / QW * 2, (QH - 1 - qy) / QH * 2);
  const t = Math.min(1, e / F); return {w: t * t * (3 - 2 * t), qx, qy};
}
const dir = (x, y, w, h) => { const yaw = ((x + 0.5) / w - 0.5) * 2 * Math.PI, pitch = (0.5 - (y + 0.5) / h) * Math.PI; return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; };

// {"match": "<panorama original>"} → acerta o tom da foto ao que já está colado (recortes vizinhos da mesma vista): onde o
// panorama de base já difere do original e a foto também cobre, ganho por canal = média da base / média da foto
const gain = [1, 1, 1];
if (c.match) {
  const O = await sharp(c.match).removeAlpha().resize(W, H).raw().toBuffer(), sb = [0, 0, 0], sp = [0, 0, 0], st = Math.max(1, Math.round(W / 900));
  for (let y = 0; y < H; y += st) for (let x = 0; x < W; x += st) {
    const i = (y * W + x) * 3; if (Math.abs(base[i] - O[i]) + Math.abs(base[i + 1] - O[i + 1]) + Math.abs(base[i + 2] - O[i + 2]) < 40) continue;
    const r = weight(dir(x, y, W, H)); if (!r || r.w < 0.5) continue;
    const q = ((r.qy | 0) * QW + (r.qx | 0)) * 3; for (let k = 0; k < 3; k++) { sb[k] += base[i + k]; sp[k] += S[q + k]; }
  }
  for (let k = 0; k < 3; k++) if (sp[k] > 0) gain[k] = Math.min(1.3, Math.max(0.77, sb[k] / sp[k]));
  console.log('ganho', gain.map(g => g.toFixed(3)).join(' '));
}
const o = Buffer.from(base);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const r = weight(dir(x, y, W, H)); if (!r || !r.w) continue;
  const x0 = r.qx | 0, y0 = r.qy | 0, fx = r.qx - x0, fy = r.qy - y0, i = (y * W + x) * 3;
  for (let k = 0; k < 3; k++) {
    const p = (yy, xx) => S[(yy * QW + xx) * 3 + k], v = (p(y0, x0) * (1 - fx) + p(y0, x0 + 1) * fx) * (1 - fy) + (p(y0 + 1, x0) * (1 - fx) + p(y0 + 1, x0 + 1) * fx) * fy;
    o[i + k] = o[i + k] * (1 - r.w) + Math.min(255, v * gain[k]) * r.w;
  }
}
await sharp(o, {raw: {width: W, height: H, channels: 3}}).webp({quality: c.quality ?? 88, effort: 5}).toFile(out);
console.log(out);

if (c.mask) {
  const MW = 1774, MH = 887, m = Buffer.alloc(MW * MH);
  const minus = c.minus ? await sharp(c.minus).greyscale().resize(MW, MH).raw().toBuffer() : null;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const r = weight(dir(x, y, MW, MH)); if (r) m[y * MW + x] = Math.round(255 * r.w * (minus ? 1 - minus[y * MW + x] / 255 : 1)); }
  await sharp(m, {raw: {width: MW, height: MH, channels: 1}}).png().toFile(c.mask);
  console.log(c.mask);
}
