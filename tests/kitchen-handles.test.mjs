import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../public/', import.meta.url);
const scene = JSON.parse(await readFile(new URL('../data/ia-variants.json',import.meta.url))).cozinha;
const asset = path => new URL(path.replace(/^\//,''),root).pathname;
const doors = [[2630,2820,3040,3325],[2630,2820,3040,3325]];

test('all three handles cover four upper and four lower fronts in both panorama tiers', async () => {
  assert.equal(scene.handle.none, scene.handle.images['kitchen-85470477']);
  for (const spec of [scene.handle,scene['handle--sara']]) {
    const mask = asset('/pano/masks/cozinha/'+spec.mask+'.png');
    for (const path of Object.values(spec.images)) for (const [prefix,width] of [['',1774],['hd/',5760]]) {
      const file = asset(path.replace('/pano/','/pano/'+prefix));
      const size = await sharp(file).metadata();
      assert.equal(size.width,width);
      const alpha = await sharp(mask).resize(width,width/2).greyscale().extractChannel(0).raw().toBuffer();
      const rgb = await sharp(file).removeAlpha().raw().toBuffer();
      const scale = width/5760;
      for (const [row,centres] of doors.entries()) for (const centre of centres) {
        const [top,bottom] = row === 0 ? [1310,1390] : [1610,1740];
        let metal = 0;
        for (let y=Math.floor(top*scale); y<bottom*scale; y++) {
          for (let x=Math.floor((centre-78)*scale); x<(centre+78)*scale; x++) {
            const p = y*width+x;
            if (alpha[p]>120 && rgb[3*p]>12) metal++;
          }
        }
        assert.ok(metal>4, path+' at '+width+'px, row '+row+', centre '+centre);
      }
    }
  }
});
