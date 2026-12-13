import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {geometry,matte} from '../scripts/banho-suite-outline.mjs';
import {bathroomLayers,bathroomPatch,bathroomRect} from '../lib/suiteBathroom.js';

const {options}=JSON.parse(readFileSync('data/scope.json'));
const alpha=(part,id)=>sharp('public'+bathroomPatch(part,id)).extractChannel('alpha').raw().toBuffer();

test('Suíte · a sanita e o tampo cobrem a peça original sem invadir a bancada ou cortar a sombra',async()=>{
  for(const part of ['toilet','toilet-seat']){
    const rect=bathroomRect(part);
    const {width,height,left,top}=rect;
    const [basin,vanity]=geometry['toilet-seat'][1];
    const original=await matte(geometry[part][0],[basin,vanity],rect);
    const stone=await matte([basin],[],rect);
    const cabinet=await matte([vanity],[],rect);
    for(const id of options[part]){
      const a=await alpha(part,id);
      for(let i=0;i<a.length;i++){
        const x=i%width,y=Math.floor(i/width);
        if(original[i]===255&&a[i]!==255)assert.fail(id+' deixa a peça antiga visível');
        if(stone[i]+a[i]>255)assert.fail(id+' invade a bancada');
        // The small reveal at the top corner exposes the back of the lid.
        if(y+top>=1918&&cabinet[i]+a[i]>255)assert.fail(id+' invade a frente do móvel');
        if((!x||!y||x===width-1||y===height-1)&&a[i])assert.fail(id+' cortado no limite da imagem');
      }
      const at=(x,y)=>a[(y-top)*width+x-left];
      assert.equal(at(2980,1913),255,id+' deixou o tampo branco ao lado do móvel');
      assert.equal(at(2885,2005),part==='toilet'?255:0);
      if(part==='toilet'){
        assert.ok(at(2860,2066)>0&&at(2860,2066)<60,id+' sem transição para a sombra');
        assert.equal(at(2914,2052),255,id+' deixa ver a fixação antiga');
      }
    }
  }
});

test('Suíte · três perfis distintos e nove combinações de sanita e tampo',async()=>{
  const {left,top,width,height}=bathroomRect('toilet');
  const fronts=new Set();
  for(const toilet of options.toilet){
    const body=await alpha('toilet',toilet);
    let y=height-1;
    while(y&&body[y*width+2785-left]<200)y--;
    fronts.add(y);
    for(const seat of options['toilet-seat']){
      const choices={toilet,'toilet-seat':seat,'bath-furniture':'movel-key-branco'};
      const stack=bathroomLayers(part=>choices[part],options);
      assert.deepEqual(stack.map(layer=>layer.product),[toilet,seat,choices['bath-furniture']]);
      const lid=await alpha('toilet-seat',seat);
      // The selected lid must replace even the antialiased edge of the
      // previous lid. Check every column right up to the vanity.
      for(let x=2770;x<2960;x++){
        let i=x-left;
        while(i<body.length&&!body[i])i+=width;
        assert.ok(i<width*(1940-top)&&lid[i]>=245,seat+' sobre '+toilet+' em '+x);
      }
    }
  }
  assert.equal(fronts.size,options.toilet.length);
});
