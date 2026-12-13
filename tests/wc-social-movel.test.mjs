import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {wcLayers, wcParts, vanityModels, vanityRect, vanityPreview, vanityPatch} from '../lib/wcSocial.js';

test('WC social shows only the selected suspended vanity, preserving the basin and floor', async () => {
  const ids = Object.keys(vanityModels);
  assert.deepEqual(ids.sort(), Object.keys(wcParts['bath-furniture'].colors).sort());
  assert.equal(vanityPatch([]), null);
  assert.equal(vanityPatch([{finish:'bath-furniture', product:'unknown'}]), null);
  const floor = await sharp('public/pano/masks/wc_social/ia--floor-wet.png')
    .extract(vanityRect).extractChannel(0).raw().toBuffer();
  const {left, top, width, height} = vanityRect;
  const finishes = new Set();
  for (const id of ids) {
    const layers = wcLayers(key => ({'bath-furniture': id, basin:'lavatorio-sanitana'}[key]));
    const {data, info} = await sharp('public'+vanityPatch(layers)).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height,info.channels], [width,height,4]);
    const pixel = ([x,y]) => {
      const offset = (x-left + (y-top)*width)*4;
      return data.subarray(offset,offset+4);
    };
    const front = pixel(wcParts['bath-furniture'].point);
    assert.equal(front[3], 255, id);
    finishes.add(front.toString('hex'));
    for (const pt of [wcParts.basin.point, [3400,2000], [3060,1930], [3051,2322], [3598,2517], [3760,2332]]) {
      assert.equal(pixel(pt)[3], 0, id+' must leave '+pt+' visible');
    }
    for (let i=0; i<floor.length; i++) {
      if (floor[i] === 255 && data[4*i+3]) assert.fail(id+' overlaps the floor at '+i);
    }
    const preview = await sharp('public'+vanityPreview(id)).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    const {width:w, height:h} = preview.info;
    assert.ok(preview.data[Math.floor(.75*h)*w+Math.floor(w/2)] > 240);
    assert.ok(!preview.data.subarray(Math.floor(.90*h)*w).some(Boolean), id+' preview has no legs');
  }
  assert.equal(finishes.size, ids.length);
});
