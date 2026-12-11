/* Panoramas 360° em HD (public/pano/hd/), ampliados 4× com Real-ESRGAN.
   Uso: scripts/upscale-pano.sh <caminho/para/realesrgan-ncnn-vulkan> [filtro]
   Este ficheiro faz a preparação e o acabamento; o .sh corre o Real-ESRGAN entre os dois passos
   (o executável falha quando é lançado a partir do Node).
   node scripts/upscale-pano.mjs prep <pasta> [filtro]  → <pasta>/<n>.png com 32 px de cada borda repetidos na borda oposta
                                                           (o panorama dá a volta: evita costura em yaw = ±180°) e <pasta>/jobs.json
   node scripts/upscale-pano.mjs finish <pasta>          → corta o acrescento e grava 5760×2880 WebP
                                                           (≤ 16,7 Mpx, o limite de um canvas no Safari do iPhone/iPad). */
import sharp from 'sharp';
import {mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';

const [mode, dir, filter] = process.argv.slice(2);
const root = 'public/pano', PAD = 32, OUT = [5760, 2880];

if (mode === 'prep') {
  const jobs = [];
  for (const f of readdirSync(root)) if (f.endsWith('.webp') && f !== 'planta-3d.webp') jobs.push([join(root, f), join(root, 'hd', f)]);
  for (const v of readdirSync(join(root, 'variants'))) for (const f of readdirSync(join(root, 'variants', v))) if (f.endsWith('.webp')) jobs.push([join(root, 'variants', v, f), join(root, 'hd', 'variants', v, f)]);
  const todo = jobs.filter(([src, out]) => (!filter || src.includes(filter)) && !existsSync(out));
  mkdirSync(dir, {recursive: true});
  for (const [n, [src]] of todo.entries()) {
    const {width: w, height: h} = await sharp(src).metadata();
    const left = await sharp(src).extract({left: 0, top: 0, width: PAD, height: h}).toBuffer();
    const right = await sharp(src).extract({left: w - PAD, top: 0, width: PAD, height: h}).toBuffer();
    await sharp({create: {width: w + 2 * PAD, height: h, channels: 3, background: '#000'}})
      .composite([{input: right, left: 0, top: 0}, {input: await sharp(src).png().toBuffer(), left: PAD, top: 0}, {input: left, left: w + PAD, top: 0}])
      .png().toFile(join(dir, `${n}.png`));
  }
  writeFileSync(join(dir, 'jobs.json'), JSON.stringify(todo.map(([src, out], n) => ({n, src, out}))));
  console.log(`${todo.length} imagens preparadas`);
} else if (mode === 'finish') {
  for (const {n, src, out} of JSON.parse(readFileSync(join(dir, 'jobs.json'), 'utf8'))) {
    const up = join(dir, `${n}-x4.png`); if (!existsSync(up)) { console.log(`falta ${up}`); continue; }
    if (existsSync(out) && !process.env.FORCE) continue;   // não refaz (nem estraga) versões HD já gravadas; FORCE=1 para refazer
    const {width: w, height: h} = await sharp(src).metadata();
    mkdirSync(dirname(out), {recursive: true});
    await sharp(up).extract({left: PAD * 4, top: 0, width: w * 4, height: h * 4}).resize(...OUT, {kernel: 'lanczos3'}).webp({quality: 86, effort: 5}).toFile(out);
    console.log(out);
  }
} else console.error('Modo: prep | finish');
