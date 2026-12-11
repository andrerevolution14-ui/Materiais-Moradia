/* Recorta de um panorama 360° uma "foto" em perspetiva (sem a curvatura equiretangular), centrada num componente.
   Uso: node scripts/element-photo.mjs <panorama> <máscara.png> <saída.jpg> [largura altura margem]
   O centro e o enquadramento vêm da máscara (branco = componente), como na câmara do site (lib/panoCompose.js → maskFocus). */
import sharp from 'sharp';

const [pano, maskPath, out, W0 = '1600', H0 = '2000', M0 = '1.6'] = process.argv.slice(2);
const OW = +W0, OH = +H0, margin = +M0;

const m = await sharp(maskPath).greyscale().resize(888, 444).raw().toBuffer({resolveWithObject: true});
const [MW, MH] = [m.info.width, m.info.height];
let cx = 0, cy = 0, sp = 0, n = 0; const pts = [];
for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
  const a = m.data[y * MW + x] / 255; if (a < 0.5) continue;
  const yaw = ((x + 0.5) / MW - 0.5) * 2 * Math.PI, pitch = (0.5 - (y + 0.5) / MH) * Math.PI, w = a * Math.cos(pitch);
  cx += w * Math.cos(yaw); cy += w * Math.sin(yaw); sp += w * pitch; n += w; pts.push(yaw, pitch);
}
if (!n) throw new Error('Máscara vazia');
const yaw0 = Math.atan2(cy, cx), pitch0 = sp / n;
// meia-extensão angular pelo percentil 98 (ignora pixels soltos da máscara)
const dx = [], dy = [];
for (let i = 0; i < pts.length; i += 2) { dx.push(Math.abs(Math.atan2(Math.sin(pts[i] - yaw0), Math.cos(pts[i] - yaw0)) * Math.cos(pts[i + 1]))); dy.push(Math.abs(pts[i + 1] - pitch0)); }
const p98 = a => a.sort((p, q) => p - q)[Math.floor(a.length * 0.98)];
const ty = Math.max(Math.tan(Math.min(p98(dy) * margin, 1.2)), Math.tan(Math.min(p98(dx) * margin, 1.2)) * OH / OW), tx = ty * OW / OH;

const src = await sharp(pano).removeAlpha().raw().toBuffer({resolveWithObject: true});
const [SW, SH] = [src.info.width, src.info.height], S = src.data, o = Buffer.alloc(OW * OH * 3);
const cyw = Math.cos(yaw0), syw = Math.sin(yaw0), cp = Math.cos(pitch0), spt = Math.sin(pitch0);
for (let j = 0; j < OH; j++) for (let i = 0; i < OW; i++) {
  const rx = ((i + 0.5) / OW * 2 - 1) * tx, ry = (1 - (j + 0.5) / OH * 2) * ty, rz = 1;
  const l = cp * ry + spt * rz, h = -spt * ry + cp * rz, c = cyw * rx + syw * h, f = -syw * rx + cyw * h;
  const u = (0.5 + Math.atan2(c, f) / (2 * Math.PI)) * SW - 0.5, v = (0.5 - Math.asin(l / Math.hypot(c, l, f)) / Math.PI) * SH - 0.5;
  const x0 = Math.floor(u), y0 = Math.max(0, Math.min(SH - 2, Math.floor(v))), fx = u - x0, fy = v - y0;
  const xa = (x0 % SW + SW) % SW, xb = (xa + 1) % SW;
  for (let k = 0; k < 3; k++) {
    const p = (yy, xx) => S[(yy * SW + xx) * 3 + k];
    o[(j * OW + i) * 3 + k] = (p(y0, xa) * (1 - fx) + p(y0, xb) * fx) * (1 - fy) + (p(y0 + 1, xa) * (1 - fx) + p(y0 + 1, xb) * fx) * fy;
  }
}
await sharp(o, {raw: {width: OW, height: OH, channels: 3}}).jpeg({quality: 92}).toFile(out);
console.log(out, {yaw: +yaw0.toFixed(4), pitch: +pitch0.toFixed(4), ty: +ty.toFixed(4)});
