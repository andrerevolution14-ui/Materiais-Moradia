import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {plasterMask} from './plaster-mask.mjs';
import {surfaceProducts,atelierUrl} from '../lib/atelier.js';
import {diningFloor,groundCoordinates} from '../scripts/dining-floor.mjs';
import {project,panoramaLens} from '../lib/panoramaLens.js';
import {diningCamera,diningViews,diningAim,diningLayers,diningPoint,diningRect} from '../lib/dining.js';

const read = file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const scope=JSON.parse(read('data/scope.json'));
const scenes=JSON.parse(read('lib/scenes.js').match(/export const SCENES = (\[.*\]);/)[1]);
const names=Object.keys(diningViews);
const image=url=>sharp(new URL('../public'+url,import.meta.url).pathname);

async function coverage(scene,part,product=surfaceProducts[part][0]) {
  const {left,top,width,height}=diningRect(scene,part);
  const {data,info}=await image(atelierUrl({scene,part,product})).extractChannel(3).raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height],[width,height]);
  return (x,y)=>{
    const col=Math.floor(x*5760/1774)-left,row=Math.floor(y*5760/1774)-top;
    return col<0 || row<0 || col>=width || row>=height ? 0 : data[row*width+col];
  };
}

test('Both dining panoramas are selectable and linked by points on the floor',async()=>{
  for(const name of names) {
    assert.ok(scope.scenes.includes(name));
    const {view,hotspots,room}=scenes.find(s=>s.id===name);
    assert.equal(room,'sala');
    assert.equal(view.fov,118);
    const target=hotspots.find(h=>h.target===diningViews[name].other);
    // Navigation must be reachable without dragging first in a portrait viewport.
    for(const [w,h] of [[390,844],[375,812],[1024,768],[1280,720]]) {
      const {x,y}=project(diningCamera(view),w,h,target.yaw,target.pitch);
      assert.ok(x>23 && x<w-23 && y>145 && y<h-98,name+' '+w);
    }
    const floor=await coverage(name,'floor-dry');
    assert.ok(floor(887+target.yaw*887/Math.PI,443.5-target.pitch*887/Math.PI)>240,name);
    assert.equal((await image('/pano/hd/'+name+'.webp').metadata()).width,5760);
  }
});

test('The selectable surfaces are independent and every finish covers its own point',async()=>{
  const allowed=JSON.parse(read('data/room-products.json')).sala;
  for(const name of names) {
    const choices={};
    const layers=()=>diningLayers(name,part=>choices[part]);
    assert.deepEqual(layers(),[{finish:'dining',scene:name,part:'floor-dry',product:'junia-nat340'}]);
    assert.deepEqual(choices,{});
    for(const [part,ids] of Object.entries(surfaceProducts)) {
      assert.deepEqual(ids,scope.roomOptions.sala[part]??scope.options[part]);
      const {yaw,pitch}=diningPoint(name,part);
      for(const id of ids) {
        assert.ok(allowed.includes(id));
        choices[part]=id;
        assert.deepEqual(layers().find(layer=>layer.part===part),{finish:'dining',scene:name,part,product:id});
        const mask=await coverage(name,part,id);
        assert.ok(mask(887+yaw*887/Math.PI,443.5-pitch*887/Math.PI)>120,name+' '+id);
      }
      for(const [w,h,right] of [[390,334,0],[1024,768,374],[1440,900,450]]){
        const fit=diningAim(name,part).fit(w,h,right);
        const {x,y}=project(diningCamera(fit),w,h,yaw,pitch);
        assert.ok(x>22 && x<w-right-22 && y>22 && y<h-22,name+' '+part+' '+w);
      }
    }
    choices['wall-paint']='paint-sage';
    assert.equal(layers().length,3);
    assert.equal(layers().some(layer=>layer.part==='wall-paint'),false);
    choices.skirting=null;
    assert.equal(layers().length,2);
  }
});

test('Walls and floors stop at furniture, plants, slats, lights and stair noses',async()=>{
  for(const [scene,wallPoints,floorPoints] of [
    ['sala_jantar',[[802,440],[1040,381],[1114,369],[1014,469],[510,558],[1288,470],[1145,503]],[[509,750],[715,582],[1044,531],[1102,687],[969,646],[1201,570],[944,570]]],
    ['sala_jantar_posicao2',[[1180,389],[730,413],[986,458],[815,345],[891,491],[1060,533]],[[726,582],[991,757],[769,834],[1153,635],[1302,607],[1063,539],[981,572]]]
  ]) {
    for(const [part,points] of [['wall-paint',wallPoints],['floor-dry',floorPoints]]) {
      const mask=part==='wall-paint' ? await plasterMask(scene,1774) : await coverage(scene,part);
      for(const [x,y] of points) assert.ok(mask(x,y)<40,[scene,part,x,y].join(' '));
    }
  }
});

test('Floor finishes fill the gaps under the table without covering legs or upholstery',async()=>{
  // Sample both sides of the actual HD silhouettes, including the narrow gaps
  // under the rail and the two chair backs that overlap in the entrance view.
  for(const [scene,left,top,ground,furniture] of [
    ['sala_jantar',2714,1662,
      [[87,174],[82,221],[144,182],[209,193],[252,380],[315,298],[422,75],[465,306],[581,256],[640,119],[720,140],[887,616],[955,272]],
      [[99,177],[87,256],[182,340],[231,211],[280,300],[268,380],[465,294],[432,475],[579,388],[600,534],[858,493],[870,608],[969,360],[1102,330]]],
    ['sala_jantar_posicao2',1607,1682,
      [[250,474],[324,227],[443,263],[493,433],[660,517],[595,847],[760,851],[1525,822],[1680,831],[2030,610],[2194,571]],
      [[178,232],[337,228],[377,220],[405,433],[461,429],[380,502],[462,794],[140,996],[784,859],[1620,765],[2189,559],[2351,658]]]
  ]) {
    for(const id of surfaceProducts['floor-dry']) {
      const mask=await coverage(scene,'floor-dry',id);
      for(const [points,value] of [[ground,255],[furniture,0]]) {
        for(const [x,y] of points) {
          assert.equal(mask((left+x+.5)*1774/5760,(top+y+.5)*1774/5760),value,[scene,id,x,y].join(' '));
        }
      }
    }
  }
});

test('The passage ring clears the chair feet and the material button',()=>{
  const {view,hotspots}=scenes.find(s=>s.id==='sala_jantar');
  const target=hotspots.find(h=>h.target==='sala_jantar_posicao2');
  const floor=diningPoint('sala_jantar','floor-dry');
  for(const [w,h] of [[390,844],[375,812],[1024,768],[1280,720],[1440,900]]){
    const at=p=>project(diningCamera(view),w,h,p.yaw,p.pitch);
    const ring=at(target),button=at(floor);
    assert.ok(Math.hypot(ring.x-button.x,ring.y-button.y)>45);
    for(const [x,y] of [[259,419],[433,500],[595,552],[875,621]]) {
      const foot=at({yaw:(2714+x-2880)*Math.PI/2880,pitch:(1440-1662-y)*Math.PI/2880});
      assert.ok(Math.hypot(ring.x-foot.x,ring.y-foot.y)>28);
    }
  }
});

test('Planks run across the passage in both dining views, continuing the kitchen floor',()=>{
  const uv=(name,x,y)=>groundCoordinates(diningFloor[name],(x-887)*Math.PI/887,(y-443.5)*Math.PI/887);
  for(const [name,first,last] of [
    ['sala_jantar',[84,765],[388,787]], // sideboard wall
    ['sala_jantar',[1162,548],[1222,548]], // far skirting
    ['sala_jantar_posicao2',[1268,689],[1391,608]], // stair stringer
    ['sala_jantar_posicao2',[1391,608],[1469,523]] // hall
  ]) {
    const [u,v]=uv(name,...first),[s,t]=uv(name,...last);
    assert.ok(Math.abs((u-s)/(v-t))<.09,name);
  }
  // Same threshold in kitchen HD pixels and entrance panorama coordinates.
  const kitchen=groundCoordinates({heading:25*Math.PI/180,along:0,across:0,eye:1.6},
    (1575-2880)*Math.PI/2880,(1800-1440)*Math.PI/2880);
  const hall=uv('sala_jantar_posicao2',1515,543);
  assert.ok(Math.hypot(kitchen[0]-hall[0],kitchen[1]-hall[1])<.045);
  for(const name of names){
    const [u,v]=uv(name,0,782),[s,t]=uv(name,1774,782);
    assert.ok(Math.hypot(u-s,v-t)<1e-8);
  }
});

test('Lens correction keeps the centre and the points aligned as the user looks down',()=>{
  for(const pitch of [0,-.37,-.75,-1.28]){
    const view={yaw:.5,pitch,fov:118};
    const lens=panoramaLens(view,1280,720);
    assert.equal(lens.pitch,pitch);
    assert.equal(lens.shift,0);
    const camera=diningCamera(view),p=project(camera,1280,720,.5,pitch);
    assert.ok(Math.hypot(p.x-640,p.y-360)<1e-6);
    if(pitch===-.37)assert.ok(Math.abs(panoramaLens(camera,1280,720).pitch)<.10);
    if(pitch===-1.28)assert.equal(panoramaLens(camera,1280,720).pitch,pitch);
  }
});
