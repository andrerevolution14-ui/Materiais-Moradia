/* Desenhar à mão a máscara de um elemento num panorama, a partir de uma vista em perspetiva (onde as arestas são retas).
   node scripts/view-mask.mjs crop <panorama> <saída.jpg> <yaw> <pitch> <hfov°> [largura=1200] [altura=900]
     → vista em perspetiva centrada em yaw/pitch (radianos, convenção do Pano.jsx), com grelha de 100 px para ler coordenadas
   node scripts/view-mask.mjs mask <saída.png> <yaw> <pitch> <hfov°> <largura> <altura> "x1,y1 x2,y2 x3,y3 x4,y4 ..."
     → máscara equiretangular 1774×887 do polígono (coordenadas da vista crop), com 1 px de borda suave */
import sharp from 'sharp';
const [mode, ...a] = process.argv.slice(2);
const rot = (yaw, pitch) => { const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return {fwd: (rx, ry) => { const l = cp * ry + sp, h = -sp * ry + cp; return [cy * rx + sy * h, l, -sy * rx + cy * h]; },
          inv: d => { const c1 = cy * d[0] - sy * d[2], h1 = sy * d[0] + cy * d[2], l = cp * d[1] - sp * h1, z = sp * d[1] + cp * h1; return z > 0.01 ? [c1 / z, l / z] : null; }}; };
if (mode === 'crop') {
  const [pano, out, yaw, pitch, fov, W0 = 1200, H0 = 900] = a, W = +W0, H = +H0, tx = Math.tan(+fov * Math.PI / 360), ty = tx * H / W, R = rot(+yaw, +pitch);
  const {data: S, info} = await sharp(pano).removeAlpha().raw().toBuffer({resolveWithObject: true}), o = Buffer.alloc(W * H * 3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const d = R.fwd(((i + .5) / W * 2 - 1) * tx, (1 - (j + .5) / H * 2) * ty), u = (0.5 + Math.atan2(d[0], d[2]) / (2 * Math.PI)) * info.width, v = (0.5 - Math.asin(d[1] / Math.hypot(...d)) / Math.PI) * info.height;
    const x = Math.min(info.width - 1, Math.max(0, u | 0)), y = Math.min(info.height - 1, Math.max(0, v | 0)), grid = !process.env.NOGRID && (i % 100 === 0 || j % 100 === 0);
    for (let k = 0; k < 3; k++) o[(j * W + i) * 3 + k] = grid ? (k === 0 ? 255 : 60) : S[(y * info.width + x) * 3 + k];
  }
  await sharp(o, {raw: {width: W, height: H, channels: 3}}).jpeg({quality: 90}).toFile(out); console.log(out);
} else if (mode === 'mask') {
  const [out, yaw, pitch, fov, W0, H0, poly] = a, W = +W0, H = +H0, tx = Math.tan(+fov * Math.PI / 360), ty = tx * H / W, R = rot(+yaw, +pitch);
  const P = poly.trim().split(/\s+/).map(p => p.split(',').map(Number));
  const inside = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const MW = 1774, MH = 887, m = Buffer.alloc(MW * MH);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    let n = 0; for (const [ox, oy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {   // 4 amostras por píxel → borda suave
      const yaw2 = ((x + ox) / MW - .5) * 2 * Math.PI, pitch2 = (.5 - (y + oy) / MH) * Math.PI, d = [Math.sin(yaw2) * Math.cos(pitch2), Math.sin(pitch2), Math.cos(yaw2) * Math.cos(pitch2)];
      const r = R.inv(d); if (!r) continue; const i = (r[0] / tx + 1) / 2 * W, j = (1 - r[1] / ty) / 2 * H; if (inside(i, j)) n++; }
    m[y * MW + x] = Math.round(n / 4 * 255);
  }
  await sharp(m, {raw: {width: MW, height: MH, channels: 1}}).png().toFile(out); console.log(out);
} else console.error('Modo: crop | mask');
