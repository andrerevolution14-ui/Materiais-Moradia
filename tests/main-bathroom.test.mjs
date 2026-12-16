import scope from '../data/scope.json' with {type:'json'};
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {existsSync} from 'node:fs';
import {defaultAllowed,viewFor,validateSelection} from '../lib/catalog.server.js';
import {panoUrl,thumbUrl,SHOWN,sceneById} from '../lib/scenes.js';
import {mainBathGroups,mainBathLayers,mainBathPoint,mainBathRect} from '../lib/mainBathroom.js';
import {atelierUrl} from '../lib/atelier.js';
import {withDraft,renderSelection,restoreDrafts,visitIndex} from '../lib/visit.js';
import {tile,wallRay,lintelRay} from '../scripts/banho-principal-paredes.mjs';
import {project} from '../lib/panoramaLens.js';
import {requestInput} from '../lib/changeRequests.js';

const room='wc-comum',suite='wc-suite',scene='wc_f2';
const session={allowed:defaultAllowed(),selections:{}};
const find=(rooms,id)=>rooms.find(r=>r.id===id);
const main=find(viewFor(session).rooms,room);
const layers=values=>mainBathLayers(part=>values[part]);
const options=Object.fromEntries(main.groups.map(g=>[g.part,g.products.filter(p=>!p.sample).map(p=>p.id)]));
const inventory=r=>r.groups.map(g=>[g.part,...g.products.filter(p=>!p.sample).map(p=>p.id)]);
const file=l=>'public'+atelierUrl(l);

test('Principal · oferta da suíte e chão próprio nas sessões novas e anteriores',()=>{
  const earlier=defaultAllowed();
  earlier[room]=[];
  for(const allowed of [defaultAllowed(),earlier]){
    for(const admin of [true,false]){
      const {rooms}=viewFor({allowed,selections:{}},{admin});
      const groups=inventory(find(rooms,room));
      assert.deepEqual(groups.filter(([part])=>part!=='door-handle'),inventory(find(rooms,suite)));
      assert.deepEqual(groups.find(([part])=>part==='floor-wet'),
        ['floor-wet','urban-bege-60','certeca-compacto-pavimento','certeca-gaia-cinza','piso-carrara','piso-marquina']);
      assert.deepEqual(rooms.filter(r=>r.groups.some(g=>g.part==='floor-wet')).map(r=>r.id).sort(),[room,suite,'wc-servico'].sort());
    }
    for(const group of main.groups)for(const {id,sample} of group.products){
      assert.ok(validateSelection({allowed,selections:{}},room,group.part,id),id);
      if(sample){
        assert.equal(sample.src,panoUrl(scene));
        assert.equal(validateSelection(session,suite,group.part,id),false);
      }
    }
  }
  assert.equal(main.groups.length,8);
  for(const part of ['bath-fitting','shower-tray','shower-tap','toilet-seat'])
    assert.equal(validateSelection(session,room,part,'original-'+room+'-'+part),false);
  assert.deepEqual(layers({}),[]);
  assert.deepEqual(layers({'floor-wet':'urban-bege-30','basin-tap':'torneira-hao',basin:'unknown'}),[]);
});

test('Principal · vista, pedidos, pontos e resumo identificam a divisão certa',()=>{
  const view=sceneById[scene];
  assert.ok(SHOWN.includes(view));
  assert.equal(view.floor,'1.º andar');
  assert.equal(view.room,room);
  assert.match(view.title,/principal/);
  for(const url of [panoUrl(scene),thumbUrl(scene),'/pano/hd/wc_f2.webp'])assert.ok(existsSync('public'+url));
  const groups=mainBathGroups(main);
  const index=visitIndex([view],{[scene]:groups});
  assert.equal(index.size,8);
  for(const g of groups){
    assert.equal(index.get(room+'/'+g.g.part).view.id,scene);
    const anchor=g.anchor;
    if(g.g.part==='bath-fitting')assert.equal(anchor,undefined);
    else assert.ok(Math.abs(anchor.yaw)<=Math.PI && Math.abs(anchor.pitch)<Math.PI/2);
  }
  assert.ok(!groups.some(g=>g.key==='toilet-seat'));
  assert.equal(requestInput({room,scene,text:'Adicionar toalheiro.'},SHOWN).room,room);
  assert.ok(requestInput({room:suite,scene,text:'Adicionar toalheiro.'},SHOWN).error);
});

test('Principal · pré-visualização, original e gravação independentes da suíte',()=>{
  const saved={[suite]:{basin:'v5-89049188'},[room]:{basin:'v5-89049184'}};
  const {rooms}=viewFor({...session,selections:saved});
  const owner=find(rooms,room);
  const draft=restoreDrafts(rooms,withDraft({},owner,'basin','v5-96182247'));
  assert.equal(renderSelection(owner,'basin',draft),'v5-96182247');
  assert.equal(renderSelection(find(rooms,suite),'basin',draft),'v5-89049188');
  assert.equal(renderSelection(owner,'basin',draft,true),null);
  assert.equal(renderSelection(owner,'basin',{}),'v5-89049184');
  assert.equal(saved[room].basin,'v5-89049184');
});

test('Principal · todos os acabamentos têm recortes locais em HD e as combinações mantêm a ordem do vidro e do móvel',async()=>{
  const patches=new Map();
  function add(values){
    const stack=layers(values);
    for(const item of stack)patches.set(file(item),item);
    return stack.map(l=>l.part);
  }
  for(const [part,ids] of Object.entries(options))for(const id of ids){
    const stack=add({[part]:id});
    if(part==='bath-fitting')assert.equal(stack.length,0);
    else assert.ok(stack.length,id);
  }
  for(const wall of options['wall-tile'])for(const tap of scope.options['shower-tap']){
    for(const tray of scope.options['shower-tray'])for(const screen of options['shower-screen']){
      const stack=add({'wall-tile':wall,'shower-tap':tap,'shower-screen':screen,'shower-tray':tray});
      assert.deepEqual(stack,['wall-tile','shower-clean','shower-tap','shower-tray','shower-screen','basin']);
    }
  }
  for(const basin of options.basin)for(const model of options['bath-furniture']){
    assert.deepEqual(add({basin,'bath-furniture':model}),['bath-furniture','basin-back','basin']);
  }
  for(const [url,l] of patches){
    const {width,height,left,top}=mainBathRect(scene,l.part);
    assert.ok(left>=0&&top>=0&&left+width<=5760&&top+height<=2880);
    const info=await sharp(url).metadata();
    assert.deepEqual([info.width,info.height,info.hasAlpha],[width,height,true],url);
  }
});

test('Principal · o duche deixa ver a parede, com nicho, sanita e chão protegidos',async()=>{
  const stack=layers({'wall-tile':'certeca-bali-grafite','shower-screen':'wc-89849399','shower-tray':'wc-82002243'});
  const channel=async part=>{
    const f=file(stack.find(l=>l.part===part));
    const {width,left,top}=mainBathRect(scene,part);
    const px=await sharp(f).extractChannel(3).raw().toBuffer();
    return (x,y)=>px[(y-top)*width+x-left];
  };
  const walls=await channel('wall-tile'),glass=await channel('shower-screen'),tray=await channel('shower-tray');
  for(const [x,y] of [[2500,1980],[2800,1600],[2800,1880],[3340,1510],[3400,2100],[2550,1603]])assert.equal(walls(x,y),0);
  assert.equal(walls(3590,1450),255);
  assert.equal(walls(2310,1370),255);
  assert.ok(glass(3250,1695)>0 && glass(3250,1695)<60);
  assert.equal(glass(2980,1900),0);
  assert.equal(tray(2980,1900),0);
  assert.equal(tray(3500,1960),255);
  assert.equal(tray(3540,2050),0);
  assert.ok(mainBathPoint('shower-tray').pitch<mainBathPoint('shower-screen').pitch);
});

test('Principal · pontos utilizáveis com o zoom inicial em telemóvel e tablet',()=>{
  const view={...sceneById[scene].view,verticalCorrection:.42};
  for(const [w,h] of [[360,800],[390,844],[768,1024],[1024,768],[1280,720]]){
    const hits=[];
    for(const part of ['floor-wet','wall-tile','basin','bath-furniture','toilet','shower-screen','shower-tap','shower-tray']){
      const {yaw,pitch}=mainBathPoint(part), {x,y}=project(view,w,h,yaw,pitch);
      assert.ok(x>=22 && x<=w-22 && y>70 && y<h-79,part+' '+w);
      for(const p of hits)assert.ok(Math.hypot(p.x-x,p.y-y)>44);
      hits.push({x,y});
    }
  }
});

test('Principal · o chão mantém-se sob a base, o resguardo e o móvel, sem entrar no corredor',async()=>{
  const part='floor-wet',bounds=mainBathRect(scene,part);
  for(const id of options[part]){
    const floor=layers({[part]:id});
    assert.deepEqual(floor.map(l=>l.part),[part,'shower-screen']);
    assert.equal(floor[1].product,'original');
    assert.ok(existsSync('public/catalog/previews/wc-f2-'+id+'.webp'));
    const alpha=await sharp(file(floor[0])).extractChannel(3).raw().toBuffer();
    const a=(x,y)=>alpha[(y-bounds.top)*bounds.width+x];
    for(const [x,y] of [[3020,2126],[3500,1960],[2230,2160],[2880,2030],[700,2360],[0,2860],[5759,2860],[3380,2879]]){
      assert.equal(a(x,y),255,id+' em '+[x,y]);
    }
    for(const [x,y] of [[2390,2090],[2900,1990],[3060,1854],[580,2290],[5190,2720],[4100,2400],[3660,1850]]){
      assert.equal(a(x,y),0,id+' em '+[x,y]);
    }
    for(const tray of scope.options['shower-tray'])for(const screen of options['shower-screen']){
      const stack=layers({[part]:id,'wall-tile':options['wall-tile'][0],
        'shower-tray':tray,'shower-screen':screen,'bath-furniture':options['bath-furniture'][0]});
      assert.deepEqual(stack.map(l=>l.part),
        [part,'wall-tile','shower-tap','shower-tray','shower-screen','bath-furniture','basin']);
      assert.equal(stack[0].product,id);
    }
  }
});

test('Principal · recuperar, comparar e repor o pavimento deixa as outras escolhas intactas',()=>{
  const part='floor-wet',id='certeca-gaia-cinza';
  const selections={[room]:{[part]:id,'wall-tile':'certeca-onix-verde'},[suite]:{[part]:id}};
  const {rooms}=viewFor({...session,selections});
  const r=find(rooms,room),original=r.groups.find(g=>g.part===part).originalId;
  assert.equal(renderSelection(r,part,{}),id);
  assert.equal(renderSelection(r,part,{},true),null);
  assert.equal(renderSelection(find(rooms,suite),part,{}),id);
  assert.equal(validateSelection(session,suite,part,id),true);
  const draft=restoreDrafts(rooms,withDraft({},r,part,original));
  assert.equal(renderSelection(r,part,draft),null);
  assert.equal(renderSelection(r,'wall-tile',draft),'certeca-onix-verde');
  assert.equal(selections[room][part],id);
});

test('Principal · fiadas de 120 cm contínuas nos cantos, na verga e no espelho',()=>{
  assert.equal(tile,1.2);
  for(const [x,mirrored] of [[1775,false],[2049,false],[3081,false],[3731,false],[2726,true]]){
    const left=wallRay(x-.001,mirrored),right=wallRay(x+.001,mirrored);
    assert.notEqual(left.face,right.face);
    assert.ok(Math.abs(left.d-right.d)<.00005);
  }
  assert.ok(Math.abs(lintelRay(0).u-lintelRay(5760).u)<.00001);
  assert.ok(Math.abs(lintelRay(1775).u-wallRay(1775.001).u)<.001);
  for(const [x,xm] of [[5167,2151],[3731.001,2725.999],[3731,2726.001]]){
    assert.ok(Math.abs(wallRay(x).u-wallRay(xm,true).u)<.0001);
  }
});

test('Principal · os revestimentos cobrem as mesmas superfícies sem tapar os acessórios',async()=>{
  const {width,left,top}=mainBathRect(scene,'wall-tile');
  for(const product of options['wall-tile']){
    const stack=layers({'wall-tile':product});
    const px=await sharp(file(stack[0])).extractChannel(3).raw().toBuffer();
    const a=(x,y)=>px[(y-top)*width+x-left];
    for(const [x,y] of [[720,230],[0,286],[5759,286],[2060,1460],[2740,2002],[2696,1667],[4168,1520],[2708,1841]]){
      assert.equal(a(x,y),255,product+' em '+[x,y]);
    }
    for(const [x,y] of [[720,330],[58,566],[2116,1400],[2720,2023],[4151,1547],[4375,1570],[2800,1870],[2382,1638],[3340,1510]]){
      assert.equal(a(x,y),0,product+' em '+[x,y]);
    }
  }
  const tap=layers({'wall-tile':options['wall-tile'][0]}).find(l=>l.part==='shower-tap');
  const bounds=mainBathRect(scene,tap.part);
  const px=await sharp(file(tap)).extractChannel(3).raw().toBuffer();
  const a=(x,y)=>px[(y-bounds.top)*bounds.width+x-bounds.left];
  for(const [x,y] of [[3150,1110],[2875,1166],[3025,1746]])assert.equal(a(x,y),0);
  for(const [x,y] of [[3180,1124],[2909,1171],[2994,1575]])assert.equal(a(x,y),255);
});
