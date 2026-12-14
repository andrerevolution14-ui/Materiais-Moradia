// Project the photographed recessed tops onto the smaller vanity. The old
// vessel also hides a strip of the wall, restored separately for each tile.
import {mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {wcBasinPatch,wcBasinRect,wcParts} from '../lib/wcSocial.js';
import {basinModels,isInsetBasin} from '../lib/suiteBathroom.js';
import {matte} from './banho-suite-outline.mjs';

const {left,top,width,height}=wcBasinRect;
const raw={width,height,channels:4};
const clamp=t=>Math.max(0,Math.min(1,t));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const scale=2880/Math.PI;
const angle=x=>(x-2880)/scale-Math.atan2(12,5);
const slope=y=>Math.tan((y-1440)/scale);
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

// The back and front corners in the registered rectilinear photographs.
const corners={
  charm:[[480,304],[1273,424],[1124,738],[155,481]],
  easy:[[505,306],[1273,435],[1131,741],[156,475]],
  mia:[[505,308],[1270,443],[1128,749],[158,475]],
};
function projection([[x,y],[a,b],[c,d],[e,f]]){
  const det=(a-c)*(f-d)-(e-c)*(b-d);
  const g=((x-a+c-e)*(f-d)-(y-b+d-f)*(e-c))/det;
  const h=((a-c)*(y-b+d-f)-(b-d)*(x-a+c-e))/det;
  return (u,v)=>[
    (x+((1+g)*a-x)*u+((1+h)*e-x)*v)/(1+g*u+h*v),
    (y+((1+g)*b-y)*u+((1+h)*f-y)*v)/(1+g*u+h*v)
  ];
}
export async function renderSocialBasins(){
  const photo=await sharp('public/pano/hd/wc_social.webp').removeAlpha().raw().toBuffer();
  await restoreWall('original',photo);
  for(const [id,model] of Object.entries(basinModels)){
    if(!isInsetBasin(id))continue;
    const name=model.name.toLowerCase(),project=projection(corners[name]);
    const img=await sharp('scripts/variants/banho-suite/lavatorio/'+name+'.png').removeAlpha().raw().toBuffer();
    const out=Buffer.alloc(width*height*4);
    function sample(u,v,k){
      const [x,y]=project(u,v);
      const i=(Math.floor(y)*1448+Math.floor(x))*3+k, b=i+3*1448;
      return lerp(lerp(img[i],img[i+3],x%1),lerp(img[b],img[b+3],x%1),y%1);
    }
    for(let j=0;j<width;j++){
      const x=j+left+.5;
      if(x<3021 || x>3791)continue;
      const back=edge(rear,x),lip=edge(front,x),side=x>3640;
      const end=lip+(side?19-5*(x-3640)/151:14.5+5*(x-3021)/619);
      const a=angle(x),sin=Math.sin(a),cos=Math.cos(a);
      const r0=Math.min(-.725/sin,.862/cos),r1=Math.max(-.164/sin,.448/cos);
      for(let y=Math.floor(back);y<end;y++){
        const distance=clamp((slope(y+.5)-slope(back))/(slope(lip)-slope(back)));
        const r=1/lerp(1/r0,1/r1,distance);
        const u=clamp((r*sin+.725)/.561),v=clamp((.862-r*cos)/.414);
        // The social vanity has no soap dispenser. Continue the clear
        // ceramic strip at constant depth from the other end of the deck.
        const clear=smooth((.26-u)/.10)*smooth((.28-v)/.10);
        const p=4*((y-top)*width+j);
        const edgeShade=.98-.13*Math.exp(-Math.max(0,y-back)/10);
        for(let k=0;k<3;k++){
          let color=sample(u,v,k);
          if(clear)color=lerp(color,sample(.975-.5*u,v,k),clear);
          const rim=[242,228,211][k]*(side?.63:.83)+25*Math.exp(-((y-lip)**2));
          out[p+k]=Math.round(lerp(color*edgeShade,rim,clamp(y+1-lip)));
        }
        out[p+3]=Math.round(255*clamp(y+1-back)*clamp(end-y));
      }
    }
    await save(id,out);
  }
}
