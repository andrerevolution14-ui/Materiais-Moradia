/* Remove linhas escuras finas e compridas (ex.: contornos que a IA desenha à volta de uma porta) dentro de uma zona.
   node scripts/remove-dark-lines.mjs <foto> <saída> <json>
     json: zona = máscara equiretangular de um componente (ex.: masks/sala/interior-door.png) levada à foto pelo encaixe do recorte:
           {"mask","yaw","pitch","ty","ow","oh","a","bx","by"}  (iguais aos de photo-into-pano.mjs)
           {"grow"}   → alarga a zona em píxeis da foto (por omissão 90, para apanhar o aro)
           {"k"}      → largura máxima de linha a preencher (por omissão 15 px)
           {"minLen"} → comprimento mínimo de uma linha (por omissão 300 px), para não tocar no puxador
           {"inner"}  → até onde a faixa entra na porta, em px (por omissão 70); o interior fica intacto (veio da madeira)
           {"minDiff"}→ quanto mais escura que à volta tem de ser a linha (por omissão 14; ~6 em superfícies lisas claras)
   Como funciona: fecho morfológico na horizontal (preenche linhas verticais finas) e na vertical (linhas horizontais);
   onde isso clareia muito um píxel, é candidato; só ficam os grupos de candidatos compridos dentro da zona. */
import sharp from 'sharp';

const [inp, out, cfg] = process.argv.slice(2);
const c = JSON.parse(cfg), K = c.k ?? 15, GROW = c.grow ?? 90, INNER = c.inner ?? 70, MINLEN = c.minLen ?? 300;
const {data: I, info} = await sharp(inp).removeAlpha().raw().toBuffer({resolveWithObject: true});
const W = info.width, H = info.height, N = W * H;

// --- zona: máscara do componente levada à foto, em baixa resolução, depois alargada
const M = await sharp(c.mask).greyscale().raw().toBuffer({resolveWithObject: true});
const tx = c.ty * c.ow / c.oh, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
const S = 8, ZW = Math.ceil(W / S), ZH = Math.ceil(H / S), zone0 = new Uint8Array(ZW * ZH);
for (let j = 0; j < ZH; j++) for (let i = 0; i < ZW; i++) {
  const u = ((i + 0.5) * S - c.bx) / c.a, v = ((j + 0.5) * S - c.by) / c.a;
  const rx = (u / c.ow * 2 - 1) * tx, ry = (1 - v / c.oh * 2) * c.ty;
  const l = cp * ry + sp, h = -sp * ry + cp, x = cy * rx + sy * h, z = -sy * rx + cy * h;
  const mu = 0.5 + Math.atan2(x, z) / (2 * Math.PI), mv = 0.5 - Math.asin(l / Math.hypot(x, l, z)) / Math.PI;
  const mx = Math.min(M.info.width - 1, Math.max(0, mu * M.info.width | 0)), my = Math.min(M.info.height - 1, Math.max(0, mv * M.info.height | 0));
  zone0[j * ZW + i] = M.data[my * M.info.width + mx] > 127 ? 1 : 0;
}
const g = Math.ceil(GROW / S), zone = new Uint8Array(ZW * ZH);
for (let j = 0; j < ZH; j++) for (let i = 0; i < ZW; i++) if (zone0[j * ZW + i])
  for (let dj = -g; dj <= g; dj++) for (let di = -g; di <= g; di++) { const y = j + dj, x = i + di; if (x >= 0 && y >= 0 && x < ZW && y < ZH) zone[y * ZW + x] = 1; }
// interior da folha (máscara encolhida INNER px) fica de fora: o veio da madeira não é tocado
const gi = Math.ceil(INNER / S);
for (let j = 0; j < ZH; j++) for (let i = 0; i < ZW; i++) {
  if (!zone0[j * ZW + i]) continue; let inner = true;
  for (let dj = -gi; dj <= gi && inner; dj++) for (let di = -gi; di <= gi; di++) { const y = j + dj, x = i + di; if (x < 0 || y < 0 || x >= ZW || y >= ZH || !zone0[y * ZW + x]) { inner = false; break; } }
  if (inner) zone[j * ZW + i] = 0;
}
const inZone = (x, y) => zone[(y / S | 0) * ZW + (x / S | 0)];

// --- fecho morfológico 1D (máximo e depois mínimo numa janela de K) sobre a luminância
const L = new Uint8Array(N); for (let p = 0; p < N; p++) L[p] = (I[p * 3] * 54 + I[p * 3 + 1] * 183 + I[p * 3 + 2] * 19) >> 8;
function run(src, dst, len, stride, count, step, fn) {   // filtro de janela K ao longo de linhas (stride 1) ou colunas (stride W)
  const r = K >> 1, buf = new Uint8Array(len);
  for (let s = 0; s < count; s++) {
    const o = s * step;
    for (let t = 0; t < len; t++) { let m = src[o + t * stride]; for (let d = -r; d <= r; d++) { const q = t + d; if (q >= 0 && q < len) { const v = src[o + q * stride]; m = fn(m, v); } } buf[t] = m; }
    for (let t = 0; t < len; t++) dst[o + t * stride] = buf[t];
  }
}
const tmp = new Uint8Array(N), CH = new Uint8Array(N), CV = new Uint8Array(N);
run(L, tmp, W, 1, H, W, Math.max); run(tmp, CH, W, 1, H, W, Math.min);   // horizontal → apaga linhas verticais
run(L, tmp, H, W, W, 1, Math.max); run(tmp, CV, H, W, W, 1, Math.min);   // vertical → apaga linhas horizontais
// o mesmo por canal de cor, para o preenchimento ter a cor real à volta (e não a do traço escuro)
const ch = k => { const a = new Uint8Array(N); for (let p = 0; p < N; p++) a[p] = I[p * 3 + k]; return a; };
const FH = [], FV = [];
for (let k = 0; k < 3; k++) { const a = ch(k), h = new Uint8Array(N), v = new Uint8Array(N);
  run(a, tmp, W, 1, H, W, Math.max); run(tmp, h, W, 1, H, W, Math.min); run(a, tmp, H, W, W, 1, Math.max); run(tmp, v, H, W, W, 1, Math.min); FH.push(h); FV.push(v); }

// --- candidatos e grupos compridos
const cand = new Uint8Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (inZone(x, y) && Math.max(CH[p], CV[p]) - L[p] > (c.minDiff ?? 14)) cand[p] = 1; }
// Só linhas RETAS e contínuas (transformada de Hough): o contorno desenhado pela IA é reto ao longo de quase toda a porta;
// o veio da madeira e os tecidos não. Ângulos perto da vertical e da horizontal (±12°, a perspetiva inclina o topo).
const protect = c.protect || [];   // [[x, y, raioX, raioY], ...] zonas intocáveis (puxador, fechadura)
const isProt = (x, y) => protect.some(([px, py, rx, ry]) => Math.abs(x - px) < rx && Math.abs(y - py) < ry);
const pts = []; for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x++) if (cand[y * W + x] && !isProt(x, y)) pts.push(x, y);
const thetas = []; for (let d = -12; d <= 12; d += 0.25) { thetas.push(d * Math.PI / 180); thetas.push((90 + d) * Math.PI / 180); }
const DIAG = Math.ceil(Math.hypot(W, H)), RB = 2, NR = Math.ceil(2 * DIAG / RB), acc = new Int32Array(thetas.length * NR);
const cs = thetas.map(Math.cos), sn = thetas.map(Math.sin);
for (let i = 0; i < pts.length; i += 2) for (let t = 0; t < thetas.length; t++) acc[t * NR + Math.floor((pts[i] * cs[t] + pts[i + 1] * sn[t] + DIAG) / RB)]++;
// verticais e horizontais à parte (a horizontal do topo é mais curta); cada linha encontrada apaga as vizinhas (±40 px, ±4°)
const lines = [];
for (const [vert, minVotes, maxN] of [[true, c.minVotesV ?? 1200, c.maxV ?? 3], [false, c.minVotesH ?? 350, c.maxH ?? 2]]) {
  for (let n = 0; n < maxN; n++) {
    let bi = -1; for (let i = 0; i < acc.length; i++) { const t = i / NR | 0; if ((Math.abs(thetas[t]) < 0.5) === vert && (bi < 0 || acc[i] > acc[bi])) bi = i; }
    if (bi < 0 || acc[bi] < minVotes) break;
    const t = bi / NR | 0, r = bi % NR, rho = r * RB - DIAG + RB / 2;
    const yMid = (rho - (W / 2) * cs[t]) / sn[t];   // horizontais: só o topo da porta (metade de cima da foto), nunca o sofá
    if (vert || yMid < H * (c.maxTopY ?? 0.45)) lines.push({t, rho, votes: acc[bi]}); else n--;
    for (let tt = 0; tt < thetas.length; tt++) if (Math.abs(thetas[tt] - thetas[t]) < 4 * Math.PI / 180) for (let rr = Math.max(0, r - 20); rr <= Math.min(NR - 1, r + 20); rr++) acc[tt * NR + rr] = 0;
  }
}
const keep = new Uint8Array(N); let kept = lines.length;
for (let i = 0; i < pts.length; i += 2) { const x = pts[i], y = pts[i + 1];
  for (const L0 of lines) if (Math.abs(x * cs[L0.t] + y * sn[L0.t] - L0.rho) <= K / 2) { keep[y * W + x] = 1; break; } }
console.error('linhas retas:', lines.map(l => `${(thetas[l.t] * 180 / Math.PI).toFixed(1)}° ρ=${l.rho.toFixed(0)} (${l.votes})`).join(', '));

// --- preencher: cada canal recebe o valor do fecho (escala da luminância), com 2 px de margem esbatida
const o = Buffer.from(I);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let w = 0; for (let dy = -2; dy <= 2 && w < 1; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && keep[yy * W + xx]) { w = Math.max(w, 1 - Math.max(Math.abs(dx), Math.abs(dy)) / 3); } }
  if (!w) continue;
  const p = y * W + x, F = CH[p] >= CV[p] ? FH : FV;
  for (let k = 0; k < 3; k++) o[p * 3 + k] = I[p * 3 + k] * (1 - w) + F[k][p] * w;
}
if (process.env.DEBUG) {   // imagem de diagnóstico: zona a azul, candidatos a amarelo, linhas apagadas a vermelho
  const d = Buffer.from(I);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x;
    if (keep[p]) { d[p * 3] = 255; d[p * 3 + 1] = 0; d[p * 3 + 2] = 0; } else if (cand[p]) { d[p * 3] = 255; d[p * 3 + 1] = 220; d[p * 3 + 2] = 0; } else if (inZone(x, y)) d[p * 3 + 2] = Math.min(255, d[p * 3 + 2] + 60); }
  await sharp(d, {raw: {width: W, height: H, channels: 3}}).resize(900).jpeg().toFile(process.env.DEBUG);
}
await sharp(o, {raw: {width: W, height: H, channels: 3}}).png().toFile(out);
console.log(out, {linhas: kept});
