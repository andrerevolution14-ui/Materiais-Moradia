/* Afina a máscara de uma superfície (chão, parede) pela cor da própria foto: as máscaras desenhadas transbordam para os
   móveis e falham as orlas. Numa faixa à volta da máscara, cada píxel fica com a classe da cor mais parecida:
   "superfície" (amostras do interior da máscara) ou "outra coisa" (amostras de fora da faixa).
   node scripts/refine-mask.mjs <vista> <máscara> <saída> [faixa px=14]  (máscaras em public/pano/masks/<vista>/)
   env: BELOW=1 → só abaixo do horizonte (chão) */
import sharp from 'sharp';
const [scene, inName, outName, band0] = process.argv.slice(2), BAND = +(band0 || 14);
const W = 1774, H = 887, N = W * H;
const M = await sharp(`public/pano/masks/${scene}/${inName}.png`).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
const B = await sharp(`public/pano/hd/${scene}.webp`).removeAlpha().resize(W, H, {kernel: 'lanczos3'}).raw().toBuffer();
const dist = (src, inside) => {   // distância (chanfro) até à fronteira, para dentro (inside) ou para fora
  const D = new Float32Array(N); for (let p = 0; p < N; p++) D[p] = (src[p] >= 128) === inside ? 1e9 : 0;
  const at = (x, y) => y < 0 || y >= H ? 1e9 : D[y * W + (x + W) % W];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; if (D[p]) D[p] = Math.min(D[p], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.4, at(x + 1, y - 1) + 1.4); }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const p = y * W + x; if (D[p]) D[p] = Math.min(D[p], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.4, at(x - 1, y + 1) + 1.4); }
  return D;
};
const Din = dist(M, true), Dout = dist(M, false);
const feat = p => { const r = B[p * 3], g = B[p * 3 + 1], b = B[p * 3 + 2], s = r + g + b + 3; return [r / s * 6, g / s * 6, Math.log(s) * 0.55]; };
// amostras: superfície = bem dentro da máscara; fora = bem fora da faixa
const S = [], O = [];
for (let p = 0; p < N; p += 3) { if (Din[p] > BAND * 0.8) S.push(feat(p)); else if (Dout[p] > BAND * 1.6 && Dout[p] < BAND * 8) O.push(feat(p)); }
function kmeans(X, k) {
  let C = Array.from({length: k}, (_, i) => X[Math.floor((i + 0.5) / k * X.length)].slice());
  for (let it = 0; it < 12; it++) {
    const s = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < X.length; i += 2) { let b = 0, bd = 1e9; for (let j = 0; j < k; j++) { const d = (X[i][0] - C[j][0]) ** 2 + (X[i][1] - C[j][1]) ** 2 + (X[i][2] - C[j][2]) ** 2; if (d < bd) { bd = d; b = j; } } s[b][0] += X[i][0]; s[b][1] += X[i][1]; s[b][2] += X[i][2]; s[b][3]++; }
    C = C.map((c, j) => s[j][3] ? [s[j][0] / s[j][3], s[j][1] / s[j][3], s[j][2] / s[j][3]] : c);
  }
  return C;
}
const CS = kmeans(S, 10), CO = kmeans(O, 14);
const near = (f, C) => { let bd = 1e9; for (const c of C) { const d = (f[0] - c[0]) ** 2 + (f[1] - c[1]) ** 2 + (f[2] - c[2]) ** 2; if (d < bd) bd = d; } return bd; };
const R = Buffer.alloc(N);
for (let p = 0; p < N; p++) {
  const y = p / W | 0, pitch = (0.5 - (y + 0.5) / H) * Math.PI;
  if (process.env.BELOW && pitch > -0.03) continue;
  if (Din[p] > BAND) { R[p] = 255; continue; }                     // interior: fica
  if (Dout[p] > BAND) continue;                                   // longe: fora
  const f = feat(p); R[p] = near(f, CS) < near(f, CO) * 0.9 ? 255 : 0;
}
// limpa: fecho/abertura leves e borda suave
const out = await sharp(R, {raw: {width: W, height: H, channels: 1}}).median(5).blur(1).threshold(128).blur(0.8).extractChannel(0).png().toFile(`public/pano/masks/${scene}/${outName}.png`);
console.log(`public/pano/masks/${scene}/${outName}.png`);
