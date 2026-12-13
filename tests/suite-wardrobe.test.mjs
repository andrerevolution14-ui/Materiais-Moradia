import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {wardrobeModels,wardrobeRect,wardrobePatch,wardrobePreview,returnPatch,returnRect,wardrobePoint,suiteWardrobeLayer,fitWardrobe} from '../lib/suiteWardrobe.js';

const json=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const asset=path=>new URL('../public'+path,import.meta.url).pathname;
const ids=(await json('scope')).options.wardrobe;
const walls=['original',...Object.keys((await json('ia-variants')).suite['wall-paint'].images)];

test('suite keeps the built-in until a valid wardrobe is previewed',async()=>{
  assert.equal(suiteWardrobeLayer(null),null);
  assert.equal(suiteWardrobeLayer('unknown'),null);
  assert.deepEqual(ids,Object.keys(wardrobeModels));
  const products=await json('products');
  for(const id of ids){
    const p=products.find(product=>product.id===id);
    const sizes=p.format.match(/[0-9]+(?:,[0-9]+)?/g).map(s=>Number(s.replace(',','.'))).sort();
    assert.deepEqual(wardrobeModels[id].size.map(n=>Math.round(1000*n)/10).sort(),sizes);
    assert.equal(p.part,'wardrobe');
    assert.equal(suiteWardrobeLayer(id).wall,'original');
    const preview=await sharp(asset(wardrobePreview(id))).metadata();
    assert.equal(preview.width,288);
    assert.equal(preview.height,288);
  }
});

test('all finishes follow the full wall from the jamb to the headboard, ceiling to plinth',async()=>{
  const files=new Set();
  for(const product of ids)for(const wall of walls){
    const url=wardrobePatch(suiteWardrobeLayer(product,wall));
    assert.ok(url.endsWith(product+(product.endsWith('nymeria')?'-'+wall:'')+'.webp'));
    files.add(url);
  }
  const mirrors=new Set(), bedding=[];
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
      mirrors.add(pixel(2440,1320).toString('hex'));
      bedding.push(pixel(2440,1640));
    }
  }
  assert.equal(mirrors.size,walls.length);
  for(const sample of bedding)
    assert.ok(sample.every((value,i)=>Math.abs(value-bedding[0][i])<5),'paint tinted the reflected duvet');
  for(const wall of walls.slice(1)){
    const {width,height}=await sharp(asset(returnPatch(wall))).metadata();
    assert.deepEqual([width,height],[returnRect.width,returnRect.height]);
  }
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
