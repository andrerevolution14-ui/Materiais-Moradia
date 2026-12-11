/* Panorama 360° ↔ 6 vistas quadradas (cubo), para melhorar cada vista à parte (ex.: Higgsfield) e voltar a juntar.
   node scripts/cube-faces.mjs split <panorama> <pasta> [lado=2048] [fov=100]
     → <pasta>/<nome>-F|R|B|L|U|D.png (frente, direita, trás, esquerda, cima, baixo). Com fov > 90° as vistas sobrepõem-se,
       o que permite esbater as junções ao juntar.
   node scripts/cube-faces.mjs join <pasta> <nome> <saída.webp> [largura=8192] [fov=100]
     → junta <pasta>/<nome>-X.(png|jpg) (qualquer tamanho quadrado) num panorama equiretangular 2:1.
       Em cada direção usa as vistas que a contêm, com peso a cair para zero perto da borda de cada vista. */
import sharp from 'sharp';
import {existsSync, mkdirSync} from 'node:fs';
import {join, basename} from 'node:path';

// direção (x direita, y cima, z frente) de cada face: [frente, direita, cima] da câmara
const FACES = {F: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], R: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], B: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  L: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], U: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], D: [[0, -1, 0], [1, 0, 0], [0, 0, 1]]};
// yaw 0 = centro da imagem (z), positivo para a direita (x); pitch positivo para cima (y) — igual ao Pano.jsx
const dirToUV = (x, y, z) => [0.5 + Math.atan2(x, z) / (2 * Math.PI), 0.5 - Math.asin(y / Math.hypot(x, y, z)) / Math.PI];

function sample(S, W, H, u, v, k) {
  const fx0 = u * W - 0.5, fy0 = Math.max(0, Math.min(H - 1.001, v * H - 0.5)), x0 = Math.floor(fx0), y0 = Math.floor(fy0), fx = fx0 - x0, fy = fy0 - y0;
  const xa = (x0 % W + W) % W, xb = (xa + 1) % W, y1 = Math.min(H - 1, y0 + 1), p = (yy, xx) => S[(yy * W + xx) * 3 + k];
  return (p(y0, xa) * (1 - fx) + p(y0, xb) * fx) * (1 - fy) + (p(y1, xa) * (1 - fx) + p(y1, xb) * fx) * fy;
}

const [mode, ...a] = process.argv.slice(2);
if (mode === 'split') {
  const [pano, dir, N0 = '2048', fov0 = '100'] = a, N = +N0, t = Math.tan(+fov0 * Math.PI / 360), name = basename(pano).replace(/\.\w+$/, '');
  const {data: S, info} = await sharp(pano).removeAlpha().raw().toBuffer({resolveWithObject: true});
  mkdirSync(dir, {recursive: true});
  for (const [f, [fw, rt, up]] of Object.entries(FACES)) {
    const o = Buffer.alloc(N * N * 3);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const sx = ((i + 0.5) / N * 2 - 1) * t, sy = (1 - (j + 0.5) / N * 2) * t;
      const [u, v] = dirToUV(fw[0] + rt[0] * sx + up[0] * sy, fw[1] + rt[1] * sx + up[1] * sy, fw[2] + rt[2] * sx + up[2] * sy);
      for (let k = 0; k < 3; k++) o[(j * N + i) * 3 + k] = sample(S, info.width, info.height, u, v, k);
    }
    await sharp(o, {raw: {width: N, height: N, channels: 3}}).png().toFile(join(dir, `${name}-${f}.png`));
    console.log(join(dir, `${name}-${f}.png`));
  }
} else if (mode === 'join') {
  const [dir, name, out, W0 = '8192', fov0 = '100'] = a, W = +W0, H = W / 2, t = Math.tan(+fov0 * Math.PI / 360);
  const faces = {};
  for (const f of Object.keys(FACES)) {
    const file = ['png', 'jpg', 'jpeg', 'webp'].map(e => join(dir, `${name}-${f}.${e}`)).find(existsSync);
    if (!file) throw new Error(`Falta a vista ${f}`);
    const {data, info} = await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject: true});
    faces[f] = {data, n: info.width, m: info.height};
  }
  const o = Buffer.alloc(W * H * 3), acc = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    const pitch = (0.5 - (y + 0.5) / H) * Math.PI, cp = Math.cos(pitch), sy = Math.sin(pitch);
    for (let x = 0; x < W; x++) {
      const yaw = ((x + 0.5) / W - 0.5) * 2 * Math.PI, d = [Math.sin(yaw) * cp, sy, Math.cos(yaw) * cp];
      let wsum = 0; acc[0] = acc[1] = acc[2] = 0;
      for (const [f, [fw, rt, up]] of Object.entries(FACES)) {
        const dz = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2]; if (dz <= 0) continue;
        const sx = (d[0] * rt[0] + d[1] * rt[1] + d[2] * rt[2]) / dz / t, syy = (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / dz / t;
        const e = 1 - Math.max(Math.abs(sx), Math.abs(syy)); if (e <= 0) continue;    // e: distância à borda da vista (0 na borda)
        const w = Math.min(1, e / 0.03) ** 2;                                          // esbate só os últimos 3% (mais largo dá imagem dupla quando a IA desloca detalhes)
        const F = faces[f], u = (sx + 1) / 2, v = (1 - syy) / 2;
        for (let k = 0; k < 3; k++) acc[k] += w * sample(F.data, F.n, F.m, u, v, k);   // sample() faz wrap em x, irrelevante aqui (u ∈ [0,1])
        wsum += w;
      }
      for (let k = 0; k < 3; k++) o[(y * W + x) * 3 + k] = wsum ? acc[k] / wsum : 0;
    }
  }
  await sharp(o, {raw: {width: W, height: H, channels: 3}}).webp({quality: 88, effort: 5}).toFile(out);
  console.log(out);
} else console.error('Modo: split | join');
