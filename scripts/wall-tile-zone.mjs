/* Zona e máscara final do revestimento de parede das casas de banho (feitas por IA em vários recortes).
   Zona: máscara wall-tile original ∪ retângulo do espelho, menos móvel/lavatório/sanita e objetos da segmentação
   (a janela e as portas ficam: a IA reproduz-nas); buracos pequenos tapados. Máscara final: onde as imagens das
   3 opções mudam em relação à foto, dentro da zona (como scripts/ia-variant.mjs).
   node scripts/wall-tile-zone.mjs <vista> */
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
const sc = process.argv[2], W = 1774, H = 887, N = W * H;
const rd = f => sharp(f).greyscale().resize(W, H).extractChannel(0).raw().toBuffer().catch(() => Buffer.alloc(N));
const R = {wc_social: [946, 1183, 325, 510], banho_suite: [987, 1156, 293, 525]}[sc];
const t = await rd(`public/pano/masks/${sc}/wall-tile.png`);
const ex = []; for (const c of ['cabinet', 'countertop', 'sink', 'toilet']) for (const v of ['', 90]) ex.push(await rd(`work/seg/${sc}${v}-${c}.png`));
const own = []; for (const f of ['bath-furniture', 'basin', 'toilet']) own.push(await rd(`public/pano/masks/${sc}/${f}.png`));
const win = []; for (const v of ['', 90]) win.push(await sharp(await rd(`work/seg/${sc}${v}-windowpane.png`), {raw: {width: W, height: H, channels: 1}}).blur(10).threshold(20).extractChannel(0).raw().toBuffer());   // janela + vão
let z = Buffer.alloc(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const p = y * W + x, mir = R && x >= R[0] && x <= R[1] && y >= R[2] && y <= R[3];
  let on = t[p] >= 128 || mir || win.some(e => e[p] >= 128);
  if (own.some(e => e[p] >= 128)) on = false; else if (!mir && ex.some(e => e[p] >= 150)) on = false;
  z[p] = on ? 255 : 0;
}
// tapa buracos pequenos (fecho: dilata e erode 6 px) sem crescer para dentro dos móveis
z = await sharp(z, {raw: {width: W, height: H, channels: 1}}).blur(4).threshold(60).blur(4).threshold(200).extractChannel(0).raw().toBuffer();
// buracos maiores (manchas, o vão da janela que a máscara antiga deixava de fora): componentes fora da zona com
// menos de 6000 px e sem tocar nos móveis passam a zona; a IA reproduziu o que lá está (janela) ou trocou o mármore
{
  const ownAny = p => own.some(e => e[p] >= 128), seen = new Uint8Array(N), st = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (z[s0] >= 128 || seen[s0]) continue;
    const comp = []; let touch = false; st.push(s0); seen[s0] = 1;
    while (st.length) { const p = st.pop(); comp.push(p); if (ownAny(p)) touch = true; const x = p % W, y = (p / W) | 0;
      for (const q of [x > 0 ? p - 1 : p + W - 1, x < W - 1 ? p + 1 : p - W + 1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && !seen[q] && z[q] < 128) { seen[q] = 1; st.push(q); } }
    if (!touch && comp.length < 6000) for (const p of comp) z[p] = 255;
  }
}
for (let p = 0; p < N; p++) if (own.some(e => e[p] >= 128)) z[p] = 0;
await sharp(z, {raw: {width: W, height: H, channels: 1}}).png().toFile(`public/pano/masks/${sc}/zone--wall-tile.png`);
const IA = JSON.parse(readFileSync('data/ia-variants.json', 'utf8'))[sc]['wall-tile'];
const base = await sharp(`public/pano/${sc}.webp`).removeAlpha().resize(W, H).blur(1.2).raw().toBuffer(), ch = new Float32Array(N);
for (const img of Object.values(IA.images)) { const v = await sharp('public' + img).removeAlpha().blur(1.2).raw().toBuffer(); for (let p = 0; p < N; p++) { const d = Math.abs(v[p * 3] - base[p * 3]) + Math.abs(v[p * 3 + 1] - base[p * 3 + 1]) + Math.abs(v[p * 3 + 2] - base[p * 3 + 2]); if (d > ch[p]) ch[p] = d; } }
let m = Buffer.alloc(N); for (let p = 0; p < N; p++) m[p] = z[p] >= 128 && ch[p] > 14 ? 255 : 0;
m = await sharp(m, {raw: {width: W, height: H, channels: 1}}).blur(3).threshold(90).blur(1.5).extractChannel(0).raw().toBuffer();
for (let p = 0; p < N; p++) if (z[p] < 128 && m[p] > 0) m[p] = Math.min(m[p], 0);
await sharp(m, {raw: {width: W, height: H, channels: 1}}).png().toFile(`public/pano/masks/${sc}/${IA.mask}.png`);
console.log(sc, 'ok');
