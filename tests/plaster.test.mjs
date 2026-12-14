import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {plasterScene,shadePlaster} from '../lib/plaster.js';
import {bathroomLayers,bathroomPoint} from '../lib/suiteBathroom.js';
import {plasterMask} from './plaster-mask.mjs';

const read=file=>JSON.parse(readFileSync('data/'+file+'.json'));
test('paint cannot be selected in any room, including previously configurable ceilings',()=>{
  const rooms=read('rooms').rooms, scope=read('scope'), products=read('room-products');
  const paints=new Set(read('products').filter(p=>p.part==='wall-paint').map(p=>p.id));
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

test('matte plaster leaves the highlights luminous and shadows legible, with no colour bleed',()=>{
  const rgb=Uint8ClampedArray.from([157,127,99,255,194,163,136,255,255,255,255,255,224,175,89,255,26,23,20,255]);
  shadePlaster(rgb,Uint8ClampedArray.from([255,0,0,0,255,0,0,0,255,0,0,0,0,0,0,0,255,0,0,0]));
  assert.ok(rgb[0]-rgb[2]<=14 && rgb[4]-rgb[6]<=14);
  assert.ok(rgb[5]>199 && rgb[5]>rgb[1]+24);
  assert.deepEqual([...rgb.slice(8)],[255,255,255,255,224,175,89,255,26,23,20,255]);
});

test('each 360° panorama has the same white surfaces in both resolutions, clear of furniture, tiles and sky',async()=>{
  for(const [scene,base,white,protectedPoints] of [
    ['sala_jantar','sala_jantar',[[390,34],[140,247]],[[479,300],[853,247]]],
    ['sala_jantar_posicao2','sala_jantar_posicao2',[[440,70],[150,299]],[[752,298],[556,293]]],
    ['suite','suite',[[520,40],[570,253],[106,212]],[[406,279],[720,265],[561,304]]],
    ['cozinha','cozinha-natural-v5-modulos',[[195,70],[1090,250],[910,74]],[[832,226],[545,235],[95,308]]],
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
