import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {bathHandles, handlePreview, suiteDoor, suiteDoorLayers, doorPatch, doorRects, doorAim} from '../lib/suiteDoors.js';
import {profiles} from '../scripts/door-profiles.mjs';
import {wcParts} from '../lib/wcSocial.js';

const json=name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url)));
const scope=json('scope'), part='interior-door', handle='door-handle';
const ids=scope.roomOptions['wc-servico'][part];
const options={[part]:ids,[handle]:scope.options[handle]};
const img=(piece,id)=>sharp(new URL('../public'+doorPatch(piece,id),import.meta.url).pathname);

test('suite doors have the WC social options and keep separate selections',()=>{
  const rooms=json('room-products');
  for(const room of ['suite','wc-suite']) {
    assert.deepEqual(scope.roomOptions[room][part],ids);
    for (const id of ids) assert.ok(rooms[room].includes(id) && profiles[id]);
  }
  assert.equal(json('variants').suite.parts[part],undefined);
  for(const item of Object.values(json('ia-variants').banho_suite))
    if(item.part===part) for(const id of ids) assert.ok(!item.images[id],'duplicate door overlay');
  assert.deepEqual(options[handle],Object.keys(wcParts[handle].colors));
  const select=(room,key)=>key===handle?(room==='suite'?options[handle][2]:null):room==='suite'?ids[1]:ids[2];
  const preview=scene=>suiteDoorLayers(scene,select,options).map(l=>[l.piece,l.product]);
  assert.deepEqual(preview('suite'),[['entrada',ids[1]],['aro',ids[2]],['ombreira',ids[2]],['puxador',options[handle][2]]]);
  assert.deepEqual(preview('banho_suite'),[['banho',ids[2]]]);
  assert.deepEqual(preview('wc_social'),[]);
  assert.deepEqual(suiteDoorLayers('suite',()=>null,options),[]);
});

test('A porta da WC conserva o seu puxador dos dois lados, independentemente do corredor',()=>{
  assert.deepEqual(Object.keys(bathHandles),options[handle]);
  const room='wc-suite';
  const products=json('room-products')[room];
  for(const id of options[handle]){
    assert.ok(products.includes(id));
    for (const finish of [null,...ids]) {
      const render=(scene,lever)=>suiteDoorLayers(scene,(owner,key)=>{
        if(owner==='suite')return key===handle?options[handle][1]:null;
        return key===handle?lever:finish;
      },options).map(l=>[l.piece,l.product]);
      for (const [scene,side] of [['banho_suite','wc'],['suite','quarto']]){
        const open=render(scene,null);
        assert.deepEqual(render(scene,'inexistente'),open);
        const door=finish||'original';
        assert.deepEqual(render(scene,id),[...open,['folha-'+side,door],
          ...(side==='quarto'?[['canto-quarto',door]]:[]),['manete-'+side,id]]);
        assert.equal(open.some(([p])=>p==='puxador'),side==='quarto');
      }
    }
  }
});

test('Cada ponto da WC acerta na manete e as duas vistas conservam o zoom mínimo',async()=>{
  for(const scene of ['suite','banho_suite']){
    const door=suiteDoor(scene,'wc-suite',handle);
    const x=Math.round(2880+door.point.yaw*2880/Math.PI);
    const y=Math.round(1440-door.point.pitch*2880/Math.PI);
    const piece=door.pieces[0],{width,height,left,top}=doorRects[piece];
    for(const id of options[handle]){
      const {info,data}=await img(piece,id).extractChannel(3).raw().toBuffer({resolveWithObject:true});
      assert.deepEqual([info.width,info.height],[width,height]);
      assert.equal(data[x-left+(y-top)*width],255,id);
      assert.ok(!data.subarray(0,width).some(Boolean)&&!data.subarray(-width).some(Boolean));
      const thumb=await sharp('public'+handlePreview(id)).metadata();
      assert.deepEqual([thumb.width,thumb.height],[552,480]);
    }
    for(const [w,h,right] of [[1280,720,420],[820,1180,358],[390,345,0]]){
      const {yaw,pitch,fov}=doorAim(door).fit(w,h,right);
      assert.equal(fov,118);
      const a=door.point.yaw-yaw,tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
      const z=Math.cos(a)*Math.cos(pitch)+Math.tan(door.point.pitch)*Math.sin(pitch);
      const px=w*(1+Math.sin(a)/z/tx)/2;
      const py=h/2-w*(Math.tan(door.point.pitch)*Math.cos(pitch)-Math.cos(a)*Math.sin(pitch))/z/tx/2;
      assert.ok(px>=44&&px<w-right-44&&py>=68&&py<h-68,scene+' '+w);
    }
  }
});

test('A folha fecha o vão até ao aro e continua na junção dos 360 graus',async()=>{
  for(const id of ['original',...ids]){
    const alpha=piece=>img(piece,id).extractChannel(3).raw().toBuffer();
    const [wc,right,left]=await Promise.all(['folha-wc','folha-quarto','canto-quarto'].map(alpha));
    const at=(data,part,x,y)=>{
      const r=doorRects[part];
      return data[(y-r.top)*r.width+x-r.left];
    };
    for(const [x,y] of [[3920,1040],[3962,2120],[4045,2410]])assert.equal(at(wc,'folha-wc',x,y),255);
    for(const [x,y] of [[3908,1200],[4066,1715],[3930,2440]])assert.equal(at(wc,'folha-wc',x,y),0);
    for(let y=699;y<2500;y+=5){
      assert.equal(at(left,'canto-quarto',5759,y),255);
      assert.equal(at(right,'folha-quarto',0,y),255);
    }
    for(const [x,y] of [[0,698],[390,741],[690,846],[767,884]])assert.ok(at(right,'folha-quarto',x,y)>240,id+' fresta em '+x);
  }
});

test('the hardware, passage, floor and wardrobe remain separate from the selected finishes',async()=>{
  for(const [piece,inside,outside] of [
    ['entrada',[[197,555],[60,525],[465,410],[337,579],[392,221]],
      [[285,826],[248,823],[330,825],[402,382],[365,837],[270,1369],[522,955],[75,304]]],
    ['aro',[[20,182],[830,1348],[944,880]],[[632,604],[415,1324],[991,1009],[819,1876]]],
    ['ombreira',[[199,126],[106,1372]],[[25,1119],[121,2088]]],
    ['banho',[[111,1064],[237,1988],[196,369]],[[30,781],[98,1961],[284,921]]],
    ['puxador',[[88,39],[46,35]],[[10,40],[100,58],[71,16]]],
  ]) {
    const {width,height}=doorRects[piece];
    let silhouette;
    for(const id of piece==='puxador'?options[handle]:ids) {
      const {data,info}=await img(piece,id).ensureAlpha().raw().toBuffer({resolveWithObject:true});
      assert.deepEqual([info.width,info.height],[width,height]);
      const alpha=Buffer.alloc(width*height);
      for(let p=0;p<alpha.length;p++)alpha[p]=data[4*p+3];
      if(silhouette)assert.ok(silhouette.equals(alpha),piece+' shifted when changing '+id);
      silhouette=alpha;
      const at=([x,y])=>data[(x+y*width)*4+3];
      for(const pt of inside)assert.equal(at(pt),255,piece+' inside '+pt);
      for(const pt of outside)assert.equal(at(pt),0,piece+' outside '+pt);
    }
  }
});

test('the two patches of the bathroom header meet at the panorama seam',async()=>{
  const a=doorRects.aro,b=doorRects.ombreira;
  for(const id of ids){
    const [right,left]=await Promise.all(['aro','ombreira'].map(piece=>img(piece,id).raw().toBuffer()));
    let drift=0;
    for(let y=92;y<278;y++){
      const i=4*(a.width*y),j=4*((y+a.top-b.top+1)*b.width-1);
      assert.equal(right[i+3],left[j+3]);
      for(let k=0;k<3;k++)drift+=Math.abs(right[i+k]-left[j+k]);
    }
    assert.ok(drift/(186*3)<6,id+' visible seam');
  }
});

test('the lever gets its own close view and the bathroom frame reopens wide',()=>{
  const lever=suiteDoor('suite','suite',handle);
  const frame=suiteDoor('suite','wc-suite',part);
  for(const [w,h,right] of [[1280,720,420],[820,1180,358],[390,345,0]]) {
    const {yaw,pitch,fov}=doorAim(lever).fit(w,h,right);
    assert.ok(fov < doorAim(frame).fit(w,h,right).fov);
    const tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
    const a=lever.point.yaw-yaw;
    const z=Math.cos(a)*Math.cos(pitch)+Math.tan(lever.point.pitch)*Math.sin(pitch);
    const x=w*(1+Math.sin(a)/z/tx)/2;
    assert.ok(Math.abs(x-(w-right)/2)<3);
  }
});

test('the entrance leaf fits the available screen next to the material drawer',()=>{
  const {fit}=doorAim(suiteDoor('suite','suite',part));
  for(const [w,h,right] of [[1280,720,420],[1920,1080,420],[820,1180,358],[390,345,0]]) {
    const {yaw,pitch,fov}=fit(w,h,right);
    const tx=Math.tan(fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
    for(const [x,y] of [[1539,1014],[1782,871],[1780,2189],[1539,2000]]) {
      const a=(x-2880)*Math.PI/2880-yaw, b=(1440-y)*Math.PI/2880;
      const z=Math.cos(a)*Math.cos(pitch)+Math.tan(b)*Math.sin(pitch);
      const px=w*(1+Math.sin(a)/z/tx)/2;
      const py=h/2-w*(Math.tan(b)*Math.cos(pitch)-Math.cos(a)*Math.sin(pitch))/z/tx/2;
      assert.ok(px>=0 && px<=w-right && py>=0 && py<=h, [w,h,x,y,px,py].join(','));
    }
  }
});
