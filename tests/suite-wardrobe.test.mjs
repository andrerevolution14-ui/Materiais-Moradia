import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {wardrobeModels,wardrobeRect,wardrobePatch,wardrobePreview,wardrobePoint,suiteWardrobeLayer,fitWardrobe,flushWardrobe,exposedFloorRect,exposedFloorPatch} from '../lib/suiteWardrobe.js';

const json=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const asset=path=>new URL('../public'+path,import.meta.url).pathname;
const ids=(await json('scope')).options.wardrobe;

test('suite keeps the built-in until a valid wardrobe is previewed',async()=>{
  assert.equal(suiteWardrobeLayer(null),null);
  assert.equal(suiteWardrobeLayer('unknown'),null);
  assert.deepEqual(ids,Object.keys(wardrobeModels));
  const products=await json('products');
  for(const id of ids){
    const p=products.find(product=>product.id===id);
    if(id===flushWardrobe){
      assert.equal(p.format,'À medida');
      assert.equal(p.thumb.replace('assets/','/catalog/'),wardrobePreview(id));
      const rooms=await json('room-products');
      assert.deepEqual(Object.keys(rooms).filter(r=>rooms[r].includes(id)),['suite']);
    }else{
      const sizes=p.format.match(/[0-9]+(?:,[0-9]+)?/g).map(s=>Number(s.replace(',','.'))).sort();
      assert.deepEqual(wardrobeModels[id].size.map(n=>Math.round(1000*n)/10).sort(),sizes);
    }
    assert.equal(p.part,'wardrobe');
    assert.deepEqual(suiteWardrobeLayer(id,'paint-sloop'),{finish:'suite-wardrobe',product:id});
    const preview=await sharp(asset(wardrobePreview(id))).metadata();
    assert.equal(preview.width,288);
    assert.equal(preview.height,288);
  }
});

test('the three projecting finishes share the same side, jamb, ceiling and plinth',async()=>{
  const files=new Set();
  for(const product of ids.filter(id=>id!==flushWardrobe)){
    const url=wardrobePatch(suiteWardrobeLayer(product));
    assert.ok(url.endsWith(product+(product.endsWith('nymeria')?'-original':'')+'.webp'));
    files.add(url);
  }
  let silhouette;
  for(const url of files){
    const {data,info}=await sharp(asset(url)).raw().toBuffer({resolveWithObject:true});
    const rect=wardrobeRect;
    assert.deepEqual([info.width,info.height,info.channels],[rect.width,rect.height,4]);
    const pixel=(x,y)=>{
      const p=4*((y-rect.top)*rect.width+x-rect.left);
      return data.subarray(p,p+4);
    };
    for (const [x,y] of [[1910,1520],[2510,1810],[2450,1890],[2300,2040],[2620,1025]]) {
      assert.equal(pixel(x,y)[3],0,url+' must preserve the jamb, duvet, rug and ceiling light');
    }
    const alpha=await sharp(asset(url)).extractChannel('alpha').raw().toBuffer();
    if(silhouette)assert.ok(silhouette.equals(alpha),url+' changed the wall boundaries');
    silhouette=alpha;
    for(const y of [320,680,850,1020,1150]){
      assert.equal(pixel(rect.left+62,rect.top+y)[3],255,'old wall visible at the door jamb');
      assert.equal(pixel(rect.left+58,rect.top+y)[3],0,'covered the door casing');
    }
    for (const [x,roof,floor] of [[68,150,1166],[180,110,1210],[262,76,1237],[425,173,1136],[570,273,1024],[674,345,931]]) {
      for(let y=roof;y<floor;y++)assert.equal(pixel(1900+x,760+y)[3],255,url+' gap at '+x+','+y);
    }
    const x=Math.round(2880+wardrobePoint.yaw*2880/Math.PI);
    const y=Math.round(1440-wardrobePoint.pitch*2880/Math.PI);
    assert.equal(pixel(x,y)[3],255,url);
    if(url.includes('nymeria')){
      assert.equal(pixel(2440,1320)[3],255,'mirror');
      assert.equal(pixel(2440,1640)[3],255,'reflected duvet');
    }
  }
});

test('flush doors remove the entire projecting side and reveal only the selected floor',async()=>{
  const layer=suiteWardrobeLayer(flushWardrobe);
  const {data,info}=await sharp(asset(wardrobePatch(layer))).raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height,info.channels],[wardrobeRect.width,wardrobeRect.height,4]);
  const pixel=(x,y,k=3)=>data[4*(y*info.width+x)+k];
  for(const [x,y] of [[55,640],[720,264],[505,1175],[645,1010],[412,1260]])assert.equal(pixel(x,y),0);
  for(const [x,y] of [[100,158],[262,73],[262,1241],[650,940],[410,730]])assert.equal(pixel(x,y),255);
  // The viewer already applies the neutral plaster to the surrounding room.
  for(const [x,y] of [[262,141],[615,535]]){
    assert.ok(pixel(x,y,0)-pixel(x,y,2)<25,'warm band in exposed plaster');
  }
  // The old outer corner cannot divide the first door, or its new ceiling.
  for(const y of [145,415,800,1020])assert.ok(Math.abs(pixel(251,y,1)-pixel(267,y,1))<10);
  const floors=(await json('scope')).options['floor-dry'];
  const paths=new Set();
  for(const id of floors){
    for(const product of ids.filter(p=>p!==flushWardrobe))assert.equal(suiteWardrobeLayer(product,id).floor,undefined);
    const selected=suiteWardrobeLayer(flushWardrobe,id);
    assert.equal(wardrobePatch(selected),wardrobePatch(layer));
    if(id==='junia-nat340'){assert.deepEqual(selected,layer);continue;}
    assert.equal(selected.floor,id);
    const path=exposedFloorPatch(id);
    paths.add(path);
    const {left,top,width,height}=exposedFloorRect;
    const {data:alpha,info:meta}=await sharp(asset(path)).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([meta.width,meta.height],[width,height]);
    const at=(x,y)=>alpha[(y+wardrobeRect.top-top)*width+x+wardrobeRect.left-left];
    for(const [x,y] of [[262,1140],[262,1240],[400,1100],[530,1000]])assert.equal(at(x,y),255,id);
    for(const [x,y] of [[262,1060],[450,947],[505,1175],[645,1010],[412,1260]])assert.equal(at(x,y),0,id);
  }
  assert.equal(paths.size,floors.length-1);
});

test('the full-height corners stay clear of the materials panel and screen edges',()=>{
  for(const [w,h,right] of [[1280,720,420],[1920,1080,420],[2560,1080,420],[820,1180,358],[768,1024,336],[1024,768,374],[390,345,0]]){
    const {yaw,pitch,fov}=fitWardrobe(w,h,right);
    const tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
    for(const [x,y] of [[64,148],[64,1168],[262,72],[262,1241],[680,343],[680,934]]){
      const a=(x-980)*Math.PI/2880-yaw,b=(680-y)*Math.PI/2880;
      const z=Math.cos(a)*Math.cos(pitch)+Math.tan(b)*Math.sin(pitch);
      const px=w*(1+Math.sin(a)/z/tx)/2;
      const py=h/2-w*(Math.tan(b)*Math.cos(pitch)-Math.cos(a)*Math.sin(pitch))/z/tx/2;
      assert.ok(px>=8 && px<=w-right-8 && py>=8 && py<=h-8,'corner outside '+w+'×'+h);
    }
  }
});

test('the suite floor cannot swap the bottom of the door or paint over the rug',async()=>{
  for(const n of [1,2]){
    const {data,info}=await sharp(asset('/pano/masks/suite/floor-dry@'+n+'-suite.png')).extractChannel(0).raw().toBuffer({resolveWithObject:true});
    const sample=(x,y)=>data[Math.floor(y*info.height/2880)*info.width+Math.floor(x*info.width/5760)];
    for(const [x,y] of [[1925,1870],[1740,2110],[2000,1910],[2285,2030],[2450,1900]])assert.equal(sample(x,y),0);
    assert.equal(sample(2120,2040),255);
  }
});
