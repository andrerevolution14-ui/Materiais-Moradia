import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {wcAnchor,wcCeiling,wcParts,wcLayers,wcBasinPatches,shadeCeiling,shadeFinish} from '../lib/wcSocial.js';
import {extraBowls,extraCabinets} from '../lib/materials.js';

const scope = JSON.parse(await readFile(new URL('../data/scope.json',import.meta.url)));
test('the WC ceilings are fixed, including in sessions with an old paint selection',async()=>{
  const {rooms}=JSON.parse(await readFile(new URL('../data/rooms.json',import.meta.url)));
  const masks=JSON.parse(await readFile(new URL('../data/masks.json',import.meta.url)));
  const parts=id=>rooms.find(room=>room.id===id).parts;
  assert.ok(!parts('wc-servico').includes('wall-paint'));
  assert.ok(!masks.wc_social.includes('wall-paint'));
  assert.ok(!parts('wc-suite').includes('wall-paint'));
  assert.equal(wcAnchor('wall-paint'),null);
  for(const id of ['paint-havana','paint-sloop','paint-sage','paint-custom#00aa11']) {
    assert.deepEqual(wcLayers(key=>key==='wall-paint'?id:null),[]);
  }
});

test('white plaster keeps the original light falloff, warm spots and a darker reflection',async()=>{
  const {data,info}=await sharp(new URL('../public/pano/hd/wc_social.webp',import.meta.url).pathname)
    .extract({left:0,top:320,width:4050,height:980}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const panel=new Uint8ClampedArray(data);
  shadeCeiling({...info,data:panel},1,1,320);
  const sample=(x,y,src=panel)=>{
    const i=4*((y-320)*info.width+x);
    return src.subarray(i,i+4);
  };
  const center=sample(2950,700), corner=sample(2490,1250);
  assert.ok(center[1]>200 && center[0]-center[2]<13,'neutral white in diffuse light');
  assert.ok(center[1]-corner[1]>=sample(2950,700,data)[1]-sample(2490,1250,data)[1],'retain shadows');
  assert.ok(sample(3270,1255)[1]<sample(2900,1190)[1],'reflection');
  const glow=sample(3025,884);
  assert.ok(glow[0]>glow[2]+20 && glow[1]>center[1],'warm halo');
  assert.deepEqual([...sample(3025,927)],[255,255,255,255]);
  assert.deepEqual([...sample(3928,378)],[255,255,255,255]);
  assert.ok(Math.abs(sample(3600,400)[1]-sample(3700,400)[1])<10,'soft light by the door');
});

test('WC social only previews the chosen finishes and keeps the selected seat on top',()=>{
  assert.deepEqual(wcLayers(()=>null),[]);
  assert.deepEqual(wcLayers(()=> 'unknown'),[]);
  for (const [part,spec] of Object.entries(wcParts)) {
    const products=[...scope.options[part],...Object.keys(part==='basin'?extraBowls:part==='bath-furniture'?extraCabinets:{})];
    assert.deepEqual(Object.keys(spec.colors).sort(),products.sort(),part);
    const results = new Set();
    for(const id of products) {
      const layers = wcLayers(key=>key===part?id:null);
      assert.deepEqual(layers,[{finish:part,product:id}]);
      if(part==='basin'){
        assert.equal(wcBasinPatches(layers).length,2);
        continue;
      }
      assert.deepEqual(wcBasinPatches(layers),[]);
      const px=Uint8ClampedArray.of(38,28,21,255,158,132,90,255,242,224,202,255);
      shadeFinish(px,part,id,{left:3410,up:2300,width:3,sx:1,sy:1});
      assert.ok(px[0]<px[8],part+' preserves shadow detail');
      results.add(px.join(','));
    }
    assert.equal(results.size,part==='basin'?0:products.length,part);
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
    ceiling:[[3025,927],[3928,378],[3477,1130],[2700,1350],[3720,1230],[4300,592],[5200,418],[3120,1294]],
  };
  const ceiling={...wcCeiling,rect:[0,0,5760,1370],point:[3260,820]};
  for (const [part,{rect:[x,y,w,h],path,exclude,point}] of Object.entries({...wcParts,ceiling})) {
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+[x,y,w,h].join(' ')+'"><path fill="white" d="'+path+'"/>'+(exclude?'<path fill="black" d="'+exclude+'"/>':'')+'</svg>';
    const mask=await sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
    const at=([u,v])=>{
      assert.ok(u>=x && u<x+w && v>=y && v<y+h,part+' sample within bounds');
      return mask[(v-y)*w+u-x];
    };
    if(part==='toilet') assert.equal(at([2732,2260]),255);
    assert.equal(at(point),255,part+' point on surface');
    for (const p of excluded[part]) assert.equal(at(p),0,part+' respects '+p);
    if(part==='ceiling') {
      assert.equal(at([3270,1255]),255,'white in the mirror');
      continue;
    }
    const a=wcAnchor(part);
    assert.ok(Math.abs((a.yaw/(2*Math.PI)+.5)*5760-point[0])<.01);
    assert.ok(Math.abs((.5-a.pitch/Math.PI)*2880-point[1])<.01);
  }
});
