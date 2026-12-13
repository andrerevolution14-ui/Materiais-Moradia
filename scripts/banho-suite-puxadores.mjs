// Bake both sides from the same millimetre model. X runs from latch to
// hinges, Y up, Z out from the door. Nothing is re-rendered on the client.
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
import {bathHandles,doorPatch,doorRects,handlePreview} from '../lib/suiteDoors.js';
import {profiles} from './door-profiles.mjs';

const products=JSON.parse(readFileSync('data/products.json'));
const clamp=x=>Math.max(0,Math.min(1,x));
const byte=x=>Math.round(255*clamp(x/255));
const gauss=x=>Math.exp(-x*x);
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const mix=(a,b,t)=>a+(b-a)*t;
const rad=2880/Math.PI;
const tau=2*Math.PI;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=p=>{const d=Math.hypot(...p);return p.map(n=>n/d);};
const at=[62,1020]; // spindle height and backset
const sides={
  wc:{eye:[-454,1500,124],width:749,left:3913,right:4064},
  quarto:{eye:[5,1500,645],width:731,left:-7,right:774},
  preview:{eye:[-160,1185,440],width:749},
};
function project(side,x,y,z){
  const [a,b,c]=sides[side].eye;
  const u=x-a,v=b-y,w=c-z;
  if(side==='preview')return [266+885*(u/w-286/440),235+885*(v/w-197/440)];
  const px=side==='wc'?2880+rad*(Math.atan2(u,-w)-.547):rad*Math.atan2(u,w);
  return [px,1440+rad*Math.atan2(v,Math.hypot(u,w))];
}
function plane(side,px,py){
  const [a,b,c]=sides[side].eye;
  if(side==='preview')return [126+(px-266)*c/885,988-(py-235)*c/885];
  const u=side==='wc'?-c*Math.tan((px-2880)/rad+.547):c*Math.tan(px/rad);
  return [a+u,b-Math.hypot(u,c)*Math.tan((py-1440)/rad)];
}
const raw=(width,height,channels=4)=>({raw:{width,height,channels}});
async function save(piece,id,pixels){
  const {width,height}=doorRects[piece];
  return sharp(pixels,raw(width,height)).webp({quality:97,alphaQuality:100,smartSubsample:true}).toFile('public'+doorPatch(piece,id));
}

// Texture the leaf using the catalogue grain and joints. Omit the
// stock hardware on the samples, so each finish accepts all three levers.
async function surface(id){
  const oak=id==='porta-berna-natural', original=id==='original';
  const {face,hardware}=profiles[original?'porta-berna-natural':id];
  const file=products.find(p=>p.id===(original?'porta-berna-natural':id)).image;
  const texture=face && await sharp(file.replace('assets/','public/catalog/')).removeAlpha().raw().toBuffer({resolveWithObject:true});
  return function wood(u,v){
    if(!texture)return [241,239,235];
    const {info,data}=texture;
    const [x0,y0,x1,y1]=face;
    const [end,lo,hi,shift]=hardware;
    const x=mix(x0,x1,clamp(u)),y=mix(y0,y1,clamp(v));
    const i=3*(Math.floor(x)+info.width*Math.floor(y));
    const mask=smooth((end+52-x)/52)*smooth((y-lo+48)/48)*smooth((hi+48-y)/48);
    const value=k=>mix(data[i+k],data[i+k+3*shift],mask);
    if(original){
      // Warm, plain veneer of the original jamb, without the Berna grooves.
      const grain=gauss((value(1)-165)/46)*(value(1)-165)*.25;
      return [181+grain,103+grain,50+grain];
    }
    return oak?[value(0),value(1),value(2)]:[value(0)*.9,value(1)*.92,value(2)*.94];
  };
}
async function leaf(piece,id,wood){
  const inner=piece==='folha-wc', side=inner?'wc':'quarto';
  const {width,height,left,top}=doorRects[piece];
  const {left:start,right:end,width:span}=sides[side];
  const pixels=Buffer.alloc(width*height*4);
  const channel=piece==='canto-quarto'?5760:0;
  for(let col=0;col<width;col++){
    const x=left+col-channel;
    if(x<start||x>=end)continue;
    const [u]=plane(side,x+.5,1440);
    const t=clamp(u/span);
    const edge=Math.min(x-start+.5,end-x-.5);
    const shade=(inner ? .84 : .99)-.085*t-.08*Math.exp(-t*15)-.16*Math.exp((t-1)*21);
    const profile=.985-.76*Math.exp(-edge/2.1)+.095*gauss((edge-4)/1.35);
    const view=inner?[1.015,.949,.857]:[1,.965,.91];
    const head=project(side,u,inner?2100:2178,0)[1];
    // Match the photographed threshold and keep a fine, shaded undercut.
    const bottom=project(side,u,9,0)[1]-(inner?0:112*t*t);
    const topHeight=plane(side,x+.5,head)[1],leafHeight=topHeight-plane(side,x+.5,bottom)[1];
    const n=inner?10:2;
    const samples=Array.from({length:n},(_,j)=>{
      const px=x+(j+.5)/n;
      return [clamp(plane(side,px,1440)[0]/span),Math.hypot(plane(side,px,1440)[0]-sides[side].eye[0],sides[side].eye[2])];
    });
    for(let row=0;row<height;row++){
      const y=top+row+.5,i=4*(row*width+col);
      const above=y-head,below=bottom-y;
      if(above<-.5||below< -4)continue;
      if(below<0){pixels[i+3]=byte(132*clamp(1+below/4));continue;}
      const v=clamp((topHeight-plane(side,x+.5,y)[1])/leafHeight);
      const rgb=[0,0,0];
      // Average across the horizontal footprint at the grazing WC angle.
      for(let j=0;j<n;j++){
        const [s,dist]=samples[j];
        const sy=(y-1440+((j*7)%n+.5)/n-.5)/rad;
        const color=wood(s,inner?(600+dist*Math.tan(sy))/2091:v);
        for(let k=0;k<3;k++)rgb[k]+=color[k]/n;
      }
      const light=shade*profile*(1+.085*gauss((v-.26)/.34)-.19*v**3-.17*Math.exp(-v*26))*
        (1-.7*Math.exp(-above/2)-.7*Math.exp(-below/2));
      for(let k=0;k<3;k++)pixels[i+k]=byte(rgb[k]*view[k]*light);
      pixels[i+3]=byte(255*clamp(above+.5));
    }
  }
  await save(piece,id,pixels);
}

// Turned escutcheons with a rolled edge. The Sara is a mitred tube,
// the Arosa sweeps outwards and flares at the free end.
function hardware(gold,draw){
  function loft(rings,axis,slot=false){
    const steps=144;
    let last;
    for(const [d,r,h=r,z=0,tilt=0] of rings){
      const row=[];
      for(let j=0;j<=steps;j++){
        const angle=tau*j/steps,s=Math.sin(angle),c=Math.cos(angle);
        row.push(axis==='z'?[at[0]+r*c,at[1]+h*s+z,d]:[at[0]+d+c*tilt,at[1]+s*h,z+r*c]);
        if(last&&j){
          draw(last[j-1],last[j],row[j],slot);
          draw(last[j-1],row[j],row[j-1],slot);
        }
      }
      last=row;
    }
  }
  for(const z of [0,-90]){
    const radius=gold?27:26;
    loft([[0,25],[.8,26],[1.5,radius],[6.8,radius],[7.6,radius-.32],[8.2,radius-1.1],
      [8.4,radius-2],[8.5,0]].map(([d,r])=>[d,r,r,z]),'z',z===-90);
  }
  loft([[8,16],[9.2,15.8],[10,15],[10.45,14.4],[10.5,12],[11.3,12],[11.7,11.4],[12,10.5]],'z');
  if(!gold){
    // Identical ellipse for the two faces of the mitre.
    const tube=9.6;
    const run=[[12,tube],[40,tube]];
    for(let i=0;i<144;i++){
      const cut=(j,d)=>[at[0]+tube*Math.cos(tau*j/144),at[1]+tube*Math.sin(tau*j/144),d===40?40:57-tube*Math.cos(tau*j/144)];
      draw(cut(i,40),cut(i+1,40),cut(i+1,57));
      draw(cut(i,40),cut(i+1,57),cut(i,57));
    }
    loft(run,'z');
    loft([[0,tube,tube,57,-tube],[119,tube,tube,57],[123.9,tube,tube,57],
      [124.65,9.3,9.3,57],[125,8.5,8.5,57],[125,0,0,57]],'x');
  }else{
    loft([[12,10.7],[18,10.9],[25,11.5],[30,12.2],[36,12.4],[40,11.8],[44,10.2],[48,7.3],[50,3],[50.3,0]],'z');
    const rings=[];
    for(let k=0;k<=110;k++){
      const t=k/110,flare=t*t*t,neck=Math.exp(-t*7);
      rings.push([130*t,6.8+6*neck+2.7*flare,7.7+4.4*neck+5.4*flare,
        37.5+17*t+8*Math.sin(t*Math.PI),-2.8*t]);
    }
    rings.push([131,9,12.5,54.5,-2.8],[131.3,7.8,11.8,54.5,-2.8],[131.3,0,0,54.5,-2.8]);
    loft(rings,'x');
  }
}

function metal(normal,view,finish,brushing){
  const c=Math.abs(dot(normal,view));
  const [x,y,z]=normal.map((n,k)=>2*dot(normal,view)*n-view[k]);
  // The window, ceiling, dark mirror frame and warm floor in the reflected room.
  const window=gauss((.72*x-.69*z+.18)/.21)*smooth((y+.34)*3.1);
  const ceiling=gauss((y-.74)/.19);
  const reveal=gauss((x+.42*z-.11)/.10);
  const rail=gauss((y+.15)/.17);
  const light=(.56+.25*y+.095*x+.08*z+.66*ceiling+.93*window+.58*reveal-.26*rail);
  const rim=(1-c)**3;
  const dark=finish==='puxador-sara-preto', gold=finish==='v5-handle-arosa-gold';
  const base=dark?[22,21,21]:gold?[158,126,77]:[140,139,134];
  return base.map((v,k)=>{
    const glow=gold ? .16+.74*Math.max(0,light):Math.max(0,light);
    const shine=dark?glow**3*6:Math.max(0,glow-.78)*(gold?53:43);
    const val=v*(.28+glow*.92+brushing)+shine+rim*(dark?24:56)+Math.max(-y,0)*[13,3,0][k];
    return val>222?222+33*(1-Math.exp((222-val)/33)):val;
  });
}

// Render at subpixel resolution on the sphere using the depth of the
// individual triangles. The small alpha-only shadows tint the chosen veneer.
async function fitting(side,id){
  const preview=side==='preview',piece='manete-'+side;
  const rect=preview?{width:552,height:480,left:0,top:0}:doorRects[piece];
  const {left,top,width,height}=rect,eye=sides[side].eye;
  const gold=id==='v5-handle-arosa-gold';
  const ss=preview?2:4,w=width*ss,h=height*ss;
  const pixels=Buffer.alloc(w*h*4);
  const depths=new Float32Array(w*h).fill(Infinity);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const [u,v]=plane(side,left+(i+.5)/ss,top+(j+.5)/ss);
    const x=u-at[0],y=v-at[1],p=(j*w+i)*4;
    const rose=Math.min(Math.hypot(x-1,y+2),Math.hypot(x-1,y+92));
    const shade=.52*gauss(Math.max(0,rose-25)/4.2)+.18*gauss(rose/38)+
      .31*gauss(Math.hypot(x-7,y+16)/15)+.25*gauss(Math.hypot(x-10,y+32)/23)+
      .23*gauss(Math.hypot(x-mix(11,gold?141:136,clamp((x-11)/126)),y+39+.038*x)/21);
    if(preview){
      const base=1-.065*(i/w)-.04*(j/h)-.028*gauss((j/h-.85)/.32);
      for(let k=0;k<3;k++)pixels[p+k]=byte([228,214,196][k]*base);
      pixels[p+3]=255;
    }
    if(!preview&&(u<0||u>sides[side].width))continue;
    if(preview)for(let k=0;k<3;k++)pixels[p+k]*=1-.78*clamp(shade);
    else pixels[p+3]=byte(255*shade);
  }
  const screen=p=>{
    const [x,y]=project(side,...p);
    return [(x-left)*ss-.5,(y-top)*ss-.5];
  };
  hardware(gold,(a,b,c,slot)=>{
    const [ax,ay]=screen(a),[bx,by]=screen(b),[cx,cy]=screen(c);
    const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
    if(Math.abs(det)<.00001)return;
    const d=b.map((v,k)=>v-a[k]),e=c.map((v,k)=>v-a[k]);
    const n=unit([d[1]*e[2]-d[2]*e[1],d[2]*e[0]-d[0]*e[2],d[0]*e[1]-d[1]*e[0]]);
    const right=Math.min(w-1,Math.max(ax,bx,cx)),bottom=Math.min(h-1,Math.max(ay,by,cy));
    for(let y=Math.max(0,Math.ceil(Math.min(ay,by,cy)));y<=bottom;y++){
      for(let x=Math.max(0,Math.ceil(Math.min(ax,bx,cx)));x<=right;x++){
        const m=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det;
        const t=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/det;
        if(m<0||t<0||m+t>1)continue;
        const point=a.map((v,k)=>v+m*d[k]+t*e[k]);
        const ray=eye.map((v,k)=>v-point[k]);
        const depth=dot(ray,ray),index=x+y*w;
        if(depth>depths[index])continue;
        depths[index]=depth;
        const u=point[0]-at[0],v=point[1]-at[1];
        const striation=.025*Math.sin(v*19+point[2]*12+.9*Math.sin(u));
        const color=metal(n,unit(ray),id,striation);
        if(slot && point[2]>=8.38){
          const hole=Math.min(Math.hypot(u,v+85)-4,Math.hypot(u,v+85+clamp((-v-85)/14)*14)-2.4);
          if(hole<0)color.splice(0,3,19,15,12);
          else if(hole<.8)for(let k=0;k<3;k++)color[k]*=.54;
        }
        for(let k=0;k<3;k++)pixels[4*index+k]=byte(color[k]);
        pixels[4*index+3]=255;
      }
    }
  });
  const result=sharp(pixels,raw(w,h)).resize(width,height);
  if(preview)return result.webp({quality:95}).toFile('public'+handlePreview(id));
  return save(piece,id,await result.raw().toBuffer());
}

for(const id of ['original',...Object.keys(profiles)]){
  const wood=await surface(id);
  for(const piece of ['folha-wc','folha-quarto','canto-quarto'])await leaf(piece,id,wood);
}
for(const id of Object.keys(bathHandles))for(const side of Object.keys(sides))await fitting(side,id);
