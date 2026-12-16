import {basinCards} from './banho-amostras.mjs';
import {samples} from './atelier-modelos.mjs';
import {extraCabinets,extraBowls,screens} from '../lib/materials.js';
// Run with node scripts/banho-suite-pecas.mjs. Local WebP patches let the
// browser update just the changed finish, without generating permutations.
import sharp from 'sharp';
import {mkdirSync,readFileSync} from 'node:fs';
import {renderPanels} from './banho-suite-resguardo.mjs';
import {renderColumns} from './banho-suite-duche.mjs';
import {renderBasins} from './banho-suite-lavatorio.mjs';
import {renderToilets} from './banho-suite-sanita.mjs';
import {renderTrays} from './banho-suite-base-duche.mjs';
import {geometry,matte,root} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch} from '../lib/suiteBathroom.js';
import {wcParts} from '../lib/wcSocial.js';
import {renderVanity} from './banho-suite-movel.mjs';
const scope=JSON.parse(readFileSync('data/scope.json'));
mkdirSync(root+'/ia/banho_suite/pecas',{recursive:true});
const clamp=t=>Math.max(0,Math.min(1,t));
const gauss=t=>Math.exp(-t*t);

for(const [part,[paths,exclude]] of Object.entries(geometry)){
  if(process.argv.length>2 && !process.argv.slice(2).includes(part))continue;
  const rect=bathroomRect(part);
  if(part==='shower-tray'){
    await renderTrays(scope.options[part]);
    continue;
  }
  if(part==='toilet'||part==='toilet-seat'){
    await renderToilets(part,scope.options[part]);
    continue;
  }
  if(part==='basin'){
    await samples();
    const ids=[...scope.options.basin,...Object.keys(extraBowls)];
    await renderBasins(ids);
    await basinCards(ids);
    continue;
  }
  if(part==='bath-furniture'){
    for(const product of [...scope.options[part],...Object.keys(extraCabinets)]){
      await renderVanity(product,rect,'public'+bathroomPatch(part,product));
    }
    continue;
  }
  if(part==='shower-screen'){
    await renderPanels([...new Set([...scope.options[part],...Object.keys(screens)])]);
    continue;
  }
  if(part==='shower-tap'){
    await renderColumns(scope.options[part]);
    continue;
  }
  await renderPart(part,paths,exclude);
}

async function renderPart(part,paths,exclude){
  const rect=bathroomRect(part);
  const {width,height,left,top}=rect;
  const metal=part.endsWith('-tap');
  const src=await sharp(root+'/hd/banho_suite.webp').extract(rect).removeAlpha().raw().toBuffer();
  const alpha=await matte(paths,exclude,rect);
  for(const product of scope.options[part]){
    const rgb=wcParts[part].colors[product];
    const dark=rgb[0]<60;
    const buf=Buffer.alloc(width*height*4);
    for(let p=0;p<alpha.length;p++){
      if(!alpha[p])continue;
      const x=left+p%width,y=top+Math.floor(p/width);
      const offset=p*3;
      const l=.28*src[offset]+.62*src[offset+1]+.10*src[offset+2];
      let factor=1,glint=0,warmth=0;
      if(metal){
        const gold=rgb[2]<110&&!dark;
        const reflect=.26+.70*gauss((x-2635)/150)+.17*gauss((y-1300)/75);
        const streak=.07*Math.cos(.24*x);
        factor=dark?.37+.91*(1-Math.exp(-l/35)):.12+.86*(1-Math.exp(-l/48))+reflect*.16+streak;
        glint=clamp((l-54)/72)*(dark?39:59);
        warmth=gold?.08:.13;
        if(product==='torneira-bauedge-cromada')factor*=.8+.13*reflect;
      }else{
        const t=l/235;
        factor=dark?.22+.83*t*t:t;
        glint=dark?25*clamp((l-207)/39)**2:0;
        warmth=dark?.11:.65;
      }
      for(let k=0;k<3;k++){
        const c=rgb[k]*factor+glint+warmth*(src[offset+k]-l);
        buf[4*p+k]=Math.round(255*clamp(c/255));
      }
      buf[4*p+3]=alpha[p];
    }
    const {size}=await sharp(buf,{raw:{width,height,channels:4}}).webp({quality:95,alphaQuality:100,smartSubsample:true}).toFile('public'+bathroomPatch(part,product));
    console.log(product,size);
  }
}
