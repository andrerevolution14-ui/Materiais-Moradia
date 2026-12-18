import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {defaultAllowed,validateSelection,viewFor} from '../lib/catalog.server.js';
import {withDraft,selected,restoreDrafts,renderSelection} from '../lib/visit.js';
import {originalOption} from '../lib/originals.js';
import {addWardrobeReturn} from '../lib/suiteWardrobe3D.js';
import {Box3,Plane} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {wardrobeModels,wardrobeRect,wardrobePatch,wardrobePreview,wardrobePoint,suiteWardrobeLayer,fitWardrobe,flushWardrobe,originalWardrobe,wardrobeChoice,builtInWardrobe,wardrobeModel,wardrobeDescription} from '../lib/suiteWardrobe.js';

const json=async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const asset=path=>new URL('../public'+path,import.meta.url).pathname;
const ids=(await json('scope')).options.wardrobe;

const all=[originalWardrobe,...ids];

test('the untouched suite shows the original oak wardrobe until a fitted option is chosen',async()=>{
  const initial=originalOption('suite','wardrobe');
  assert.equal(initial.id,originalWardrobe);
  assert.equal(initial.sample.src,wardrobePreview(originalWardrobe,false));
  assert.ok((await readFile('public'+initial.sample.src)).length);
  for (const product of [null,undefined,'unknown',originalWardrobe])
    assert.equal(suiteWardrobeLayer(product),null);
  assert.deepEqual(ids,Object.keys(wardrobeModels));
  const products=await json('products');
  for(const id of ids){
    const p=products.find(product=>product.id===id);
    if(id===flushWardrobe){
      assert.equal(p.format,'À medida');
      assert.equal(p.thumb.replace('assets/','/catalog/'),wardrobePreview(id,true));
      const rooms=await json('room-products');
      assert.deepEqual(Object.keys(rooms).filter(r=>rooms[r].includes(id)),['suite']);
    }else{
      const sizes=p.format.match(/[0-9]+(?:,[0-9]+)?/g).map(s=>Number(s.replace(',','.'))).sort();
      assert.deepEqual(wardrobeModels[id].size.map(n=>Math.round(1000*n)/10).sort(),sizes);
    }
    assert.equal(p.part,'wardrobe');
    assert.deepEqual(suiteWardrobeLayer(wardrobeChoice(id,false)),{finish:'suite-wardrobe',product:id,fitted:false});
    assert.equal(builtInWardrobe(id),id===flushWardrobe,'legacy selection');
    const preview=await sharp(asset(wardrobePreview(id))).metadata();
    assert.equal(preview.width,288);
    assert.equal(preview.height,288);
  }
});

test('every installation survives drafts and saved selections, with one choice per wardrobe',()=>{
  const session={slug:'test',allowed:defaultAllowed(),selections:{}};
  const suite=s=>viewFor(s).rooms.find(r=>r.id==='suite');
  const room=suite(session);
  for(const model of all)for(const fitted of [false,true]){
    const id=wardrobeChoice(model,fitted);
    assert.equal(wardrobeModel(id),model);
    assert.equal(builtInWardrobe(id),fitted);
    assert.ok(wardrobeDescription(id).endsWith(fitted?'Embutido':'Sem embutir'));
    assert.equal(validateSelection(session,'suite','wardrobe',id),true,id);
    const draft=restoreDrafts([room],JSON.parse(JSON.stringify(withDraft({},room,'wardrobe',id))));
    assert.equal(selected(room,'wardrobe',draft),id);
    const saved=suite({...session,selections:{suite:{wardrobe:id}}});
    assert.equal(selected(saved,'wardrobe',{}),id);
    assert.equal(renderSelection(saved,'wardrobe',{},true),null);
    assert.deepEqual(restoreDrafts([saved],draft),{});
    const other=wardrobeChoice(model,!fitted);
    const changed=withDraft({},saved,'wardrobe',other);
    assert.equal(selected(saved,'wardrobe',restoreDrafts([saved],changed)),other);
    assert.equal(Object.keys(changed).length,1);
  }
  for(const id of ['wardrobe-raso#embutido','wardrobe-classic#livre','wardrobe-classic#embutido#bad','toString#embutido','unknown#embutido']){
    assert.equal(validateSelection(session,'suite','wardrobe',id),false);
    assert.deepEqual(restoreDrafts([room],withDraft({},room,'wardrobe',id)),{});
  }
  assert.equal(validateSelection(session,'suite','floor-dry','junia-nat340#embutido'),false);
});

test('projecting furniture retains the correct side, clear of the door, bedding and ceiling light',async()=>{
  const files=new Set();
  for(const product of ids){
    const url=wardrobePatch(suiteWardrobeLayer(wardrobeChoice(product,false)));
    assert.ok(url.endsWith('livre-'+product+'.webp'));
    files.add(url);
  }
  assert.equal(files.size,ids.length);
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

test('the five fitted fronts share the approved full-depth plaster wall and skirting',async()=>{
  let original,mask;
  const fronts=new Set();
  for(const product of all){
    const layer=suiteWardrobeLayer(wardrobeChoice(product,true));
    const path=asset(wardrobePatch(layer));
    const {data,info}=await sharp(path).raw().toBuffer({resolveWithObject:true});
    const alpha=await sharp(path).extractChannel('alpha').raw().toBuffer();
    mask??=alpha;
    assert.ok(mask.equals(alpha),product+' changed the edge of the opening');
    const pixel=(x,y)=>data.subarray(4*(y*info.width+x),4*(y*info.width+x+1));
    const wall=[];
    for(const [x,y] of [[85,239],[110,440],[115,1138],[151,734],[365,132],[262,141],[205,682],[280,522],[258,1216]]){
      const [r,g,b,a]=pixel(x,y);
      assert.equal(a,255,product);
      // The reference picks up the oak floor's warm bounce at the skirting.
      assert.ok(g>=155 && Math.max(r,g,b)-Math.min(r,g,b)<(y>1100?54:40),product+' coloured plaster at '+x+','+y);
      wall.push(r,g,b);
    }
    original??=wall;
    assert.ok(wall.every((c,i)=>Math.abs(c-original[i])<=5),product+' changed the return');
    for(const [x,y] of [[55,640],[720,264],[505,1175],[645,1010],[412,1260],[262,1295]])assert.equal(pixel(x,y)[3],0);
    for(const [x,y] of [[100,158],[262,73],[262,1236],[650,940],[410,730]])assert.equal(pixel(x,y)[3],255);
    assert.ok(pixel(272,460)[1]>pixel(240,460)[1]+6,'preserve the projecting corner');
    const seam=Array.from({length:15},(_,i)=>pixel(160,100+i)[1]);
    assert.ok(Math.max(...seam)-Math.min(...seam)<24,'no dark line across the ceiling');
    fronts.add(pixel(408,600).toString('hex'));
    assert.notEqual(wardrobePreview(product,true),wardrobePreview(product,false));
    for (const fitted of [true,false]){
      const photo=await sharp(asset(wardrobePreview(product,fitted))).metadata();
      assert.deepEqual([photo.width,photo.height],[288,288]);
    }
    if(product!==originalWardrobe){
      const loose=suiteWardrobeLayer(wardrobeChoice(product,false));
      const other=await sharp(asset(wardrobePatch(loose))).raw().toBuffer();
      const p=4*(685*info.width+189);
      assert.ok(Math.abs(other[p+1]-data[p+1])>12,product+' kept the plaster in freestanding mode');
    }
  }
  assert.equal(fronts.size,5);
});

test('the 3D return reaches the ceiling and fits between the wardrobe and the actual door frame',async()=>{
  const glb=await readFile(asset('/models/casa.glb'));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene}=await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength),'');
  const find=part=>scene.getObjectsByProperty('isMesh',true).find(mesh=>
    mesh.userData.room==='suite' && mesh.userData.part===part);
  const wardrobe=find('wardrobe'),door=find('interior-door');
  const plane=new Plane();
  const wall=addWardrobeReturn(scene,wardrobe,plane);
  assert.equal(wall.visible,false);
  const box=object=>new Box3().setFromObject(object,true);
  const side=box(wall.children[0]),unit=box(wardrobe);
  assert.ok(Math.abs(side.min.x-unit.max.x)<.01 && Math.abs(side.min.y-unit.min.y)<.01);
  assert.ok(side.min.z<unit.min.z && side.max.z>unit.max.z);
  assert.ok(Math.abs(side.max.y-550)<.01);
  assert.ok(box(wall).max.x<box(door).min.x);
  for(const piece of wall.children){
    assert.notEqual(piece.material,wardrobe.material);
    assert.equal(piece.material.clippingPlanes[0],plane);
    assert.equal(piece.material.color.getHexString(),'f5f4f1');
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
