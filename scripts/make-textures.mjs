/* Imagens de textura dos materiais (public/textures/<produto>.jpg + .json com o tamanho real em metros), usadas por
   scripts/texture-render.mjs para renderizar cada material nas vistas em vez de pintar uma cor por cima.
   - pavimentos de madeira: texturas geradas por IA (vista de cima, sem perspetiva), em work/tex/<produto>.png
   - cerâmicos (chão e parede): a foto de uma peça do catálogo, repetida em grelha com junta e variação entre peças
   - tintas: a cor da amostra do catálogo, com um grão muito fino de rolo
   - portas: a folha da porta recortada da foto do catálogo (sem o aro), com o puxador apagado (fica o da foto da vista)
   node scripts/make-textures.mjs */
import sharp from 'sharp';
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
const P = JSON.parse(readFileSync('data/products.json', 'utf8')), byId = Object.fromEntries(P.map(p => [p.id, p]));
const S = JSON.parse(readFileSync('data/scope.json', 'utf8'));
mkdirSync('public/textures', {recursive: true});
const img = id => 'public/catalog/' + byId[id].image.replace(/^assets\//, '');
const save = async (id, buf, meta) => { await sharp(buf.data || buf, buf.info ? {raw: buf.info} : undefined).jpeg({quality: 90}).toFile(`public/textures/${id}.jpg`); writeFileSync(`public/textures/${id}.json`, JSON.stringify(meta)); console.log(id, meta); };
const cm = s => { const m = String(s || '').match(/([\d,]+)\s*[×x]\s*([\d,]+)\s*cm/); return m ? [parseFloat(m[1].replace(',', '.')) / 100, parseFloat(m[2].replace(',', '.')) / 100] : null; };

// recorta o fundo branco à volta do produto
async function trim(file) {
  const {data, info} = await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject: true});
  let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) { const p = (y * info.width + x) * 3; if (data[p] + data[p + 1] + data[p + 2] < 735) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  return {left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1};
}

// cerâmico: grelha de peças (cada peça é a foto, rodada/espelhada ao acaso para não se ver repetição) + junta clara
async function tiles(id, wall) {
  const [a, b] = cm(byId[id].format) || [0.6, 0.6];
  const tw = Math.max(a, b), th = Math.min(a, b);                       // peça deitada (como se assenta)
  const box = await trim(img(id)), inset = 0.03;
  const src = await sharp(img(id)).extract({left: box.left + Math.round(box.width * inset), top: box.top + Math.round(box.height * inset), width: Math.round(box.width * (1 - 2 * inset)), height: Math.round(box.height * (1 - 2 * inset))});
  const nx = Math.max(2, Math.round(2.4 / tw)), ny = Math.max(2, Math.round(2.4 / th)), PX = 1400 / Math.max(nx * tw, ny * th);  // ~2,4 m de lado
  const W = Math.round(nx * tw * PX), H = Math.round(ny * th * PX), pw = Math.round(tw * PX), ph = Math.round(th * PX), g = Math.max(2, Math.round(0.002 * PX));
  const variants = [];
  for (const [rot, flop] of [[0, false], [180, false], [0, true], [180, true]]) variants.push(await src.clone().rotate(rot).flop(flop).resize(pw - g, ph - g, {fit: 'fill'}).toBuffer());
  const comps = []; let k = 7;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { k = (k * 1103515245 + 12345) & 0x7fffffff; comps.push({input: variants[k % 4], left: i * pw + (g >> 1), top: j * ph + (g >> 1)}); }
  const grout = wall ? '#e9e6e0' : '#d6d1c8';
  const buf = await sharp({create: {width: W, height: H, channels: 3, background: grout}}).composite(comps).removeAlpha().raw().toBuffer({resolveWithObject: true});
  await save(id, buf, {w: nx * tw, h: ny * th});
}

// tinta: cor da amostra (a zona colorida da foto do catálogo, fora do branco e da lata)
async function paint(id) {
  const {data, info} = await sharp(img(id)).removeAlpha().resize(300, 300, {fit: 'fill'}).raw().toBuffer({resolveWithObject: true});
  const px = []; for (let y = 0; y < 90; y++) for (let x = 0; x < 300; x++) { const p = (y * 300 + x) * 3; const s = data[p] + data[p + 1] + data[p + 2]; if (s < 720 && s > 60) px.push([data[p], data[p + 1], data[p + 2]]); }
  px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); const c = px[px.length >> 1] || [220, 215, 205];
  const N = 512, o = Buffer.alloc(N * N * 3); let s = 1;
  for (let i = 0; i < N * N; i++) { s = (s * 16807) % 2147483647; const n = (s / 2147483647 - 0.5) * 5; for (let k = 0; k < 3; k++) o[i * 3 + k] = Math.max(0, Math.min(255, c[k] + n)); }
  const buf = await sharp(o, {raw: {width: N, height: N, channels: 3}}).blur(0.7).raw().toBuffer({resolveWithObject: true});
  await save(id, buf, {w: 1, h: 1, color: c});
}

// porta: uma faixa limpa da folha (sem aro, sem puxador, sem a sombra da junta), esticada a toda a largura da folha;
// medida à mão em cada foto do catálogo (2400×2400 px)
const LEAF = {'porta-holanda-branca': [800, 160, 590, 2170], 'porta-turim-carvalho': [1060, 300, 260, 1780], 'porta-viena-cinza': [1060, 190, 400, 2130]};
async function door(id) {
  const [left, top, width, height] = LEAF[id];
  const buf = await sharp(img(id)).extract({left, top, width, height}).resize(800, 1980, {fit: 'fill'}).removeAlpha().raw().toBuffer({resolveWithObject: true});
  await save(id, buf, {w: 1, h: 1, door: true});
}

const parts = S.options;
for (const id of parts['floor-wet']) await tiles(id, false);
for (const id of parts['wall-tile']) await tiles(id, true);
for (const id of parts['wall-paint']) await paint(id);
for (const id of parts['interior-door']) await door(id);
// madeira gerada por IA: 10 réguas de ~19,2 cm → quadrado de ~1,92 m
for (const [id, f] of [['floor-lagos', 'work/tex/a.png'], ['floor-okera', 'work/tex/b.png']]) if (existsSync(f)) {
  const buf = await sharp(f).resize(2048, 2048).removeAlpha().raw().toBuffer({resolveWithObject: true});
  await save(id, buf, {w: 1.94, h: 1.94});
}
