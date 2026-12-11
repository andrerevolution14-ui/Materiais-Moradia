/* Materiais refeitos por IA (como no atelier antigo): a partir de um recorte em perspetiva de uma vista
   (work/ia-recortes/<vista>.jpg, parâmetros em work/ia-recortes/params.json), a IA devolve a mesma foto com um só
   material mudado. Este script devolve cada foto ao panorama e grava a máscara onde esse material aparece.

   node scripts/ia-variant.mjs <vista> <componente> <produto>=<foto-ia> [<produto>=<foto-ia> ...]
     → public/pano/ia/<vista>/<componente>--<produto>.webp      (1774×887)
       public/pano/hd/ia/<vista>/<componente>--<produto>.webp   (5760×2880)
       public/pano/masks/<vista>/ia--<componente>.png           (zona do componente: onde as fotos mudam alguma coisa,
                                                                  dentro da máscara do componente alargada)
       e acrescenta-os a data/ia-variants.json
   A máscara é comum às três opções de um componente, para que todas ocupem exatamente a mesma zona. */
import sharp from 'sharp';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, mkdirSync} from 'node:fs';

const [scene, part, ...pairs] = process.argv.slice(2);
// CROP=<chave> usa outro recorte da mesma vista (ex.: wc_social@b, parede lateral); CHAIN=1 projeta por cima do
// resultado anterior (as várias fotos da IA de uma vista somam-se) e a máscara final cobre todas
const ck = process.env.CROP || scene, CHAIN = !!process.env.CHAIN;
const P = JSON.parse(readFileSync('work/ia-recortes/params.json', 'utf8'))[ck];
const crop = `work/ia-recortes/${ck}.jpg`;
const tx = Math.tan(P.hfov * Math.PI / 360), ty = tx * P.h / P.w;
const GROW = +(process.env.GROW ?? 10), TH = +(process.env.TH ?? 14);
mkdirSync(`public/pano/ia/${scene}`, {recursive: true}); mkdirSync(`public/pano/hd/ia/${scene}`, {recursive: true});

const out = existsSync('data/ia-variants.json') ? JSON.parse(readFileSync('data/ia-variants.json', 'utf8')) : {};
const entry = ((out[scene] ??= {})[part] ??= {mask: `ia--${part}`, images: {}});
const MW = 1774, MH = 887;
const base = await sharp(`public/pano/${scene}.webp`).removeAlpha().resize(MW, MH).raw().toBuffer();
const change = new Float32Array(MW * MH), bb = await sharp(base, {raw: {width: MW, height: MH, channels: 3}}).blur(1.2).raw().toBuffer();

for (const pr of pairs) {
  const [product, photo] = pr.split('=');
  // NOALIGN=1: parede lisa sem nada para alinhar → a IA devolve o mesmo enquadramento, só muda a escala
  const fit = process.env.NOALIGN ? {a: (await sharp(photo).metadata()).width / P.w, bx: 0, by: 0}
    : JSON.parse(execFileSync('node', ['scripts/align-photo.mjs', crop, photo], {encoding: 'utf8'}));
  console.log(product, fit);
  const cfg = {yaw: P.yaw, pitch: P.pitch, ty, ow: P.w, oh: P.h, a: fit.a, bx: fit.bx, by: fit.by, feather: +(process.env.FEATHER || 0.04), ...(process.env.EXTEND_TOP ? {extendTop: +process.env.EXTEND_TOP} : {})};
  const low = `public/pano/ia/${scene}/${part}--${product}.webp`, hd = `public/pano/hd/ia/${scene}/${part}--${product}.webp`;
  const from = (f, orig) => { if (!CHAIN || !existsSync(f)) return orig; const t = f.replace(/\.webp$/, '.prev.webp'); execFileSync('cp', [f, t]); return t; };
  const mt = f => CHAIN && existsSync(f) ? {match: f} : {};   // CHAIN: o tom acerta-se ao que já está colado
  const mlow = mt(low), mhd = mt(hd);
  execFileSync('node', ['scripts/photo-into-pano.mjs', from(low, `public/pano/${scene}.webp`), photo, low, JSON.stringify({...cfg, width: MW, ...(mlow.match ? {match: `public/pano/${scene}.webp`} : {})})]);
  execFileSync('node', ['scripts/photo-into-pano.mjs', from(hd, `public/pano/hd/${scene}.webp`), photo, hd, JSON.stringify({...cfg, width: 5760, ...(mhd.match ? {match: `public/pano/hd/${scene}.webp`} : {})})]);
  // quanto mudou cada píxel (cor), já suavizado: a IA mexe um pouco em tudo, o material muda muito
  const v = await sharp(low).removeAlpha().blur(1.2).raw().toBuffer();
  for (let p = 0; p < MW * MH; p++) { const d = Math.abs(v[p * 3] - bb[p * 3]) + Math.abs(v[p * 3 + 1] - bb[p * 3 + 1]) + Math.abs(v[p * 3 + 2] - bb[p * 3 + 2]); if (d > change[p]) change[p] = d; }
  entry.images[product] = `/pano/ia/${scene}/${part}--${product}.webp`;
}

// zona permitida: máscara do componente alargada GROW px (a máscara desenhada nem sempre apanha as arestas)
const elm = await sharp(`public/pano/masks/${scene}/${process.env.MASK || part}.png`).greyscale().resize(MW, MH).raw().toBuffer();
const allow = new Uint8Array(MW * MH);
for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (elm[y * MW + x] >= 128)
  for (let dy = -GROW; dy <= GROW; dy++) { const yy = y + dy; if (yy < 0 || yy >= MH) continue; for (let dx = -GROW; dx <= GROW; dx++) if (dx * dx + dy * dy <= GROW * GROW) allow[yy * MW + (x + dx + MW) % MW] = 1; }
// PURE=1: a zona desenhada é a máscara (bordas nítidas e retas; a IA mantém o resto da foto igual)
if (process.env.PURE) {
  await sharp(elm, {raw: {width: MW, height: MH, channels: 1}}).blur(0.6).extractChannel(0).png().toFile(`public/pano/masks/${scene}/ia--${part}.png`);
  writeFileSync('data/ia-variants.json', JSON.stringify(out, null, 1) + '\n');
  console.log('máscara (zona)', `public/pano/masks/${scene}/ia--${part}.png`);
  process.exit(0);
}
// máscara: muda (acima de TH) e está na zona; depois fecho (tapa buracos) e borda suave
let m = Buffer.alloc(MW * MH);
for (let p = 0; p < MW * MH; p++) m[p] = allow[p] && (change[p] > TH * 3 || elm[p] >= 128 && change[p] > TH) ? 255 : 0;
m = await sharp(m, {raw: {width: MW, height: MH, channels: 1}}).blur(3).threshold(90).blur(1.5).extractChannel(0).raw().toBuffer();
for (let p = 0; p < MW * MH; p++) if (!allow[p]) m[p] = 0;
await sharp(m, {raw: {width: MW, height: MH, channels: 1}}).png().toFile(`public/pano/masks/${scene}/ia--${part}.png`);
writeFileSync('data/ia-variants.json', JSON.stringify(out, null, 1) + '\n');
console.log('máscara', `public/pano/masks/${scene}/ia--${part}.png`);
