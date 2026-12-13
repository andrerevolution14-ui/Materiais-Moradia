import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {bathroomRect,bathroomPatch} from '../lib/suiteBathroom.js';
import {matte,walkIn} from '../scripts/banho-suite-outline.mjs';

const part='shower-tray';
const ids=JSON.parse(readFileSync('data/scope.json')).options[part];
const rect=bathroomRect(part);
const {width,height,left,top}=rect;
const index=(x,y)=>(y-top)*width+x-left;
const pixels=(id,clear)=>sharp('public'+bathroomPatch(part,id,clear)).raw().toBuffer();

test('Suíte · cada base cobre o chão do duche até aos cantos e respeita a sanita e os perfis',async()=>{
  const floor=await matte([walkIn.openTray],[walkIn.bowl],rect);
  const toilet=await matte([walkIn.bowl],[],rect);
  const rails=await matte([walkIn.screen],[],rect);
  for(const id of ids)for(const clear of [false,true]){
    const data=await pixels(id,clear);
    for(let i=0;i<floor.length;i++){
      const a=data[4*i+3],x=i%width,y=Math.floor(i/width);
      const obstruction=Math.max(toilet[i],clear?0:rails[i]);
      if(a+obstruction>255)assert.fail(id+' cobre a sanita ou o perfil');
      if(floor[i]===255&&a!==255-obstruction)assert.fail(id+' falha na base em '+(x+left)+','+(y+top));
      if(a&&(!x||!y||x===width-1||y===height-1))assert.fail(id+' sombra cortada');
    }
    const alpha=(x,y)=>data[4*index(x,y)+3];
    for(const [x,y] of [[2417,1886],[2607,1881],[2607,1920],[2652,1979]])
      assert.equal(alpha(x,y),clear?255:0);
    // Verify that the front casts a soft shadow over the real ceramic
    // and that both ends of the shadow disappear before the mask edge.
    for(const x of [2320,2440,2540,2660]){
      let y=1990;
      while(y<top+height&&alpha(x,y)===255)y++;
      assert.ok(y<top+height-5&&alpha(x,y+1)>0&&alpha(x,y+1)<255,id+' sem sombra de contacto');
      assert.ok(alpha(x,y+4)<alpha(x,y+1));
    }
  }
});

test('Suíte · ralo de canto Julia, ralo central Essential e tampa lateral Neo',async()=>{
  const green=async id=>{
    const data=await pixels(id,true);
    return (x,y)=>data[4*index(x,y)+1];
  };
  const julia=await green('base-sanitana'),essential=await green('wc-81976029'),neo=await green('wc-82002243');
  function contrast(fn,x0,x1,y){
    const row=Array.from({length:x1-x0},(_,i)=>fn(x0+i,y));
    return Math.max(...row)-Math.min(...row);
  }
  assert.ok(contrast(julia,2300,2370,1972)>105&&contrast(essential,2300,2370,1972)<35);
  assert.ok(contrast(essential,2520,2580,1882)>105&&contrast(julia,2520,2580,1882)<25);
  for(let y=1908;y<1960;y++){
    const slot=Array.from({length:94},(_,i)=>neo(2282+i,y));
    assert.ok(slot.some(v=>v<20)&&Math.max(...slot)<100,'falha na tampa preta em '+y);
  }
});

test('Suíte · a sombra da junta deixa a parede visível e a luz incide do lado da janela',async()=>{
  for(const id of ids){
    const data=await pixels(id,true);
    const alpha=(x,y)=>data[4*index(x,y)+3];
    for(let x=2320;x<2720;x+=20){
      let y=top;
      while(y<1900&&alpha(x,y)<255)y++;
      assert.ok(y<1900,id+' sem rebordo');
      assert.ok(alpha(x,y-2)<160 && alpha(x,y-2)>alpha(x,y-6),id+' junta opaca ou plana');
      assert.ok(alpha(x,y-6)>0 && alpha(x,y-13)===0,id+' sombra fora da junta');
    }
    // Sample small patches clear of the drains, avoiding single highlight pixels.
    const mean=(x,y)=>{
      let total=0;
      for(let j=y-5;j<=y+5;j++)for(let i=x-5;i<=x+5;i++)total+=data[4*index(i,j)+1];
      return total/121;
    };
    assert.ok(mean(2380,1930)>mean(2710,1930)+32,id+' sem luz lateral');
  }
});
