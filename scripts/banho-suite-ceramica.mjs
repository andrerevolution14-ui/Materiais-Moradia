// Run from the repository root. Measure surfaces in the 5760 × 2880 sphere,
// then bake once for both viewers, using lighting from the source and two renders.
import sharp from 'sharp';
import {openBackground,writeBackground} from './banho-suite-fundo.mjs';
import {writeShowerWall} from './banho-suite-duche.mjs';
import {writeBasinBack,extendBasinWall} from './banho-suite-lavatorio.mjs';
import {lighting,relief} from './banho-suite-luz.mjs';
import {readFileSync} from 'node:fs';
import {W,H,root,outlines,matte,glass,floorGap,gridOcclusion,drainCoverage} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch} from '../lib/suiteBathroom.js';
import {mkdirSync} from 'node:fs';
const json=n=>JSON.parse(readFileSync('data/'+n+'.json'));
const spec=json('ia-variants').banho_suite,products=json('products');
const photo=await sharp(root+'/hd/banho_suite.webp').removeAlpha().raw().toBuffer();
const N=W*H, focal=H/Math.PI;
const plane=(buf,width=W,height=H)=>sharp(buf,{raw:{width,height,channels:1}}).greyscale();
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const gauss=x=>Math.exp(-x*x);
const open=process.argv.includes('--resguardo');
const column=process.argv.includes('--coluna');
const basin=process.argv.includes('--lavatorio');
if(basin&&(open||column))throw new Error('Gerar a parede do lavatório separadamente do duche.');
const {floor,wall,reflection:mirrorMask}=await outlines(open),pane=open?null:await matte(glass);
const background=open&&!column?await openBackground(photo):null;
if(background)await writeBackground('original',background);
if(column)await writeShowerWall('original',open);
if(basin)await writeBasinBack('original');
const tx=Float64Array.from({length:W},(_,x)=>Math.sin((x+.5-H)/focal+.547));
const tz=Float64Array.from({length:W},(_,x)=>Math.cos((x+.5-H)/focal+.547));
const tan=Float64Array.from({length:H},(_,y)=>Math.tan((y+.5-H/2)/focal));
// Colour-independent shading. Only sample the surface itself at boundaries.
async function illumination(alpha){
  const sky=Buffer.alloc(N),weight=Buffer.alloc(N);
  for(let p=0;p<N;p++){
    if(alpha[p]<245 || photo[p*3+1]<54)continue;
    sky[p]=photo[p*3+1];weight[p]=255;
  }
  const blur=buf=>plane(buf).resize(W/4,H/4).blur(3).raw().toBuffer();
  const [value,denom]=await Promise.all([blur(sky),blur(weight)]);
  for(let i=0;i<value.length;i++)value[i]=denom[i]?clamp(Math.round(value[i]*255/denom[i]),0,255):180;
  return plane(value,W/4,H/4).resize(W,H).raw().toBuffer();
}
const u=new Float32Array(N),v=new Float32Array(N),light=new Float32Array(N);
const gloss=new Uint8Array(N),planeId=new Uint8Array(N),grout=new Uint8Array(N),bevel=new Uint8Array(N);
// Meet at the surveyed corner rays. Keep the same .60 m module on all
// planes, including the continuation of the window wall in the mirror.
const tangent=x=>Math.tan((x-H)/focal+.547);
const size=.6,back=2.97,eye=1.5;
const left=-back*tangent(2288),right=back*tangent(2768),near=left/tangent(568);
const doorway=Math.round((Math.PI-Math.atan(right/near)-.547)*focal+H);
const sill=[[1250,412,2458],[1400,432,2420],[1500,461,2400],[1600,497,2372],
  [1700,544,2329],[1800,604,2270],[1900,679,2195],[1950,726,2147],
  [1980,762,2116],[2030,813,2058],[2070,871,2005],[2100,896,1962]];
function opening(x){
  if(x<1250||x>=2100)return null;
  const end=sill.findIndex(([k])=>k>x),lo=sill[end-1],hi=sill[end];
  const f=(x-lo[0])/(hi[0]-lo[0]);
  return {top:lo[1]+f*(hi[1]-lo[1]),bottom:lo[2]+f*(hi[2]-lo[2])};
}
const reveal=Array.from({length:W},(_,x)=>opening(x+.5));
const border=new Int16Array(W),ceiling=new Int16Array(W);
for(let x=0;x<W;x++){
  let hi=0,lo=H-1;
  while(hi<H&&wall[hi*W+x]<128)hi++;
  while(lo>0&&floor[lo*W+x]>127)lo--;
  ceiling[x]=hi;
  border[x]=lo+1;
}
// In the mirror the visible jamb is on the left. Use the same tile
// coordinates as the opposite window returns, reflected laterally.
function mirrorReveal(p,x,y){
  const across=x-3524;
  const top=1253-.094*across+.00012*across*across;
  const ledge=across<15 ? 1615+(15-across)*.74 : 1615+.079*(across-15);
  const under=y>=ledge;
  if(y<top||(!under&&across<0))return false;
  const side=clamp(across/15);
  const above=y<top+6.7*side;
  const depth=under?clamp((y-ledge)/88):above?clamp((top+6.7-y)/6.7):1-side;
  const along=(x-3539)/384;
  const plane=above?6:under?7:8;
  planeId[p]=plane;
  u[p]=plane===8?(710+140*depth)/880:.808*(1-along);
  v[p]=plane===8?(y-top-6.7)/460:(1-depth)*.225;
  let value=above?.655:under?.948+.064*gauss((along-.48)/.33):.80+.16*depth;
  value-=.16*Math.exp(-depth*7.2);
  if(under)value-=.085*gauss(across/27);
  const edge=above?y-top:under?y-ledge:across;
  light[p]=value+.07*gauss(edge/1.3)-.045*gauss((edge-2.4)/2.8);
  gloss[p]=0;
  return true;
}
function project(p,x,y,flat,lum,exposure){
  const a=tx[x],b=tz[x],t=tan[y];
  const mirror=!flat && mirrorMask[p]>0;
  if(mirror && mirrorReveal(p,x+.5,y+.5))return;
  const face=flat?0:mirror?5:x>=doorway||x<568?1:x<2288?2:x<2768?3:4;
  const d=flat?eye/t:face===1?-near/b:face===2?-left/a:
    face===3?back/b:face===4?right/a:(2*right+left)/a;
  planeId[p]=face;
  u[p]=(flat || face===1 || face===3 ? a*d+left : b*d+near)/size;
  v[p]=(flat?b*d+near:eye-t*d)/size;
  let value=lum[p]/(flat?211:192);
  if(flat){
    const nadir=clamp((y-2590)/240);
    value=exposure(x,t,value*(1-nadir)+nadir*.945);
    // Remove the photograph's drain, grid shadows and the light step at
    // the old tray front. Extend the room lighting to the back wall.
    const X=a*d,Z=b*d;
    if(Z>1.46){
      const blend=clamp((Z-1.46)/.67);
      const sun=gauss((X-.35)/.67)*gauss((Z-2.57)/.64);
      const falloff=gauss((X-1.02)/.33)*gauss((Z-1.78)/.38);
      const shower=.773+.049*sun-.30*falloff;
      value+=blend*blend*(3-2*blend)*(shower-value);
    }
    // Floor contact at the door and walls, never a dark outline
    // tracing the silhouette of the floating cabinet or toilet.
    if(x<2757||x>3749||Z>2){
      const gap=x>3749&&x<4100
        ? Math.max(0,y-border[x]+.5)*eye*(1+1/(t*t))/focal
        : floorGap(X,Z);
      value*=1-.245*Math.exp(-gap/.006)-.138*Math.exp(-gap/.066);
    }
    // Fill the narrow shadow between the two suspended fixtures. The
    // reference contains lit floor here due to a small registration shift.
    if(x>2860&&x<3040&&y<2220){
      const blend=gauss((x-2968)/55)*gauss((y-2056)/86);
      value+=blend*(.34-value);
    }
    gloss[p]=Math.round(255*.41*gauss((a*d-.45)/.42)*gauss((b*d-.82)/.74));
  }else{
    if(face===1)value=.932+.06*gauss((eye-t*d-1.65)/.65)-.10*gauss((eye-t*d)/.2);
    if(face===2 && x>934 && x<1038){
      const row=p-x,k=(x-934)/104;
      value=(lum[row+934]*(1-k)+lum[row+1038]*k)/192;
    }
    if(mirror)value*=.93;
    value=exposure(x,t,value);
    if(!mirror){
      const gap=Math.max(0,(y-ceiling[x]+.5)*d*(1+t*t)/focal);
      value*=1-.155*Math.exp(-gap/.034)-.05*Math.exp(-gap/.18);
      if(x<2259||x>=3750){
        const ground=Math.max(0,(border[x]-y-.5)*d*(1+t*t)/focal);
        value*=1-.145*Math.exp(-ground/.031);
      }
      const corner=Math.min(Math.abs(x-568),Math.abs(x-2288),Math.abs(x-2768),Math.abs(x-doorway));
      const distance=corner*d/focal;
      value*=1-.165*Math.exp(-distance/.032)-.055*Math.exp(-distance/.16);
    }
    const frame=reveal[x];
    if(frame&&y>frame.top&&y<frame.bottom){
      // Continuous returns into the window. Keep wall joints out of the
      // bright sill and the shaded underside of the lintel.
      const edge=Math.min(2100-x,y-frame.top,frame.bottom-y);
      const depth=(x-1960)/140;
      const head=y<925-29*depth,ledge=y>1931+31*depth;
      planeId[p]=head?6:ledge?7:8;
      u[p]=(x-1250)/880;
      v[p]=head?(y-frame.top)/800:ledge?(frame.bottom-y)/800:(y-925)/1300;
      value=ledge?1.065+.075*gauss((x-1620)/248):head?.685:.88+.18*depth-.21*Math.exp(-Math.max(0,depth)*12);
      if(ledge||head){
        const frameHeight=ledge?1931+(1960-x)*(.656-.000236*(1960-x)):925+(x-1960)*(.94+.000636*(x-1960));
        value-=.145*Math.exp(-Math.abs(y-frameHeight)/19);
        value-=.08*gauss((x-2030)/90);
      }
      value+=.15*gauss(edge/2.4)-.08*gauss((edge-5)/6);
    }
    if(x>=3730&&x<3897&&y>1760){
      // Keep the contact shadow attached to the side of the vanity
      // where the rendered silhouette differs from the source.
      const edge=3749-.24*Math.max(0,y-2137);
      const gap=Math.max(0,x-edge);
      const weight=clamp((y-1760)/72)*gauss(gap/86);
      const occlusion=.82-.32*Math.exp(-gap/38)-.13*clamp((y-1840)/360);
      value+=weight*(occlusion-value);
    }
    if(x>3170&&x<3795&&y>1638&&y<1778&&!mirror){
      const base=1640+.09*(x-3213)+.000076*(x-3213)*(3753-x);
      value*=1-.20*gauss((y-base)/32)*clamp((x-3170)/55)*clamp((3795-x)/58);
    }
    if(face===3){
      // The bright strip cast by the screen must fade across the tile.
      // Never shade the edge of the crop as a second vertical joint.
      const fill=.805+.325*gauss((x-2532)/116)*gauss((y-1226)/123)
        -.158*gauss((y-1750)/219)-.12*gauss((x-2768)/60);
      value+=.34*gauss((x-2560)/165)*gauss((y-1410)/324)*(fill-value);
    }
    if(!column&&x>2440&&x<2660&&y>1180&&y<1798){
      // Small contact shadows on the ceramic, anchored to the wall plate,
      // hand shower and mixer rather than the front glass.
      const head=gauss((x-2576-.14*(y-1231))/12)*gauss((y-1241)/20);
      const wand=gauss((x-2508)/7.5)*gauss((y-1516)/44);
      const valve=gauss((x-2578)/16)*gauss((y-1579)/14);
      const falloff=gauss((x-2583-(y-1245)*.16)/18)*gauss((y-1256)/45);
      value*=1-.34*head-.11*wand-.26*valve-.145*falloff;
    }
    if(pane?.[p]){
      const reflection=gauss((x-2694)/17)*gauss((y-1440)/110);
      value=.952*value+.022+.049*reflection;
    }
    if(open && x>=2220&&x<2940 && y>=1080&&y<2020){
      // Below the glass use the unobstructed light field. Coordinates and
      // grout still come from the exact same projection as the wall.
      const fade=clamp((x-2232)/37)*clamp((2936-x)/47);
      const sun=gauss((x-2532)/100)*gauss((y-1201)/124);
      const base=.885+.403*sun-.215*clamp((y-1270)/620);
      const corner=Math.min(Math.abs(x-2288),Math.abs(x-2768));
      const shade=(1-.16*Math.exp(-corner/20))*(1-.255*Math.exp(-Math.abs(y-ceiling[x])/24));
      const target=base*shade*(column?1:1-.43*gauss((x-2576)/14)*gauss((y-1243)/23)
        -.24*gauss((x-2578)/17)*gauss((y-1581)/16)-.13*gauss((x-2508)/9)*gauss((y-1516)/43));
      value+=fade*(target-value);
    }
    const window=gauss((x-2558)/66)*gauss((y-1216)/67);
    const spot=gauss((x-3432)/30)*gauss((y-1207)/16);
    const strip=open?0:gauss((x-2708)/30)*gauss((y-1487)/146);
    const bounce=gauss((x-3100)/118)*gauss((y-1380)/258);
    gloss[p]=Math.round(255*clamp(.83*window+spot+.116*strip+.31*bounce));
  }
  light[p]=clamp(value,.215,1.36);
}

// Integrate projected grout and the raised, lit lip over each pixel.
// Use one-sided derivatives at a cutout, without sampling another plane.
function joints(p){
  const face=planeId[p];
  if(face>=6){grout[p]=bevel[p]=0;return;}
  let left=p%W?p-1:p+W-1,up=p-W;
  if(planeId[left]!==face)left=planeId[p+1]===face?p+1:p;
  if(planeId[up]!==face)up=planeId[p+W]===face?p+W:p;
  let shadow=0,rim=0;
  for(const q of [u,v]){
    const width=Math.max(.00025,Math.hypot(q[p]-q[left],q[p]-q[up])*size);
    const off=(q[p]-Math.round(q[p]))*size;
    const a=off-.5*width,b=off+.5*width;
    shadow=Math.max(shadow,(Math.min(.0011,b)-Math.max(-.0011,a))/width);
    rim=Math.max(rim,(Math.min(-.0011,b)-Math.max(-.00235,a))/width);
  }
  grout[p]=Math.round(255*shadow);
  bevel[p]=Math.round(255*rim);
}
async function sampleTiles(id){
  const item=products.find(p=>p.id===id);
  const img=sharp(item.image.replace('assets/','public/catalog/'));
  const {width,height}=await img.metadata();
  const dim=512;
  const floor=id.endsWith('60')||item.part==='floor-wet';
  const urban=id.startsWith('urban-');
  const h=Math.round(height*(floor?(urban?.615:.95):urban?.288:id==='certeca-compacto-parede'?.48:.98));
  const w=floor?h:Math.round(width*(urban?.592:.98));
  const cols=Math.max(1,Math.floor(w/h));
  const chips=[];
  const grain=await relief(floor);
  const strength=urban?1.23:id.includes('bali')?1.08:.32;
  const gaia=id==='certeca-gaia-cinza';
  for(let i=0;i<cols;i++){
    const chip=await img.clone().extract({left:Math.round((width-w)/2+(w-h)*i/Math.max(1,cols-1)),top:Math.round((height-h)/2),width:h,height:h}).resize(dim,dim).removeAlpha().raw().toBuffer();
    const local=gaia?await sharp(chip,{raw:{width:dim,height:dim,channels:3}}).blur(2).raw().toBuffer():null;
    for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
      const k=(y*dim+x)*3;
      const detail=strength*(grain(x,y)+.45*grain(121+((x+y)>>1),285+((x-y)>>1)));
      for(let c=k;c<k+3;c++){
        const base=gaia ? .64*chip[c]+.36*local[c] : chip[c];
        chip[c]=Math.round(clamp(base+detail,0,255));
      }
    }
    const levels=[chip];
    for(let k=1;k<=5;k++)levels.push(await sharp(chip,{raw:{width:dim,height:dim,channels:3}}).resize(dim>>k,dim>>k).raw().toBuffer());
    chips.push(levels);
  }
  return {chips,polished:item.description==='Brilhante',dim};
}
const inPatch=basin
  ? p=>p>=1568*W&&p<1796*W&&p%W>=3178&&p%W<3582
  : open||column ? p=>p>=1078*W&&p<2062*W&&p%W>=2218&&p%W<3262 : null;
async function bake(id,file,mask,flat){
  const {chips,polished,dim}=await sampleTiles(id);
  const rgb=Buffer.alloc(N*3);
  const warm=flat?[1.086,.983,.862]:[1.085,.985,.882], shine=[1,.95,.88];
  const knee=polished?215:234,roll=255-knee;
  for(let p=0;p<N;p++){
    if(!mask[p]||(inPatch&&!inPatch(p)))continue;
    const a=u[p],b=v[p],i=Math.floor(a),j=Math.floor(b);
    const seed=((i*17+j*31+i*j*7+8192)*2654435761)>>>0;
    let s=a-i,t=b-j;
    if(seed&1)s=1-s;
    if(seed&2)t=1-t;
    const next=p%W===W-1?p-W+1:p+1;
    const prev=p%W?p-1:p+W-1;
    const xStep=planeId[next]===planeId[p]?next:planeId[prev]===planeId[p]?prev:p;
    const yStep=planeId[p+W]===planeId[p]?p+W:planeId[p-W]===planeId[p]?p-W:p;
    const area=dim*Math.max(Math.abs(u[xStep]-a),Math.abs(v[xStep]-b),Math.abs(v[yStep]-b),Math.abs(u[yStep]-a));
    const lod=clamp(Math.round(Math.log2(area)),0,5);
    const buf=chips[Math.abs(seed>>2)%chips.length][lod], stride=dim>>lod;
    const x=s*(stride-1),y=t*(stride-1);
    const x0=Math.min(stride-2,x|0),y0=Math.min(stride-2,y|0),dx=x-x0,dy=y-y0;
    const offset=(y0*stride+x0)*3;
    const joint=grout[p]/255,rim=bevel[p]/255;
    const scale=light[p]*(1+.008*(seed%5-2));
    for(let c=0;c<3;c++){
      const k=offset+c,q=k+3*stride;
      const texture=((1-dx)*buf[k]+dx*buf[k+3])*(1-dy)+((1-dx)*buf[q]+dx*buf[q+3])*dy;
      const diffuse=(texture*(1-.366*joint)+joint*8+rim*35)*scale*warm[c];
      const l=diffuse+gloss[p]/255*shine[c]*(polished?47:9)*(1-joint);
      rgb[p*3+c]=Math.round(l>knee?knee+roll*(1-Math.exp((knee-l)/roll)):l);
    }
  }
  if(basin)return writeBasinBack(id,rgb);
  if(column)return writeShowerWall(id,open,rgb);
  if(open)return writeBackground(id,background,rgb,mask);
  // Padding around the cutouts avoids black edges during downsampling.
  const valid=Buffer.from(mask);
  for(const step of [1,-1])for(let p=step===1?0:N-1;p>=0&&p<N;p+=step){
    if(valid[p])continue;
    const a=p-step,b=p-W*step,from=(valid[a]||0)>(valid[b]||0)?a:b;
    if(!(valid[from]>1))continue;
    valid[p]=Math.min(12,valid[from])-1;
    for(let k=0;k<3;k++)rgb[p*3+k]=rgb[from*3+k];
  }
  if(flat)await showerFloor(id,rgb,mask);
  const image=sharp(rgb,{raw:{width:W,height:H,channels:3}});
  await image.clone().resize(1774,887).webp({quality:92}).toFile('public'+file);
  const hd=await image.webp({quality:93}).toFile('public'+file.replace('/pano/','/pano/hd/'));
  console.log(id,hd.size);
}
// Small replacement in the same UV grid as the room. When a clear screen
// is selected its clean background must not paint the old tray over the tiles.
const wetRect=bathroomRect('shower-floor');
const {width:sw,height:sh,left:sx,top:sy}=wetRect;
const showerOrigin=bathroomRect('shower-back');
let clean;
async function showerFloor(id,rgb,mask){
  mkdirSync(root+'/ia/banho_suite/pecas',{recursive:true});
  clean??=await sharp('public'+bathroomPatch('shower-back','original'))
    .extract({...wetRect,left:sx-showerOrigin.left,top:sy-showerOrigin.top}).removeAlpha().raw().toBuffer();
  const data=Buffer.alloc(sw*sh*4);
  for(let i=0;i<sw*sh;i++){
    const x=sx+i%sw,y=sy+Math.floor(i/sw),p=y*W+x;
    if(!mask[p])continue;
    const l=.28*clean[i*3]+.62*clean[i*3+1]+.1*clean[i*3+2];
    data[i*4+3]=Math.round(mask[p]*(1-drainCoverage(x,y,l)));
    for(let j=0;j<3;j++)data[i*4+j]=rgb[p*3+j];
  }
  await sharp(data,{raw:{width:sw,height:sh,channels:4}}).webp({quality:97,alphaQuality:100,smartSubsample:true})
    .toFile('public'+bathroomPatch('shower-floor',id));
}

const ids=process.argv.slice(2).filter(id=>!['--resguardo','--coluna','--lavatorio'].includes(id));
for(const [part,mask] of [['floor-wet',floor],['wall-tile',wall]]){
  if(inPatch&&part==='floor-wet')continue;
  const flat=mask===floor,record=spec[part];
  const entries=Object.entries(record.images);
  if(ids.length && !entries.some(([id])=>ids.includes(id)))continue;
  const lum=await illumination(mask);
  const exposure=await lighting(mask,flat);
  if(basin)extendBasinWall(mask,mirrorMask);
  if(column){
    // Sample light without the old metal. Then project the exact same
    // tile grid through its silhouette. Only the small repair is saved.
    const {left,top,width,height}=bathroomRect('shower-wall');
    for(let y=top;y<top+height;y++)mask.fill(255,y*W+left,y*W+left+width);
  }
  planeId.fill(255);
  for(let p=0;p<N;p++)if(mask[p]&&(!inPatch||inPatch(p)))project(p,p%W,Math.floor(p/W),flat,lum,exposure);
  for(let p=0;p<N;p++)if(mask[p]&&(!inPatch||inPatch(p)))joints(p);
  for(const [id,url] of entries){
    if(!ids.length||ids.includes(id))await bake(id,url,mask,flat);
  }
  if(flat){
    const grid=await gridOcclusion(wetRect);
    for(let i=0;i<grid.length;i++){
      const p=(sy+Math.floor(i/sw))*W+sx+i%sw;
      mask[p]=Math.round(mask[p]*(1-grid[i]/255));
    }
  }
  if(!inPatch)await plane(mask).png().toFile(root+'/masks/banho_suite/'+record.mask+'.png');
}
