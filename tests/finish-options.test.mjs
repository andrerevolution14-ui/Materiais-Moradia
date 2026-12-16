import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {activeSelections, defaultAllowed, viewFor, validateSelection, roomList} from '../lib/catalog.server.js';
import {withDraft,restoreDrafts,renderSelection} from '../lib/visit.js';
import {doorPalette,doorSurface,doorBase,tintDoorPixels} from '../lib/doorFinishes.js';
import {suiteDoorLayers,doorPatch,bathHandles} from '../lib/suiteDoors.js';
import {atticLayers,atticUrl} from '../lib/attic.js';
import {kitchenDoorLayer,tintKitchenLever} from '../lib/kitchenDoor.js';
import {atelierUrl} from '../lib/atelier.js';
import {bathroomLayers} from '../lib/suiteBathroom.js';
import scope from '../data/scope.json' with {type:'json'};
import sharp from 'sharp';

const part='interior-door', handle='door-handle';
const session={allowed:defaultAllowed(),selections:{}};
const groups=room=>viewFor(session).rooms.find(r=>r.id===room).groups;
const fixedParts=id=>['sink','kitchen-tap','basin-tap','appliance','window','wall-paint','ceiling','ceiling-paint',
  'shower-tray','shower-tap','wardrobe-handle','bath-fitting','toilet-seat',
  ...(id==='wc-suite'?['door-handle']:[]),...(['wc-comum','wc-suite','wc-servico'].includes(id)?[]:['floor-wet'])];

test('fixed categories cannot return through prior permissions, original choices or drafts',()=>{
  const legacy={selections:{},allowed:{}};
  for (const {id} of roomList) {
    const fixed=fixedParts(id);
    const choices=legacy.selections[id]={};
    legacy.allowed[id]=[];
    for (const part of fixed) {
      const value=choices[part]='original-'+id+'-'+part;
      legacy.allowed[id].push(value);
      const old={id,groups:[{part,products:[{id:value}]}],selection:{}};
      const draft={[id+'/'+part]:{id:value,before:null}};
      assert.equal(validateSelection(legacy,id,part,value),false);
      assert.equal(validateSelection(legacy,id,part,null),false);
      assert.equal(renderSelection({...old,selection:choices},part,draft),null);
      assert.deepEqual(withDraft({},old,part,value),{});
      assert.deepEqual(restoreDrafts([old],draft),{});
    }
    assert.deepEqual(activeSelections(legacy.selections)[id],{});
    assert.equal(Object.keys(choices).length,fixed.length);
  }
  for(const admin of [false,true]) for(const r of viewFor(legacy,{admin}).rooms){
    assert.ok(!r.groups.some(g=>fixedParts(r.id).includes(g.part)));
    assert.deepEqual(r.selection,{});
  }
});

test('wall tiles, dry floors, washbasins, cabinet handles and shower screen types remain selectable',()=>{
  for (const room of ['cozinha','wc-servico','wc-suite','wc-comum']) assert.ok(groups(room).find(g=>g.part==='wall-tile')?.products.length>2);
  for (const room of ['sala','suite','sotao']) assert.ok(groups(room).some(g=>g.part==='floor-dry'));
  for (const room of ['wc-servico','wc-suite','wc-comum']) assert.ok(groups(room).find(g=>g.part==='basin')?.products.length>=6);
  assert.ok(groups('cozinha').some(g=>g.part==='handle'));
  for (const part of ['shower-screen']){
    const ids=groups('wc-suite').find(g=>g.part===part).products.map(p=>p.id);
    const options={...scope.options,[part]:['resguardo-aqua','vidro-correr','vidro-canelado']};
    for(const id of options[part]){
      assert.ok(ids.includes(id));
      assert.ok(validateSelection(session,'wc-suite',part,id));
      assert.ok(bathroomLayers(k=>k===part?id:null,options).some(l=>l.product===id));
    }
  }
});

test('one colour palette across doors, separate levers and compatible prior choices',()=>{
  const old={'wc-suite':{[part]:'porta-berna-natural',[handle]:'puxador-sara-inox'}};
  assert.deepEqual(activeSelections(old)['wc-suite'],{[part]:'porta-lisa-carvalho'});
  assert.equal(old['wc-suite'][part],'porta-berna-natural');
  for(const room of ['sala','wc-servico','suite','wc-suite','wc-comum','sotao']){
    const options=groups(room).find(g=>g.part===part).products.filter(p=>!p.sample);
    assert.deepEqual(options.map(p=>p.id),doorPalette);
    assert.equal(groups(room).some(g=>g.part===handle),room!=='wc-suite');
    for (const p of options){
      assert.ok(p.title && p.title===p.color && p.swatch && !p.ref && !p.brand);
      assert.ok(existsSync('public'+p.thumb));
      assert.ok(validateSelection(session,room,part,p.id));
    }
    assert.equal(validateSelection(session,room,part,'porta-berna-natural'),false);
  }
});

test('all tints share the registered wood or lacquer source, with handles untouched on both sides',()=>{
  const options={[part]:doorPalette,[handle]:Object.keys(bathHandles)};
  for(const color of doorPalette) for(const lever of options[handle]){
    const select=k=>k===part?color:k===handle?lever:null;
    for(const view of ['suite','banho_suite','sotao_bilhar','sotao_chegada']){
      const layers=(view.startsWith('sotao')?atticLayers(view,select):suiteDoorLayers(view,(_,k)=>select(k),options)).map(doorSurface);
      assert.ok(layers.some(l=>l.color===color && l.product===doorBase(color)));
      assert.ok(layers.some(l=>l.product===lever && !l.color));
      for(const layer of layers) assert.ok(existsSync('public'+(layer.piece?doorPatch(layer.piece,layer.product):atticUrl(layer))));
    }
  }
  const sample=new Uint8ClampedArray([80,70,60,0,120,115,100,167,155,140,130,255]);
  const shades=new Set();
  for(const color of doorPalette){
    const p=sample.slice();
    tintDoorPixels(p,color,doorBase(color));
    assert.deepEqual(p.slice(0,4),sample.slice(0,4));
    assert.deepEqual([p[7],p[11]],[167,255]);
    assert.ok(p[8]>p[4]);
    shades.add(p.slice(8,11).join(','));
  }
  assert.equal(shades.size,doorPalette.length);
});

test('kitchen hardware colour is independent of the leaf and its shadow',async()=>{
  for(const {swatch} of Object.values(bathHandles)){
    const metals=new Set();
    for(const id of doorPalette){
      const data=await sharp('public'+atelierUrl(kitchenDoorLayer(id))).extract({left:232,top:345,width:47,height:18}).raw().toBuffer();
      const pixels=Uint8ClampedArray.from(data);
      tintKitchenLever({getImageData:()=>({data:pixels}),putImageData:()=>{}},swatch);
      const metal=(354-345)*47*4+(250-232)*4;
      metals.add(pixels.slice(metal,metal+3).join(','));
      assert.deepEqual(pixels.slice(-188),Uint8ClampedArray.from(data.slice(-188)));
      assert.deepEqual(pixels.slice(0,188),Uint8ClampedArray.from(data.slice(0,188)));
    }
    assert.equal(metals.size,1);
  }
});
