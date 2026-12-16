import {plate,sample as studioPixel} from './atelier-modelos.mjs';
import {placeBowl} from './banho-cubas.mjs';
// node scripts/banho-principal.mjs [walls|floor|door|vanity|toilet|shower]
// Reproject the existing catalogue in wc_f2. Positions are measured on the
// native 5760 x 2880 sphere. Each material can be loaded independently.
import {extraCabinets,wetTiles,preview,wallIds,marbleWalls} from '../lib/materials.js';
import {deckReader} from './vanity-deck.mjs';
import {glassDetail} from './vidro.mjs';
import sharp from 'sharp';
import {mkdirSync} from 'node:fs';
import {mainBathRect} from '../lib/mainBathroom.js';
import {profiles as pans,references,curve} from './banho-suite-sanita.mjs';
import {optics,finish,reflect} from './banho-suite-resguardo.mjs';
import {bathroomPatch,basinModels,isInsetBasin,screenModels} from '../lib/suiteBathroom.js';
import {neutralDoor,whiteDoor} from '../lib/doorFinishes.js';
import {bathHandles} from '../lib/suiteDoors.js';
import {atelierUrl} from '../lib/atelier.js';
import {shadePlaster} from '../lib/plaster.js';
import scope from '../data/scope.json' with {type:'json'};
import {matte,W,H} from './banho-suite-outline.mjs';
import {tile,wallRay,lintelRay,wallPaths,floorPath,mirror,reflection,ceilingPaths} from './banho-principal-paredes.mjs';
import {reference,relief} from './banho-suite-luz.mjs';
import {sampleTiles} from './bathroom-tiles.mjs';
import {vanityMaterial} from './banho-suite-movel.mjs';
import {profiles,texture} from './banho-suite-base-duche.mjs';

const scene='wc_f2', options=scope.options;
const include=name=>process.argv.length===2||process.argv.slice(2).includes(name);
const area=part=>mainBathRect(scene,part);
const file=(part,product)=>'public'+atelierUrl({scene,part,product});
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const byte=x=>Math.round(clamp(x,0,255));
const bell=t=>Math.exp(-t*t);
const mix=(a,b,t)=>a+(b-a)*t;
const f=H/Math.PI,slope=y=>Math.tan((y-H/2)/f);
const ellipse=(x,y,w,h)=>'M'+(x-w)+' '+y+'a'+w+' '+h+' 0 1 0 '+2*w+' 0a'+w+' '+h+' 0 1 0 '+(-2*w)+' 0Z';
const image=(data,width,height,channels=4)=>sharp(data,{raw:{width,height,channels}});
const sample=(data,w,x,y)=>{const i=(Math.floor(y)*w+Math.floor(x))*3;return [data[i],data[i+1],data[i+2]]};
const photo=await sharp('public/pano/hd/wc_f2.webp').removeAlpha().raw().toBuffer();
const at=(x,y)=>sample(photo,W,x,y);
const rect=(left,top,width,height)=>({left,top,width,height});
const mask=(part,paths,cut=[])=>matte(paths,cut,area(part));
const color=(out,i,rgb,a=1)=>{
  for(let k=0;k<3;k++)out[i*4+k]=byte(rgb[k]);
  out[i*4+3]=byte(a*255);
};
function raster(part,fn){
  const {left,top,width,height}=area(part);
  const out=Buffer.alloc(width*height*4);
  for(let i=0;i<width*height;i++)fn(out,i,left+i%width+.5,top+Math.floor(i/width)+.5);
  return out;
}
async function save(part,id,out,quality){
  const {width,height}=area(part);
  const params=quality?{quality,smartSubsample:true,alphaQuality:100}:{lossless:true};
  const info=await image(out,width,height).webp(params).toFile(file(part,id));
  console.log(part,id,Math.round(info.size/1024)+' KiB');
}
sharp.cache(false);
mkdirSync('public/pano/ia/wc_f2/atelier',{recursive:true});

const mirrorDoor='M2092 1287 L2153 1288 V1585 H2092Z';
const joints=['M2586 995 H2589 V1570 H2586Z','M2934 1103 H2938 V1844 H2934Z'];
const niche=['M3099 1478 L3399 1480 V1587 L3099 1572Z','M2871 1473 L2935 1473 V1542 L2871 1548Z'];
const vanity='M2169 1780 L2279 1777 L2579 1753 L2712 1823 V1835 L2702 1838 V1846 L2709 1846 L2707 2064 Q2442 2144 2172 2143Z';
const basin='M2270 1753 C2271 1733 2354 1719 2462 1716 C2532 1713 2586 1728 2582 1745 C2571 1801 2528 1829 2462 1838 C2346 1858 2296 1831 2270 1753Z';
const pan='M2756 1848 L2848 1823 L2854 1823 L2867 1828 L2894 1821 C2912 1836 3008 1862 3013 1885 C3005 1973 2993 1975 2930 2013 C2893 2021 2799 1981 2782 1961 Q2758 1927 2756 1848Z';
const oldHead=[ellipse(3182,1186,48,17),'M3176 1176 L3176 1109 Q3161 1107 3174 1101 Q3191 1097 3193 1104 L3184 1110 V1178Z',
  'M2905 1220 V1175 Q2887 1168 2909 1165 Q2924 1169 2911 1175 V1220Z','M2934 1219 Q2873 1214 2869 1230 Q2871 1251 2934 1244Z'];
const oldColumn=[...oldHead,ellipse(2993,1575,15,22),
  'M3001 1579 L3009 1586 V1606 H3004Z M3031 1470 L3038 1469 L3039 1554 L3044 1562 V1575 L3032 1574 L3032 1570 L3022 1584 H3018 L3019 1567 L3030 1566 V1542 H3017 V1532 H3031Z',
  'M3027 1567 C3022 1662 3000 1750 3040 1757 C3073 1757 3043 1600 3042 1561 L3037 1561 C3046 1650 3066 1750 3040 1753 C3006 1750 3028 1662 3031 1567Z'];
const glassLine='M3374 1027 H3376 L3374 2016 H3371Z';
const leaf={
  left:'M0 329 C147 397 311 602 382 825 Q801 749 1243 872 L1244 2381 L1221 2386 L1129 2306 L1118 2305 L1118 1081 L1130 1067 V958 Q773 888 391 942 L391 1073 H426 L425 2328 L391 2378 L391 2413 C324 2580 280 2661 0 2737Z',
  right:'M5167 259 L5255 204 Q5500 224 5760 336 V2738 Q5515 2780 5253 2794 L5167 2772Z',
  mirror:mirrorDoor,
};
const metal={
  left:'M0 2526 Q98 2476 177 2381 Q183 2374 194 2377 L236 2388 Q248 2392 241 2402 Q159 2508 29 2576 L0 2571Z',
  right:'M5484 2543 Q5503 2521 5645 2471 Q5683 2464 5702 2482 Q5707 2503 5665 2521 L5737 2543 L5760 2530 V2568 L5735 2579 Q5675 2565 5610 2545 Q5533 2575 5514 2566Z',
  mirror:'M2102 1549 L2125 1550 Q2132 1534 2142 1550 L2135 1563 L2126 1554 H2102Z',
};
const ceilingMask=await matte(ceilingPaths,[...oldHead,...joints,glassLine]);
if(include('walls')){
  await image(ceilingMask,W,H,1).resize(W/2,H/2).greyscale().png().toFile('public/pano/plaster/wc_f2.png');
}

// Crossings at 0/360°, and the third, reflected face, are separate small
// textures. Keep real grain and highlights and avoid tinting the landing.
async function doors(){
  for(const side of ['left','right','mirror']){
    const part='door-'+side,handle='handle-'+side;
    const alpha=await mask(part,[leaf[side]],[metal[side]]);
    const grip=await mask(handle,[metal[side]]);
    const surface=raster(part,(out,i,x,y)=>{
      if(!alpha[i])return;
      const [r,g,b]=at(x,y);
      const light=(.3*r+.6*g+.1*b)/133;
      color(out,i,[174,170,164].map(c=>c*light),alpha[i]/255);
    });
    await save(part,neutralDoor,surface,94);
    // Filter the albedo of the timber within the cutout, leaving the edge
    // and the independent handle at the original resolution.
    const {width,height}=area(part);
    const smooth=await image(surface,width,height).blur(4).raw().toBuffer();
    for(let p=0;p<surface.length;p+=4)if(surface[p+3]){
      const l=mix(surface[p+1],smooth[p+1],.92);
      for(let k=0;k<3;k++)surface[p+k]=byte(l>158?223+31*(1-Math.exp((158-l)/30)):1.41*l);
    }
    await save(part,whiteDoor,surface,94);
    for(const [id,m] of Object.entries(bathHandles)){
      const handleImage=raster(handle,(out,i,x,y)=>{
        if(!grip[i])return;
        const [r,g,b]=at(x,y),l=.3*r+.6*g+.1*b;
        const shade=.27+.57*Math.min(1,l/48)+.22*Math.min(1,l/85);
        color(out,i,m.swatch.map(c=>c*shade+Math.max(0,l-60)*.78),grip[i]/255);
      });
      await save(handle,id,handleImage);
    }
  }
}

if(include('door'))await doors();

// Dark metal is segmented from the original within each fixture's footprint.
// An outline alone leaves white islands between the hose and its shadow.
const metalAt=luma=>clamp((164-luma)/75);
const fixtures=[
  [2359,1619,2420,1686],[2427,1617,2472,1681],[2524,1591,2571,1641],
  [2751,1575,2846,1656],[2913,1776,2922,1840],
  [4090,1519,4172,1569],[4302,1545,4407,1614],
  [2235,1451,2250,1467],[2288,1451,2304,1467],
];
async function wallForeground(){
  const original=await mask('basin',[basin]);
  await save('basin','original',raster('basin',(out,i,x,y)=>color(out,i,at(x,y).map(c=>mix(c,at(x,y)[1],.91)),original[i]/255)));
  await save('shower-tap','original',raster('shower-tap',(out,i,x,y)=>{
    if(!((x>2974&&x<3058&&y>1466&&y<1760)||
         (x>3130&&x<3233&&y>1097&&y<1208)||
         (x>2866&&x<2934&&y>1162&&y<1250)))return;
    const c=at(x,y);
    const a=y<1260?clamp((129-c[1])/39):metalAt(c[1]);
    if(a)color(out,i,c,a);
  }));
}

const referenceImage='scripts/variants/banho-principal/luz.png';
const camera={path:referenceImage,width:1376,height:900,f:545,yaw:0,pitch:-.196,level:158};
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const line=(offset,step,half)=>clamp((half-Math.abs(offset))/step+.5,0,Math.min(1,2*half/step));

// Directional light, contact with each cutout and the warm recessed strip.
// Heights are measured on the wall, so a change of material cannot move a shadow.
function illumination(x,y,ray,height,t,ref,above,sampleLight){
  const {face,along,length}=ray;
  const edge=above?Math.abs(.488-along):Math.min(Math.abs(along),Math.abs(length-along));
  const occlusion=1-.075*Math.exp(-edge/.085)-.12*Math.exp(-edge/.009);
  const ceiling=(face===0?2.15:2.56)-height;
  const depth=clamp(height/2.5);
  let fill=.72+.13*depth, glow=0, shadow=1;
  if(face===4){
    // Downlights reflected over the basin also illuminate the wall behind the camera.
    const spot=ref?0:bell((along-.32)/.44)+bell((along-1.11)/.44)+bell((along-2.22)/.48);
    fill+=.21*spot*bell((height-2.06)/.55);
  }
  if(face===0 || above)fill-=.08;
  if(face===3){
    const row=ref?1245-(x-2726)*.257:1177-.193*(x-3076)+.000177*(x-3076)**2;
    const strip=y-row;
    glow=smooth((strip+2)/3)*(.6*Math.exp(-Math.max(0,strip)/16)+.4*bell(strip/3.2));
  }
  if(!ref){
    if(x>2938 && x<3650){
      const X=Math.max(0,Math.abs(x-3249)-147),Y=Math.max(0,Math.abs(y-1529)-50);
      glow+=.105*Math.exp(-Math.hypot(X,Y)/25);
      shadow*=1-.15*Math.exp(-Math.hypot(X,Y)/2.6);
      shadow*=1-.18*bell((x-3001)/18)*bell((y-1590)/33);
    }
    if(x>2048 && x<2936){
      const lip=1586-.000054*(x-2080)**2;
      if(y>=lip-2)shadow*=1-.18*Math.exp(-Math.max(0,y-lip)/4);
      const plateY=y-1646+.128*(x-2800);
      shadow*=1-.28*bell((Math.max(0,Math.abs(x-2800)-40))/6)*bell(plateY/10)
        -.13*bell((x-2842)/5)*bell((plateY+26)/32);
      for(const cx of [2382,2449,2550])shadow*=1-.16*bell((x-cx-4)/18)*bell((y-1653)/22);
      shadow*=1-.4*bell((x-2178)/74)*bell((y-1974)/180)
        -.14*bell((x-2711)/12)*bell((y-1932)/103)
        -.09*bell((y-1776+.078*(x-2190))/39)*bell((x-2380)/198)
        -.19*bell((x-2764)/29)*bell((y-1912)/65);
    }
    if(x>4000&&x<4600){
      for(const [cx,cy] of [[4147,1544],[4373,1579]]){
        const h=y-cy;
        shadow*=1-.18*bell((x-cx-6)/23)*bell((h-17)/24)-.11*bell((x-cx-.14*h)/14)*bell((h-53)/35);
      }
    }
  }
  // Fade the reference before reaching occluded regions. In particular,
  // the light hidden by the countertop must remain continuous with both
  // the raised and the recessed basin.
  const behind=ref ? smooth((x-2090)/88) :
    1-smooth((y-1620)/110)*smooth((2760-x)/145);
  const bounce=mix(fill,sampleLight(x|0,t,fill),behind);
  const fall=1-.17*Math.exp(-Math.max(0,height)/.065)-.13*Math.exp(-Math.max(0,ceiling)/.035);
  return [clamp(bounce,.43,1.4)*shadow*fall*occlusion*(ref?.965:1),clamp(glow)];
}

async function walls(){
  const part='wall-tile', {width,height,top}=area(part);
  const omit=[...niche,...joints,pan,vanity];
  const [main,refl,skip]=await Promise.all([
    mask(part,wallPaths,[mirror,...omit]),
    mask(part,[reflection],[...omit,mirrorDoor]),
    mask(part,[...oldColumn,glassLine,basin,'M2245 1707 H2608 V1812 H2245Z']),
  ]);
  const n=width*height,alpha=Buffer.alloc(n),lit=Buffer.alloc(W*H);
  for(let i=0;i<n;i++)alpha[i]=Math.max(main[i],refl[i]);
  for(const [l,t,r,b] of fixtures){
    for(let y=t;y<b;y++)for(let x=l;x<r;x++){
      const i=(y-top)*width+x;
      alpha[i]=byte(alpha[i]*(1-metalAt(photo[(y*W+x)*3+1])));
    }
  }
  for(let i=0;i<n;i++)if(!skip[i])lit[top*W+i]=alpha[i];
  const [sampleLight,grain]=await Promise.all([
    reference(camera,lit,false),
    relief(false,[referenceImage,1194,148,118]),
  ]);
  const tan=Float64Array.from({length:height},(_,i)=>slope(top+i+.5));
  const rays=[x=>wallRay(x),x=>wallRay(x,true),lintelRay].map((fn,k)=>
    Array.from({length:width},(_,x)=>{
      if((!k&&(x<1245||x>5167))||(k===1&&(x<2048||x>2938))||(k===2&&x>1775&&x<5666))return null;
      return fn(x+.5);
    }));
  // The expensive projection and light field are common to all five finishes.
  const light=Buffer.alloc(n),glow=Buffer.alloc(n);
  const rayAt=(x,y,i)=>refl[i]?rays[1][x]:y<635&&rays[2][x]?rays[2][x]:rays[0][x];
  for(let i=0;i<n;i++){
    if(!alpha[i])continue;
    const x=i%width,k=i/width|0,y=top+k,ray=rayAt(x,y,i);
    const [intensity,led]=illumination(x+.5,y+.5,ray,1.5-tan[k]*ray.d,tan[k],!!refl[i],ray===rays[2][x],sampleLight);
    light[i]=byte(intensity*160);
    glow[i]=byte(led*255);
  }
  await tileFinishes(part,alpha,light,glow,grain,(x,y,i)=>{
    const {face,d,dd,du,u}=rayAt(x|0,y|0,i);
    const t=tan[i/width|0];
    return {face,u,v:1.5-t*d,du,dv:Math.hypot(t*dd,d*(1+t*t)/f)};
  });
}

// Project both surfaces with the same physical module and antialiased grout.
async function tileFinishes(part,alpha,light,glow,grain,project){
  const floor=part==='floor-wet';
  for(const id of floor?Object.keys(wetTiles):wallIds){
    const {w:tw,h:th}=floor?wetTiles[id]:{w:tile,h:tile};
    const {chips,polished,dim}=await sampleTiles(id,grain);
    if(floor)await image(chips[0][0],dim,dim,3).resize(288).webp({quality:92}).toFile('public'+preview(id));
    if(floor)await image(chips[0][0],dim,dim,3).resize(288).webp({quality:90})
      .toFile('public/catalog/previews/wc-f2-'+id+'.webp');
    const stone=!!marbleWalls[id],white=stone||/compacto|carrara|branco/.test(id);
    const tint=white?[1,1,1.005]:[1.022,1,.97];
    const out=raster(part,(rgba,i,x,y)=>{
      if(!alpha[i])return;
      const {face,u,v,du,dv}=project(x,y,i);
      const ix=Math.floor(u/tw),iy=Math.floor(v/th);
      const seed=Math.imul(8323+ix*13+iy*37+ix*iy*29+face*431,2654435761)>>>0;
      const lod=clamp(Math.round(Math.log2(dim*Math.max(du/tw,dv/th))),0,5);
      const side=dim>>lod;
      const texture=chips[(seed>>>2)%chips.length][lod];
      const s=u/tw-ix,t=v/th-iy;
      const tx=(stone?.79*s+.21*((ix*3+iy*5+19)%7)/6:seed&1?1-s:s)*(side-1);
      const ty=(stone?.79*t+.21*((iy*2+ix*3+13)%5)/4:seed&2?1-t:t)*(side-1);
      const x0=Math.min(side-2,tx|0),y0=Math.min(side-2,ty|0);
      const dx=tx-x0,dy=ty-y0,p=(y0*side+x0)*3;
      // Coverage in metres, antialiased by the local pixel footprint.
      const a=u-tw*Math.round(u/tw),b=v-th*Math.round(v/th);
      const joint=Math.max(line(a,du,.0013),line(b,dv,.0013));
      const lip=Math.max(line(a+.0021,du,.0009),line(b+.0021,dv,.0009));
      const recess=Math.max(line(a-.0019,du,.0007),line(b-.0019,dv,.0007));
      const base=light[i]/160*(1+.007*((seed%5)-2));
      const led=glow[i]/255;
      const shine=floor?(polished?.85:.22):polished?1.12:.92;
      for(let c=0;c<3;c++){
        const a=p+c,b=a+3*side;
        const col=mix(mix(texture[a],texture[a+3],dx),mix(texture[b],texture[b+3],dx),dy);
        const grout=stone?22+.69*col:floor?(id==='piso-marquina'?70:89+.26*col):157+.16*col;
        const value=(mix(col,grout,joint*.84)+26*lip-26*recess)*base*tint[c];
        const shade=value>228?255-27*Math.exp((228-value)/27):value;
        rgba[4*i+c]=byte(mix(shade,white?255:255-10*c,clamp(led*shine)));
      }
      rgba[4*i+3]=alpha[i];
    });
    await save(part,id,out,93);
  }
}

// Retain the recessed drain with the level shower. A raised tray is drawn
// later, above the ceramic and the drain, and below the glass.
const drain='M3007 1877 Q3048 1858 3082 1835 L3093 1839 Q3056 1865 3010 1887Z';
// Visible underside of the original floating WC, down to the reflected light.
const bowlFoot='M2756 1848 L2894 1821 C2912 1836 3008 1862 3013 1885 Q3013 1942 2990 1974 '+
  'Q2974 1993 2930 2012 C2898 2023 2836 1989 2792 1962 L2756 1930Z';
async function floorTiles(){
  const part='floor-wet', {width,height,top}=area(part);
  const alpha=await mask(part,[floorPath],[vanity,bowlFoot,drain]);
  const count=width*height;
  const light=Buffer.alloc(count),glow=Buffer.alloc(count);
  // Filter brightness and coverage together to transfer the cast shadows
  // without sampling the fixtures or retaining sharp marble veins.
  const weighted=Buffer.alloc(3*count);
  for(let i=0;i<count;i++){
    if(alpha[i]<250)continue;
    const green=photo[(top*W+i)*3+1];
    if(green<62)continue;
    weighted[3*i]=Math.min(224,green);
    weighted[3*i+1]=255;
    glow[i]=byte(255*smooth((green-233)/22));
  }
  const blurred=await image(weighted,width,height,3).blur(11).raw().toBuffer();
  const rays=Array.from({length:width},(_,x)=>{
    const a=(x+.5-H)/f+Math.PI/4;
    return {sin:Math.sin(a),cos:Math.cos(a),
      wall:x>=1246&&x<5167?wallRay(x+.5).d:Infinity};
  });
  const eye=1.5;
  const distances=Float64Array.from({length:height},(_,i)=>eye/slope(top+i+.5));
  for(let i=0;i<count;i++){
    if(!alpha[i])continue;
    const k=3*i;
    const x=i%width,y=i/width|0,d=distances[y];
    const l=blurred[k+1]?255*blurred[k]/blurred[k+1]:209;
    const gap=Math.max(0,rays[x].wall-d);
    const shadow=1-.095*Math.exp(-gap/.057)-.085*Math.exp(-gap/.009);
    light[i]=byte(160*clamp(l/237,.31,.98)*shadow);
  }
  // Intersect the ray with a single horizontal plane. The derivatives
  // stay finite under the camera and meet across the panorama seam.
  await tileFinishes(part,alpha,light,glow,undefined,(x,y,i)=>{
    const {sin,cos}=rays[x|0],d=distances[i/width|0];
    const step=(eye+d*d/eye)/f;
    return {face:5,u:d*sin+.234,v:d*cos+.52,
      du:Math.hypot(sin*step,cos*d/f),dv:Math.hypot(cos*step,sin*d/f)};
  });
}
if(include('floor'))await floorTiles();

if(include('walls'))await walls();
if(include('walls')||include('vanity')||include('shower'))await wallForeground();

// A shared counter line prevents drawer fronts from bleeding into the deck.
function deck(x){
  const u=clamp((x-2168)/544);
  const front=1890-67*u*u;
  const back=1754+26*clamp((2580-x)/410);
  return {u,back,front,bottom:2143-79*u*u};
}
async function furniture(){
  const part='bath-furniture';
  for(const id of [...options[part],...Object.keys(extraCabinets)]){
    const read=await vanityMaterial(id,'principal');
    const out=raster(part,(rgba,i,x,y)=>{
      const {u,front,bottom}=deck(x);
      const left=2169+3*clamp((y-1890)/250);
      const a=clamp(Math.min(x-left,2710-x,y-front-9,bottom-y)+.5);
      if(!a)return;
      // Preserve the material's milled grooves in angular coordinates.
      const v=clamp((slope(y)-slope(front+10))/(slope(bottom)-slope(front+10)));
      const shade=(.935+.09*u-.075*v)*(1-.265*Math.exp(-(y-front-9)/6))*
        (1-.15*bell((x-left)/2)-.24*bell((2710-x)/2)-.23*bell((bottom-y)/2));
      const rgb=read(u,v,false).map(c=>c*shade+7*bell((x-left-4)/2));
      color(rgba,i,rgb,a);
    });
    await save(part,id,out,97);
  }
  await basins();
}

async function basins(){
  const part='basin';
  // Close the small reveal behind the raised bowl. On a replacement wall
  // this area already contains continuous tiles and needs no repair.
  const reveal=await plate('real-principal');
  await save('basin-back','original',raster('basin-back',(out,i,x,y)=>{
    // The old bowl starts at y=1715. Preserve the marble above it,
    // including the soft shadow cast by the existing wall mixer.
    const a=clamp((y-1697)/17)*clamp((2602-x)/17)*clamp((x-2250)/17);
    if(!a)return;
    const stone=studioPixel(reveal,116+(x-2250)*.79,231+(y-1696)*.82);
    const edge=at(2255+(x-2250)*.99,1698);
    const t=clamp((y-1699)/21);
    const cast=13*bell((x-2380)/12)+9*bell((x-2465)/35);
    const tone=stone.map((c,k)=>mix(edge[k],[183,176,168][k]+(c-[196,187,178][k])*.83-cast,t));
    color(out,i,tone,a);
  }),97);
  for(const id of Object.keys(basinModels)){
    const raised=!isInsetBasin(id);
    const read=deckReader(raised?null:id,[[2169,1780],[2581,1753],[2712,1823],[2169,1890]]);
    const out=raster(part,(rgba,i,x,y)=>{
      const {u,back,front}=deck(x);
      const a=clamp(.5+Math.min(x-2167.7,2712.8-x,y-back,front+11-y,
        (y-1752.7-.515*(x-2580))*.89));
      if(!a)return;
      const lip=y-front;
      const rgb=lip>0?read.edge(u,lip/11):read(x,y);
      const light=lip>0?.81+.13*bell(lip/1.6)-.09*bell((lip-11)/1.8):
        (.93+.07*u)*(1-.18*Math.exp(-(y-back)/12)-.12*bell((x-2169)/14));
      color(rgba,i,rgb.map(c=>c*light),a);
    });
    if(raised)await placeBowl('principal',id,out,area(part));
    await save(part,id,out,97);
  }
}

// Scan each model's profile rather than rectangularly stretching its
// background. The independent lids meet the same ceramic lip on every pan.
async function toilets(){
  const top='M2756 1847 Q2823 1820 2894 1819 Q3021 1864 3015 1887';
  const rim='C3003 1927 2934 1949 2869 1925 Q2801 1900 2776 1872 L2756 1849Z';
  const shell='C3013 1964 2988 1998 2930 2015 C2892 2024 2800 1983 2781 1964 Q2756 1932 2756 1847Z';
  const step=part=>mask(part,[top+(part==='toilet'?shell:rim)]);
  const bounds=(w,buf,k,stride,cut)=>Array.from({length:w},(_,x)=>{
    let a=-1,b;
    for(let i=x;i<buf.length/stride;i+=w)if(buf[stride*i+k]>cut){if(a===-1)a=i/w|0;b=i/w|0;}
    return a<0?null:[a,b];
  });
  const targets=await Promise.all(['toilet','toilet-seat'].map(step));
  const edges=targets.map(b=>bounds(area('toilet').width,b,0,1,127));
  for(const [idx,part] of ['toilet','toilet-seat'].entries()){
    for(const id of options[part]){
      const name=references[part][id], {samples}=pans[name];
      const {data:src,info}=await sharp('scripts/variants/banho-suite/sanita/'+name+'.png').removeAlpha().raw().toBuffer({resolveWithObject:true});
      const [roof,seam,foot]=[1,2,3].map(k=>curve(samples,k));
      const out=raster(part,(rgba,i,x,y)=>{
        const alpha=targets[idx][i];if(!alpha)return;
        const col=clamp(i%290,19,272);
        const [start,end]=edges[idx][col], middle=edges[1][col][1];
        const sum=[0,0,0];
        for(const ox of [-.333,0,.333])for(const oy of [-.333,0,.333]){
          const u=mix(samples[0][0]+5,samples.at(-1)[0]-4,clamp((3015-x-ox)/259));
          const v=clamp(y+oy-1800,start,end);
          const ty=v<=middle ? mix(roof(u)+3,seam(u),clamp((v-start)/Math.max(1,middle-start))):
            mix(seam(u),foot(u)-5,clamp((v-middle)/Math.max(1,end-middle)));
          const rgb=sample(src,info.width,u,ty);
          for(let k=0;k<3;k++)sum[k]+=rgb[k]/9;
        }
        const light=.26*sum[0]+.65*sum[1]+.09*sum[2];
        color(rgba,i,sum.map(c=>mix(c,light,name==='studio'?.06:.9)),alpha/255);
      });
      await save(part,id,out);
    }
  }
}
if(include('vanity'))await furniture();
if(include('toilet'))await toilets();

// Front of the shower at the foot of the fixed glass. Both the tray
// and the fine clear seal use this exact curve at their shared edge.
const threshold=x=>2029-118*((x-3560)/622)**2;
const behindGlass=x=>1892-56*((x-3585)/504)**2;

async function trays(){
  const part='shower-tray';
  const excluded=await mask(part,[pan]);
  for(const id of options[part]){
    const model=profiles[id],read=await texture(model);
    const rise=model.rise*228;
    const out=raster(part,(rgba,i,x,y)=>{
      if(excluded[i]===255)return;
      const back=behindGlass(x)-rise,front=threshold(x),span=front-rise-back;
      const t=clamp((y-back)/span);
      const west=mix(3083,2936,t),east=mix(3731,3783,t);
      const u=clamp((x-west)/(east-west));
      const coverage=clamp(.5+Math.min(y-back,(x-west)*.48,(east-x)*.91,front+4-y));
      if(!coverage)return;
      const fold=clamp((y-front+rise)/(rise+4));
      // Leave space for the pan in the original reference, now on the
      // opposite side of the installation. Never sample its porcelain.
      const hidden=clamp((t-.20)/.28)*clamp((.46-u)/.46);
      const s=1-u;
      const tx=s-.199*hidden;
      const rgb=read(tx,t,fold);
      const shade=(1-.22*bell(u/.17)*bell((1-t)/.8)-.09*bell(u/.06)-.06*bell((1-u)/.04))*
        (1-.11*bell(t/.04)-.16*fold-.34*bell((1-fold)/.24));
      color(rgba,i,rgb.map((c,k)=>c*shade*[.955,.99,1.05][k]),coverage*(1-excluded[i]/255));
    });
    await save(part,id,out,98);
  }
}

async function showerHeads(){
  const cleanup='shower-clean',part='shower-tap';
  // Restore the ceiling and reflection independently of the tile patch.
  // Leave the ceiling rose in the original panorama only for the built-in set.
  const before=await mask(cleanup,oldColumn);
  const a=area(cleanup);
  const soft=await image(before,a.width,a.height,1).greyscale().erode(5).blur(1.4).raw().toBuffer();
  for(const id of ['original','ceiling']){
    const out=raster(cleanup,(rgba,i,x,y)=>{
      if(x>=2934&&x<2939)return;
      const reflected=x<2934;
      const border=reflected?1245-(x-2720)*.26:1157-.21515*(x-3074)+.0002043*(x-3074)**2;
      if(id==='ceiling' && y>=border)return;
      let rgb,alpha=soft[i]/255;
      if(y<1265){
        // Recreate the uninterrupted light strip across the removed head.
        // Sample along the fixture, never from another part of its silhouette.
        const outer=reflected ? clamp((x-2846)/18)*clamp((1263-y)/14)*clamp((y-1140)/12)
          : clamp((82-Math.abs(x-3182))/21)*clamp((1230-y)/18)*clamp((y-1080)/14);
        if(!outer)return;
        const tx=reflected?2828:3306;
        const ty=y+(tx-x)*(reflected?-.246:-.18+.000175*(x+tx-6148));
        const lo=at(tx,ty),hi=at(tx,ty+1);
        rgb=lo.map((c,k)=>mix(c,hi[k],ty%1));
        const plaster=clamp((border-y+2)/4);
        const buf=Uint8ClampedArray.from([...rgb,255]);
        shadePlaster(buf,[plaster*255]);
        rgb=buf.slice(0,3);
        alpha=outer;
      } else {
        if(!alpha)return;
        // Interpolate across the hose, inside the return by the niche.
        const left=at(2962,y),right=at(3068,y);
        rgb=left.map((c,k)=>mix(c,right[k],clamp((x-2962)/106)));
      }
      color(rgba,i,rgb,alpha);
    });
    await save(cleanup,id,out);
  }
  for(const id of options[part]){
    // Re-use the calibrated open column with its soft shadow. Fit its
    // fixing to the narrow return and repeat only the reflected head.
    const src=await sharp('public'+bathroomPatch(part,id,true)).ensureAlpha().raw().toBuffer();
    const out=raster(part,(rgba,i,x,y)=>{
      const reflected=x<2934;
      if(x>=2934&&x<2940)return;
      const u=reflected ? 133+(2910-x)/.68 : 133+(x-3012)/.895;
      const v=reflected ? 69+(y-1234)/.76 : 69+(y-1210)/.957;
      if(u<0||u>=319||v<0||v>=679||(reflected&&(y>1542||(x>=2871&&y>1473))))return;
      const ix=u|0,iy=v|0,dx=u-ix,dy=v-iy;
      const totals=[0,0,0];let alpha=0;
      for(let k=0;k<4;k++){
        const w=(k&1?dx:1-dx)*(k&2?dy:1-dy);
        const p=4*((iy+(k>>1))*320+ix+(k&1));
        const weight=w*src[p+3]/255;
        alpha+=weight;for(let c=0;c<3;c++)totals[c]+=src[p+c]*weight;
      }
      if(alpha)color(rgba,i,totals.map(c=>c/alpha),alpha*(reflected?.71:1));
    });
    await save(part,id,out);
  }
}

async function screens(){
  const part='shower-screen';
  const exclude=await mask(part,[pan]);
  const {sample:read,metal:bracket}=await optics();
  for(const id of [...Object.keys(screenModels),'original']){
    const model=screenModels[id];
    const sliding=model?.style==='correr',span=sliding?847:437;
    const out=raster(part,(rgba,i,x,y)=>{
      if(exclude[i]===255 || x<2930 || x>2947+span)return;
      const u=clamp((x-2936)/span);
      const start=sliding?1157+37*((x-3450)/514)**2:1194-33*u-18*4*u*(1-u)-(model?.height===200?18:0);
      if(model && x>=3371&&x<3379 && y<start){
        const original=at(x+13,y),buf=Uint8ClampedArray.from([...original,255]);
        const sky=ceilingMask[(y|0)*W+3391];
        if(sky)shadePlaster(buf,[sky]);
        if(y<1107)color(rgba,i,buf,clamp(2.5-Math.abs(x-3375)));
        return;
      }
      const end=threshold(x),v=clamp((y-start)/(end-start));
      const right=2938+span-2*v-x,foot=end-y,top=y-start,dist=x-2936;
      if(!model){
        const side=clamp(1.55-Math.abs(right))*clamp(foot+.5);
        const base=clamp(1.3-Math.abs(foot))*clamp(right);
        const edge=Math.max(base,side);
        if(edge)color(rgba,i,[69,81,75],.61*edge*(1-exclude[i]/255));
        return;
      }
      let alpha=0,rgb=[0,0,0];
      function over(c,opacity){
        const t=clamp(opacity);
        if(!t)return;
        alpha=t+(1-t)*alpha;
        for(let k=0;k<3;k++)rgb[k]=mix(rgb[k],c[k],t);
      }
      const dark=[24,38,33],light=[255,251,230];
      const surface=clamp(right+.5)*clamp(foot+.5)*clamp(top+.5)*clamp(dist+.5);
      if(surface){
        over([122,152,146],.06*surface);
        glassDetail(model.style,over,u,v,top,foot,span);
        reflect(over,read,959-u*630,198+v*929);
        over(light,.12*bell((u-.35)/.09)*bell((v-.12)/.12));
      }
      if(dist>=-2 && right>=-1){
        over(dark,.73*bell(top/.9)+.25*bell((foot+2)/2.6)+.76*bell((foot-.4)/.95));
        over(light,.55*bell((top-1.3)/.72)+.53*bell((foot-2.1)/.84));
      }
      if(top>=0 && foot>=0){
        over(dark,.79*bell(right/1.6)+.34*bell((right-2.9)/.7));
        over(light,.62*bell((right-1.8)/.85));
      }
      // A pinned brace and slim wall channel, leaving the rest transparent.
      const bx=361+(3295-x)/.76,by=165+(y-start)/.76;
      if(model.style!=='correr'&&bx>280&&bx<390&&by>140&&by<282){
        const k=bracket[Math.floor(by)*1100+Math.floor(bx)]/255;
        if(k)over(finish(model.finish,read,bx,by),k);
      }
      if(dist>=-4&&dist<10 && top> -1 && foot>0){
        const z=clamp((dist+4)/14);
        over(finish(model.finish,read,968-21*z-2*v,206+v*951),1);
      }
      if(alpha)color(rgba,i,rgb.map(c=>c/alpha),alpha*(1-exclude[i]/255));
    });
    await save(part,id,out);
  }
}
if(include('shower')){
  await trays();
  await showerHeads();
  await screens();
}
