/* Encaixe de uma foto refeita por IA no recorte que lhe deu origem: procura a escala e o deslocamento tais que
   foto = a·recorte + (bx, by), em píxeis. A IA costuma devolver a mesma vista um pouco maior/menor ou deslocada.
   node scripts/align-photo.mjs <recorte.jpg> <foto-ia> → {"rms","a","bx","by"} (para scripts/photo-into-pano.mjs) */
import sharp from 'sharp';
const [refP, hfP] = process.argv.slice(2);
const r = await sharp(refP).metadata(), h = await sharp(hfP).metadata();
const RW = 384, RH = Math.round(RW * r.height / r.width), R = r.width / RW;     // recorte reduzido
const HW = 448, HH = Math.round(HW * h.height / h.width), Hs = h.width / HW;      // foto reduzida
const ref = await sharp(refP).greyscale().resize(RW, RH, {fit: 'fill'}).raw().toBuffer();
const hf = await sharp(hfP).greyscale().resize(HW, HH, {fit: 'fill'}).raw().toBuffer();
// média e desvio de cada imagem, para comparar formas (a IA muda materiais e cores, não a geometria)
const norm = b => { let m = 0; for (const v of b) m += v; m /= b.length; let s = 0; for (const v of b) s += (v - m) ** 2; s = Math.sqrt(s / b.length) || 1; return Float32Array.from(b, v => (v - m) / s); };
const A = norm(ref), B = norm(hf);
function cost(a, bx, by) {
  let s = 0, n = 0;
  for (let y = 8; y < RH - 8; y += 2) for (let x = 8; x < RW - 8; x += 2) {
    const hx = (a * x * R + bx) / Hs, hy = (a * y * R + by) / Hs; if (hx < 0 || hy < 0 || hx >= HW - 1 || hy >= HH - 1) continue;
    const d = A[y * RW + x] - B[(hy | 0) * HW + (hx | 0)]; s += d * d; n++;
  }
  return n > RW * RH / 4 * 0.7 ? s / n : 1e9;
}
const a0 = h.width / r.width, span = h.width * 0.06;
let best = [1e9];
for (let a = a0 * 0.94; a <= a0 * 1.06; a += a0 * 0.005) for (let bx = -span; bx <= span; bx += span / 12) for (let by = -span; by <= span; by += span / 12) { const c = cost(a, bx, by); if (c < best[0]) best = [c, a, bx, by]; }
for (const [st, sp] of [[a0 * 0.002, span / 30], [a0 * 0.0006, span / 100], [a0 * 0.0002, span / 300]]) {
  const [, a1, x1, y1] = best;
  for (let a = a1 - st * 4; a <= a1 + st * 4; a += st) for (let bx = x1 - sp * 5; bx <= x1 + sp * 5; bx += sp) for (let by = y1 - sp * 5; by <= y1 + sp * 5; by += sp) { const c = cost(a, bx, by); if (c < best[0]) best = [c, a, bx, by]; }
}
console.log(JSON.stringify({rms: +Math.sqrt(best[0]).toFixed(3), a: +best[1].toFixed(4), bx: Math.round(best[2]), by: Math.round(best[3])}));
