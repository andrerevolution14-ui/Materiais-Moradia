/* Afina a borda de uma máscara à resolução HD (5760×2880) encostando-a às arestas reais da foto: filtro guiado
   (He et al.) com a foto HD como guia, numa faixa à volta da borda; o resto fica 0/1. Sai uma máscara 5760×2880.
   node scripts/refine-edge.mjs <vista> <máscara.png> <saída.png> [raio=5] [eps=0.0008] [faixa=10] */
import sharp from 'sharp';
const [scene, inp, out, r0, e0, b0] = process.argv.slice(2), R = +(r0 ?? 5), EPS = +(e0 ?? 0.0008), BAND = +(b0 ?? 10);
const W = 5760, H = 2880, Y0 = H / 2 - 20, HH = H - Y0, N = W * HH;   // só a metade de baixo (chão)
const P = await sharp(inp).greyscale().resize(W, H, {kernel: 'lanczos3'}).extractChannel(0).extract({left: 0, top: Y0, width: W, height: HH}).raw().toBuffer();
const G = await sharp(`public/pano/hd/${scene}.webp`).removeAlpha().resize(W, H).extract({left: 0, top: Y0, width: W, height: HH}).raw().toBuffer();
const SF = await sharp(process.env.SEGFLOOR || `work/seg2/${scene}-floor.png`).greyscale().resize(W, H).extractChannel(0).extract({left: 0, top: Y0, width: W, height: HH}).raw().toBuffer();
const I = new Float32Array(N), p = new Float32Array(N);
for (let i = 0; i < N; i++) { I[i] = (0.299 * G[i * 3] + 0.587 * G[i * 3 + 1] + 0.114 * G[i * 3 + 2]) / 255; p[i] = P[i] / 255; }
// média numa caixa (2R+1)² por imagem integral (Float64)
function box(a) {
  const S = new Float64Array((W + 1) * (HH + 1));
  for (let y = 0; y < HH; y++) { let row = 0; for (let x = 0; x < W; x++) { row += a[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
  const o = new Float32Array(N);
  for (let y = 0; y < HH; y++) { const ya = Math.max(0, y - R), yb = Math.min(HH, y + R + 1);
    for (let x = 0; x < W; x++) { const xa = Math.max(0, x - R), xb = Math.min(W, x + R + 1);
      o[y * W + x] = (S[yb * (W + 1) + xb] - S[ya * (W + 1) + xb] - S[yb * (W + 1) + xa] + S[ya * (W + 1) + xa]) / ((yb - ya) * (xb - xa)); } }
  return o;
}
const mI = box(I), mp = box(p), II = new Float32Array(N), Ip = new Float32Array(N);
for (let i = 0; i < N; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
const mII = box(II), mIp = box(Ip), a = new Float32Array(N), b = new Float32Array(N);
for (let i = 0; i < N; i++) { const v = mII[i] - mI[i] * mI[i], c = mIp[i] - mI[i] * mp[i]; a[i] = c / (v + EPS); b[i] = mp[i] - a[i] * mI[i]; }
const ma = box(a), mb = box(b);
// faixa: só muda perto da borda original (distância ≤ BAND px: onde a média da máscara numa caixa não é 0 nem 1)
const near = (() => { const s = R; return mp; })();
// mistura pela cor (matting local): na faixa, cada píxel C ≈ α·chão + (1−α)·objeto; chão e objeto = médias de cor
// dos píxeis já certos de cada lado (raio RC). Onde as duas cores são distintas, α vem daí (tira a franja do chão antigo).
const RC = 7, hardIn = new Float32Array(N), hardOut = new Float32Array(N);
for (let i = 0; i < N; i++) { hardIn[i] = p[i] > 0.98 && mp[i] > 0.98 ? 1 : 0; hardOut[i] = p[i] < 0.02 && mp[i] < 0.02 ? 1 : 0; }
const Rsave = R; const boxR = (arr, r) => { const t = R; R_ = r; const res = box2(arr, r); return res; };
let R_ = RC;
function box2(a, rr) {
  const S = new Float64Array((W + 1) * (HH + 1));
  for (let y = 0; y < HH; y++) { let row = 0; for (let x = 0; x < W; x++) { row += a[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
  const o = new Float32Array(N);
  for (let y = 0; y < HH; y++) { const ya = Math.max(0, y - rr), yb = Math.min(HH, y + rr + 1);
    for (let x = 0; x < W; x++) { const xa = Math.max(0, x - rr), xb = Math.min(W, x + rr + 1);
      o[y * W + x] = S[yb * (W + 1) + xb] - S[ya * (W + 1) + xb] - S[yb * (W + 1) + xa] + S[ya * (W + 1) + xa]; } }
  return o;
}
const nIn = box2(hardIn, RC), nOut = box2(hardOut, RC), cIn = [], cOut = [];
for (let k = 0; k < 3; k++) { const ch = new Float32Array(N), a1 = new Float32Array(N), a2 = new Float32Array(N);
  for (let i = 0; i < N; i++) { ch[i] = G[i * 3 + k] / 255; a1[i] = ch[i] * hardIn[i]; a2[i] = ch[i] * hardOut[i]; }
  cIn.push(box2(a1, RC)); cOut.push(box2(a2, RC)); }
const o = Buffer.alloc(W * H);
for (let i = 0; i < N; i++) {
  let q = p[i];
  if (near[i] > 0.002 && near[i] < 0.998) {
    q = ma[i] * I[i] + mb[i]; q = Math.min(1, Math.max(0, q)); const t = Math.min(1, Math.max(0, (q - 0.25) / 0.5)); q = t * t * (3 - 2 * t);
    if (nIn[i] > 3 && nOut[i] > 3) {
      let dd = 0, dc = 0;
      for (let k = 0; k < 3; k++) { const B = cIn[k][i] / nIn[i], F = cOut[k][i] / nOut[i], C = G[i * 3 + k] / 255; dd += (B - F) ** 2; dc += (C - F) * (B - F); }
      if (dd > 0.006) { const al = Math.min(1, Math.max(0, dc / dd)); const w = Math.min(1, (dd - 0.006) / 0.01); q = q * (1 - w) + al * w; }
    }
  }
  o[(Y0 * W) + i] = Math.round(q * 255);
}
// folgas largas à volta de objetos finos (pernas): píxeis fora da máscara perto de chão certo, cuja cor cabe na
// distribuição local da cor do chão (média e desvio num raio RF), passam a chão; os de cor diferente (a perna) ficam
if (process.env.GAPS !== '0') {
  const RF = +(process.env.RF ?? 24), feat = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i++) { const r = G[i * 3] + 1, g = G[i * 3 + 1] + 1, bl = G[i * 3 + 2] + 1; feat[0][i] = Math.log(r / g); feat[1][i] = Math.log(bl / g); feat[2][i] = 0.5 * Math.log((r + g + bl) / 3); }
  const n = box2(hardIn, RF), mu = [], va = [];
  for (let k = 0; k < 3; k++) { const a1 = new Float32Array(N), a2 = new Float32Array(N); for (let i = 0; i < N; i++) { a1[i] = feat[k][i] * hardIn[i]; a2[i] = feat[k][i] * feat[k][i] * hardIn[i]; }
    const s1 = box2(a1, RF), s2 = box2(a2, RF); const m = new Float32Array(N), v = new Float32Array(N);
    for (let i = 0; i < N; i++) if (n[i] > 0) { m[i] = s1[i] / n[i]; v[i] = Math.max(0, s2[i] / n[i] - m[i] * m[i]); }
    mu.push(m); va.push(v); }
  let changed = 0;
  for (let i = 0; i < N; i++) {
    const cur = o[Y0 * W + i] / 255; if (cur > 0.98 || n[i] < RF * RF * 0.5 || SF[i] < 40) continue;
    let d2 = 0; for (let k = 0; k < 3; k++) d2 += (feat[k][i] - mu[k][i]) ** 2 / (va[k][i] + 0.0004);
    const d = Math.sqrt(d2 / 3), al = d < 1.6 ? 1 : d > 2.6 ? 0 : 1 - (d - 1.6);
    if (al > cur) { o[Y0 * W + i] = Math.round(al * 255); changed++; }
  }
  console.log('folgas', changed);
}
await sharp(o, {raw: {width: W, height: H, channels: 1}}).png({compressionLevel: 9}).toFile(out);
console.log(out);
