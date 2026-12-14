import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {plasterMask} from './plaster-mask.mjs';
import {atticAim,atticLayers,atticProducts,atticPoint,atticRect,atticUrl} from '../lib/attic.js';

const json = file => JSON.parse(readFileSync(new URL('../data/'+file+'.json',import.meta.url)));
const photo = url => sharp(new URL('../public'+url,import.meta.url).pathname);
const views = ['sotao_bilhar','sotao_chegada'];
async function opacity(scene,part,product=atticProducts[part][0]) {
  const {left,top,width,height}=atticRect(scene,part);
  const image=photo(atticUrl({scene,part,product}));
  const {data,info}=await image.extractChannel(3).raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height],[width,height]);
  return (x,y)=>{
    const i=Math.floor(x*5760/1640)-left,j=Math.floor(y*5760/1640)-top;
    return i<0||i>=width||j<0||j>=height?0:data[j*width+i];
  };
}
test('Both attic views cover the room catalogue and aim at visible pixels of each product',async()=>{
  const scope=json('scope'),allowed=json('room-products').sotao;
  const room=json('rooms').rooms.find(room=>room.id==='sotao');
  assert.deepEqual([...room.parts].sort(),Object.keys(atticProducts).sort());
  for(const [part,products] of Object.entries(atticProducts)){
    assert.deepEqual(products,scope.roomOptions.sotao[part]??scope.options[part]);
    for(const id of products) {
      assert.ok(allowed.includes(id));
      for(const scene of views){
        const {yaw,pitch}=atticPoint(scene,part);
        const alpha=await opacity(scene,part,id);
        assert.ok(alpha(820+yaw*820/Math.PI,410-pitch*820/Math.PI)>40,[scene,part,id].join(' '));
        for(const [w,h,panel] of [[390,334,0],[1024,768,374],[1440,900,450]]){
          const fit=atticAim(scene,part).fit(w,h,panel);
          assert.ok(fit.fov>=80 && fit.fov<=118 && Math.abs(fit.pitch)<1.3);
          assert.ok(Number.isFinite(fit.yaw));
        }
      }
    }
  }
});
test('Attic previews are independent, with the selected handle on top of both leaves',()=>{
  for(const scene of views){
    const select=choices=>atticLayers(scene,key=>choices[key]).map(layer=>layer.product);
    assert.deepEqual(select({}),[]);
    assert.deepEqual(select({'wall-paint':'paint-sloop'}),[]);
    assert.deepEqual(select({'interior-door':'invalid'}),[]);
    assert.deepEqual(select({'door-handle':'puxador-sara-inox'}),['puxador-sara-inox']);
    assert.deepEqual(select({'interior-door':'porta-viena-cinza'}),['porta-viena-cinza','puxador-sara-preto']);
    assert.deepEqual(select({'door-handle':'v5-handle-arosa-gold','interior-door':'porta-viena-cinza'}),['porta-viena-cinza','v5-handle-arosa-gold']);
  }
});
test('The rug, table feet, artwork, sofa and rails stay in front of attic finishes',async()=>{
  const floor=await opacity(views[0],'floor-dry');
  for(const [x,y] of [[597,630],[1092,618],[813,712],[823,550],[285,554]])assert.equal(floor(x,y),0);
  for(const [x,y] of [[80,675],[1290,631],[12,819],[1639,819]])assert.ok(floor(x,y)>240);
  const walls=await plasterMask(views[0],1640);
  for(const [x,y] of [[48,320],[211,315],[280,385],[625,430],[1034,410],[825,545]])assert.equal(walls(x,y),0);
  const trim=await opacity(views[1],'skirting');
  assert.ok(trim(747,433)>240,'the black baseboard behind the railing is fully replaced');
  const stairs=await opacity(views[1],'floor-dry'),paint=await plasterMask(views[1],1640);
  for(const [x,y] of [[759,531],[911,714],[739,472]])assert.ok(stairs(x,y)>240);
  for(const [x,y] of [[828,573],[800,403],[388,437],[1090,440],[1130,523]])assert.equal(stairs(x,y),0);
  for(const [x,y] of [[1090,435],[771,390],[808,386],[838,434],[1115,514],[716,592],[540,418]])assert.equal(paint(x,y),0);
  for(const [x,y] of [[601,580],[960,580],[1001,650],[417,382]])assert.ok(paint(x,y)>200,[x,y].join(','));
});
test('The new table has a fast preview and a full HD panorama',async()=>{
  for(const [path,width] of [['',1774],['hd/',5760]]) {
    const m=await photo('/pano/'+path+'sotao_bilhar-v2.webp').metadata();
    assert.deepEqual([m.width,m.height],[width,width/2]);
  }
});
