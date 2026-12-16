import {facade} from './atelier-modelos.mjs';
// Generate only the vanity with node scripts/banho-suite-pecas.mjs bath-furniture.
// Coordinates refer to the native 5760 × 2880 equirectangular photograph.
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
import {geometry,matte} from './banho-suite-outline.mjs';

const products=JSON.parse(readFileSync('data/products.json'));
const clamp=x=>Math.min(1,Math.max(0,x));
const mix=(a,b,t)=>a+t*(b-a);
const gauss=x=>Math.exp(-x*x);
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const light=([r,g,b],k,glint=0)=>[r*k+glint,g*k+.975*glint,b*k+.936*glint];
const focal=2880/Math.PI;
const slope=y=>Math.tan((y-1440)/focal);
const angle=z=>1440+Math.atan(z)*focal;
const left=2973,corner=3701.2,back=3749.4;

// A horizontal line on a plane projects to a great circle. Calculate it
// in ray space so the seams stay straight at any angle of the viewer.
// The front and right cheek share the same lower corner.
function column(x){
  const side=x>corner;
  const a=side?corner:left, b=side?back:corner;
  const k=Math.sin((b-a)/focal);
  const s=Math.sin((b-x)/focal)/k, t=Math.sin((x-a)/focal)/k;
  // Include the lower bevel, where the old wood extended below its shadow.
  const lo=side?slope(2376):slope(2161),hi=side?slope(2138):slope(2376);
  const end=lo*s+hi*t;
  const start=side?slope(2119)*s+slope(1930)*t:slope(1909)*s+slope(2119)*t;
  const u=clamp(hi*t/end);
  const bottom=angle(end);
  const rim=side && x>3706?2119-(x-3706)*199/43:angle(start);
  const diffuse=side?.73-.142*u-.104*gauss((u-1)/.17)
    :1.01-.083*u+.042*gauss((u-.21)/.26);
  return {x,u,side,rim,bottom,start,end,diffuse};
}

async function texture(path,referenceWidth){
  const {data,info:{width}}=await sharp(path).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const ratio=width/referenceWidth;
  return (x,y)=>{
    const px=x*ratio-.5, py=y*ratio-.5;
    const i=Math.floor(px),j=Math.floor(py),a=px-i,b=py-j;
    const p=3*(j*width+i), q=p+3*width;
    const channel=k=>mix(mix(data[p+k],data[p+3+k],a),mix(data[q+k],data[q+3+k],a),b);
    return [channel(0),channel(1),channel(2)];
  };
}

// Read each drawer separately from the manufacturer's photograph. The end
// panel has its own continuous vertical grain, with no stretched drawer ends.
const oakFronts=[[445,398,655,591],[701,635,910,823],[956,866,1161,1056]];
function oak(read,u,v,side){
  if(side){
    const t=1-u;
    const rgb=read(mix(396,541,t),mix(mix(373,413,t),mix(997,1147,t),v));
    return [rgb[0]*1.14,rgb[1]*1.02,rgb[2]*.88];
  }
  const row=Math.min(2,Math.floor(3*v)),h=3*v-row;
  const [a,b,c,d]=oakFronts[row];
  const slot=.122;
  const rgb=read(mix(554,1087,u),mix(mix(a,b,u),mix(c,d,u),Math.abs((h-slot)/(1-slot))));
  const grain=[rgb[0]*1.085,rgb[1]*.987,rgb[2]*.89];
  if(h<slot){
    const wall=smooth((Math.min(u,1-u)-.011)/.02);
    return light(grain,(.235+.43*smooth(h/slot))*(.58+.42*wall));
  }
  return light(grain,1-.29*gauss((1-h)/.016)-.24*gauss((h-slot)/.016),
    26*gauss((h-slot-.017)/.014));
}

// Only read the white lacquer and the reflected window from the existing
// Key reference. Recess, mitres and centre joint are in cabinet coordinates.
const keyChannel=[535,547,563,578,592,605,618,630,641,652,663,673,682,690,699,706,713,719,725,730,735,740,743,747,750,753];
const keyFoot=[786,814,839,862,883,903,920,936,951,964,976,987,997,1006,1015,1023,1030,1037,1042,1048,1052,1056,1059,1061,1062,1063];
function lacquer(read,u,v,side){
  if(side)return [233,233,233];
  const dx=Math.abs(u-.5);
  const x=u<.5?mix(187,628,2*u):mix(642,1171,2*u-1);
  const s=(x-180)/40,i=Math.floor(s);
  const at=table=>mix(table[i],table[i+1],s-i);
  const top=at(keyChannel), bottom=at(keyFoot);
  const cut=.181, end=.255-.115*dx;
  const gap=12+19*(1-2*dx);
  const y=v<cut?top-7-(1-v/cut)*33:mix(top+gap+9,bottom-6,clamp((v-end)/(1-end)));
  const [r,g,b]=read(x,y);
  const color=Array(3).fill((r+g+b)*.36);
  if(v>=cut && v<end)return light(color,.382+.41*smooth((v-cut)/(end-cut)));
  const slit=v>=end?gauss(dx/.00243):0;
  const specular=24*gauss((v-end-.004)/.005)+15*gauss((dx-.0036)/.0021)*(v>=end);
  return light(color,1-.73*slit-.15*gauss((v-cut)/.004),specular);
}

// The two green pulls span a quarter of each drawer, as on the Avoreli
// reference. Use one profile and the same centre line for both folds.
function almond(read,u,v,side){
  if(side)return [162,170,153];
  const row=v<.5?0:1,h=v-row*.5;
  const delta=Math.abs(u-.5);
  const x=clamp(u)*1056+222;
  const face=read(x,(row?901:455)+h*2*310);
  const rgb=[face[0]*1.047,face[1]*1.007,face[2]*.945];
  const joint=gauss((v-.5)/.0052);
  const roll=gauss((v-.508)/.004);
  const shadow=(.47*gauss((h-.059)/.033)+.095*gauss((h-.067)/.066))*smooth((.146-delta)/.031);
  const gap=.011,tip=.058;
  if(h>=gap && h<tip && delta<.125-.014*(1-Math.sqrt(1-clamp((h-.032)/.026)**2))){
    const folded=gauss((h-.016)/.005);
    const lip=gauss((h-.056)/.0045);
    const highlight=gauss((h-.024)/.0038);
    return light(rgb,1.066-.19*folded-.168*lip-.038*delta/.125,24*highlight+11*gauss((h-.051)/.004));
  }
  return light(rgb,(1-shadow)*(1-.794*joint),20*roll);
}

const finishes={key:lacquer,play:oak,avoreli:almond};
const samples=4;
export async function renderVanity(id,rect,output){
  const {width,height,top}=rect;
  const finish=await vanityMaterial(id);
  const basin=await matte(...geometry.basin,rect);
  const rgba=Buffer.alloc(width*height*4);
  const tan=Float64Array.from({length:samples*height},(_,i)=>slope(top+(i+.5)/samples));
  for(let i=0;i<width;i++){
    const X=rect.left+i;
    if(X+1<=left || X>=back)continue;
    const cols=Array.from({length:samples},(_,k)=>column(X+(k+.5)/samples));
    for(let j=0;j<height;j++){
      const pixel=j*width+i;
      if(basin[pixel]>=254 || j+top<1900)continue;
      let n=0,r=0,g=0,b=0;
      for(const col of cols){
        const {x,side,u,start,end,bottom,diffuse,rim}=col;
        if(x<left || x>=back)continue;
        for(let k=0;k<samples;k++){
          const y=top+j+(k+.5)/samples;
          if(y>=bottom || y<rim-8 || x<left+3*clamp((2158-y)/250))continue;
          const v=clamp((tan[j*samples+k]-start)/(end-start));
          const under=Math.max(0,y-rim);
          const contact=1-.344*Math.exp(-under/3.1)-.144*Math.exp(-under/18);
          const foot=bottom-y;
          const glow=gauss((foot-3)/1.35);
          const edge=corner-x;
          const fold=side?1-.37*gauss((edge+1)/2.1):1-.19*gauss(edge/1.15);
          const shade=diffuse*(1-.081*v-.058*gauss((1-v)/.155))*contact*fold*(1-.34*gauss(foot/1.45));
          const specular=21*gauss((edge-1.45)/.9)+6*glow+4*gauss((u-.43)/.28);
          const color=light(finish(u,v,side),shade,specular);
          r+=color[0];g+=color[1];b+=color[2];n++;
        }
      }
      if(!n)continue;
      const p=pixel*4;
      rgba[p]=Math.min(255,Math.round(r/n));
      rgba[p+1]=Math.min(255,Math.round(g/n));
      rgba[p+2]=Math.min(255,Math.round(b/n));
      rgba[p+3]=Math.round(n*(255-basin[pixel])/(samples*samples));
    }
  }
  const {size}=await sharp(rgba,{raw:{width,height,channels:4}}).webp({lossless:true,effort:5}).toFile(output);
  console.log(id,size);
}

export async function vanityMaterial(id,room='suite'){
  const model=id.split('-')[1],finish=finishes[model];
  if(model==='ripado'||model==='nicho')return (u,v,side)=>facade(model,u,v,side,room);
  const source=products.find(p=>p.id===id).image.replace('assets/','public/catalog/');
  const read=model==='key'?await texture('scripts/variants/banho-suite/key.webp',1372):
    await texture(source,model==='play'?1440:1500);
  return (u,v,side)=>finish(read,u,v,side);
}
