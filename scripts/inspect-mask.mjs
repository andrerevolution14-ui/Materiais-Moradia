/* Folha de inspeção de uma máscara: 8 vistas em perspetiva à volta (e uma para baixo) com o contorno da máscara a
   vermelho e o interior levemente verde, para ver de perto se a máscara segue as arestas.
   node scripts/inspect-mask.mjs <vista> <máscara.png> <saída.jpg> [pitch=-0.55] [fov=80] */
import sharp from 'sharp';
const [scene, maskf, out, pitch0, fov0] = process.argv.slice(2), pitch = +(pitch0 ?? -0.55), fov = +(fov0 ?? 80);
const W = 3548, H = 1774, N = W * H;
const b = await sharp(`public/pano/hd/${scene}.webp`).resize(W, H).removeAlpha().raw().toBuffer();
const m = await sharp(maskf).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
const o = Buffer.from(b);
for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) {
  const p = y * W + x, on = m[p] >= 128;
  if (on) { o[p * 3 + 1] = Math.min(255, o[p * 3 + 1] * 0.8 + 50); o[p * 3] *= 0.85; o[p * 3 + 2] *= 0.85; }
  const nb = [p - 1, p + 1, p - W, p + W].map(q => m[(q + N) % N] >= 128);
  if (nb.some(v => v !== on)) { o[p * 3] = 255; o[p * 3 + 1] = 0; o[p * 3 + 2] = 0; }
}
const tx = Math.tan(fov * Math.PI / 360), VW = 800, VH = 560, ty = tx * VH / VW;
const views = []; for (let i = 0; i < 8; i++) views.push([-Math.PI + i * Math.PI / 4, pitch]); views.push([0, -1.45]);
const tiles = [];
for (const [yaw, pt] of views) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pt), sp = Math.sin(pt), v = Buffer.alloc(VW * VH * 3);
  for (let j = 0; j < VH; j++) for (let i = 0; i < VW; i++) {
    const rx = ((i + .5) / VW * 2 - 1) * tx, ry = (1 - (j + .5) / VH * 2) * ty, l = cp * ry + sp, h = -sp * ry + cp, d = [cy * rx + sy * h, l, -sy * rx + cy * h];
    const u = (0.5 + Math.atan2(d[0], d[2]) / (2 * Math.PI)) * W, vv = (0.5 - Math.asin(d[1] / Math.hypot(...d)) / Math.PI) * H;
    const q = (Math.min(H - 1, vv | 0) * W + Math.min(W - 1, u | 0)) * 3; v[(j * VW + i) * 3] = o[q]; v[(j * VW + i) * 3 + 1] = o[q + 1]; v[(j * VW + i) * 3 + 2] = o[q + 2];
  }
  tiles.push(await sharp(v, {raw: {width: VW, height: VH, channels: 3}}).png().toBuffer());
}
await sharp({create: {width: VW * 3, height: VH * 3, channels: 3, background: '#000'}}).composite(tiles.map((t, i) => ({input: t, left: (i % 3) * VW, top: Math.floor(i / 3) * VH}))).jpeg({quality: 85}).toFile(out);
console.log(out);
