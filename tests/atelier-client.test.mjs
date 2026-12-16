import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {Group,Plane,Mesh} from 'three';
import sharp from 'sharp';
import {viewFor,validateSelection,activeSelections} from '../lib/catalog.server.js';
import {wetTiles,screens,lacquer,matchingRooms} from '../lib/materials.js';
import {withDraft,restoreDrafts} from '../lib/visit.js';
import {modelFinish,meshPart} from '../lib/modelFinishes.js';
import {fixtures} from '../lib/modelFixtures.js';
import {bathroomPatch} from '../lib/suiteBathroom.js';
import {atelierUrl} from '../lib/atelier.js';
import ia from '../data/ia-variants.json' with {type:'json'};

const session={allowed:{},selections:{}};
const {rooms}=viewFor(session);
const get=(room,part)=>rooms.find(r=>r.id===room).groups.find(g=>g.part===part);
test('The same finish can be applied only to compatible rooms and survives reopening',()=>{
  const owners=matchingRooms(rooms,'wc-servico','floor-wet','piso-carrara');
  assert.deepEqual(owners.map(r=>r.id).sort(),['wc-comum','wc-suite']);
  const drafts=owners.reduce((d,r)=>withDraft(d,r,'floor-wet','piso-carrara'),{});
  assert.deepEqual(restoreDrafts(rooms,JSON.parse(JSON.stringify(drafts))),drafts);
  assert.equal(matchingRooms(rooms,'suite','door-handle','puxador-sara-preto').some(r=>r.id==='wc-suite'),false);
  assert.deepEqual(matchingRooms(rooms,'sala','floor-dry','vinil-fume').map(r=>r.id).sort(),['sotao','suite']);
  assert.deepEqual(matchingRooms(rooms,'wc-comum','basin','original-wc-comum-basin'),[]);
});
test('Every customer option can be saved, has a thumbnail and loads its model material',()=>{
  for(const r of rooms)for(const g of r.groups)for(const p of g.products){
    assert.ok(validateSelection(session,r.id,g.part,p.id),p.id);
    if(p.sample)continue;
    assert.ok(existsSync('public'+p.thumb),p.thumb);
    const model=modelFinish(g.part,p.id,'#aaaaaa');
    if(model.url)assert.ok(existsSync('public'+model.url),model.url);
  }
  assert.equal(get('sala','floor-dry').products.some(p=>p.id==='vinil-espinha'),false);
  assert.deepEqual(activeSelections({sala:{'floor-dry':'vinil-espinha'}}),{sala:{}});
});
test('The white kitchen is neutral, and all lacquer layers have mobile and HD variants',async()=>{
  for(const id of Object.keys(lacquer)){
    const file=ia.cozinha['cabinet-front'].images[id];
    for(const [w,path] of [[1774,file],[5760,file.replace('/pano/','/pano/hd/')]]){
      const img=sharp('public'+path);
      assert.equal((await img.metadata()).width,w);
      if(id==='kitchen-79941204'){
        const data=await img.resize(350).raw().toBuffer();
        let count=0;
        for(let i=0;i<data.length;i+=3)if(data[i]>120){
          assert.ok(Math.abs(data[i]-data[i+1])<8);
          count++;
        }
        assert.ok(count>100);
      }
    }
  }
});
test('Every wet floor and enclosure matches both room renders and their auxiliary patches',async()=>{
  for(const room of ['wc-suite','wc-comum','wc-servico']){
    assert.deepEqual(get(room,'floor-wet').products.filter(p=>!p.sample).map(p=>p.id),Object.keys(wetTiles));
    if(room!=='wc-servico')assert.deepEqual(get(room,'shower-screen').products.filter(p=>!p.sample).map(p=>p.id),Object.keys(screens));
  }
  for(const id of Object.keys(wetTiles)){
    for(const file of [bathroomPatch('shower-floor',id),'/pano/ia/wc_social/sanita/floor-wet-'+id+'.webp']){
      assert.equal((await sharp('public'+file).metadata()).channels,4);
    }
  }
  for(const id of Object.keys(screens)){
    for(const file of [bathroomPatch('shower-screen',id),atelierUrl({scene:'wc_f2',part:'shower-screen',product:id})]){
      assert.equal((await sharp('public'+file).metadata()).channels,4);
    }
  }
});
test('The 3D room keeps the same finish on the continuous floor and restores original fittings',()=>{
  assert.equal(meshPart({room:'cozinha',part:'floor-wet'},'Cerâmica_cozinha'),'sala/floor-dry');
  assert.equal(meshPart({room:'wc-comum',part:'basin'},'parede_lavatório'),'wc-comum/wall-tile');
  const model=new Group(),plane=new Plane(),bowl=new Mesh();model.add(bowl);
  for(const id of get('wc-comum','basin').products.filter(p=>!p.sample).map(p=>p.id)){
    const undo=fixtures(model,plane,{'wc-comum/basin':[bowl]},{'wc-comum/basin':modelFinish('basin',id)});
    assert.equal(bowl.visible,false);
    assert.ok(model.children.at(-1).children.length>0);
    undo();assert.ok(bowl.visible);assert.equal(model.children.length,1);
  }
});
