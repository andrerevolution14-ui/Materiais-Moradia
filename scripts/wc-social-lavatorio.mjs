import {placeBowl} from './banho-cubas.mjs';
// Project the photographed recessed tops onto the smaller vanity. The old
// vessel also hides a strip of the wall, restored separately for each tile.
import {mkdirSync} from 'node:fs';
import {deckReader} from './vanity-deck.mjs';
import sharp from 'sharp';
import {wcBasinPatch,wcBasinRect,wcParts} from '../lib/wcSocial.js';
import {basinModels,isInsetBasin} from '../lib/suiteBathroom.js';
import {matte} from './banho-suite-outline.mjs';

const {left,top,width,height}=wcBasinRect;
const raw={width,height,channels:4};
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const lerp=(a,b,t)=>a+(b-a)*t;
const front=[[3021,1983],[3061,2007],[3121,2043],[3181,2076],[3241,2106],[3301,2134],
  [3361,2158],[3421,2179],[3501,2203],[3561,2219],[3601,2229],[3640,2238],
  [3671,2192],[3701,2145],[3731,2093],[3761,2037],[3791,1971]];
const rear=[[3021,1983],[3186,1926],[3251,1900],[3315,1871],[3380,1890],
  [3450,1911],[3550,1934],[3667,1953],[3791,1971]];
function edge(nodes,x){
  const i=nodes.findIndex(([u])=>u>=x);
  if(i<1)return nodes[i===0?0:nodes.length-1][1];
  const [a,b]=nodes[i-1],[c,d]=nodes[i];
  return lerp(b,d,(x-a)/(c-a));
}
async function save(id,pixels){
  mkdirSync('public/pano/ia/wc_social/lavatorio',{recursive:true});
  await sharp(pixels,{raw}).webp({quality:97,alphaQuality:100,smartSubsample:true}).toFile('public'+wcBasinPatch(id));
}

// For wall variants, take the actual unmasked projection from wc-social-walls.
// For the original marble, continue the clean stone just above the old rim.
export async function restoreWall(id,rgb){
  const rgba=Buffer.alloc(width*height*4);
  const bowl=await matte([wcParts.basin.path],[],wcBasinRect);
  for(let col=0;col<width;col++){
    const x=left+col;
    let rim=0;
    while(rim<height && !bowl[rim*width+col])rim++;
    if(rim===height)continue;
    const nearTap=x>=3386 && x<=3427;
    const start=Math.max(rim-12,nearTap?1831-top:0);
    for(let row=start;row<height;row++){
      const y=top+row,dy=edge(rear,x)-y;
      if(dy < -4)break;
      const p=4*(row*width+col);
      const shade=1-.12*Math.exp(-Math.max(0,dy)/9);
      if(id==='original'){
        // Continue the marble joint and diffuse light below the spout.
        // Sample only clear wall, never the metal, its shadow or the vessel.
        const tx=3082+Math.floor((x-3177)*.53),ty=1714+Math.floor((y-1820)*.78);
        const stone=3*(ty*5760+tx);
        const anchor=3*((top+start)*5760+x);
        const seam=1-.17*Math.exp(-(((x-3463)/1.1)**2));
        const t=smooth((row-start)/34);
        for(let k=0;k<3;k++){
          const wall=nearTap?lerp(rgb[3*(1831*5760+3385)+k],rgb[3*(1831*5760+3428)+k],(x-3385)/43):rgb[anchor+k];
          const value=lerp(wall,rgb[stone+k]*.75+[203,179,151][k]*.25*seam,t);
          rgba[p+k]=Math.round(value*shade*(1-(1-seam)*t*.75));
        }
      }else{
        const ref=3*(y*5760+x);
        for(let k=0;k<3;k++)rgba[p+k]=Math.round(rgb[ref+k]*shade);
      }
      rgba[p+3]=255*smooth((row-start)/Math.max(1,rim-start-3));
    }
  }
  await save(id,rgba);
}

export async function renderSocialBasins(){
  const photo=await sharp('public/pano/hd/wc_social.webp').removeAlpha().raw().toBuffer();
  await restoreWall('original',photo);
  for(const id of Object.keys(basinModels)){
    const raised=!isInsetBasin(id);
    const inset=deckReader(raised?null:id,[[3315,1871],[3791,1971],[3640,2238],[3021,1983]]);
    const out=Buffer.alloc(width*height*4);
    for(let j=0;j<width;j++){
      const x=j+left+.5;
      if(x<3021 || x>3791)continue;
      const back=edge(rear,x),lip=edge(front,x),side=x>3640;
      const end=lip+(side?19-5*(x-3640)/151:14.5+5*(x-3021)/619);
      for(let y=Math.floor(back);y<end;y++){
        const rgb=inset(x,y+.5);
        const stone=inset.edge(side?1-(x-3640)/151:(x-3021)/619,(y-lip)/(end-lip));
        const p=4*((y-top)*width+j);
        const edgeShade=.98-.13*Math.exp(-Math.max(0,y-back)/10);
        for(let k=0;k<3;k++){
          const color=rgb[k];
          const rim=stone[k]*(side?.69:.845)+22*Math.exp(-((y-lip)**2))-16*Math.exp((y-end)/2);
          out[p+k]=Math.round(lerp(color*edgeShade,rim,clamp(y+1-lip)));
        }
        out[p+3]=Math.round(255*clamp(y+1-back)*clamp(end-y));
      }
    }
    if(raised)await placeBowl('social',id,out,wcBasinRect);
    await save(id,out);
  }
}
