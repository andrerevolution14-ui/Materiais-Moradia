/* Máscaras finais dos materiais por IA de uma vista, quando as zonas desenhadas se tocam (ex.: bancada e revestimento
   numa parede curva). Cada componente tem uma zona larga (public/pano/masks/<vista>/zone--<componente>.png); onde
   duas zonas se sobrepõem, o píxel fica com o componente cujas fotos mais mudaram ali (a foto da bancada não mexe no
   revestimento e vice-versa). Fora das sobreposições, a zona é a máscara.
   node scripts/ia-zones.mjs <vista>   (usa os componentes e imagens de data/ia-variants.json) */
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
const scene = process.argv[2], IA = JSON.parse(readFileSync('data/ia-variants.json', 'utf8'))[scene];
const MW = 1774, MH = 887, N = MW * MH, parts = process.env.PARTS ? process.env.PARTS.split(",") : Object.keys(IA);   // PARTS=a,b: só esses componentes
const raw = (f, ch) => sharp(f).removeAlpha().resize(MW, MH).raw().toBuffer();
const base = await sharp(`public/pano/${scene}.webp`).removeAlpha().resize(MW, MH).raw().toBuffer();
const Z = {}, D = {};
for (const p of parts) {
  Z[p] = await sharp(`public/pano/masks/${scene}/zone--${p}.png`).greyscale().resize(MW, MH).extractChannel(0).raw().toBuffer();
  const d = new Float32Array(N);
  for (const img of Object.values(IA[p].images)) {
    const v = await raw('public' + img);
    for (let q = 0; q < N; q++) { const x = Math.abs(v[q * 3] - base[q * 3]) + Math.abs(v[q * 3 + 1] - base[q * 3 + 1]) + Math.abs(v[q * 3 + 2] - base[q * 3 + 2]); if (x > d[q]) d[q] = x; }
  }
  // suaviza bem (as fotos mudam por manchas; a fronteira entre materiais deve ser uma linha limpa)
  const b8 = Buffer.from(d.map(x => Math.min(255, x)));
  D[p] = await sharp(b8, {raw: {width: MW, height: MH, channels: 1}}).blur(4).extractChannel(0).raw().toBuffer();
}
for (const p of parts) {
  const m = Buffer.alloc(N);
  for (let q = 0; q < N; q++) {
    if (Z[p][q] < 128) continue;
    let mine = true;
    for (const o of parts) if (o !== p && Z[o][q] >= 128 && (D[o][q] > D[p][q] || D[o][q] === D[p][q] && parts.indexOf(o) > parts.indexOf(p))) { mine = false; break; }
    if (mine) m[q] = 255;
  }
  await sharp(m, {raw: {width: MW, height: MH, channels: 1}}).blur(0.8).extractChannel(0).png().toFile(`public/pano/masks/${scene}/${IA[p].mask}.png`);
  console.log(p, '→', IA[p].mask);
}
