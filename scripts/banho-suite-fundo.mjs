// Background under the fixed pane. Keep the original equirectangular
// camera, all exposed fittings, the toilet and the lip of the shower tray.
// Only the pixels behind the old enclosure need an alternate background.
import sharp from 'sharp';
import {W,matte,walkIn} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch} from '../lib/suiteBathroom.js';

const rect=bathroomRect('shower-back');
const {left,top,width,height}=rect;
const {roof,openTray,bowl,basin,rainHead,bracket,handset,hose,mixer}=walkIn;
const clamp=t=>Math.max(0,Math.min(1,t));
const fade=t=>clamp(t)**2*(3-2*clamp(t));
const sheets='scripts/variants/banho-suite/resguardo/duche.png';
const clip=(paths,exclude=[])=>matte(paths,exclude,rect);
const maskOf=(path,exclude=[])=>clip([path],exclude);
const closed=' V2880 H0Z';
const jamb='M3218 1240 L3257 1240 V1622 L3233 1638 L3218 1636Z';

export async function openBackground(photo){
  const source=await sharp(sheets).resize(760,980,{fit:'fill'}).removeAlpha().raw().toBuffer();
  const masked=await maskOf(roof+closed,[bowl,basin]);
  const trayArea=await maskOf(openTray,[bowl]);
  const reflection=await maskOf(jamb);
  const fittings=await clip([rainHead,bracket,handset,hose,mixer]);
  const feather=await sharp(fittings,{raw:{width,height,channels:1}}).greyscale().blur(3.1).raw().toBuffer();
  const alpha=Buffer.alloc(width*height),base=Buffer.alloc(width*height*3);
  for(let p=0;p<alpha.length;p++){
    const i=p%width,j=Math.floor(p/width),x=i+left,y=j+top;
    const q=y*W+x;
    const mirror=reflection[p]>0;
    // The wall returns in the mirror are a separate, much smaller region.
    const inMirror=reflection[p]*fade((3256-x)/14)*fade((y-1240)/10);
    // Cover the exact ends of the old rails including their antialiasing.
    const edge=fade((x-2224)/30)*fade((2936-x)/36);
    const bottom=2013-.00031*(x-2354)**2;
    // Ease into the untouched return above the right jamb of the old frame.
    const topEdge=1-fade((x-2770)/90)*fade((1182-y)/25);
    let opacity=masked[p]*topEdge*edge*fade((bottom+3-y)/10);
    if(trayArea[p])opacity=Math.max(opacity,trayArea[p]);
    if(x<2280&&y>=1997)opacity=Math.max(trayArea[p],masked[p]*edge*fade((2008-y)/7));
    if(x>=2755 && y>1840)opacity=Math.min(opacity,masked[p]);
    alpha[p]=Math.round(mirror?inMirror:opacity);
    if(!alpha[p])continue;
    const clean=3*(Math.min(759,i)+j*760);
    const orig=3*q;
    // Retain the precise hose and valve silhouette. The clean plate supplies
    // the portion of the overhead spray and drain hidden by the grid.
    const keep=y>1400 ? Math.max(fittings[p]/255,fade(feather[p]/42)) : 0;
    for(let c=0;c<3;c++){
      let value=mirror?photo[3*(y*W+3260)+c]:source[clean+c];
      if(keep)value+=(photo[orig+c]-value)*keep;
      base[3*p+c]=Math.round(value);
    }
  }
  return {alpha,base};
}

export async function writeBackground(id,data,tiles,mask){
  const {base,alpha}=data;
  const rgba=Buffer.alloc(width*height*4);
  for(let p=0;p<alpha.length;p++){
    if(!alpha[p])continue;
    const x=left+p%width,y=top+Math.floor(p/width),q=y*W+x;
    const k=tiles?mask[q]/255:0;
    for(let c=0;c<3;c++){
      const original=base[p*3+c];
      rgba[4*p+c]=k?Math.round(original*(1-k)+tiles[q*3+c]*k):original;
    }
    rgba[4*p+3]=alpha[p];
  }
  const info=await sharp(rgba,{raw:{width,height,channels:4}}).webp({quality:96,smartSubsample:true}).toFile('public'+bathroomPatch('shower-back',id));
  console.log('duche',id,info.size);
}
