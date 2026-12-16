import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {fixedPlasterMesh,plasterScene,shadePlaster} from '../lib/plaster.js';
import {activeSelections,adminProduct,defaultAllowed,publicProduct,validateSelection,viewFor} from '../lib/catalog.server.js';
import {renderSelection,restoreDrafts,withDraft} from '../lib/visit.js';
import {bathroomLayers,bathroomPoint} from '../lib/suiteBathroom.js';
import {plasterMask} from './plaster-mask.mjs';

const read=file=>JSON.parse(readFileSync('data/'+file+'.json'));
test('kitchen ceiling meets the cabinets through the glass and keeps the five lights clear',async()=>{
  const mask=read('ia-variants').cozinha['cabinet-front'].mask;
  const front=await sharp('public/pano/masks/cozinha/'+mask+'.png')
    .extractChannel(0).raw().toBuffer();
  const ceiling=await plasterMask('cozinha',5760);
  // HD landmarks on the pendant, relative to the same crop as the generator.
  const coverage=(x,y)=>[ceiling(x+1520,y+660),front[(y+660)*5760+x+1520]];
  for(const [x,y] of [[789,85],[866,85],[924,358],[961,363],[958,391],[990,408],[1019,410],[1020,422],[1140,406]]){
    const [white,cabinet]=coverage(x,y);
    assert.ok(white>220 && cabinet===0,'ceiling at '+[x,y]);
  }
  for(const [x,y] of [[832,58],[833,252],[758,353],[907,369],[976,382],[888,301],
    [647,353],[952,244],[1068,393],[876,445],[686,475]]){
    assert.ok(coverage(x,y).every(v=>v<15),'lamp at '+[x,y]);
  }
  // One plaster pixel covers 2×2 front pixels. Sample the join itself
  // below the brass arm, which is deliberately absent from both masks.
  for(const [x,join] of [[190,334],[350,326],[504,330],[554,334],[944,402],
    [958,406],[990,414],[1158,424],[1178,420],[1364,382],[1780,332]]){
    for(let y=join-12;y<=join+12;y+=2){
      const [white,c]=coverage(x,y);
      const cabinet=(c+coverage(x+1,y)[1]+coverage(x,y+1)[1]+coverage(x+1,y+1)[1])/4;
      assert.ok(Math.abs(white+cabinet-255)<32,'continuous boundary at '+[x,y]);
      if(y===join-12)assert.ok(white>240);
      if(y===join+12)assert.ok(cabinet>240);
    }
  }
});

test('paint cannot be selected in any room, including previously configurable ceilings',()=>{
  const rooms=read('rooms').rooms, scope=read('scope'), products=read('room-products');
  const paints=new Set(['pintura-cin','paint-sage','paint-sloop','paint-cotta','paint-havana','paint-custom']);
  assert.ok(!read('products').some(p=>p.part==='wall-paint'||paints.has(p.id)));
  for(const id of paints){
    assert.equal(publicProduct(id),null);
    assert.equal(adminProduct(id),null);
  }
  for (const {id,parts} of rooms) {
    assert.ok(!parts.includes('wall-paint'),id);
    assert.ok(!products[id].some(key=>paints.has(key)),id);
    assert.equal(scope.roomOptions[id]?.['wall-paint'],undefined);
  }
  assert.equal(scope.options['wall-paint'],undefined);
  assert.ok(!JSON.stringify(read('masks')).includes('wall-paint'));
  assert.ok(!JSON.stringify(read('ia-variants')).includes('wall-paint'));
  for(const id of ['wc-suite','wc-servico','cozinha'])assert.ok(scope.roomOptions[id]['wall-tile'].length>0);
  assert.equal(bathroomPoint('wall-paint'),undefined);
  assert.deepEqual(bathroomLayers(k=>k==='wall-paint'?'paint-havana':null,{'wall-paint':['paint-havana']}),[]);
});

test('old paint permissions and drafts cannot reactivate a colour in any room',()=>{
  const allowed=defaultAllowed(),selections={};
  const old={'wall-paint':'paint-custom#1e2d3e','ceiling-paint':'paint-sage',ceiling:'paint-cotta'};
  const session={allowed,selections};
  for(const {id} of read('rooms').rooms){
    allowed[id].push('paint-custom','paint-sage','paint-cotta');
    selections[id]={...old};
    for (const [part,value] of Object.entries(old)){
      assert.equal(validateSelection(session,id,part,value),false);
      assert.equal(validateSelection(session,id,part,null),false);
      const room={id,groups:[{part,products:[{id:value}]}],selection:{}};
      const draft={[id+'/'+part]:{id:value,before:null}};
      assert.deepEqual(restoreDrafts([room],draft),{});
      assert.deepEqual(withDraft({},room,part,value),{});
      assert.equal(renderSelection(room,part,draft),null);
    }
  }
  selections.cozinha['wall-tile']='urban-bege-30';
  assert.deepEqual(activeSelections(selections).cozinha,{'wall-tile':'urban-bege-30'});
  for(const admin of [false,true]){
    const {rooms}=viewFor(session,{admin});
    for(const room of rooms){
      assert.ok(!room.groups.some(g=>Object.hasOwn(old,g.part)));
      assert.deepEqual(room.selection,room.id==='cozinha'?{'wall-tile':'urban-bege-30'}:{});
    }
    for(const room of ['cozinha','wc-suite','wc-servico']){
      assert.ok(rooms.find(r=>r.id===room).groups.some(g=>g.part==='wall-tile'));
    }
  }
  assert.equal(selections.cozinha['wall-paint'],old['wall-paint']);
});

test('changing the 3D window frames leaves painted lintels and ceilings white',()=>{
  const file=readFileSync('public/models/casa.glb');
  const model=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
  const protectedParts=new Set();
  for (const node of model.nodes){
    const part=node.extras?.part;
    for(const primitive of model.meshes[node.mesh]?.primitives??[]){
      const material=model.materials[primitive.material]?.name;
      if(part==='wall-paint'||(part==='window'&&material?.startsWith('Pintura mate'))){
        assert.ok(fixedPlasterMesh(part,material),node.name);
        protectedParts.add(part);
      }
    }
  }
  assert.ok(protectedParts.size>0);
  for(const part of ['interior-door','skirting','wardrobe','wall-tile'])
    assert.equal(fixedPlasterMesh(part,'Pintura mate | branco quente de referência.001'),false);
  assert.equal(fixedPlasterMesh('window','Caixilharia'),false);
});

test('matte plaster leaves the highlights luminous and shadows legible, with no colour bleed',()=>{
  const rgb=Uint8ClampedArray.from([157,127,99,255,194,163,136,255,255,255,255,255,224,175,89,255,26,23,20,255]);
  shadePlaster(rgb,Uint8ClampedArray.from([255,0,0,0,255,0,0,0,255,0,0,0,0,0,0,0,255,0,0,0]));
  assert.ok(rgb[0]-rgb[2]<=14 && rgb[4]-rgb[6]<=14);
  assert.ok(rgb[5]>199 && rgb[5]>rgb[1]+24);
  assert.deepEqual([...rgb.slice(8)],[255,255,255,255,224,175,89,255,26,23,20,255]);
});

test('suite plaster follows the headboard and keeps the bedside light clear at both resolutions',async()=>{
  for(const dir of ['pano','pano/hd']){
    const {width,height}=await sharp('public/'+dir+'/suite.webp').metadata();
    const mask=await sharp('public/pano/plaster/suite.png').resize(width,height)
      .extractChannel(0).raw().toBuffer();
    // Landmarks relative to the bed wall in the HD sphere.
    const at=(x,y)=>mask[Math.floor((850+y)*height/2880)*width+Math.floor((2490+x)*width/5760)];
    for(let x=232;x<=692;x+=4){
      assert.ok(at(x,584)>240,'wall above the bed at '+x+' in '+dir);
      for(let y=600;y<=658;y+=4)assert.ok(at(x,y)<15,'headboard at '+[x,y]+' in '+dir);
    }
    for(const [x,y] of [[209,698],[707,704],[747,724],[782,728],[828,723],[860,798],[954,498],[96,458]]){
      assert.ok(at(x,y)>240,'exposed wall at '+[x,y]+' in '+dir);
    }
    for(const [x,y] of [[239,694],[185,784],[778,680],[804,742],[828,773],[903,304],[42,231]]){
      assert.ok(at(x,y)<15,'furnishings at '+[x,y]+' in '+dir);
    }
  }
});

test('each 360° panorama has the same white surfaces in both resolutions, clear of furniture, tiles and sky',async()=>{
  for(const [scene,base,white,protectedPoints] of [
    ['sala_jantar','sala_jantar',[[390,34],[140,247]],[[479,300],[853,247]]],
    ['sala_jantar_posicao2','sala_jantar_posicao2',[[440,70],[150,299]],[[752,298],[556,293]]],
    ['suite','suite',[[520,40],[570,253],[106,212]],[[406,279],[720,265],[561,304]]],
    ['cozinha','cozinha-natural-v5-modulos',[[195,70],[1090,250],[910,74]],[[832,226],[545,235],[95,308]]],
    ['wc_f2','wc_f2',[[380,51],[550,119],[460,217]],[[585,280],[573,350],[484,395],[302,309],[1065,273],[674,333]]],
    ['banho_suite','banho_suite',[[530,98],[682,215]],[[640,112],[908,211],[305,267],[562,271]]],
    ['sotao_bilhar','sotao_bilhar-v2',[[310,63],[357,303]],[[475,222],[146,220]]],
    ['sotao_chegada','sotao_chegada',[[420,44],[56,320]],[[489,221],[840,308]]],
  ]){
    for(const dir of ['/pano/','/pano/hd/'])assert.equal(plasterScene(dir+base+'.webp'),scene);
    const alpha=await plasterMask(scene,1152);
    for(const p of white)assert.ok(alpha(...p)>240,scene+' '+p);
    for(const p of protectedPoints)assert.equal(alpha(...p),0,scene+' '+p);
    for(let x=0;x<1152;x+=4)assert.equal(alpha(x,0),255,scene+' zenith '+x);
  }
  assert.equal(plasterScene('/pano/ia/suite/wardrobe.webp'),null);
});
