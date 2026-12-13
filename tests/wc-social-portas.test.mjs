import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {wcAnchor,wcParts} from '../lib/wcSocial.js';

const json=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const asset=path=>new URL('../public/'+path,import.meta.url).pathname;
const door=(await json('ia-variants')).wc_social['interior-door~0'];
const scope=await json('scope'), part='interior-door';
const ids=scope.roomOptions['wc-servico'][part];

test('WC social offers Berna without changing the general door catalogue',async()=>{
  assert.equal(door.owner,'wc-servico');
  assert.deepEqual(ids,['porta-holanda-branca','porta-berna-natural','porta-viena-cinza']);
  assert.deepEqual(scope.options[part],['porta-holanda-branca','porta-turim-carvalho','porta-viena-cinza']);
  const products=await json('products'), rooms=await json('room-products');
  const samples=[];
  for(const id of ids){
    const p=products.find(product=>product.id===id);
    assert.ok(p?.ref && p.part===part && rooms[door.owner].includes(id),id);
    const thumb=p.media?.preview ? p.media.preview.base+'-640.webp' : p.thumb;
    for (const file of [thumb,p.image]) {
      const meta=await sharp(asset(file.replace('assets/','catalog/'))).metadata();
      assert.ok(meta.height>=320 && meta.width>=320,file);
    }
    for(const [folder,width] of [['pano/',1774],['pano/hd/',5760]]) {
      const file=asset(door.images[id].replace('/pano/',folder));
      const {width:w,height:h}=await sharp(file).metadata();
      assert.deepEqual([w,h],[width,width/2]);
      if(width===5760) {
        // sharp.stats() reads its input, so materialise the crop first.
        const crop=await sharp(file).extract({left:4310,top:1720,width:150,height:150}).png().toBuffer();
        const {channels}=await sharp(crop).stats();
        samples.push(channels.map(c=>c.mean));
      }
    }
  }
  const [white,oak,grey]=samples;
  assert.ok(white[1]>grey[1]+20 && oak[0]-oak[2]>grey[0]-grey[2]+30);
});

test('the leaf and frame share the finish without covering the handle, tiles or floor',async()=>{
  const readMask=name=>sharp(asset('pano/masks/wc_social/'+name+'.png')).extractChannel(0).raw().toBuffer();
  const mask=await readMask(door.mask),floor=await readMask('ia--floor-wet'),wall=await readMask('ia--wall-tile');
  assert.equal(mask.length,5760*2880);
  const at=([x,y])=>mask[5760*y+x];
  for(const pt of [wcParts['door-handle'].point,[3900,1990],[3958,2090],[5480,2250],[5650,1200],[5200,2750]]) {
    assert.equal(at(pt),0,pt.join(','));
  }
  const {yaw,pitch}=wcAnchor(part);
  for(const pt of [[Math.round(2880+2880*yaw/Math.PI),Math.round(1440-2880*pitch/Math.PI)],
    [3858,1960],[3884,2115],[5540,1600],[5310,315],[5340,2660]]) {
    assert.equal(at(pt),255,pt.join(','));
  }
  for(let i=0;i<mask.length;i++) if(mask[i] && (floor[i]===255 || wall[i]===255)) {
    assert.fail('Overlapping materials at '+i);
  }
});
