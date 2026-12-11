/* Chão final (5760×2880): parte de "tudo junto ao chão é chão" e tira só (1) as peças recortadas com exatidão (SAM,
   em vistas em perspetiva) e (2) paredes, armários e portas (segmentação) — assim não ficam frestas do chão antigo
   entre o chão novo e os móveis (sombras debaixo dos sofás, folgas junto às pernas).
   node scripts/floor-final.mjs <vista> <chão-base-afinado.png> <saída.png> '<json das vistas SAM>' [EX=a.png,b.png]
   json: [{"yaw","pitch","fov","size","masks":[...]}]; GROW = quanto o chão pode crescer para lá da base (px, 60) */
import sharp from 'sharp';
const [scene, inp, out, js] = process.argv.slice(2), crops = JSON.parse(js), GROW = +(process.env.GROW ?? 60);
const W = 5760, H = 2880, N = W * H;
const base = await sharp(inp).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
const zone = await sharp(base, {raw: {width: W, height: H, channels: 1}}).threshold(128).blur(GROW / 2).threshold(3).extractChannel(0).raw().toBuffer();
const rd = f => sharp(f).greyscale().resize(W, H).extractChannel(0).raw().toBuffer();
const fl = await rd(`work/seg2/${scene}-floor.png`), blk = [];
for (const c of ['wall', 'cabinet', 'door', 'windowpane']) blk.push(await rd(`work/seg2/${scene}-${c}.png`));
const ex = []; for (const f of (process.env.EX || '').split(',').filter(Boolean)) ex.push(await rd(f));
// objetos exatos: união das máscaras SAM projetadas no panorama
const G = await sharp(`public/pano/hd/${scene}.webp`).removeAlpha().resize(W, H).raw().toBuffer();
const sat = p => { const r = G[p * 3], g = G[p * 3 + 1], b = G[p * 3 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); return [(mx - mn) / (mx + 1), (r + g + b) / 3]; };
const O = new Uint8Array(N), OV = new Uint8Array(N);
for (const c of crops) {
  const S = c.size, U = new Uint8Array(S * S);
  for (const f of c.masks) { const m = await sharp(f).greyscale().resize(S, S).extractChannel(0).raw().toBuffer(); for (let i = 0; i < S * S; i++) if (m[i] > U[i]) U[i] = m[i]; }
  const t = Math.tan(c.fov * Math.PI / 360), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const at = (x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, g = (xx, yy) => U[Math.min(S - 1, Math.max(0, yy)) * S + Math.min(S - 1, Math.max(0, xx))];
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy; };
  for (let y = H / 2; y < H; y++) for (let x = 0; x < W; x++) {
    const yaw = ((x + .5) / W - .5) * 2 * Math.PI, pitch = (.5 - (y + .5) / H) * Math.PI, d = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const c1 = cy * d[0] - sy * d[2], h1 = sy * d[0] + cy * d[2], l = cp * d[1] - sp * h1, z = sp * d[1] + cp * h1; if (z < 0.05) continue;
    const rx = c1 / z / t, ry = l / z / t; if (Math.abs(rx) >= 0.998 || Math.abs(ry) >= 0.998) continue;
    let v = at((rx + 1) / 2 * S - .5, (1 - ry) / 2 * S - .5); const p = y * W + x;
    // cream: peças claras (sofás, tapete): dentro do recorte, o que não é claro (sombra e chão por baixo) não é peça
    if (c.cream && v > 0) { const [s0, L] = sat(p); if (s0 > 0.3 || L < 115) v = 0; }
    const u = (rx + 1) / 2 * S, w = (1 - ry) / 2 * S, inR = !c.rect || (u >= c.rect[0] && u <= c.rect[2] && w >= c.rect[1] && w <= c.rect[3]);
    if (c.override) { if (inR && Math.abs(rx) < 0.97 && Math.abs(ry) < 0.97) { O[p] = v; if (c.fillAll) OV[p] = v < 128 ? 1 : 2; } }   // vista apertada manda dentro dela
    else if (v > O[p]) O[p] = v;
  }
}
const o = Buffer.alloc(N); let grown = 0;
for (let p = 0; p < N; p++) {
  if ((p / W | 0) < H / 2 + 4) continue;
  let f = base[p];
  if (f < 255 && zone[p] && !ex.some(e => e[p] >= 128)) {
    let b = 0; for (const k of blk) if (k[p] > b) b = k[p];
    const [s0, L] = sat(p);   // só cresce para madeira (saturada) ou sombra (escura), nunca para peças brancas/creme
    if (fl[p] >= 40 && !(b > 100 && b > fl[p]) && (s0 > 0.25 || L < 90)) { grown++; f = 255; }
  }
  if (OV[p] === 1) f = 255;   // vista apertada com fillAll: o que não é peça é chão
  o[p] = Math.round(f * (1 - O[p] / 255));
}
// ADDFINAL: zonas desenhadas à mão que são chão de certeza (por cima de tudo)
for (const f of (process.env.ADDFINAL || '').split(',').filter(Boolean)) { const a = await rd(f); for (let p = 0; p < N; p++) if (a[p] > o[p]) o[p] = a[p]; }
await sharp(o, {raw: {width: W, height: H, channels: 1}}).png({compressionLevel: 9}).toFile(out);
console.log(out, 'cresceu', grown);
