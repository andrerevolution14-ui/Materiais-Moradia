// Bake small transparent door layers for the kitchen material configurator.
// Coordinates refer to the open door in the 5760 × 2880 panorama.
import {mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {atelierUrl} from '../lib/atelier.js';
import {kitchenDoorRect as rect,doorColors,kitchenDoorLayer,kitchenDoorSample} from '../lib/kitchenDoor.js';

const {width,height}=rect;
const {data:oak,info}=await sharp('scripts/variants/cozinha-porta/referencia.png').raw().toBuffer({resolveWithObject:true});
const {width:cols,height:rows}=info;
if(cols!==862 || rows!==1825 || info.channels!==3) throw new Error('Verifica as dimensões da referência da porta.');
const mix=(a,b,t)=>a+(b-a)*t;
const ramp=(x,a,b)=>Math.max(0,Math.min(1,(x-a)/(b-a)));
const byte=v=>Math.max(0,Math.min(255,Math.round(v)));
const index=(x,y)=>(y*cols+x)*3;
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));

// The lever and its rose are photographed together. Retain even the bright
// reflection along the cylinder, which a luminance key would recolour.
function fitting(x,y,padding=0) {
  const rose=Math.hypot(x-716.5,y-953.6)-18.1;
  const lever=Math.max(628.6-x,x-711,Math.abs(y-954.4-.032*(x-630))-6.5);
  return ramp(Math.min(rose,lever)-padding,.75,-.75);
}

// Isolate the incident light for the lacquered finishes. A normalised blur
// excludes the hardware and the room so neither can bleed across the edges.
async function lighting() {
  const field=Buffer.alloc(oak.length);
  for(let y=178;y<=1584;y++)for(let x=198;x<=762;x++) {
    const v=(y-225)/1280;
    if(x<199+6*v || x>760-12*v || y<228-(x-198)*.084 || y>1501+(x-204)*.145 || fitting(x,y,1)) continue;
    const i=index(x,y);
    field[i]=oak[i+1];
    field[i+1]=255;
  }
  const blurred=sigma=>sharp(field,{raw:{width:cols,height:rows,channels:3}}).blur(sigma).raw().toBuffer();
  const [broad,fine]=await Promise.all([blurred(19),blurred(4)]);
  const result=new Float32Array(cols*rows);
  for(let y=178;y<=1584;y++)for(let x=198;x<=762;x++) {
    const i=index(x,y);
    const diffuse=broad[i]*255/Math.max(1,broad[i+1]);
    // Use the narrow field for the cast shadow and mottled sun only.
    const blend=Math.max(ramp(x,352,290)*.62,ramp(x,602,645)*ramp(y,928,955)*ramp(y,1022,989));
    result[i/3]=mix(diffuse,fine[i]*255/Math.max(1,fine[i+1]),blend*ramp(fine[i+1],18,90));
  }
  return result;
}
const light=await lighting();
const grain=new Set(['porta-lisa-nogueira','porta-turim-carvalho','porta-viena-cinza']);

// Apply finishes before projection, keeping the wood grain on wood only.
// The edge, the small latch plate and the contact shadow sit outside the
// smoothed lighting pass. The jamb remains fixed when the leaf changes.
function finish(id) {
  if(id==='porta-lisa-carvalho') return oak;
  const base=rgb(doorColors[id]), wood=grain.has(id), data=Buffer.from(oak);
  for(let y=178;y<=1584;y++)for(let x=197;x<=774;x++){
    const i=index(x,y), metal=fitting(x,y);
    if(metal===1) continue;
    const right=762-(y-178)*.008;
    if(x>right+10.5 || x<197+(y-225)*.005) continue;
    const latch=ramp(Math.hypot((x-right-6.1)*4,y-954),17,12);
    const edge=Math.max(ramp(x-right,-4,-1),ramp(x-(197+(y-225)*.005),4,0));
    const value=mix(light[i/3],oak[i+1],wood ? 1 : Math.max(.024,edge));
    const direct=Math.max(0,value-151);
    for(let k=0;k<3;k++){
      // Pale oak is whitewashed, with a cooler undertone than sand.
      const channel=(id==='porta-turim-carvalho' ? [224,212,191] : base)[k]*[1.015,.95,.87][k];
      const tinted=channel*value/142+(1-channel/255)*direct*[1.22,1,.77][k];
      // Roll off sunlit whites instead of clipping the projected light.
      const tone=tinted<227?tinted:227+28*(1-Math.exp((227-tinted)/28));
      const bevel=14*ramp(y-(225.7-(x-198)*.084),3,0)+18*ramp(Math.abs(x-right+1.6),1.6,0);
      data[i+k]=byte(mix(tone+bevel,mix(oak[i+k],oak[i+1]*.72,latch),Math.max(metal,latch)));
    }
  }
  return data;
}

// The pivot tracks the same curved jamb as the door. Place three 96 mm
// barrels on a 2.1 m leaf, with equal physical spacing in the door plane.
const jamb=y=>54.1-.94*Math.sin((y-60)*Math.PI/542);
const focal=2880/Math.PI, horizon=1440-rect.top;
const topY=Math.tan((61.6-horizon)/focal),bottomY=Math.tan((574-horizon)/focal);
const hinges=[.12,.5,.88].map(t=>{
  const pitch=Math.atan(mix(topY,bottomY,t));
  const scale=focal*(bottomY-topY)/2100;
  return {y:horizon+pitch*focal, tilt:Math.sin(pitch),
    radius:8.5*scale*Math.cos(pitch), half:48*scale*Math.cos(pitch)**2};
});
const bell=x=>Math.exp(-x*x);

// Sample the satin black barrel, its bearing and its shadow at the same
// subpixel position as the leaf. The mounting leaves sit inside the reveal.
function hingeAt(x,y,left) {
  const h=hinges.find(h=>Math.abs(y-h.y)<h.half+6);
  if(!h) return null;
  const dx=x-left-.15, u=dx/h.radius;
  const normal=Math.sqrt(Math.max(0,1-u*u));
  const v=(y-h.y+h.tilt*normal*h.radius)/h.half;
  const end=(1-Math.abs(v))*h.half;
  const shadow=.46*bell((dx-1.6)/3.2)*bell(Math.max(0,Math.abs(y-h.y-1.2)-h.half+.5)/2);
  if(Math.abs(u)>1 || end<-.1) return {shadow};
  // A narrow reflection from the window wraps around the cylinder.
  const light=1+.22*bell((y-335)/85);
  const ring=Math.abs(v*h.half);
  const glint=light*(116*bell((u+.42)/.26)+35*bell((u-.85)/.14));
  const cap=1-ramp(end,.1,.85);
  const value=(20+15*normal+glint+cap*(v<0?43:6)+42*bell((ring-.94)/.38))
    *(1-.75*bell(ring/.47))*(1-.65*cap*Math.abs(u));
  return {metal:[value*1.08,value,value*.91]};
}

// Match both edges of the recess and the curved equirectangular silhouette.
// Include the thickness of the free edge, stopping before the neighbouring unit.
function project(x,y) {
  const left=jamb(y);
  const right=285.5+1.52*Math.sin((y-45)*Math.PI/559);
  const u=Math.min(1,Math.max(0,(x-left)/(right-left)));
  const top=61.6-20.7*u+2.6*u*u;
  const bottom=574+34*u-2.6*u*u;
  const side=Math.max(0,x-right);
  const v=(y-top)/(bottom-top);
  const sx=mix(197.5+6.9*v,762-11.2*v,u)+side*2.35+Math.min(0,x-left)*2.35;
  const sy=mix(225.6-47.4*u,1504+79.1*u,v);
  const alpha=ramp(x,47,49)*ramp(x,300,297)*ramp(y-top,-.8+side*.37,.1+side*.37)
    *ramp(y-bottom,1.4-side*.68,.55-side*.68);
  return {sx,sy,alpha,hinge:x<64 ? hingeAt(x,y,left) : null};
}

function render(source) {
  const frame=Buffer.alloc(width*height*4);
  // Integrate subpixels in premultiplied alpha to avoid jagged outlines.
  for(let y=42;y<=607;y++)for(let x=47;x<=300;x++){
    const sum=[0,0,0];
    let coverage=0;
    for(const dy of [-1/3,0,1/3])for(const dx of [-1/3,0,1/3]){
      const {sx,sy,alpha,hinge}=project(x+dx,y+dy);
      if(!alpha) continue;
      const ix=Math.floor(sx),iy=Math.floor(sy),i=index(ix,iy),j=i+cols*3;
      for(let k=0;k<3;k++) {
        const a=mix(source[i+k],source[i+3+k],sx-ix);
        const b=mix(source[j+k],source[j+3+k],sx-ix);
        const surface=mix(a,b,sy-iy);
        sum[k]+=alpha*(hinge?.metal?.[k] ?? surface*(1-(hinge?.shadow ?? 0)));
      }
      coverage+=alpha;
    }
    if(!coverage) continue;
    const dest=(y*width+x)*4;
    for(let k=0;k<3;k++)frame[dest+k]=byte(sum[k]/coverage);
    frame[dest+3]=byte(255*coverage/9);
  }
  return sharp(frame,{raw:{width,height,channels:4}});
}
mkdirSync('public/pano/ia/cozinha/atelier',{recursive:true});
mkdirSync('public/catalog/previews',{recursive:true});
for(const id of Object.keys(doorColors)){
  const source=finish(id);
  await render(source).webp({lossless:true,effort:5}).toFile('public'+atelierUrl(kitchenDoorLayer(id)));
  await sharp(source,{raw:{width:cols,height:rows,channels:3}})
    .extract({left:354,top:850,width:396,height:230})
    .webp({quality:95}).toFile('public'+kitchenDoorSample(id));
}
