import {roomCatalog} from '../lib/catalog.server.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {isInsetBasin,basinModels,bathroomPatch,bathroomRect} from '../lib/suiteBathroom.js';
import {wcBasinPatch,wcBasinPatches,wcBasinRect,wcLayers,wcParts} from '../lib/wcSocial.js';

const read=name=>JSON.parse(readFileSync('data/'+name+'.json'));
const {options}=read('scope');
const recessed=options.basin.filter(isInsetBasin);
const walls=read('ia-variants').wc_social['wall-tile'].images;
async function opacity(file,{left,top,width,height}){
  const {data,info}=await sharp('public'+file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height],[width,height],file);
  return (x,y)=>data[(y-top)*width+x-left];
}

test('As três casas de banho oferecem as mesmas cinco cubas de pousar e três de embutir',()=>{
  assert.deepEqual(recessed.map(id=>basinModels[id].name),['Charm','Easy','Mia']);
  assert.equal(Object.keys(basinModels).length,8);
  for(const id of ['wc-suite','wc-comum','wc-servico']){
    const ids=roomCatalog(id).find(g=>g.part==='basin').products;
    assert.deepEqual(ids.slice(5),recessed);
    assert.deepEqual([...ids].sort(),Object.keys(basinModels).sort());
  }
  const available=read('room-products'), products=read('products');
  for(const id of options.basin){
    for(const room of ['wc-servico','wc-suite'])assert.ok(available[room].includes(id),room+' '+id);
    const p=products.find(product=>product.id===id);
    assert.equal(p.part,'basin');
    if(isInsetBasin(id))assert.match(p.format,/×.*cm/);
  }
});

test('Suíte · a base de cada torneira permanece assente no tampo e fora da cuba',async()=>{
  const part='basin-deck-tap';
  for(const tap of options['basin-tap']){
    const alpha=await opacity(bathroomPatch(part,tap),bathroomRect(part));
    for(let y=1760;y<=1780;y++)assert.equal(alpha(3450,y),255,tap);
    assert.equal(alpha(3450,1800),0,tap);
    assert.equal(alpha(3340,1760),0,tap);
  }
});

test('WC social · o tampo não invade o móvel e a parede acompanha o revestimento ao trocar de cuba',async()=>{
  for(const [wall,variant] of Object.entries({original:null,...walls})){
    const back=wcBasinPatch(wall);
    const alpha=await opacity(back,wcBasinRect);
    for(const [x,y] of [[3260,1855],[3400,1850],[3450,1900],[3570,1900]])assert.equal(alpha(x,y),255,wall);
    assert.equal(alpha(3400,1818),0,'torneira');
    assert.equal(alpha(3450,2000),0,'tampo');
    for(const basin of [null,...Object.keys(basinModels)]){
      for(const vanity of options['bath-furniture']){
        const layers=wcLayers(part=>({basin,'bath-furniture':vanity,'basin-tap':'torneira-hao'})[part]);
        assert.deepEqual(wcBasinPatches([{variant},...layers]),basin?[back,wcBasinPatch(basin)]:[]);
      }
    }
  }
  for(const basin of recessed){
    const alpha=await opacity(wcBasinPatch(basin),wcBasinRect);
    assert.equal(alpha(...wcParts.basin.point),255);
    for(const [x,y] of [[3100,2025],[3450,2000],[3600,2020]])assert.equal(alpha(x,y),255,basin);
    for(const [x,y] of [[3380,1850],[3600,2249],[3100,2100]])assert.equal(alpha(x,y),0,basin);
  }
});
