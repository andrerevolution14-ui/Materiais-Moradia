import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {toiletPatches, toiletRect, wcLayers} from '../lib/wcSocial.js';

const read = async file=>JSON.parse(await readFile(new URL('../data/'+file+'.json',import.meta.url)));
const options=(await read('scope')).options;
const spec=(await read('ia-variants')).wc_social;
const {left,top,width,height}=toiletRect;
const asset = path=>sharp(new URL('../public'+path,import.meta.url).pathname);
const px = (x,y)=>4*((y-top)*width+x-left);
const root='/pano/ia/wc_social/sanita/';

test('Changing the toilet restores only the selected wall and floor finishes behind it',async()=>{
  const lid={finish:'toilet-seat',product:'wc-82282378'};
  assert.deepEqual(toiletPatches([lid]),[]);
  const bowl={finish:'toilet',product:'wc-91427289'};
  assert.deepEqual(toiletPatches([bowl]),['wall-tile-original','floor-wet-urban-bege-60',bowl.product].map(n=>root+n+'.webp'));
  const all=new Set();
  for(const [id,wall] of Object.entries(spec['wall-tile'].images)){
    for(const [fid,floor] of Object.entries(spec['floor-wet'].images)){
      const paths=toiletPatches([{variant:wall},{variant:floor},bowl,lid]);
      assert.deepEqual(paths,['wall-tile-'+id,'floor-wet-'+fid,bowl.product+'-'+lid.product].map(n=>root+n+'.webp'));
      paths.slice(0,2).forEach(p=>all.add(p));
    }
  }
  all.add(root+'wall-tile-original.webp');
  for(const url of all){
    const rgba=await asset(url).ensureAlpha().raw().toBuffer();
    const isWall=url.includes('wall-tile');
    assert.equal(rgba[px(2750,1988)+3],isWall?255:0,url);
    assert.equal(rgba[px(2735,2337)+3],isWall?0:255,url);
    assert.equal(rgba[px(2594,2193)+3],0,'roll');
  }
});

test('Three distinct silhouettes fit the 360° panorama and respect the selected lid and paper roll',async()=>{
  const areas=new Set();
  for(const model of options.toilet){
    for(const lid of [null,...options['toilet-seat']]){
      const layers=wcLayers(k=>({'toilet':model,'toilet-seat':lid})[k]);
      const url=toiletPatches(layers).at(-1);
      const {data:rgba,info}=await asset(url).ensureAlpha().raw().toBuffer({resolveWithObject:true});
      assert.deepEqual([info.width,info.height],[width,height]);
      assert.equal(rgba[px(2593,2193)+3],0,'roll');
      assert.equal(rgba[px(2755,2130)+3],255,'hotspot');
      const dark=lid?lid==='wc-82282378':model==='wc-91427289';
      assert.equal(rgba[px(2755,2130)+1]<100,dark,url);
      if(!lid){
        let n=0;
        for(let i=3;i<rgba.length;i+=4) if(rgba[i]>245)n++;
        areas.add(n);
      }
    }
  }
  assert.equal(areas.size,3);
});
