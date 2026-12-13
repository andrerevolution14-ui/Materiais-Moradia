// Run from the project root with node scripts/sala-jantar.mjs [part ...]
import sharp from 'sharp';
import {mkdirSync} from 'node:fs';
import {surfacePaint,surfaceProducts,atelierUrl} from '../lib/atelier.js';
import {diningRect,diningCamera} from '../lib/dining.js';
import {groundCoordinates,diningFloor} from './dining-floor.mjs';
import {wood} from './wood.mjs';
import {lin,srgb,loadTex,sampleGround} from './texture-sampling.mjs';
import {fitDiningFurniture} from './dining-furniture.mjs';
import {diningGeometry} from './sala-jantar-recortes.mjs';

const W=5760,H=2880,S=W/1774,R=887/Math.PI;
const clip=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
const byte=v=>Math.round(clip(v,0,255));
const mix=(a,b,t)=>a+(b-a)*t;
const parts=process.argv.slice(2);
const need=part=>!parts.length || parts.includes(part);
sharp.cache(false);

async function matte(paths,holes=[]) {
  const shape=(d,fill)=>'<path d="'+d+'" fill="'+fill+'"/>';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="5760" height="2880" viewBox="0 0 1774 887">'+
    '<rect width="1774" height="887"/>'+paths.map(d=>shape(d,'white')).join('')+holes.map(d=>shape(d,'black')).join('')+'</svg>';
  return sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
}

// Use the same subpixel boundary for all three surfaces. Where there is
// an existing skirting the bottom of its shadow gives the final alignment.
function boundary(edges,original) {
  const result=new Float32Array(W);
  for(const run of edges) {
    for(let n=1;n<run.length;n++) {
      const [x0,y0]=run[n-1],[x1,y1]=run[n];
      for(let i=Math.round(x0*S);i<Math.round(x1*S);i++) {
        const x=(i+.5)/S,y=mix(y0,y1,(x-x0)/(x1-x0));
        let best=0;
        result[i]=y;
        for(let j=Math.round((y-1.6)*S);j<=(y+1.6)*S;j++) {
          const p=3*(j*W+i)+1;
          const score=original[p-3*W]-original[p+3*W]-Math.abs(j/S-y)*10;
          if(score>best) { best=score; result[i]=(j+.5)/S; }
        }
      }
    }
  }
  const smooth=result.slice();
  for(let i=8;i<W-8;i++){
    if(!result[i-8]||!result[i+8])continue;
    let sum=0;
    for(let d=-8;d<=8;d++)sum+=result[i+d]*(9-Math.abs(d));
    smooth[i]=sum/81;
  }
  // Match the endpoints even when the source frame has a stitching step.
  const n=Math.round(105*S);
  const seam=(result[0]+result[W-1])/2;
  for(let i=0;i<n;i++){
    const weight=(1-i/n)**2;
    smooth[i]+=(seam-result[0])*weight;
    smooth[W-1-i]+=(seam-result[W-1])*weight;
  }
  for(let i=1;i<W-1;i++){
    const x=(i+.5)/S;
    if(x>420 && x<496 && smooth[i]){
      const t=(x-420)/76;
      smooth[i]=654.4-82*t-15.1*t*t;
    }
  }
  return smooth;
}

// A narrow contact core and a diffuse penumbra keep the legs grounded.
// Work in metres so the footprints don't stretch close to the camera.
function contacts(geometry,grid) {
  const shadows=geometry.feet.map(([x,y,radius])=>{
    const [u,v]=groundCoordinates(grid,(x-887)/R,(y-443.5)/R);
    return {u,v,radius};
  });
  return (u,v)=>{
    let shade=1;
    for(const foot of shadows){
      const x=u-foot.u,y=v-foot.v;
      if(Math.abs(x)>foot.radius*8||Math.abs(y)>foot.radius*10)continue;
      const d=(x*x+y*y)/(foot.radius*foot.radius);
      const spill=((x-.017)**2+.47*(y+.032)**2)/(foot.radius*foot.radius);
      shade*=1-.46*Math.exp(-1.85*d)-.165*Math.exp(-spill*.145);
    }
    return shade;
  };
}

async function render(scene,geometry) {
  const file='public/pano/hd/'+scene+'.webp',second=scene==='sala_jantar_posicao2';
  mkdirSync('public/pano/ia/'+scene+'/atelier',{recursive:true});
  const original=await sharp(file).removeAlpha().raw().toBuffer();
  const line=boundary(geometry.edges,original);
  const lip=y=>clip(5+(y-540)*.015,5,9);
  async function layer(part,product,coverage,paint) {
    const {left,top,width,height}=diningRect(scene,part);
    const buf=Buffer.alloc(width*height*4);
    for(let j=top;j<top+height;j++) {
      const y=(j+.5)/S;
      for(let i=left;i<left+width;i++) {
        const p=j*W+i;
        if(coverage && !coverage[p]) continue;
        const color=paint((i+.5)/S,y,p,line[i]);
        if(!color) continue;
        const d=4*((j-top)*width+i-left);
        buf[d]=byte(color[0]);buf[d+1]=byte(color[1]);buf[d+2]=byte(color[2]);
        buf[d+3]=byte((coverage?coverage[p]:255)*(color[3]??1));
      }
    }
    const url=atelierUrl({scene,part,product});
    const {size}=await sharp(buf,{raw:{width,height,channels:4}}).webp({quality:94,alphaQuality:100,smartSubsample:true}).toFile('public'+url);
    console.log(scene,product,Math.round(size/1024)+' KiB');
  }
  if(need('floor-dry')) {
    const mask=await sharp('public/pano/masks/'+scene+'/floor-dry@3.png').extractChannel(0).raw().toBuffer();
    const added=geometry.floorAdd.length && await matte(geometry.floorAdd);
    const cut=geometry.floorCut.length && await matte(geometry.floorCut);
    // Recover the light cast across the boards from the original panorama.
    // Normalize by the mask so upholstery and table legs never bleed into it.
    const light=Buffer.alloc(W*H);
    for(let p=0;p<mask.length;p++) {
      const i=p%W,y=(Math.floor(p/W)+.5)/S;
      if(line[i] && Math.abs(y-line[i])<10)mask[p]=byte(255*clip((y-line[i])*S+.85));
      if(added)mask[p]=Math.max(mask[p],added[p]);
      if(cut)mask[p]=byte(mask[p]*(1-cut[p]/255));
    }
    await fitDiningFurniture(scene,mask,W);
    for(let p=0;p<mask.length;p++) {
      const q=p*3;
      const luminance=(54*original[q]+183*original[q+1]+19*original[q+2])/256;
      light[p]=byte(mask[p]*luminance/255);
    }
    const blur=buf=>sharp(buf,{raw:{width:W,height:H,channels:1}}).blur(10).extractChannel(0).raw().toBuffer();
    const [sum,count]=await Promise.all([blur(light),blur(mask)]);
    const grid=diningFloor[scene],shadow=contacts(geometry,grid);
    // Geometry, occlusion and light are common to all three materials.
    const {top}=diningRect(scene,'floor-dry');
    const plane=new Float32Array(W*(H-top)*3);
    const {balance}=diningCamera({});
    for(let j=top;j<H;j++){
      const y=(j+.5)/S,pitch=(y-443.5)/R;
      for(let i=0;i<W;i++) {
        const p=j*W+i;
        if(!mask[p]) continue;
        const x=(i+.5)/S,[u,v]=groundCoordinates(grid,(x-887)/R,pitch);
        const mid=sum[p]*255/Math.max(count[p],1);
        // Keep the broad window light, reject the grain of the old floor.
        const seam=clip(1-Math.min(x,1774-x)/32);
        const l=mix(mix(mid,94,seam*clip((812-y)/24)),110,clip((y-835)/48));
        const foot=line[i] ? 1-.22*Math.exp(-Math.max(0,y-line[i])/2) : 1;
        const t=3*(p-top*W);
        plane[t]=u;
        plane[t+1]=v;
        // Match the kitchen's calibrated grey point. Preserve local daylight
        // and contact shadows, while compensating for the darker source photo.
        // The shared threshold is in shade, unlike the sunlit dining area.
        const hall=second ? clip((.35-u)/.75)*clip((7.7-v)/2.2) : 0;
        const level=byte(112+(l-(second?97:101))*.79-15*hall);
        const contact=second && x>1250 && x<1600 ? 1-.34*clip(1-count[p]/255) : 1;
        plane[t+2]=lin[level]/.36*(foot*contact*shadow(u,v))**2;
      }
    }
    for(const id of surfaceProducts['floor-dry']) {
      const texture=await loadTex(id);
      // The dining camera applies its white balance to the whole frame.
      // Undo it on the timber so both rooms share the same warm light.
      const light=[1.07,1,.92];
      await layer('floor-dry',id,mask,(x,y,p)=>{
        const t=3*(p-top*W);
        const color=sampleGround(texture,plane[t],plane[t+1],grid.along,grid.across,grid.eye,2*Math.PI/W);
        return color.map((value,k)=>srgb(value*plane[t+2]*light[k])/balance[k]);
      });
    }
  }
  if(need('wall-paint')) {
    const coverage=await matte(geometry.wall,geometry.protect);
    for(const [x0,y0,x1,y1] of geometry.plants) {
      // Preserve dark stems and the tiny gaps between backlit leaves.
      for(let j=Math.floor(y0*S);j<y1*S;j++)for(let i=Math.floor(x0*S);i<x1*S;i++){
        const p=j*W+i,[r,g,b]=original.subarray(p*3,p*3+3);
        const foreground=second
          ? Math.max(clip((g-b-1.1*(r-g)-5)/10),clip(((x0===1034?67:89)-g)/18))
          : Math.max(clip((g-b-1.23*(r-g)-5)/7),clip(((x0===477 && j/S<595 ? 95 : 117)-g)/18),clip((.69*g-b)/12));
        coverage[p]=byte(coverage[p]*(1-foreground));
      }
    }
    for(const [id,rgb] of Object.entries(surfacePaint)) {
      await layer('wall-paint',id,coverage,(x,y,p,edge)=>{
        const trim=second && x>1598?0:lip(edge);
        // Keep paint flush with the corrected floor edge at the panorama join.
        const alpha=edge?clip((edge-trim-y)*S+.55):1;
        if(!alpha)return;
        const g=original[3*p+1],sun=clip((g-168)/78);
        return [...rgb.map((v,k)=>{
          const old=original[3*p+k];
          const indirect=(old*.42+g*.58)*v/[204,201,203][k];
          return mix(indirect,old,.06+.80*sun**2);
        }),alpha];
      });
    }
  }
  if(need('skirting')) {
    const sample=await wood('junia-nat340');
    for(const [index,id] of surfaceProducts.skirting.entries()){
      await layer('skirting',id,null,(x,y,p,edge)=>{
        const dy=edge-y,h=lip(edge)*[1.65,1.29,1.02][index];
        if(!edge||dy<-.2||dy>h+.2)return;
        const t=dy/h;
        const top=clip((t-.8)*7);
        const above=p-Math.ceil((h-dy+2)*S)*W;
        const light=mix(clip(original[3*above+1]/172,.35,1.2),.825,clip(1-Math.min(x,1774-x)/36));
        const gain=(.13+.84*light)*(.58+.37*clip(t*6)+.15*top);
        const color=[[248,232,212],null,[41,38,35]][index];
        return [...[0,1,2].map(k=>gain*(color?color[k]:sample(x/105,dy/98,1,k))+top*11),clip(Math.min(dy,h-dy)*S+.65)];
      });
    }
  }
  if(need('window')) {
    const coverage=await matte(geometry.frames);
    await layer('window',surfaceProducts.window[0],coverage,(x,y,p)=>{
      const reflected=original[p*3+1];
      return [28,30,31].map(v=>v*.66+reflected*.205);
    });
  }
}
for(const [scene,geometry] of Object.entries(diningGeometry)) await render(scene,geometry);
