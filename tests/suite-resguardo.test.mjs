import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {wetTiles} from '../lib/materials.js';
import sharp from 'sharp';
import {bathroomLayers,bathroomPatch,bathroomRect,screenModels,screenPreview} from '../lib/suiteBathroom.js';

const scope=JSON.parse(readFileSync('data/scope.json'));
const suite=JSON.parse(readFileSync('data/ia-variants.json')).banho_suite;
const options={...scope.options,'wall-tile':Object.keys(suite['wall-tile'].images)};
const layers=choices=>bathroomLayers(part=>choices[part],options);
const ids=options['shower-screen'];

async function coverage(part,id,behind=false){
  const rect=bathroomRect(part);
  const {data,info}=await sharp('public'+bathroomPatch(part,id,behind)).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height],[rect.width,rect.height]);
  return (x,y)=>data[(y-rect.top)*rect.width+x-rect.left];
}

test('Suíte · só uma escolha de resguardo substitui a grelha da fotografia',()=>{
  const other={'shower-tray':'wc-82002243','shower-tap':'duche-essential',toilet:'wc-91427289'};
  assert.deepEqual(layers({}),[]);
  assert.deepEqual(layers({...other,'shower-screen':'inexistente'}),layers(other));
  assert.ok(layers(other).every(l=>l.part!=='shower-back'&&!l.behind));
  assert.deepEqual(Object.keys(screenModels).sort(),[...ids,'vidro-correr','vidro-canelado'].sort());
  for(const id of ids){
    for(const wall of [null,...options['wall-tile']]){
      const stack=layers({...other,'shower-screen':id,'wall-tile':wall});
      assert.deepEqual(stack.map(l=>l.part),['shower-back','shower-tray','shower-wall','shower-tap','shower-screen','toilet','toilet-seat']);
      assert.equal(stack[0].product,wall||'original');
      assert.equal(stack[2].product,stack[0].product);
      assert.equal(stack[4].product,id);
      assert.deepEqual(stack.filter(l=>l.behind).map(l=>l.part),['shower-tray','shower-wall','shower-tap']);
    }
  }
});

test('Suíte · vidro transparente, entrada livre e remate junto à sanita',async()=>{
  for(const id of ids){
    const sample=await sharp('public'+screenPreview(id)).metadata();
    assert.deepEqual([sample.width,sample.height],[460,400]);
    const a=await coverage('shower-screen',id);
    assert.ok(a(2607,1500)>3&&a(2607,1500)<50,id+' opacidade do vidro');
    for(const [x,y] of [[2300,1320],[2415,1625],[2885,1925],[2610,2020],[2908,1360],[3207,1500]])
      assert.equal(a(x,y),0,id+' fora do painel '+x+','+y);
    assert.equal(a(2885,1268)>240,screenModels[id].height===200);
    for(const [x,y] of [[2885,1375],[2885,1850],[3228,1530]])assert.ok(a(x,y)>245,id+' falha de perfil');
  }
});

test('Suíte · fundo, ralo, base e chuveiro contínuos onde havia travessas',async()=>{
  for(const id of ['original',...options['wall-tile']]){
    const a=await coverage('shower-back',id);
    for(const [x,y] of [[2267,1200],[2418,1500],[2607,1213],[2679,1557],[2718,1560],[2720,1790],[2885,1375],[2700,1979],[3230,1540]])
      assert.equal(a(x,y),255,id+' falha no fundo '+x+','+y);
    for(const [x,y] of [[2850,1950],[2980,1850],[3000,1700],[2900,1150],[2610,2015]])
      assert.equal(a(x,y),0,id+' fora do duche '+x+','+y);
  }
  for(const id of options['shower-tap']){
    const a=await coverage('shower-tap',id,true);
    // The new overhead sprays have different heights. Their full disks
    // must continue across the position of the original black profile.
    const closed=await coverage('shower-tap',id);
    const rows=Array.from({length:75},(_,i)=>1180+i);
    assert.ok(rows.some(y=>a(2607,y)===255),id);
    assert.ok(rows.every(y=>closed(2607,y)===0),id);
    assert.ok(a(2554,1660)<80,id+' mangueira preenchida');
  }
  for(const id of options['shower-tray']){
    const a=await coverage('shower-tray',id,true);
    assert.equal(a(2607,1925),255);
    assert.equal(a(2820,1930),0);
    // A fitted tray has its own drain. Only bare tiled floors (tested
    // below) should leave the old linear channel visible under the glass.
    for(const x of [2417,2607])for(let y=1875;y<=1907;y++)assert.equal(a(x,y),255,id+' ralo antigo visível');
  }
});

// The shower is part of the room floor. A tray is optional and its order
// must never depend on the order in which the user chose the finishes.
test('Suíte · a base sobrepõe-se ao pavimento e fica por baixo do vidro',async()=>{
  for(const floor of options['floor-wet']){
    const product={'floor-wet':floor};
    assert.deepEqual(layers(product),[]); // the full panorama uses the wet floor mask
    const a=await coverage('shower-floor',floor);
    for(const [x,y] of [[2300,1910],[2417,1905],[2500,1940],[2607,1925],[2730,1968],[2450,2020]])
      assert.equal(a(x,y),255,floor+' falha na continuação por baixo do vidro');
    for(const [x,y] of [[2440,1830],[2262,1910],[2820,1930]])
      assert.equal(a(x,y),0,floor+' sobre a parede ou sanita');
    for(const x of [2417,2607])assert.ok(Array.from({length:50},(_,i)=>a(x,1858+i)).filter(v=>v<50).length>=2);
    for(const panel of ids){
      const glass={'shower-screen':panel,'wall-tile':'certeca-bali-grafite'};
      const without=layers({...product,...glass});
      assert.deepEqual(without.map(l=>l.part),['shower-back','shower-floor','shower-screen']);
      assert.equal(without[1].product,floor);
      for(const tray of options['shower-tray']){
        const base={'shower-tray':tray};
        const stack=layers({...product,...glass,...base});
        assert.deepEqual(stack,layers({...base,...glass,...product}));
        assert.deepEqual(stack.filter(l=>l.part!=='shower-tray'),without);
        assert.equal(stack[2].product,tray);
        assert.equal(stack[2].behind,true);
        assert.deepEqual(layers({...product,...glass,...base,'shower-tray':null}),without);
      }
    }
  }
});

test('Suíte · a junta longitudinal atravessa a entrada do duche nos três pavimentos',async()=>{
  const focal=2880/Math.PI;
  for(const id of options['floor-wet']){
    const spacing=wetTiles[id].w;
    const x=spacing+2.97*Math.tan((2288-2880)/focal+.547);
    const file='public'+suite['floor-wet'].images[id].replace('/pano/','/pano/hd/');
    const green=await sharp(file).extractChannel(1).raw().toBuffer();
    const patch=await sharp('public'+bathroomPatch('shower-floor',id)).extractChannel(1).raw().toBuffer();
    const {left,top,width}=bathroomRect('shower-floor');
    // The wide tile's joint passes under the suspended toilet at 1.73–2.01 m.
    for(const z of spacing===1.2?[1.32,1.58,2.10,2.15,2.48,2.68]:[1.73,2.01,2.15,2.48,2.68]){
      const col=Math.floor(2880+focal*(Math.atan2(x,z)-.547));
      const row=Math.floor(1440+focal*Math.atan(1.5/Math.hypot(x,z)));
      for(const [g,p] of [[green,row*5760+col],...(row>=top+224?[]:[[patch,(row-top)*width+col-left]])]){
        assert.ok(Math.min(g[p-1],g[p],g[p+1])<.95*(g[p-5]+g[p+5])/2,id+' junta em '+z);
      }
    }
  }
});

test('Suíte · a barra acompanha o topo do vidro e os reflexos deixam ver a parede',async()=>{
  const rect=bathroomRect('shower-screen');
  for(const id of ids){
    const rgba=await sharp('public'+bathroomPatch('shower-screen',id)).raw().toBuffer();
    const channel=(x,y,n=3)=>rgba[4*((y-rect.top)*rect.width+x-rect.left)+n];
    const high=screenModels[id].height===200;
    assert.equal(channel(2510,high?1229:1249),255,id+' falha na pinça');
    assert.equal(channel(2472,high?1285:1300),255,id+' falha na fixação à parede');
    const glare=channel(2730,1400);
    assert.ok(glare>channel(2670,1400)+25&&glare<140,id+' reflexo da janela');
    assert.ok(channel(2885,1450,1)>channel(2885,1700,1)+18,id+' perfil sem variação de luz');
    for(let y=1350;y<1850;y+=5)for(let x=2430;x<2875;x+=5){
      if(channel(x,y)>150)assert.fail(id+' reflexo opaco em '+x+','+y);
    }
  }
});
