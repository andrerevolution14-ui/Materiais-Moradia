/* Rebuild the kitchen wall finishes from the catalogue swatches.
   Run from the repository root with node scripts/kitchen-backsplash.mjs. */
import sharp from 'sharp';
import {readFileSync, writeFileSync} from 'node:fs';

const scene = 'public/pano/hd/cozinha-natural-v5.webp';
const crop = {left: 2500, top: 1320, width: 1050, height: 370};
const {width, height} = crop;
const {width: panoWidth, height: panoHeight} = await sharp(scene).metadata();
const surfaces = 'public/pano/details/cozinha-backsplash-matte.png';
const wall = await sharp(surfaces).greyscale().extractChannel(0).raw().toBuffer();
const objects = await sharp('public/pano/details/cozinha-backsplash-props.png').greyscale().extractChannel(0).raw().toBuffer();
const pixels = await sharp(scene).extract(crop).removeAlpha().raw().toBuffer();
// Objects belong to the same photo as the base, including their antialiased
// boundaries. Restore them where a worktop or cabinet finish overlaps them.
const coverage = Buffer.alloc(wall.length);
for (let i = 0; i < wall.length; i++) {
  coverage[i] = Math.round(objects[i] + wall[i] * (1 - objects[i] / 255));
}
const selectionMask = 'ia--wall-tile-catalogue';
await sharp(coverage, {raw: {width, height, channels: 1}})
  .extend({left: crop.left, top: crop.top, right: panoWidth - crop.left - width, bottom: panoHeight - crop.top - height, background: '#000'})
  .png().toFile('public/pano/masks/cozinha/' + selectionMask + '.png');

// In the level panorama, horizontal lines on a wall project to curves. The two
// angles at the counter corners determine the plane and its distance/scale.
const anglePerPixel = 2 * Math.PI / panoWidth;
const yaw = x => ((x + crop.left + .5) / panoWidth - .5) * 2 * Math.PI;
const slope = y => Math.tan((.5 - (y + crop.top + .5) / panoHeight) * Math.PI);
const opening = .50; // visual estimate of the clear counter-to-cabinet height, metres
const left = 136, right = 965;
const leftSpan = slope(79) - slope(249);
const rightSpan = slope(67) - slope(294);
const arc = yaw(right) - yaw(left);
const normal = yaw(left) + Math.atan2(rightSpan / leftSpan - Math.cos(arc), Math.sin(arc));
const depth = opening * Math.cos(yaw(left) - normal) / leftSpan;
const along = x => depth * Math.tan(yaw(x) - normal);
const wallWidth = along(right) - along(left);
const led = [[58,83],[136,79],[305,76],[488,72],[620,70],[810,69],[943,67],[965,67],[994,64]];
const sill = [[58,270],[72,266],[136,264],[230,265],[325,267],[425,272],[510,278],[602,283],[703,289],[795,294],[899,295],[965,296],[993,335]];
function lineAt(points, x) {
  let i = 0;
  while (i < points.length - 2 && x > points[i + 1][0]) i++;
  const [a,b] = points[i], [c,d] = points[i + 1];
  return b + (d - b) * (x - a) / (c - a);
}
function wallX(x) {
  if (x < left) return -(left - x) / (left - 58) * .27;
  if (x > right) return wallWidth + (x - right) / (994 - right) * .27;
  return along(x) - along(left);
}
const shadow = await sharp(objects, {raw:{width,height,channels:1}}).blur(4).extractChannel(0).raw().toBuffer();
const lightFalloff = [1.035,.965,.87];
const stripGlow = [250,206,132];
const catalogue = JSON.parse(readFileSync('data/products.json'));
const file = 'data/ia-variants.json';
const variants = JSON.parse(readFileSync(file, 'utf8'));
const finish = variants.cozinha['wall-tile'];
for (const id of Object.keys(finish.images)) {
  const product = catalogue.find(p => p.id === id);
  const [, sizeY, sizeX] = /^(\d+) × (\d+) cm/.exec(product.format);
  const tileX = Number(sizeX) / 100, tileY = Number(sizeY) / 100;
  const source = 'public/catalog/' + product.image.replace(/^assets\//, '');
  const meta = await sharp(source).metadata();
  // Catalogue photos contain white margins. Sample just the actual rectangular tile.
  const sw = Math.round(meta.width * (id === 'certeca-compacto-parede' ? .98 : .59));
  const sh = Math.round(sw * tileY / tileX);
  const {data: swatch, info} = await sharp(source)
    .extract({left: Math.floor((meta.width-sw)/2), top: Math.floor((meta.height-sh)/2), width: sw, height: sh})
    .resize(400,200,{fit:'fill'}).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const patch = Buffer.from(pixels);
  for (let x = 56; x <= 996; x++) {
    const top = lineAt(led, x), bottom = lineAt(sill, x);
    const u = (wallX(x) - wallWidth / 2) / tileX + .5; // centred tile and balanced end cuts
    const col = Math.floor(u), fu = u - col;
    const pixelMetres = Math.max(anglePerPixel * depth, Math.abs(wallX(x + .5) - wallX(x - .5)));
    const returnShade = x < left ? .86 : x > right ? .83 : 1;
    for (let y = Math.max(0,Math.floor(top)-2); y <= Math.min(height-1,Math.ceil(bottom)+2); y++) {
      const p = y * width + x;
      if (!wall[p]) continue;
      const v = (slope(y) - slope(bottom)) / (slope(top) - slope(bottom)) * opening / tileY;
      const row = Math.floor(v), fv = v - row;
      const tx = (col + row) % 2 ? fu : 1-fu, ty = col % 2 ? fv : 1-fv;
      const sx = Math.min(info.width-1, Math.floor(tx * info.width));
      const sy = Math.min(info.height-1, Math.floor(ty * info.height));
      const t = (sy * info.width + sx) * info.channels;
      const toJoint = Math.min(Math.min(fu, 1-fu) * tileX, Math.min(fv, 1-fv) * tileY);
      const grout = Math.max(0, Math.min(1, (.001 + pixelMetres/2 - toJoint) / pixelMetres));
      const fromLight = Math.max(0,y-top);
      const nearLight = Math.exp(-fromLight / 18);
      const contact = shadow[Math.max(0,y-2)*width + Math.max(0,x-3)]/255;
      const ambient = (.83 + .055 * Math.exp(-fromLight/92) - .105 * contact) * returnShade;
      for (let k=0; k<3; k++) {
        const surface = swatch[t+k] * ambient * lightFalloff[k] - grout * 19;
        const lit = surface + (stripGlow[k] - surface) * nearLight * .82;
        // The panorama viewer applies the coverage mask once. Blend foreground
        // locally only where the photographic prop and the wall share a pixel.
        const alpha = wall[p] * (1 - objects[p] / 255) / coverage[p];
        patch[p*3+k] = Math.round(pixels[p*3+k] * (1-alpha) + lit * alpha);
      }
    }
  }
  const name = 'wall-tile--' + id + '-catalogue.webp';
  const hd = 'public/pano/hd/ia/cozinha/' + name;
  await sharp(scene).composite([{input: patch, raw:{width,height,channels:3}, left:crop.left, top:crop.top}])
    .webp({quality:95, effort:5}).toFile(hd);
  await sharp(hd).resize(1774,887).webp({quality:91, effort:5}).toFile('public/pano/ia/cozinha/' + name);
  finish.images[id] = '/pano/ia/cozinha/' + name;
}
finish.mask = selectionMask;
writeFileSync(file, JSON.stringify(variants,null,1) + '\n');
