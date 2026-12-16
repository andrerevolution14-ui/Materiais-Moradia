// Lighting references are rectilinear renders. Reproject only their low
// frequencies, never the generated silhouettes or the generated tile grid.
import sharp from 'sharp';
import {W,H} from './banho-suite-outline.mjs';

const dir='scripts/variants/banho-suite/ceramica/';
const radius=H/Math.PI;
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>{const s=clamp(t);return s*s*(3-2*s)};
const room={file:'ambiente',width:1250,height:935,f:490,yaw:.047,pitch:-.318};
const floor={file:'pavimento',width:1130,height:850,f:615,yaw:-.254,pitch:-1.1};

export async function reference(camera,mask,flat){
  const {file,width,height,f,yaw,pitch}=camera;
  const image=await sharp(camera.path ?? dir+file+'.png').resize(width,height,{fit:'fill'}).removeAlpha().raw().toBuffer();
  const cp=Math.cos(pitch),sp=Math.sin(pitch);
  const weight=Buffer.alloc(width*height),luma=Buffer.alloc(width*height);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const x=(i+.5-width/2)/f, y=(height/2-j-.5)/f;
    const a=yaw+Math.atan2(x,cp-sp*y);
    const b=Math.asin((y*cp+sp)/Math.hypot(x,y,1));
    const u=Math.floor(H+a*radius+W)%W,v=Math.floor(H/2-b*radius);
    if(mask[v*W+u]<250)continue;
    // Small affine registration of the second render, measured using the
    // shower corners and the bottom edge of the vanity.
    const sx=camera===floor?Math.round(1.03*i-32+.023*j):i;
    const sy=camera===floor?Math.round(j*.986):j;
    if(sx<0||sx>=width)continue;
    const k=3*(sy*width+sx),g=image[k+1];
    if(g<(flat?38:55)||g>245||image[k]-image[k+2]>72)continue;
    weight[j*width+i]=255;
    luma[j*width+i]=g;
  }
  // Exclude a narrow band around cutouts to suppress light leaking from
  // the fixtures. Blur colour and confidence together so edges stay neutral.
  const pair=Buffer.alloc(width*height*3);
  const gap=camera===floor?6:3;
  for(let p=0;p<weight.length;p++){
    if(!weight[p]||!weight[p-gap]||!weight[p+gap]||!weight[p-width*gap]||!weight[p+width*gap])continue;
    pair[p*3]=luma[p];pair[p*3+1]=255;
  }
  const blur=await sharp(pair,{raw:{width,height,channels:3}}).blur(flat?8:6).raw().toBuffer();
  const sin=Float64Array.from({length:W},(_,x)=>Math.sin((x+.5-H)/radius-yaw));
  const cos=Float64Array.from({length:W},(_,x)=>Math.cos((x+.5-H)/radius-yaw));
  return function sample(x,t,base){
    const z=cp*cos[x]-sp*t;
    if(z<=0)return base;
    const px=width/2-.5+f*sin[x]/z,py=height/2-.5+f*(cp*t+sp*cos[x])/z;
    const border=Math.min(px,width-1-px,py,height-1-py);
    if(border<=0)return base;
    const i=px|0,j=py|0,dx=px-i,dy=py-j;
    const k=3*(j*width+i),l=k+3*width;
    const alpha=(1-dy)*((1-dx)*blur[k+1]+dx*blur[k+4])+dy*((1-dx)*blur[l+1]+dx*blur[l+4]);
    if(alpha<5)return base;
    const g=(1-dy)*((1-dx)*blur[k]+dx*blur[k+3])+dy*((1-dx)*blur[l]+dx*blur[l+3]);
    const value=g*255/(alpha*(camera.level ?? (flat?209:161)));
    const mix=.91*smooth(border/100)*smooth((alpha-5)/52);
    return base+(value-base)*mix;
  };
}

export async function lighting(mask,flat){
  const main=await reference(room,mask,flat);
  if(!flat)return main;
  const down=await reference(floor,mask,true);
  return (x,t,base)=>down(x,t,main(x,t,base));
}

// Extract only the mineral relief inside a single tile. Reflected repeats
// avoid discontinuities. The product itself supplies its colour and veins.
export async function relief(flat,patch){
  const [file,left,top,n]=patch ?? (flat?['pavimento',538,473,169]:['ambiente',783,270,118]);
  const chip=sharp(patch?file:dir+file+'.png').extract({left,top,width:n,height:n}).extractChannel(1);
  const [source,mean]=await Promise.all([chip.clone().raw().toBuffer(),chip.clone().blur(7).raw().toBuffer()]);
  const reflect=i=>{const x=i%(2*n);return x<n?x:2*n-x-1};
  return (x,y)=>{
    const p=reflect(y)*n+reflect(x);
    return Math.max(-16,Math.min(16,source[p]-mean[p]));
  };
}
