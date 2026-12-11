/* Corrige os recortes de objetos sobre o chão com máscaras exatas (SAM, em recortes em perspetiva): dentro do objeto
   o chão sai; na folga à volta (até DIL px do recorte) o que tem cor de madeira do chão volta a ser chão.
   node scripts/obj-fix.mjs <vista> <máscara-chão.png> <saída.png> '<json>'
   json: [{"yaw","pitch","fov","size","masks":["a.png",...]}, ...]  (máscaras size×size, branco = objeto) */
import sharp from 'sharp';
const [scene, inp, out, js] = process.argv.slice(2), crops = JSON.parse(js), DIL = +(process.env.DIL ?? 14);
const W = 5760, H = 2880;
const M = await sharp(inp).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
const G = await sharp(`public/pano/hd/${scene}.webp`).removeAlpha().resize(W, H).raw().toBuffer();
// só se devolve ao chão o que a segmentação já dava como possível chão (não o tampo da mesa, individuais...)
const SF = await sharp(process.env.SEGFLOOR || `work/seg2/${scene}-floor.png`).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
for (const c of crops) {
  const S = c.size, U = new Float32Array(S * S);
  for (const f of c.masks) { const m = await sharp(f).greyscale().resize(S, S).extractChannel(0).raw().toBuffer(); for (let i = 0; i < S * S; i++) U[i] = Math.max(U[i], m[i] / 255); }
  const ub = Buffer.from(U.map(v => Math.round(v * 255)));
  const Z = await sharp(ub, {raw: {width: S, height: S, channels: 1}}).blur(DIL / 2).extractChannel(0).raw().toBuffer();
  const t = Math.tan(c.fov * Math.PI / 360), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const at = (A, x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, g = (xx, yy) => A[Math.min(S - 1, Math.max(0, yy)) * S + Math.min(S - 1, Math.max(0, xx))];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy; };
  const NF = []; for (const f of c.noFill || []) NF.push(await sharp(f).greyscale().resize(W, H).extractChannel(0).raw().toBuffer());   // zonas onde não se devolve chão (ex.: o tapete)
  let n = 0;
  for (let y = H / 2; y < H; y++) for (let x = 0; x < W; x++) {
    const yaw = ((x + .5) / W - .5) * 2 * Math.PI, pitch = (.5 - (y + .5) / H) * Math.PI, d = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const c1 = cy * d[0] - sy * d[2], h1 = sy * d[0] + cy * d[2], l = cp * d[1] - sp * h1, z = sp * d[1] + cp * h1; if (z < 0.05) continue;
    const rx = c1 / z / t, ry = l / z / t; if (Math.abs(rx) >= 0.995 || Math.abs(ry) >= 0.995) continue;
    const ix = (rx + 1) / 2 * S - .5, iy = (1 - ry) / 2 * S - .5, p = y * W + x;
    const o = at(U, ix, iy), zz = at(Z, ix, iy) / 255;
    if (o > 0.02) { const v = Math.round(255 * (1 - o)); if (v < M[p]) { M[p] = v; n++; } }
    else if (!process.env.NOFILL && zz > 0.01) { const r = G[p * 3], g = G[p * 3 + 1], b = G[p * 3 + 2]; if (SF[p] >= (c.sf ?? 6) && !NF.some(e => e[p] >= 128) && (c.all || r > g && g > b && (r - b) / (r + 1) > 0.28) && M[p] < 255) { M[p] = 255; n++; } }
  }
  console.log('recorte', c.yaw, c.pitch, n);
}
await sharp(M, {raw: {width: W, height: H, channels: 1}}).png({compressionLevel: 9}).toFile(out);
console.log(out);
