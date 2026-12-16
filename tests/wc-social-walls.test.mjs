import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';

const read = async name=>JSON.parse(await readFile(new URL('../data/'+name+'.json',import.meta.url)));
const scope=await read('scope'), rooms=await read('room-products'), products=await read('products');
const wall=(await read('ia-variants')).wc_social['wall-tile'];
const asset=path=>new URL('../public/'+path,import.meta.url).pathname;

test('all WC social wall choices are selectable and have catalogue data and preview assets',async()=>{
  const ids=scope.roomOptions['wc-servico']['wall-tile'];
  assert.deepEqual(ids, ['urban-bege-30', 'certeca-compacto-parede', 'certeca-bali-grafite', 'certeca-onix-verde', 'certeca-bali-azul']);
  assert.deepEqual(scope.options['wall-tile'], ['urban-bege-30', 'urban-branco-30', 'certeca-compacto-parede']);
  for(const id of ids){
    assert.ok(wall.images[id], id);
    const p=products.find(product=>product.id===id);
    assert.ok(p?.ref && p.format && p.part==='wall-tile' && rooms['wc-servico'].includes(id), id);
    const thumb=p.media?.preview ? p.media.preview.base+'-640.webp' : p.thumb;
    for(const path of [p.image.replace('assets/','catalog/'),thumb.replace('assets/','catalog/'),'catalog/previews/wc-social-'+id+'.webp']){
      assert.ok((await sharp(asset(path)).metadata()).width>=320,path);
    }
    const md=await sharp(asset(wall.images[id].slice(1))).metadata();
    assert.deepEqual([md.width,md.height],[1774,887]);
  }
});

test('older open tabs can still load the original Vintage sample and both panorama resolutions',async()=>{
  const id='certeca-vintage-15vt33';
  for(const [path,width] of [
    ['catalog/previews/wc-social-'+id+'.webp',320],
    ['pano/ia/wc_social/wall-tile--'+id+'.webp',1774],
    ['pano/hd/ia/wc_social/wall-tile--'+id+'.webp',5760],
  ]){
    const md=await sharp(asset(path)).metadata();
    assert.deepEqual([md.format,md.width],['webp',width]);
  }
});

test('the 360° wall coverage protects the room, the mirror light and the floor',async()=>{
  const mask=async part=>sharp(asset('pano/masks/wc_social/ia--'+part+'.png')).extractChannel(0).raw().toBuffer();
  const alpha=await mask('wall-tile'), floor=await mask('floor-wet');
  assert.equal(alpha.length,5760*2880);
  for(const [x,y] of [[1210,132],[1790,2710],[0,2733],[5759,2733],[2290,2643],
    [2600,1430],[3450,1340],[3695,1410],[3750,1734],[3800,2270],[2900,1750],
    [3100,1430],[3120,1294],[2650,1970]]) assert.equal(alpha[y*5760+x],255,[x,y].join(','));
  for(const [x,y] of [[3350,2000],[3800,820],[4000,1600],[2750,2200],[2670,1650],
    [3300,1580],[3600,1649],[2450,2157],[2618,2188],[3261,1941],[3490,1740],
    [3670,1750],[3100,2140],[2985,2480],[3080,980]]) assert.equal(alpha[y*5760+x],0,[x,y].join(','));
  for(let i=0;i<alpha.length;i++){
    if(floor[i]+alpha[i]>255)assert.fail('floor overlap at '+i);
  }
});

// Check the real WebPs across the wall behind the WC. Measure darkness of
// the joint relative to both sides to remain independent of colour and grain.
test('all rendered wall finishes have 120 cm squares at matching world coordinates',async()=>{
  for(const [id,path] of Object.entries(wall.images)){
    const {info,data}=await sharp(asset(path.replace('/pano/','pano/hd/'))).greyscale().raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width,info.height],[5760,2880]);
    const sample=(along,height,side=false)=>{
      const v=side?-.07799375:along-.07799375, u=side?along-.73481947:-1.482;
      const x=Math.floor(2880+Math.atan2(5*u+12*v,-12*u+5*v)*2880/Math.PI);
      const y=Math.floor(1440+Math.atan2(1.5-height,Math.hypot(u,v))*2880/Math.PI);
      return data[x+y*5760];
    };
    const contrast=(vertical,pos,side=false)=>{
      let sum=0;
      for(let i=0;i<130;i++){
        const at=d=>vertical ? sample(pos+d,1.28+.47*i/130,side):sample(.55+.35*i/130,pos+d);
        sum+=(at(-.009)+at(.009)+at(.014)+at(-.014))/4-(at(-.0005)+at(0)+at(.0005))/3;
      }
      return sum/130;
    };
    const min=6;
    const sign=id==='parede-marquina'?-1:1;
    assert.ok(sign*contrast(false,1.2)>min,id+' 120 cm horizontal');
    assert.ok(sign*contrast(true,0,true)>2,id+' 120 cm vertical '+contrast(true,0,true));
    assert.ok(Math.abs(contrast(false,.6))<6,id+' obsolete 60 cm joint');
    assert.ok(Math.abs(contrast(false,.9))<6,id+' extra 30 cm joint');
  }
});
