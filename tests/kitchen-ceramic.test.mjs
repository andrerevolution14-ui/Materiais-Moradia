import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const json = async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const kitchenOptions = (await json('scope')).roomOptions.cozinha;
const ceramics = kitchenOptions['wall-tile'];
const slabs = ['ceramica-branco-ouro','ceramica-negro-ouro'];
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
  assert.deepEqual(ceramics.slice(0,3),['urban-bege-30','certeca-onix-verde','certeca-compacto-parede']);
  assert.equal(new Set(ceramics).size,9);
  const kitchen=(await json('room-products')).cozinha;
  for (const id of ceramics) assert.ok(kitchen.includes(id));
  for (const id of ['urban-branco-30','certeca-bali-grafite','ceramica-rosa','ceramica-terracota']) {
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

test('one continuous course with one fine vertical joint between the large tiles on tiled kitchen walls',async()=>{
  for (const id of ceramics.filter(id=>!slabs.includes(id))) {
    const data = await sharp(hd(id)).extract(area).extractChannel(1).raw().toBuffer();
    const at = (x,y)=>data[index(x,y)];
    // Scan the clear span above the accessories for uninterrupted vertical relief.
    const joints=[];
    for (let x=160;x<945;x++) {
      let depth=0;
      for(let y=102;y<140;y++) depth+=(at(x-2,y)+at(x+2,y))/2-at(x,y);
      if (depth/38>8) joints.push(x);
    }
    assert.deepEqual(joints,[498],id);
    // Horizontal ledges across the clear middle bay used to split the whites
    // into two and three rows. Exclude the wash of light below the cabinets.
    for(let y=123;y<269;y++){
      let depth=0;
      for(let x=510;x<662;x++) depth+=(at(x,y-2)+at(x,y+2))/2-at(x,y);
      assert.ok(Math.abs(depth/152)<4,id+' row '+y);
    }
    // A second tap or piece of a bottle must not be baked into the wall.
    const minLevel={'certeca-onix-verde':76,'ceramica-petroleo':62,'ceramica-carvao':32}[id]??110;
    for(let x=669;x<=830;x++)for(let y=144;y<=275;y++)
      assert.ok(at(x,y)>minLevel,id+' at '+x+','+y);
  }
});

test('white and black marble replace rose and terracotta with continuous gold-veined slabs',async()=>{
  const products=await json('products');
  for(const id of slabs){
    assert.ok(ceramics.includes(id));
    const product=products.find(item=>item.id===id);
    assert.equal(product.thumb,url(id).replace('/pano/ia/cozinha/','assets/previews/'));
    const pixels=await sharp(hd(id)).extract(area).removeAlpha().raw().toBuffer();
    const green=(x,y)=>pixels[3*index(x,y)+1];
    for(const x of [303,498,727]){
      let seam=0;
      for(let y=102;y<140;y++) seam+=(green(x-2,y)+green(x+2,y))/2-green(x,y);
      assert.ok(Math.abs(seam/38)<3,id+' joint at '+x);
    }
    let gold=0,light=0,count=0;
    for(let y=112;y<255;y++)for(let x=437;x<753;x++){
      const i=3*index(x,y);
      if(pixels[i]-pixels[i+2]>55)gold++;
      light+=pixels[i+1];
      count++;
    }
    assert.ok(gold>120 && gold<count*.06,id+' fine gold veins');
    assert.ok(id==='ceramica-branco-ouro' ? light/count>190 : light/count<55,id+' ground tone');
  }
});

test('all kitchen ceramics follow the original LED, left return and diagonal worktop edges',async()=>{
  const alpha=await mask('wall-tile');
  const original=await sharp(asset('/pano/hd/cozinha-natural-v5-modulos.webp'))
    .extract(area).removeAlpha().raw().toBuffer();
  for (const [x,y] of [[74,262],[100,257],[193,253],[240,257],[952,295],[976,311],[989,329]]){
    assert.equal(alpha[index(x,y-2)],255,'wall at '+x);
    assert.equal(alpha[index(x,y+2)],0,'counter at '+x);
  }
  for(const id of Object.keys(wall.images)){
    const data=await sharp(hd(id)).extract(area).removeAlpha().raw().toBuffer();
    for (const [x,y] of [[80,80],[132,80],[200,79],[400,74],[560,71],[770,68],[941,68]]) {
      const i=3*index(x,y);
      assert.deepEqual(data.subarray(i,i+3),original.subarray(i,i+3),id+' LED at '+x);
    }
    // Sample the rim, illuminated return and inside corner above the leaves.
    const level=x=>Array.from({length:15},(_,j)=>data[3*index(x,107+j)+1])
      .reduce((a,b)=>a+b)/15;
    assert.ok(level(70)>level(63)+30 && level(111)>level(80)+12,id+' left return');
    assert.ok(level(135)>level(137)+10,id+' corner');
  }
});

test('all nine counter finishes extend behind the new wall, including the area below the plant',async()=>{
  const {wallImages,wallMask}=layers.worktop;
  assert.deepEqual(Object.keys(wallImages),kitchenOptions.worktop.slice(0,3));
  const top=await sharp(asset('/pano/masks/cozinha/'+wallMask+'.png')).extract(area).extractChannel(0).raw().toBuffer();
  const tile=await mask('wall-tile');
  for(let x=59;x<994;x++){
    let y=220;
    while(y<area.height && tile[index(x,y)]===255)y++;
    // Both edges are antialiased. Test their combined opacity.
    const i=index(x,y);
    assert.ok((255-top[i])*(255-tile[i])<255*4,'uncovered worktop at '+[x,y]);
    assert.ok(top[i+area.width]>250,'counter at '+[x,y+1]);
  }
  for(const [id,path] of Object.entries(wallImages)){
    assert.equal((await sharp(asset(path)).metadata()).width,1774);
    const file=asset(path.replace('/pano/','/pano/hd/'));
    assert.equal((await sharp(file).metadata()).width,5760);
    const surface=await sharp(file).extract(area).extractChannel(1).raw().toBuffer();
    for (const [x,y] of [[108,260],[170,254],[201,257],[230,260],[299,263]]){
      assert.ok(surface[index(x,y)]>58,id+' dark gap at '+[x,y]);
    }
  }
});

test('nine kitchen worktops have matching samples, preview and full-size layers',async()=>{
  const {worktop}=kitchenOptions,allowed=(await json('room-products')).cozinha;
  assert.equal(new Set(worktop).size,9);
  const products=await json('products');
  for(const [part,ids] of Object.entries(kitchenOptions))for(const id of ids){
    const p=products.find(product=>product.id===id);
    assert.ok(allowed.includes(id) && p?.part===part,id);
    if(!p.ref){
      assert.equal(p.price,null);
      assert.equal(p.brand,'Simulação de cor');
      assert.match(p.detail,/disponibilidade/);
    }
  }
  for(const id of worktop){
    const file=layers.worktop.images[id];
    for(const [path,w] of [[file,1774],[file.replace('/pano/','/pano/hd/'),5760]]){
      const m=await sharp(asset(path)).metadata();
      assert.deepEqual([m.width,m.height],[w,w/2],id);
    }
    const preview=await sharp(asset('/catalog/previews/worktop--'+id+'.webp')).metadata();
    assert.ok(preview.width>=320,id);
  }
  const shades=await Promise.all(['bancada-preto-mate','kitchen-silestone-marquina'].map(async id=>{
    const layer=asset(layers.worktop.images[id].replace('/pano/','/pano/hd/'));
    const tile=await sharp(layer).extract({left:2685,top:1591,width:185,height:14}).extractChannel(1).raw().toBuffer();
    return {mean:tile.reduce((a,b)=>a+b)/tile.length, peak:Math.max(...tile)};
  }));
  assert.ok(shades.every(s=>s.mean<64));
  assert.ok(shades[1].peak>shades[0].peak+40,'Marquina includes bright veins or reflections');
});

test('the new worktops protect the basin, cabinets and accessories with and without wall tiles',async()=>{
  const {masks,wallMask}=layers.worktop;
  assert.deepEqual(Object.keys(masks),kitchenOptions.worktop.slice(3));
  for(const name of new Set([...Object.values(masks),wallMask])){
    const alpha=await sharp(asset('/pano/masks/cozinha/'+name+'.png')).extract(area).extractChannel(0).raw().toBuffer();
    for(const [x,y] of [[599,305],[191,190],[866,366],[982,181],[319,329],[287,243]]){
      assert.equal(alpha[index(x,y)],0,name+' '+x+','+y);
    }
    for(const [x,y] of [[210,278],[370,320],[734,335],[866,348],[893,349]])assert.equal(alpha[index(x,y)],255,name+' '+x+','+y);
    assert.equal(alpha[index(868,300)],name===wallMask?255:0);
  }
  for(const part of ['wall-tile','sink','sink--janus','kitchen-tap']){
    assert.ok(Object.keys(layers).indexOf(part)>Object.keys(layers).indexOf('worktop'));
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
