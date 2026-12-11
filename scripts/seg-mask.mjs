/* Máscara de uma superfície a partir da segmentação semântica do panorama (work/seg/<vista>-<classe>.png, feita com o
   SegFormer ADE20k): uma classe (ex.: floor), menos os objetos que ficam por cima (ex.: mesa, cadeiras, tapete),
   alargados alguns píxeis; opcionalmente só dentro de outra máscara (WITHIN).
   node scripts/seg-mask.mjs <vista> <classe> <saída> [menos=table,chair,...] [alargar=3] */
import sharp from 'sharp';
import {existsSync} from 'node:fs';
const [scene, cls, out, minus = '', grow0 = '3'] = process.argv.slice(2), G = +grow0, W = 1774, H = 887;
const rd = f => sharp(f).extractChannel(0).resize(W, H).raw().toBuffer();
const m = await rd(`work/seg/${scene}-${cls}.png`);
// une a passagem larga (90°, apanha melhor as superfícies grandes) à detalhada (60°, apanha pernas e orlas)
if (existsSync(`work/seg/${scene}90-${cls}.png`)) { const m2 = await rd(`work/seg/${scene}90-${cls}.png`); for (let p = 0; p < W * H; p++) if (m2[p] > m[p]) m[p] = m2[p]; }
const sub = new Uint8Array(W * H);
// cor média da superfície (para não confundir com tapete um bocado de chão que o modelo achou ser tapete)
const B = await sharp(`public/pano/${scene}.webp`).removeAlpha().resize(W, H).raw().toBuffer();
const med = [0, 0, 0]; { const a = [[], [], []]; for (let p = 0; p < W * H; p += 5) if (m[p] > 200) for (let k = 0; k < 3; k++) a[k].push(B[p * 3 + k]); a.forEach((v, k) => { v.sort((x, y) => x - y); med[k] = v[v.length >> 1]; }); }
const chroma = p => { const s = B[p * 3] + B[p * 3 + 1] + B[p * 3 + 2] + 1; return [B[p * 3] / s, B[p * 3 + 1] / s]; }, mc = (() => { const s = med[0] + med[1] + med[2] + 1; return [med[0] / s, med[1] / s]; })();
// luminância local da superfície (média à volta, só com píxeis da superfície): uma perna de mesa destaca-se dela, o chão não
const Lb = Buffer.alloc(W * H), Mw = Buffer.alloc(W * H); for (let p = 0; p < W * H; p++) { Lb[p] = m[p] > 200 ? (B[p * 3] * 54 + B[p * 3 + 1] * 183 + B[p * 3 + 2] * 19) >> 8 : 0; Mw[p] = m[p] > 200 ? 255 : 0; }
const Ls = await sharp(Lb, {raw: {width: W, height: H, channels: 1}}).blur(8).extractChannel(0).raw().toBuffer(), Ms = await sharp(Mw, {raw: {width: W, height: H, channels: 1}}).blur(8).extractChannel(0).raw().toBuffer();
const likeSurface = p => { const c = chroma(p); if (Math.hypot(c[0] - mc[0], c[1] - mc[1]) > 0.03 || Ms[p] < 20) return false; const L = (B[p * 3] * 54 + B[p * 3 + 1] * 183 + B[p * 3 + 2] * 19) >> 8, Lloc = Ls[p] / Ms[p] * 255; return Math.abs(L - Lloc) < 18; };
for (const c of minus.split(',').filter(Boolean)) { const f = `work/seg/${scene}-${c}.png`; if (!existsSync(f)) continue; const o = await rd(f);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (o[y * W + x] > 110 && !likeSurface(y * W + x)) for (let dy = -G; dy <= G; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; for (let dx = -G; dx <= G; dx++) sub[yy * W + (x + dx + W) % W] = 1; } }
// pernas de mesas/cadeiras: o modelo não as apanha; ficam de fora onde a máscara original (OLD) as excluía, junto aos objetos
if (process.env.OLD) {
  const old = await rd(`public/pano/masks/${scene}/${process.env.OLD}.png`), near = new Uint8Array(W * H), N = +(process.env.NEAR || 14);
  for (const c of minus.split(',').filter(Boolean)) { const f = `work/seg/${scene}-${c}.png`; if (!existsSync(f)) continue; const o = await rd(f);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (o[y * W + x] > 110 && (x % 2 === 0 || y % 2 === 0)) for (let dy = 0; dy <= N * 2; dy++) { const yy = y + dy; if (yy >= H) break; for (let dx = -N; dx <= N; dx++) near[yy * W + (x + dx + W) % W] = 1; } }
  for (let p = 0; p < W * H; p++) if (near[p] && old[p] < 64) sub[p] = 1;
}
const within = process.env.WITHIN ? await rd(`public/pano/masks/${scene}/${process.env.WITHIN}.png`) : null;
const r = Buffer.alloc(W * H); for (let p = 0; p < W * H; p++) r[p] = m[p] > 128 && !sub[p] && (!within || within[p] > 64) ? 255 : 0;
// orlas que o modelo deu a outra classe (ex.: tapete maior do que é) mas que têm a cor e a luz da superfície à volta
if (process.env.GROWLIKE) for (let p = 0; p < W * H; p++) if (!r[p] && Ms[p] > 60 && likeSurface(p) && (!within || within[p] > 64)) r[p] = 255;
await sharp(r, {raw: {width: W, height: H, channels: 1}}).median(3).blur(0.7).extractChannel(0).png().toFile(`public/pano/masks/${scene}/${out}.png`);
console.log(out);
