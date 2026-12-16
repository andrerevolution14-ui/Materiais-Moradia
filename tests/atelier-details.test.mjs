import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {SHOWN} from '../lib/scenes.js';
import {viewProgress} from '../lib/visit.js';
import {viewFor,validateSelection} from '../lib/catalog.server.js';
import {extraBowls,extraCabinets,wetTiles,marbleWalls} from '../lib/materials.js';
import {mainBathRect, mainBathLayers} from '../lib/mainBathroom.js';
import {bathroomRect,bathroomPatch} from '../lib/suiteBathroom.js';
import {vanityRect,wcBasinRect} from '../lib/wcSocial.js';
import {modelFinish} from '../lib/modelFinishes.js';

test('Progress counts each saved point once and moves between views of the same room',()=>{
  const rooms=[{id:'sala',selection:{skirting:'white','floor-dry':'junia-nat340'}}];
  const groups=['skirting','skirting','floor-dry'].map(part=>({rid:'sala',g:{part}}));
  const progress=(id,pending={})=>viewProgress(SHOWN,id,groups,rooms,pending);
  assert.equal(progress('sala_jantar').count,2);
  assert.equal(progress('sala_jantar',{'sala/skirting':{id:null}}).count,1);
  assert.equal(progress('sala_jantar').next.id,'sala_jantar_posicao2');
  assert.equal(progress('sotao_chegada').next.id,'sotao_bilhar');
  assert.equal(progress('sotao_bilhar').next,undefined);
});

test('The three bathrooms share vessel and cabinet models with matching render geometry',async()=>{
  const session={selections:{},allowed:{}};
  const rooms=viewFor(session).rooms.filter(r=>r.id.startsWith('wc-'));
  assert.equal(rooms.length,3);
  for(const [part,additions] of [['basin',extraBowls],['bath-furniture',extraCabinets]]){
    const choices=rooms.map(r=>r.groups.find(g=>g.part===part).products.filter(p=>!p.sample).map(p=>p.id));
    assert.deepEqual(choices[0],choices[1]);
    assert.deepEqual(choices[0],choices[2]);
    for(const id of choices[0]){
      assert.equal(mainBathLayers(k=>k===part?id:null).at(-1).product,id);
      for(const room of rooms)assert.ok(validateSelection(session,room.id,part,id));
      for(const [file,rect] of [
        [bathroomPatch(part,id),bathroomRect(part)],
        ['/pano/ia/wc_f2/atelier/'+part+'--'+id+'.webp',mainBathRect('wc_f2',part)],
        ['/pano/ia/wc_social/'+(part==='basin'?'lavatorio':'movel')+'/'+id+'.webp',part==='basin'?wcBasinRect:vanityRect],
      ]){
        const {width,height,hasAlpha}=await sharp('public'+file).metadata();
        assert.deepEqual([width,height,hasAlpha],[rect.width,rect.height,true],file);
      }
    }
    for(const id of Object.keys(additions)){
      assert.ok(choices[0].includes(id));
      const model=modelFinish(part,id);
      if(part==='basin')assert.ok(model.raised && model.shape===additions[id].shape);
      else assert.ok(model.facade.endsWith(id+'.webp'));
    }
  }
});

test('Ceramic modules are at least 90 cm and polished walls match the 3D preview',()=>{
  for(const [id,tile] of Object.entries(wetTiles)){
    assert.ok(tile.w>=.9 && tile.h>=.9);
    assert.deepEqual(modelFinish('floor-wet',id).size,[tile.w*100,tile.h*100]);
  }
  for(const id of Object.keys(marbleWalls)){
    const finish=modelFinish('wall-tile',id);
    assert.deepEqual(finish.size,[120,120]);
    assert.ok(finish.polished);
  }
});

test('Sliding glass closes both openings with the pull on the left',async()=>{
  for(const [file,rect,x1,x2] of [
    [bathroomPatch('shower-screen','vidro-correr'),bathroomRect('shower-screen'),2257,2886],
    ['/pano/ia/wc_f2/atelier/shower-screen--vidro-correr.webp',mainBathRect('wc_f2','shower-screen'),2936,3783],
  ]){
    const alpha=await sharp('public'+file).extractChannel(3).raw().toBuffer();
    const at=(x,y)=>alpha[(y-rect.top)*rect.width+x-rect.left];
    assert.ok(at(x1+4,1500)>200 && at(x2-4,1500)>200,file);
    const grip=Math.round(x1+(x2-x1)*.133);
    assert.ok(at(grip,1600)>200 && at(x1+x2-grip,1600)<140,file);
  }
});
