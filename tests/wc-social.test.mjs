import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {wcAnchor,wcParts,wcLayers,shadeFinish} from '../lib/wcSocial.js';

const scope = JSON.parse(await readFile(new URL('../data/scope.json',import.meta.url)));
test('WC social only previews the chosen finishes and keeps the selected seat on top',()=>{
  assert.deepEqual(wcLayers(()=>null),[]);
  assert.deepEqual(wcLayers(()=> 'unknown'),[]);
  for (const [part,spec] of Object.entries(wcParts)) {
    assert.deepEqual(Object.keys(spec.colors).sort(),[...scope.options[part]].sort(),part);
    const results = new Set();
    for(const id of scope.options[part]) {
      const layers = wcLayers(key=>key===part?id:null);
      assert.deepEqual(layers,[{finish:part,product:id}]);
      const px=Uint8ClampedArray.of(38,28,21,255,158,132,90,255,242,224,202,255);
      shadeFinish(px,part,id,{left:3410,up:2300,width:3,sx:1,sy:1});
      assert.ok(px[0]<px[8],part+' preserves shadow detail');
      results.add(px.join(','));
    }
    assert.equal(results.size,3,part);
  }
  assert.deepEqual(wcLayers(key=>({'toilet':'wc-91427289','toilet-seat':'tampo-nexo'}[key])).map(l=>l.finish),['toilet','toilet-seat']);
});

test('WC silhouettes follow the fixtures and protect the drain, roll, lights and surrounding tiles', async()=>{
  const excluded = {
    basin:[[3403,2001],[3255,1836],[3570,2097]],
    'bath-furniture':[[3500,1983],[3540,2070],[3118,2048],[3150,2350],[3650,2499]],
    toilet:[[2593,2193],[2620,2230],[2720,2350]],
    'toilet-seat':[[2732,2260],[2610,2200]],
    'basin-tap':[[3450,1710],[3610,1750],[3545,1813]],
    'door-handle':[[3860,2061],[3960,2050]],
    'wall-paint':[[3025,927],[3928,378],[3477,1130],[2700,1350],[3720,1230],[4300,592],[5200,418]],
  };
  for (const [part,{rect:[x,y,w,h],path,exclude,point}] of Object.entries(wcParts)) {
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+[x,y,w,h].join(' ')+'"><path fill="white" d="'+path+'"/>'+(exclude?'<path fill="black" d="'+exclude+'"/>':'')+'</svg>';
    const mask=await sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
    const at=([u,v])=>{
      assert.ok(u>=x && u<x+w && v>=y && v<y+h,part+' sample within bounds');
      return mask[(v-y)*w+u-x];
    };
    if(part==='toilet') assert.equal(at([2732,2260]),255);
    assert.equal(at(point),255,part+' point on surface');
    for (const p of excluded[part]) assert.equal(at(p),0,part+' respects '+p);
    const a=wcAnchor(part);
    assert.ok(Math.abs((a.yaw/(2*Math.PI)+.5)*5760-point[0])<.01);
    assert.ok(Math.abs((.5-a.pitch/Math.PI)*2880-point[1])<.01);
  }
});
