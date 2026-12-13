import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const json = async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const ceramics = (await json('scope')).roomOptions.cozinha['wall-tile'];
const layers = (await json('ia-variants')).cozinha;
const wall = layers['wall-tile'];
const asset = path=>new URL('../public'+path,import.meta.url).pathname;
const area = {left:2500,top:1320,width:1050,height:370};
const index = (x,y)=>y*area.width+x;
const mask = key=>sharp(asset('/pano/masks/cozinha/'+layers[key].mask+'.png'))
  .extract(area).extractChannel(0).raw().toBuffer();
const url = id=>wall.images[id];
const hd = id=>asset(url(id).replace('/pano/','/pano/hd/'));

test('each kitchen finish has a matching sample, preview and full-size panorama',async()=>{
  assert.deepEqual(ceramics,['urban-bege-30','certeca-onix-verde','certeca-compacto-parede']);
  const kitchen=(await json('room-products')).cozinha;
  for (const id of ceramics) assert.ok(kitchen.includes(id));
  for (const id of ['urban-branco-30','certeca-bali-grafite']) {
    assert.ok(wall.images[id] && !ceramics.includes(id), 'previous selections retained outside picker');
    assert.equal((await sharp(hd(id)).metadata()).width,5760);
  }
  assert.equal(wall.masks,undefined);
  for (const id of ceramics) {
    for (const [file,width] of [[asset(url(id)),1774],[hd(id),5760]]) {
      const m = await sharp(file).metadata();
      assert.deepEqual([m.width,m.height],[width,width/2]);
    }
    const preview = asset(url(id).replace('/pano/ia/cozinha/','/catalog/previews/'));
    assert.ok((await sharp(preview).metadata()).width>=320);
  }
});

test('one continuous course with exactly three fine vertical joints on every kitchen wall',async()=>{
  for (const id of ceramics) {
    const data = await sharp(hd(id)).extract(area).extractChannel(1).raw().toBuffer();
    const at = (x,y)=>data[index(x,y)];
    // Scan the clear span above the accessories for uninterrupted vertical relief.
    const joints=[];
    for (let x=160;x<945;x++) {
      let depth=0;
      for(let y=102;y<140;y++) depth+=(at(x-2,y)+at(x+2,y))/2-at(x,y);
      if (depth/38>8) joints.push(x);
    }
    assert.deepEqual(joints,[303,498,727],id);
    // Horizontal ledges across the clear middle bay used to split the whites
    // into two and three rows. Exclude the wash of light below the cabinets.
    for(let y=123;y<269;y++){
      let depth=0;
      for(let x=510;x<662;x++) depth+=(at(x,y-2)+at(x,y+2))/2-at(x,y);
      assert.ok(Math.abs(depth/152)<4,id+' row '+y);
    }
    // A second tap or piece of a bottle must not be baked into the wall.
    for(let x=669;x<=830;x++)for(let y=144;y<=275;y++)
      assert.ok(at(x,y)>(id==='certeca-onix-verde'?76:110),id+' at '+x+','+y);
  }
});

test('the LED, board, plant and bottles stay fixed and the worktop and cabinets stay independent',async()=>{
  const alpha=await mask('wall-tile'), tap=await mask('kitchen-tap--orig');
  for(const [x,y] of [[56,160],[997,152],[660,46],[620,302],[319,279],[815,320]]) assert.equal(alpha[index(x,y)],0);
  for(const [x,y] of [[75,151],[977,200],[850,260],[139,235],[498,250],[800,180]]) assert.equal(alpha[index(x,y)],255);
  assert.equal(tap[index(792,186)],0);
  assert.equal(tap[index(786,228)],255);
  let fixed;
  const colors=[];
  for(const id of ceramics){
    const data = await sharp(hd(id)).extract(area).removeAlpha().raw().toBuffer();
    const rgb = (x,y)=>Array.from(data.subarray(index(x,y)*3,index(x,y)*3+3));
    const details=[[400,76],[141,205],[151,241],[274,198],[374,232],[858,258],[904,252]].map(([x,y])=>rgb(x,y));
    fixed??=details;
    assert.deepEqual(details,fixed,id);
    colors.push(rgb(625,184)[1]);
  }
  assert.ok(colors[1]<colors[0]-24 && colors[2]>colors[0]+22,colors.join(", "));
  for(const part of ['sink','sink--janus','kitchen-tap','kitchen-tap--cromado','kitchen-tap--orig']){
    assert.ok(Object.keys(layers).indexOf(part)>Object.keys(layers).indexOf('wall-tile'));
  }
});
