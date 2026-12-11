/* Máscara das paredes pintadas de uma vista: paredes da segmentação (work/seg, passagens 60° e 90°), menos tudo o que
   não é parede (teto, chão, portas, móveis, quadros, janelas, plantas…) e menos o que é muito escuro (colunas pretas).
   OLDX="x0:x1" → nessas colunas (panorama 1774) só conta onde a máscara antiga (OLD) também diz parede (ex.: o bloco da
   cozinha, onde o modelo confunde armários com parede). NOX="x0:x1:y0:y1" → retângulo a excluir (ex.: o que se vê pela janela).
   node scripts/wall-mask.mjs <vista> <saída> */
import sharp from 'sharp';
import {existsSync} from 'node:fs';
const [scene, out] = process.argv.slice(2), W = 1774, H = 887;
const rd = f => sharp(f).extractChannel(0).resize(W, H).raw().toBuffer();
const walls = []; for (const p of ['', '90']) if (existsSync(`work/seg/${scene}${p}-wall.png`)) walls.push(await rd(`work/seg/${scene}${p}-wall.png`));
const ex = []; for (const c of ['painting', 'plant', 'door', 'cabinet', 'windowpane', 'sofa', 'table', 'chair', 'ceiling', 'floor', 'mirror', 'toilet', 'sink', 'bathtub', 'shower', 'wardrobe', 'bed', 'curtain', 'shelf', 'railing', 'stairs', 'cushion', 'rug'])
  for (const p of ['', '90']) if (existsSync(`work/seg/${scene}${p}-${c}.png`)) ex.push(c === 'ceiling' ? await sharp(`work/seg/${scene}${p}-${c}.png`).extractChannel(0).resize(W, H).blur(3).extractChannel(0).raw().toBuffer() : await rd(`work/seg/${scene}${p}-${c}.png`));
const old = process.env.OLD ? await rd(`public/pano/masks/${scene}/${process.env.OLD}.png`) : null;
const [ox0, ox1] = (process.env.OLDX || '-1:-1').split(':').map(Number), nox = (process.env.NOX || '').split(',').filter(Boolean).map(s => s.split(':').map(Number));
const B = await sharp(`public/pano/${scene}.webp`).removeAlpha().resize(W, H).raw().toBuffer(), r = Buffer.alloc(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const p = y * W + x; let v = process.env.BASE === 'old' && old ? old[p] > 128 : walls.some(m => m[p] > 128);
  if (old && x >= ox0 && x <= ox1) v = v && old[p] > 128;
  if (nox.some(([a, b, c, d]) => x >= a && x <= b && y >= c && y <= d)) v = false;
  const wm = Math.max(...walls.map(m => m[p]));
  if (v && (0.5 - (y + 0.5) / H) * Math.PI > 0.85 && wm < 128) v = false;   // perto do zénite (sem segmentação fiável): só parede confirmada
  if (v) for (const e of ex) if (e[p] > 110 && e[p] >= wm * 0.9) { v = false; break; }
  if (((B[p * 3] * 54 + B[p * 3 + 1] * 183 + B[p * 3 + 2] * 19) >> 8) < 70) v = false;
  r[p] = v ? 255 : 0;
}
// FILL=n → buracos (zonas fora da máscara mas dentro da antiga) com menos de n píxeis e rodeados de parede: são parede
if (process.env.FILL && old) {
  const lim = +process.env.FILL, lab = new Int32Array(W * H).fill(-1);
  for (let p0 = 0; p0 < W * H; p0++) {
    if (lab[p0] >= 0 || r[p0] || old[p0] <= 128) continue;
    const st = [p0], comp = [p0]; lab[p0] = p0; let touches = false;
    while (st.length) { const p = st.pop(), x = p % W, y = p / W | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const yy = y + dy; if (yy < 0 || yy >= H) { touches = true; continue; } const q = yy * W + (x + dx + W) % W;
        if (r[q]) continue; if (old[q] <= 128) { touches = true; continue; } if (lab[q] < 0) { lab[q] = p0; st.push(q); comp.push(q); } } }
    if (!touches && comp.length < lim) for (const q of comp) r[q] = 255;
  }
}
await sharp(r, {raw: {width: W, height: H, channels: 1}}).median(3).blur(0.7).extractChannel(0).png().toFile(`public/pano/masks/${scene}/${out}.png`);
console.log(out);
