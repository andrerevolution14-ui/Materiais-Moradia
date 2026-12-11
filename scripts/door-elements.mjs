/* Separa as portas de cada vista em elementos físicos e diz a que divisão pertence cada uma.
   node scripts/door-elements.mjs   → public/pano/masks/<vista>/interior-door~<k>.png (+ interior-door@<n>~<k>.png nas vistas
                                       com renders de portas) e data/elements.json
   Cada porta (componente ligado da máscara) pertence à divisão "mais interior" das duas que liga: a vista vizinha é a do
   círculo de navegação mais próximo (até ~0,6 rad); sem vizinha, é da própria divisão. Ordem: hall < sala/cozinha/sótão
   < quartos/suíte < casas de banho. Ex.: a porta entre o corredor e a suíte é da suíte, a da casa de banho da suíte é
   do wc-suite. A escolha de uma porta grava-se na divisão dona e aparece em todas as vistas onde essa porta se vê. */
import sharp from 'sharp';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';

const MASKS = JSON.parse(readFileSync('data/masks.json', 'utf8')), VAR = JSON.parse(readFileSync('data/variants.json', 'utf8'));
const SCENES = JSON.parse(readFileSync('lib/scenes.js', 'utf8').match(/export const SCENES = (\[.*?\]);/s)[1]);
const byId = Object.fromEntries(SCENES.map(s => [s.id, s]));
const RANK = {hall: 0, exterior: 0, sala: 1, cozinha: 1, sotao: 1, suite: 2, 'quarto-1': 2, 'quarto-2': 2, 'wc-suite': 3, 'wc-comum': 3, 'wc-servico': 3};
const PART = 'interior-door', MIN = 150, NEAR = 0.6, GROW = 8;
// vistas sem máscara de portas em data/masks.json (ex.: a cozinha, cuja porta da sala foi desenhada com scripts/view-mask.mjs)
// mantêm-se tal como estão em data/elements.json
const out = existsSync('data/elements.json') ? JSON.parse(readFileSync('data/elements.json', 'utf8')) : {};

for (const s of SCENES) {
  if (!(MASKS[s.id] || []).includes(PART)) continue;
  const file = `public/pano/masks/${s.id}/${PART}.png`; if (!existsSync(file)) continue;
  const {data, info} = await sharp(file).greyscale().raw().toBuffer({resolveWithObject: true});
  const W = info.width, H = info.height, lab = new Int32Array(W * H).fill(-1), comps = [];
  for (let p0 = 0; p0 < W * H; p0++) {
    if (lab[p0] >= 0 || data[p0] < 128) continue;
    const id = comps.length, st = [p0]; lab[p0] = id; let n = 0, cx = 0, cy = 0;
    while (st.length) { const p = st.pop(), x = p % W, y = p / W | 0, yaw = ((x + .5) / W - .5) * 2 * Math.PI; n++; cx += Math.cos(yaw); cy += Math.sin(yaw);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = (x + dx + W) % W, yy = y + dy; if (yy < 0 || yy >= H) continue; const q = yy * W + xx; if (lab[q] < 0 && data[q] >= 128) { lab[q] = id; st.push(q); } } }
    comps.push({n, yaw: Math.atan2(cy, cx)});
  }
  // componentes pequenos (restos) juntam-se ao maior mais próximo em yaw
  const big = comps.map((c, i) => i).filter(i => comps[i].n * 4 >= MIN * 4 && comps[i].n >= MIN * 4);
  const keepIdx = big.length ? big : [comps.reduce((b, c, i) => c.n > comps[b].n ? i : b, 0)];
  const remap = comps.map((c, i) => keepIdx.includes(i) ? keepIdx.indexOf(i) : keepIdx.reduce((b, j, k) => Math.abs(Math.atan2(Math.sin(comps[j].yaw - c.yaw), Math.cos(comps[j].yaw - c.yaw))) < Math.abs(Math.atan2(Math.sin(comps[keepIdx[b]].yaw - c.yaw), Math.cos(comps[keepIdx[b]].yaw - c.yaw))) ? k : b, 0));
  const doors = keepIdx.map(i => comps[i]);
  const renders = VAR[s.id]?.parts?.[PART]?.renders ? [...new Set(Object.values(VAR[s.id].parts[PART].renders))] : [];
  out[s.id] = [];
  for (let k = 0; k < doors.length; k++) {
    let owner = s.room, near = null;
    for (const h of s.hotspots) { const d = Math.abs(Math.atan2(Math.sin(h.yaw - doors[k].yaw), Math.cos(h.yaw - doors[k].yaw))); if (d < NEAR && (!near || d < near.d)) near = {d, room: byId[h.target]?.room}; }
    if (near && (RANK[near.room] ?? 0) > (RANK[s.room] ?? 0)) owner = near.room;
    // máscara desta porta (a original, se a vista só tem uma porta)
    const m = Buffer.alloc(W * H); for (let p = 0; p < W * H; p++) if (lab[p] >= 0 && remap[lab[p]] === k) m[p] = data[p];
    await sharp(m, {raw: {width: W, height: H, channels: 1}}).png().toFile(`public/pano/masks/${s.id}/${PART}~${k}.png`);
    const el = {part: PART, k, owner, yaw: +doors[k].yaw.toFixed(3), renders: {}};
    for (const n of renders) {   // render ∩ esta porta (alargada GROW px); com uma só porta, o render inteiro
      const rf = `public/pano/masks/${s.id}/${PART}@${n}.png`; if (!existsSync(rf)) continue;
      const R = await sharp(rf).greyscale().resize(W, H).raw().toBuffer(), g = Buffer.alloc(W * H);
      if (doors.length === 1) R.copy(g); else {
        const near = new Uint8Array(W * H);
        for (let p = 0; p < W * H; p++) if (m[p] >= 128) { const x = p % W, y = p / W | 0; for (let dy = -GROW; dy <= GROW; dy++) for (let dx = -GROW; dx <= GROW; dx++) { const yy = y + dy; if (yy >= 0 && yy < H) near[yy * W + (x + dx + W) % W] = 1; } }
        for (let p = 0; p < W * H; p++) if (near[p]) g[p] = R[p];
      }
      await sharp(g, {raw: {width: W, height: H, channels: 1}}).png().toFile(`public/pano/masks/${s.id}/${PART}@${n}~${k}.png`);
      el.renders[n] = `${PART}@${n}~${k}`;
    }
    out[s.id].push(el);
  }
  console.log(s.id, out[s.id].map(e => `#${e.k} ${e.owner} (yaw ${e.yaw})`).join(', '));
}
writeFileSync('data/elements.json', JSON.stringify(out, null, 1) + '\n');
