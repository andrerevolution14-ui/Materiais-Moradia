/* Máscara do chão de uma vista, em alta resolução (3548×1774): segmentação apertada (work/seg2/<vista>-*.png, de
   work/segtool/seg2.mjs) menos os objetos por cima do chão (mesas, cadeiras, sofás, tapetes...), menos zonas
   desenhadas à mão (EX="a.png,b.png": tapetes, soleiras, o que está lá fora), mais zonas desenhadas à mão (ADD=...).
   node scripts/floor-mask.mjs <vista> <saída.png> */
import sharp from 'sharp';
import {existsSync} from 'node:fs';
const NADIR = +(process.env.NADIR ?? 1.3);   // rad: abaixo disto é chão (0 desliga)
const [scene, out] = process.argv.slice(2), W = 3548, H = 1774, N = W * H;
const rd = f => sharp(f).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
const fl = await rd(`work/seg2/${scene}-floor.png`);
const OBJ = ['table', 'chair', 'sofa', 'rug', 'plant', 'cushion', 'kitchen_island', 'cabinet', 'box', 'shelf', 'bench', 'armchair', 'coffee_table', 'stool', 'door', 'windowpane', 'wall', 'grass', 'sidewalk', 'flower', 'stairs', 'railing'];
const obj = []; for (const k of OBJ) { const f = `work/seg2/${scene}-${k}.png`; if (existsSync(f)) obj.push(await rd(f)); }
const ex = []; for (const f of (process.env.EX || '').split(',').filter(Boolean)) ex.push(await rd(f));
const add = []; for (const f of (process.env.ADD || '').split(',').filter(Boolean)) add.push(await rd(f));
let m = Buffer.alloc(N);
for (let p = 0; p < N; p++) {
  if ((p / W | 0) < H / 2) continue;
  let best = 0; for (const o of obj) if (o[p] > best) best = o[p];
  let on = fl[p] >= 60 && fl[p] >= best;            // o chão ganha a votação a todos os objetos
  if (ex.some(e => e[p] >= 128)) on = false;
  if (add.some(e => e[p] >= 128)) on = true;
  if (NADIR && (0.5 - ((p / W | 0) + 0.5) / H) * Math.PI < -NADIR) on = true;   // por baixo da câmara é sempre chão (a segmentação falha aí)
  m[p] = on ? 255 : 0;
}
// limpa: tira ilhas soltas de chão (< 150 px) e tapa furos minúsculos (< 40 px) que não sejam escuros
const b = await sharp(`public/pano/hd/${scene}.webp`).resize(W, H).removeAlpha().raw().toBuffer();
const seen = new Uint8Array(N);
for (let s0 = 0; s0 < N; s0++) {
  if (seen[s0]) continue; const val = m[s0]; const comp = [], st = [s0]; seen[s0] = 1; let lum = 0;
  while (st.length) { const p = st.pop(); comp.push(p); lum += b[p * 3] + b[p * 3 + 1] + b[p * 3 + 2]; if (comp.length > 2000) { /* grande: nada a fazer */ }
    const x = p % W; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !seen[q] && m[q] === val) { seen[q] = 1; st.push(q); } }
  if (val && comp.length < 150) for (const p of comp) m[p] = 0;
  else if (!val && comp.length < 40 && lum / comp.length > 240) for (const p of comp) m[p] = 255;
}
m = await sharp(m, {raw: {width: W, height: H, channels: 1}}).median(5).blur(0.6).extractChannel(0).raw().toBuffer();
await sharp(m, {raw: {width: W, height: H, channels: 1}}).png().toFile(out);
console.log(out);
