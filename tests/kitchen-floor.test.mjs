import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

test('changing kitchen flooring preserves the furniture and fills the gaps between legs', async () => {
  const variants = JSON.parse(await readFile(new URL('../data/ia-variants.json', import.meta.url)));
  const floor = variants.cozinha['sala/floor-dry'];
  const {data, info} = await sharp(new URL(`../public/pano/masks/cozinha/${floor.mask}.png`, import.meta.url).pathname)
    .greyscale().extractChannel(0).raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width, 5760);
  assert.equal(info.height, 2880);
  // Fixed landmarks inspected in the restored kitchen photograph, in panorama pixels.
  // Black protects the object; white allows every floor finish to cover the old floor.
  for (const [label, x, y] of [
    ['rug below coffee table',725,1865], ['rug near left edge',350,1779],
    ['front sofa foot',100,2318], ['TV cabinet foot',370,1728],
    ['second side of square table support',2510,2050], ['table leg',2061,2389], ['nearest leg centre',2467,2640],
    ['nearest leg edge',2448,2641], ['rear chair leg',3079,2258], ['side chair leg',2820,2555],
  ]) assert.ok(data[y*info.width+x] < 8, `${label} must not receive the floor texture`);
  for (const [label, x, y] of [
    ['gap beside the table support',2150,2228], ['gap beside the rug',315,1776],
    ['gap between table and chair',2144,2415], ['floor beneath table',2529,2091],
    ['former pointed leg remnant',2491,2700], ['open floor',3284,2530],
  ]) assert.ok(data[y*info.width+x] > 247, `${label} must receive the selected floor texture`);
});
