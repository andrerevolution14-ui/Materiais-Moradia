import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {project} from '../lib/panoramaLens.js';
import {atelierUrl} from '../lib/atelier.js';
import {kitchenDoorRect as rect, kitchenDoorLayer, doorColors, kitchenDoorSample, fitKitchenDoor} from '../lib/kitchenDoor.js';

const json=name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const image=path=>sharp(new URL('../public'+path,import.meta.url).pathname);
const scope=json('scope');
const ids=scope.roomOptions.sala['interior-door'];
const added=ids.filter(id=>!scope.options['interior-door'].includes(id));

test('six additional colours are scoped to the living room door seen from the kitchen',async()=>{
  const products=json('products'), rooms=json('room-products');
  const door=json('ia-variants').cozinha['interior-door~0'];
  assert.equal(door.owner,'sala');
  assert.deepEqual(ids,Object.keys(doorColors));
  assert.deepEqual(ids.slice(0,3),Object.keys(door.images));
  assert.deepEqual(added.map(id=>products.find(p=>p.id===id).color),
    ['Areia','Cinza claro','Cinza médio','Carvalho natural','Nogueira','Antracite']);
  assert.equal(kitchenDoorLayer('unknown'),null);
  assert.equal(kitchenDoorLayer(null),null);
  for(const id of ids){
    const p=products.find(product=>product.id===id);
    assert.ok(rooms.sala.includes(id));
    assert.equal(p.part,'interior-door');
    if(added.includes(id)){
      assert.equal(p.price,null);
      assert.equal(p.ref,null);
      assert.equal(p.thumb.replace('assets/','/catalog/'),kitchenDoorSample(id));
      for(const [room,list] of Object.entries(rooms)) if(room!=='sala') assert.ok(!list.includes(id));
    }
    const meta=await image(kitchenDoorSample(id)).metadata();
    assert.ok(meta.width>=180 && meta.height>=100);
  }
});

test('all finishes share three visible hinges, a metal lever and the same door outline',async()=>{
  const shades=[];
  let hardware,alpha;
  for (const id of ids) {
    const {data,info}=await image(atelierUrl(kitchenDoorLayer(id))).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height,info.channels],[rect.width,rect.height,4]);
    const pixel=(x,y)=>data.subarray((y*rect.width+x)*4,(y*rect.width+x)*4+4);
    const fixed=[[271,351],[247,355],[269,358]].map(([x,y])=>pixel(x,y));
    // The projected cylinders show a highlight, a dark side and a central joint.
    for (const y of [124,324,517]) {
      for (const dy of [-5,5]) {
        const lit=pixel(53,y+dy), dark=pixel(54,y+dy);
        assert.ok(lit[1]>dark[1]+40 && dark[1]<60,id+' hinge at '+y);
        assert.ok(pixel(53,y)[1]<lit[1]-25,id+' joint at '+y);
        fixed.push(lit,dark);
      }
      for(const dy of [-16,16]) {
        const [r,,b,a]=pixel(52,y+dy);
        assert.ok(a===255 && r>b+25,id+' jamb at '+y);
      }
    }
    hardware??=fixed;
    assert.deepEqual(fixed,hardware,id);
    assert.ok(pixel(247,355)[1]<48 && pixel(271,351)[1]<70,id);
    assert.ok(pixel(248,363)[1]<pixel(248,344)[1],id+' lever shadow');
    const mask=data.filter((_,i)=>i%4===3);
    alpha??=mask;
    assert.ok(mask.equals(alpha),id);
    for(const [x,y] of [[120,40],[100,602],[301,330],[46,240],[46,500]])assert.equal(pixel(x,y)[3],0);
    for(const [x,y] of [[60,68],[77,566],[280,52],[280,596],[159,324],[290,330]])assert.equal(pixel(x,y)[3],255);
    assert.ok(pixel(70,402)[1]>pixel(200,402)[1]+16,id);
    const sample=pixel(175,250).subarray(0,3);
    for(const other of shades)assert.ok(Math.hypot(...Array.from(sample,(c,i)=>c-other[i]))>15,id);
    shades.push(sample);
  }
});

test('the kitchen comparison fits the whole door on phone, tablet and desktop',()=>{
  for (const [w,h] of [[390,345],[432,1170],[745,895],[1000,900],[1570,720]]) {
    const view=fitKitchenDoor(w,h);
    for(const [x,y] of [[1444,1263],[1676,1244],[1444,1775],[1676,1807]]){
      const p=project(view,w,h,(x-2880)*Math.PI/2880,(1440-y)*Math.PI/2880);
      assert.ok(p.x>w*.12 && p.x<w*.88 && p.y>h*.12 && p.y<h*.88);
    }
  }
});
