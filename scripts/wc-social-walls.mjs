// Run from the project root with node scripts/wc-social-walls.mjs.
// Project each catalogue sample onto the WC walls in the same metric frame as
// wc-social-floor.py. Bake WebP overlays offline, never in the tablet browser.
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
import {ceilingOutline,wcParts} from '../lib/wcSocial.js';
import {renderSocialBasins,restoreWall} from './wc-social-lavatorio.mjs';
const basinOnly=process.argv.includes('--lavatorio');

const W=5760, H=2880, N=W*H, root='public/pano';
const read = file => JSON.parse(readFileSync(file,'utf8'));
const products = read('data/products.json');
const spec = read('data/ia-variants.json').wc_social['wall-tile'];
const photo = await sharp(root+'/hd/wc_social.webp').removeAlpha().raw().toBuffer();
const floor = await sharp(root+'/masks/wc_social/ia--floor-wet.png').extractChannel(0).raw().toBuffer();

// The opening and LED strip are fixed. Inside the mirror only the reflected
// wall receives the finish. Keep the reflected ceiling, lamp and flush plate.
const wall = 'M0 0 H3851 V2340 L3748 2325 L3640 2491 L3027 2240 V2091 L2916 2118 L2479 2245 L2479 2879 H0 Z';
const jamb = 'M5605 0 H5760 V2880 H5630 V2692 L5605 2677 Z';
const counter = 'M3027 2102 L3027 2022 L3021 1996 V1983 L3186 1926 L3540 1935 L3667 1953 L3791 1971 L3789 2234 Q3789 2252 3749 2319 L3732 2340 Z';
const paper = 'M2434 2175 L2438 2143 Q2441 2137 2446 2145 L2499 2149 Q2523 2124 2569 2131 L2590 2118 L2650 2236 L2594 2269 C2577 2277 2534 2278 2509 2266 Q2490 2259 2484 2245 L2484 2238 L2492 2169 L2446 2170 L2446 2175 Z';
const flush = 'M2613 1618 L2754 1613 L2755 1708 Q2755 1712 2750 1712 L2613 1721 Z M3270 1561 L3333 1553 L3332 1617 L3270 1608 Z';
const led = 'M3134 1582 C3377 1624 3589 1657 3853 1662 L3853 1680 C3589 1676 3377 1642 3134 1596 Z';
const mirrorTop = 'M3060 1320 C3298 1006 3566 781 3850 694 V1024 Q3616 1148 3377 1362 Q3257 1344 3134 1334 V1242 L3060 1327 Z';
const excluded = [ceilingOutline, mirrorTop, wcParts['bath-furniture'].path, counter, wcParts.basin.path,
  wcParts.toilet.path, paper, wcParts['basin-tap'].path, wcParts['door-handle'].path, flush, led];
async function wallMask() {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'">'+
    '<path fill="white" d="'+wall+' '+jamb+'"/>'+excluded.map(d=>'<path fill="black" d="'+d+'"/>').join('')+'</svg>';
  const mask=await sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
  for(let i=0;i<N;i++) mask[i]=Math.round(mask[i]*(1-floor[i]/255));
  return mask;
}
const mask = await wallMask();
const plane = (data,width=W,height=H) => sharp(data,{raw:{width,height,channels:1}}).toColourspace('b-w');
if(!basinOnly)await plane(mask).png().toFile(root+'/masks/wc_social/'+spec.mask+'.png');

// Normalise the lighting by wall coverage so furniture cannot bleed into a
// light material. The narrow shadow of the mixer stays in the detailed pass.
async function lightMap(radius) {
  const sum=Buffer.alloc(N), weight=Buffer.alloc(N);
  for(let i=0;i<N;i++){
    const g=photo[3*i+1];
    if(mask[i]>225 && g>48) { sum[i]=g; weight[i]=255; }
  }
  const blurred = async buf => plane(buf).resize(W/4,H/4).blur(radius/4).raw().toBuffer();
  const [values,weights]=await Promise.all([blurred(sum),blurred(weight)]);
  const normalized = Buffer.alloc(values.length);
  for(let i=0;i<values.length;i++) normalized[i]=weights[i]>4 ? Math.min(255,255*values[i]/weights[i]) : 164;
  return plane(normalized,W/4,H/4).resize(W,H).raw().toBuffer();
}
const diffuse = await lightMap(19);
const detail = await lightMap(5);
// The wall tile must continue behind the old countertop vessel. Keep the
// original lighting mask until after normalisation to exclude the white bowl.
if(basinOnly){
  mask.fill(0);
  for(let y=1810;y<1980;y++)mask.fill(255,y*W+3160,y*W+3690);
}
const clamp = (x,lo=0,hi=1) => Math.min(hi,Math.max(lo,x));
const pitch = Math.PI/H, size=.60, camera=1.50;
const tan=Float64Array.from({length:H},(_,y)=>Math.tan((y+.5-H/2)*pitch));
const sin=Float64Array.from({length:W},(_,x)=>Math.sin((x+.5-W/2)*pitch));
const cos=Float64Array.from({length:W},(_,x)=>Math.cos((x+.5-W/2)*pitch));
const left=.07799375, back=1.482, right=1, origin=.73481947;
const gridU=new Float32Array(N), gridV=new Float32Array(N);
const shade=new Float32Array(N), gleam=new Float32Array(N);
const joint=new Uint8Array(N), group=new Uint8Array(N);
const lampY = x => 1582 + (x-3134)*(.186-.000104*(x-3134));
const gaussian = t => Math.exp(-t*t);
for(let x=0;x<W;x++){
  if(x>3852 && x<5603)continue;
  const u=(5*sin[x]-12*cos[x])/13, v=(12*sin[x]+5*cos[x])/13;
  const start=Math.max(0,Math.floor(lampY(x)));
  for(let y=0;y<H;y++){
    const p=y*W+x;
    const mirror = x>=3134 && x<=3852 && y<start;
    const side = x<2480 || x>=5603;
    const end = mirror ? x<3378 : x>=2480 && x<3062;
    const planeId=side?1:mirror?(end?4:5):(end?2:3);
    // Ease the last few degrees of the stitched side wall into the back
    // corner, so its tile courses meet there without a stretched strip.
    const sideV=x<2480 ? v-.0106*clamp((x-2410)/70)**2 : v;
    const dist = side ? -left/sideV : end ? -back/u : (mirror ? 2*right+left : right)/v;
    const s = end ? (mirror ? 2*right-v*dist : v*dist)+left : u*dist+origin;
    group[p]=planeId;
    gridU[p]=s/size;
    gridV[p]=(camera-tan[y]*dist)/size;
    if(!mask[p]) continue;
    const d=diffuse[p], close=detail[p];
    // Downlights, occlusion at internal corners, cast shadows and LED wash.
    const delta=y-start;
    let light=d/179;
    if (side) {
      // The near wall crosses the 360° seam. Reconstruct the diffuse light at
      // this grazing angle to remove the source's broad marble veins.
      const along=u*dist, z=camera-tan[y]*dist;
      const strength=clamp((x-2170)/220);
      const ambient=.97+.06*gaussian((z-1.6)/.55)+.095*gaussian((along+.21)/.15)
        -.1*gaussian((along-.32)/.16)-.14*gaussian(z/.22);
      light=ambient*(1-strength)+light*strength;
    }
    const hardware=x>3350 && x<3740 && y>1684 && y<1920;
    const fixture=x>2400 && y>1920 || x>2590 && x<2780 && y>1600 && y<1745;
    if(hardware||fixture) light+=clamp((close-d)/179,-.25,.04)*.84;
    light*=1-.085*Math.exp(-Math.abs(x-2480)/13);
    if(!side) light*=1-.09*Math.exp(-Math.abs(x-(mirror?3378:3062))/11);
    if(mirror) light*=.94;
    shade[p]=clamp(light,.27,1.32);
    const ledWash=x>=3134 && x<3852 && delta>=0 ? Math.exp(-Math.max(0,delta-15)/47)*clamp((x-3134)/34) : 0;
    const specular=side ? .7*gaussian((x-1510)/270)*gaussian((y-574)/150)
      : mirror ? .8*gaussian((x-3706)/54)*gaussian((y-1249)/35)
      : .64*gaussian((x-2820)/82)*gaussian((y-1418)/51);
    gleam[p]=ledWash+specular;
  }
}

// Analytic 2 mm joints, filtered by each pixel's footprint at grazing angles.
function coverage(q,p,x,y){
  const px=x===0?W-1:x-1, py=y?y-1:y, k=y*W+px;
  const dx=group[p]===group[k] ? q[p]-q[k] : 0;
  const dy=group[p]===group[py*W+x] ? q[p]-q[py*W+x] : 0;
  const width=Math.max(.00025,Math.hypot(dx,dy)*size);
  const d=Math.abs(q[p]-Math.round(q[p]))*size;
  return clamp((Math.min(.001,d+width/2)-Math.max(-.001,d-width/2))/width);
}
for(let p=0;p<N;p++)if(mask[p]){
  const x=p%W,y=(p/W)|0;
  joint[p]=Math.round(255*Math.max(coverage(gridU,p,x,y),coverage(gridV,p,x,y)));
}
// Use a small mip pyramid on the receding walls to avoid shimmering grain.
const tile=576;
async function material(id) {
  const item=products.find(p=>p.id===id);
  const source=item.image.replace('assets/','public/catalog/');
  const img=sharp(source), {width,height}=await img.metadata();
  // Crop the printed face inside the white product surround. Preserve the
  // aspect of the grain by sampling square windows rather than stretching it.
  const heightRatio=id.startsWith('urban-') ? .288 : id==='certeca-compacto-parede' ? .48 : .98;
  const h=Math.round(height*heightRatio), w=Math.round(width*(id.startsWith('urban-') ? .592 : .98));
  const cols=Math.floor(w/h), patches=[];
  for(let i=0;i<cols;i++){
    const chip=await img.clone().extract({left:Math.round((width-w)/2+(w-h)*i/Math.max(1,cols-1)),top:Math.round((height-h)/2),width:h,height:h})
      .resize(tile,tile).removeAlpha().raw().toBuffer();
    const levels=[chip];
    for(let k=1;k<=5;k++) levels.push(await sharp(chip,{raw:{width:tile,height:tile,channels:3}})
      .resize(tile>>k,tile>>k).raw().toBuffer());
    patches.push(levels);
  }
  const preview=!basinOnly && await sharp(patches[0][0],{raw:{width:tile,height:tile,channels:3}})
    .resize(320,192).webp({quality:90}).toFile('public/catalog/previews/wc-social-'+id+'.webp');
  const polished=item.description==='Brilhante';
  const rgb=Buffer.alloc(N*3);
  const warmth=[1.015,.964,.898], shine=[1,.94,.85];
  const gloss=polished?1:.19;
  for(let p=0;p<N;p++){
    if(!mask[p]) continue;
    const a=gridU[p], b=gridV[p], i=Math.floor(a), j=Math.floor(b);
    let s=a-i, t=b-j;
    const key=(i*17+j*31+i*j*7+1440);
    if (key&1) s=1-s;
    if (key&2) t=1-t;
    const next = p%W===W-1 ? p-W+1 : p+1;
    const nx = group[p]===group[next] ? next : p-1;
    const footprint=Math.max(Math.abs(a-gridU[nx]),Math.abs(b-gridV[nx]),Math.abs(b-gridV[p+W]))*tile;
    const level=clamp(Math.round(Math.log2(footprint)),0,5);
    const chip=patches[(key>>2)%cols][level], dim=tile>>level;
    const x=s*(dim-1),y=t*(dim-1),x0=x|0,y0=y|0;
    const h=(Math.min(dim-2,y0)*dim+Math.min(dim-2,x0))*3;
    const fx=x-x0,fy=y-y0;
    const light=shade[p]*(1+.005*(key%5-2));
    const grout=joint[p]/255;
    const spec=gleam[p], led=group[p]===3 ? spec : 0;
    for(let k=0;k<3;k++){
      const n=h+k,m=n+3*dim;
      const sample=((1-fx)*chip[n]+fx*chip[n+3])*(1-fy)+((1-fx)*chip[m]+fx*chip[m+3])*fy;
      const base=sample*warmth[k]*(light-led*.105);
      const surface=base*(1-grout*.24)+grout*7;
      const out=surface+shine[k]*spec*(gloss*34+led*59);
      rgb[3*p+k]=Math.round(out>234?234+21*(1-Math.exp((234-out)/21)):out);
    }
  }
  if(basinOnly)return restoreWall(id,rgb);
  // Extend opaque texels into a narrow hidden gutter. Only the mask defines
  // visibility, including after WebP chroma filtering and mobile resampling.
  const valid=Buffer.from(mask);
  for(let pass=0;pass<2;pass++){
    const step=pass?-1:1;
    for(let p=pass?N-1:0; p>=0 && p<N; p+=step){
      if(valid[p])continue;
      const a=p-step, b=p-step*W, from=(valid[a]||0)>(valid[b]||0)?a:b;
      if(!(valid[from]>1))continue;
      valid[p]=Math.min(12,valid[from])-1;
      for(let k=0;k<3;k++)rgb[3*p+k]=rgb[3*from+k];
    }
  }
  const render=sharp(rgb,{raw:{width:W,height:H,channels:3}}), file=spec.images[id];
  await render.clone().resize(1774,887).webp({quality:93}).toFile('public'+file);
  const hd=await render.webp({quality:94}).toFile('public'+file.replace('/pano/','/pano/hd/'));
  console.log(id,hd.size,preview.size);
}
const ids=process.argv.slice(2).filter(id=>id!=='--lavatorio');
if(basinOnly&&!ids.length)await renderSocialBasins();
for(const id of ids.length ? ids : Object.keys(spec.images))await material(id);
