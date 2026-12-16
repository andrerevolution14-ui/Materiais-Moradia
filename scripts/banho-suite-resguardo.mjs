// A fixed walk-in panel, projected directly onto the 5760 x 2880 sphere.
// Dimensions in metres. The back wall and camera match banho-suite-ceramica.
import {glassDetail} from './vidro.mjs';
import sharp from 'sharp';
import {walkIn,matte,showerSpace} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch,screenModels,screenPreview} from '../lib/suiteBathroom.js';

const rect=bathroomRect('shower-screen');
const {width,height,left,top}=rect;
const focal=2880/Math.PI,post=2886;
const {eye,panel:depth,angle:theta}=showerSpace;
const azimuth=(lateral,z)=>2880+focal*(Math.atan2(lateral,z)-.547);
const project=(x,h,z=depth)=>1440+focal*Math.atan((eye-h)*Math.cos(theta(x))/z);
const fixedStart=azimuth(depth*Math.tan(theta(post))-1.2,depth);

const reference='scripts/variants/banho-suite/resguardo/vidro-cromado.png';
const clamp=t=>Math.max(0,Math.min(1,t));
const sq=t=>t*t;
const bell=t=>Math.exp(-t*t);
const soft=t=>clamp(t)**2*(3-2*clamp(t));
const band=(x,a,b,w)=>soft((x-a)/w)*soft((b-x)/w);

// Camera of the optical reference. Only metal and reflected light are
// sampled from it. Do not copy the wall, floor, toilet or plumbing.
const cp=Math.cos(-.172),sp=Math.sin(-.172),focus=1120*11/9;
function camera(x,y){
  const a=(x-2880)/focal+.275,t=Math.tan((1440-y)/focal);
  const z=cp*Math.cos(a)+sp*t;
  return [550+focus*Math.sin(a)/z,715-focus*(cp*t-sp*Math.cos(a))/z];
}

export async function optics(){
  const {data,info}=await sharp(reference).removeAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==1100 || info.height!==1430)throw new Error('Verificar o enquadramento do vidro.');
  const sample=(x,y,c)=>{
    const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
    const k=3*(j*info.width+i)+c,q=k+3*info.width;
    return (1-b)*((1-a)*data[k]+a*data[k+3])+b*((1-a)*data[q]+a*data[q+3]);
  };
  // Antialiased silhouettes in reference space, separate from the
  // reflections so the fastening can cast its shadow on any finish.
  const metal=await matte([
    'M352 148.2 L373 149 Q380 162 372 184 L352 184 Q343 166 352 148.2Z',
    'M348 167 L361 174 L312 254 Q304 265 297 252Z',
    'M290 252 A14.8 14.8 0 1 1 319.6 252 A14.8 14.8 0 1 1 290 252Z',
  ],[],{left:0,top:0,width:1100,height:1430});
  return {sample,metal};
}

// The chrome reference is lit by warm limestone on one side and cool
// daylight on the other. Keep the fine variation and roll off highlights
// differently for satin black, bright chrome and brushed brass.
export function finish(name,sample,x,y){
  const r=sample(x,y,0),g=sample(x,y,1),b=sample(x,y,2);
  const v=(.22*r+.68*g+.1*b)/255,peak=soft((v-.73)/.27);
  if(name==='Preto'){
    const n=10+v*21+v*v*40+35*peak;
    return [n*1.04,n,n*.94];
  }
  if(name==='Dourado'){
    const n=255*Math.pow(v,1.02);
    return [n*1.35+9,n*1.03+25*peak,n*.59+89*peak];
  }
  const n=255*clamp((v-.49)*1.21+.49);
  return [n+.59*(r-255*v),n+.41*(g-255*v),n+.39*(b-255*v)];
}
const dark=[27,24,20],sky=[224,239,250],light=[255,251,235];
const glint=[255,235,203],glass=[113,141,143];

// Derive the window and downlight reflections from the two changes in
// the reference: the reflected window is less amber than the limestone,
// and the recessed lights are brighter than the ceiling around them.
export function reflect(over,sample,u,v){
  if(u>624&&u<926&&v>256&&v<672){
    const edge=band(u,624,926,24)*band(v,256,672,30);
    const r=sample(u,v,0),g=sample(u,v,1),b=sample(u,v,2);
    const neutral=soft((64-r+b)/56),frame=soft((153-g)/25);
    // Weak second image from the reverse face of the glass.
    const ghost=soft((64-sample(u-4,v-1,0)+sample(u-4,v-1,2))/56);
    over(dark,.16*frame*edge);
    over(sky,edge*(neutral*(.24+.15*soft((g-161)/38))+.046*ghost));
  }
  if(u>539&&u<899&&v>193&&v<269){
    const cutoff=band(v,193,269,10);
    const a=bell((u-596)/51)*bell((v-211)/11);
    const b=bell((u-851)/35)*bell((v-246)/7);
    const shine=clamp((sample(u,v,1)-166)/45);
    over(glint,cutoff*(a+b)*(.08+.45*shine));
  }
}

function panel(model,source,occluders){
  const sliding=model.style==='correr';
  const start=sliding?azimuth(-showerSpace.west,depth):fixedStart;
  const {sample,metal}=source;
  const h=model.height/100,metalAt=(u,v)=>finish(model.finish,sample,u,v);
  const buf=Buffer.alloc(width*height*4);
  // Thin edges need subpixel coverage even when resampled by the iPad.
  const samples=3,scale=samples*samples;
  let R,G,B,A;
  function over(color,k){
    if(k<=0)return;
    const a=clamp(k),b=1-a;
    R=R*b+color[0]*a;G=G*b+color[1]*a;B=B*b+color[2]*a;A=A*b+a;
  }
  for(let i=0;i<width;i++){
    const sx=left+i;
    const mirror=sx>=3218&&sx<3235;
    if(!mirror&&(sx<start-5||sx>2906))continue;
    for(let j=0;j<height;j++){
      const sy=top+j,p=j*width+i;
      if(occluders[p]===255||sy<1200||sy>2017)continue;
      let red=0,green=0,blue=0,alpha=0;
      for(let a=0;a<samples;a++)for(let b=0;b<samples;b++){
        const x=sx+(a+.5)/samples,y=sy+(b+.5)/samples;
        R=G=B=A=0;
        if(mirror){
          const high=1274+(2-h)*360;
          if(y<high-1||y>1635)continue;
          if(x<3227){
            over(glass,.065);
            over(dark,.61*bell((y-high)/.6));
          }else if(x<3233){
            over(metalAt(968-(x-3227)*3.2,204+(y-high)*1.95),1);
            over([140,134,124],.21);
          }
        }else{
          const upper=project(x,h),lower=project(x,0);
          const side=x-start,head=y-upper,foot=lower-y;
          if(head< -17||foot< -11)continue;
          const [u,v]=camera(x,y);
          const postDist=x-2879.4;
          // Contact of the wall channel and the clear seal along the base.
          if(head>0&&foot>=0&&postDist>6){
            const d=postDist-13;
            over(dark,soft(head/9)*(.28*bell(d/4)+.125*bell(d/10)));
          }
          if(side>=-3&&postDist<5&&Math.abs(foot)<11){
            const w=soft((side+3)/5);
            over(dark,w*(.16*bell((foot+2)/4.3)+.27*bell((foot+.6)/1.3)));
            over([46,57,51],w*.68*bell((foot-1.1)/.92));
            over(light,w*(.48+.15*Math.sin(x/61))*bell((foot-2.25)/.66));
          }
          // Map the support screws and round rod back into the camera.
          // The taller panel lifts the front clip more than the wall plate.
          const lift=(h-1.95)/.05;
          let mount=0,refY=0;
          if(!sliding&&u>240&&u<390&&v<390){
            refY=v+lift*(36.08-10.71*clamp((v-129.76)/100.52));
            if(refY>140&&refY<340){
              const d=refY-255;
              const ambient=bell((u-304+.44*d)/(15+Math.max(0,d)*.12))*bell((d-22)/43);
              over(dark,.16*ambient+.24*bell((u-303)/16)*bell((d-8)/12));
              mount=metal[Math.floor(refY)*1100+Math.floor(u)]/255;
            }
          }
          if(head>=0&&side>=0&&foot>=0&&postDist<1){
            // Mild absorption across a clear pane, no opaque fill.
            over(glass,.044+.043*sq(side/(post-start)));
            glassDetail(model.style,over,side/(post-start),head/(head+foot),head,foot,post-start);
            reflect(over,sample,u,v);
          }
          // Highlights vary along polished edges as the incidence changes.
          if(side> -1&&postDist<=1&&Math.abs(head)<5){
            const glow=bell((u-248)/18)+bell((u-678)/34)+bell((u-779)/34);
            over([27,36,32],(.91-.78*clamp(glow))*bell(head/.76));
            over(light,.41*bell((head-1.02)/.5));
            over(glint,.19*glow*bell(head/2.5));
            over(light,glow*1.31*bell(head/1.05));
          }
          if(Math.abs(side)<4&&head>=0&&foot>=0){
            const flare=bell((v-450)/35)+.97*bell((v-598)/22)+.93*bell((v-1114)/52);
            over([27,46,43],(.79-.59*flare)*(.87+.13*Math.cos((v-206)/81))*bell(side/.76));
            over(light,.4*bell((side-.97)/.52));
            over(glint,.22*flare*bell(side/2.8));
            over(light,1.22*flare*bell(side/1.1));
          }
          if(mount&&model.style!=='correr')over(metalAt(u,refY),mount);
          if(postDist>=0&&postDist<13.2&&head>=-1.28&&foot>=0){
            // The profile in the photo leans slightly toward the centre.
            // Straighten its two edges on the sphere and keep the reflections.
            const z=clamp((y-upper)/(1875-upper));
            const col=947.7-2.55*z+postDist*(22.15-2.4*z)/13.2;
            over(metalAt(col,201+z*953),1);
            if(head<-.38)over(dark,.84);
            else if(head<.43)over(light,model.finish==='Preto'?.17:.63);
          }
        }
        red+=R;green+=G;blue+=B;alpha+=A;
      }
      if(alpha){
        for(const [k,total] of [red,green,blue].entries())buf[p*4+k]=Math.round(255*clamp(total/alpha/255));
        buf[p*4+3]=Math.round((255-occluders[p])*alpha/scale);
      }
    }
  }
  return buf;
}

// A single camera and wall finish for all cards. Frame the upper pane
// and stay so the chrome profile remains readable at phone sizes.
async function preview(id){
  const source=await sharp('public'+bathroomPatch('shower-back','certeca-bali-grafite'))
    .composite([{input:'public'+bathroomPatch('shower-screen',id)}]).raw().toBuffer();
  const w=920,h=800,output=Buffer.alloc(w*h*3);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const dx=(i+.5-w/2)/1450,dy=(j+.5-h/2)/1450;
    const x=Math.floor(2880+focal*(Math.atan(dx)-.247))-left;
    const y=Math.floor(1440+focal*Math.atan2(dy,Math.hypot(1,dx)))-top;
    const p=(y*width+x)*4;
    for(let k=0;k<3;k++)output[(j*w+i)*3+k]=source[p+k];
  }
  await sharp(output,{raw:{width:w,height:h,channels:3}}).resize(460,400)
    .webp({quality:93,smartSubsample:true}).toFile('public'+screenPreview(id));
}

export async function renderPanels(ids){
  const occluders=await matte([walkIn.bowl,walkIn.basin],[],rect);
  const source=await optics();
  for(const id of ids){
    const data=panel(screenModels[id],source,occluders);
    const info=await sharp(data,{raw:{width,height,channels:4}}).webp({lossless:true}).toFile('public'+bathroomPatch('shower-screen',id));
    await preview(id);
    console.log(id,info.size);
  }
}
