// Run from the repository root with node scripts/sotao.mjs [bilhar|chegada] [part ...]
import sharp from 'sharp';
import {mkdirSync,readFileSync} from 'node:fs';
import {atticRect,atticUrl,atticProducts,atticPaint} from '../lib/attic.js';
import {bathHandles} from '../lib/suiteDoors.js';
import {geometry,doors,skylights,baseboard} from './sotao-recortes.mjs';

const W=5760,H=2880,S=W/1640,R=820/Math.PI;
const clip=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
const byte=v=>Math.round(clip(v,0,255)), mix=(a,b,t)=>a+(b-a)*t;
const raw=(b,width=W,height=H,channels=3)=>sharp(b,{raw:{width,height,channels}});
const webp={quality:95,alphaQuality:100,smartSubsample:true,effort:4};
const dir='scripts/variants/sotao/';
sharp.cache(false);

async function matte(shapes) {
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="5760" height="2880" viewBox="0 0 1640 820"><rect width="1640" height="820"/>'+shapes+'</svg>';
  return sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
}
async function texture(file) {
  const {data,info:{width:w,height:h}}=await sharp(file).removeAlpha().raw().toBuffer({resolveWithObject:true});
  return (u,v,k)=>{
    const a=clip(u-.5,0,w-1.001), b=clip(v-.5,0,h-1.001),i=Math.floor(a),j=Math.floor(b);
    const p=(j*w+i)*3+k,q=p+w*3;
    return mix(mix(data[p],data[p+3],a-i),mix(data[q],data[q+3],a-i),b-j);
  };
}

// Inverse rectilinear projection. Only the table and the contact shadow on
// the rug come from the retouch. Keep the two doors and surroundings editable.
async function installTable(base) {
  const sample=await texture(dir+'mesa.png'), protect=Buffer.alloc(W*H);
  const c=Math.cos(-.606),s=Math.sin(-.606);
  for(let j=1510;j<2690;j++) {
    const b=Math.tan((410-(j+.5)/S)/R);
    for(let i=1560;i<4260;i++) {
      const angle=((i+.5)/S-820)/R-.03,ca=Math.cos(angle),z=c*ca+s*b;
      if(z<=0)continue;
      const x=768+383*Math.sin(angle)/z, y=512-383*(c*b-s*ca)/z;
      if(y<373||y>922) continue;
      const t=clip((y-377)/216);
      const u=474+(x-mix(465,165,t))/(mix(1052,1413,t)-mix(465,165,t))*571;
      // Register both front corners, keeping horizontal rails perfectly straight.
      const a=768+(u-759.5)*mix(1,1164/571,t)-8.5*(1-t);
      const v=y<593?380+(y-377)*190/216:y<656?570+(y-593)*56/63:626+(y-656)*1.25;
      const edge=v<570?(v-380)*1.525+286 : v<595?582-(v-570)*.26:570-(v-595)*.21;
      const dist=Math.min(v-379.7,edge-Math.abs(a-768),626-v);
      const solid=clip(dist+.7);
      const shadow=clip((v-623)/2)*clip((936-v)/124)*clip((386+(v-626)*.89-Math.abs(a-768))/12);
      const alpha=Math.max(solid,shadow);
      if(!alpha)continue;
      const p=j*W+i;
      const legs=v>=620&&v<=752 && (a>390+.55*(v-626) && a<512+.27*(v-626)||a<1148-.59*(v-626)&&a>1029-.30*(v-626));
      protect[p]=byte(255*Math.max(solid,legs?shadow:0));
      for(let k=0;k<3;k++)base[3*p+k]=byte(mix(base[3*p+k],sample(a,v,k),alpha));
    }
  }
  return protect;
}
async function wood(id) {
  const path='public/textures/'+id;
  const {w,h}=JSON.parse(readFileSync(path+'.json','utf8')),levels=[];
  for(const density of [680,340,170,85,42]) {
    const width=Math.round(w*density),height=Math.round(h*density);
    levels.push({width,height,data:await sharp(path+'.jpg').resize(width,height,{fit:'fill'}).removeAlpha().raw().toBuffer()});
  }
  return (x,y,level,k)=>{
    const {width,height,data}=levels[level];
    const u=((x/w)%1+1)%1*width,v=((y/h)%1+1)%1*height;
    const a=Math.floor(u),b=Math.floor(v),i=(b*width+a)*3+k;
    const dx=a===width-1?3-3*width:3,dy=b===height-1?(1-height)*width*3:width*3;
    return mix(mix(data[i],data[i+dx],u-a),mix(data[i+dy],data[i+dy+dx],u-a),v-b);
  };
}
async function render(scene,parts) {
  const b=scene==='sotao_bilhar';
  const need=part=>!parts.length||parts.includes(part);
  mkdirSync('public/pano/ia/'+scene+'/atelier',{recursive:true});
  const base=await sharp('public/pano/hd/'+scene+'.webp').removeAlpha().raw().toBuffer();
  const original=Buffer.from(base);
  const mask=geometry(b),table=b?await installTable(base):null;
  const railZone=await matte(mask.railZone), objects=await matte(mask.protect);
  const boundary=baseboard(b),edge=Float32Array.from({length:W},(_,i)=>boundary((i+.5)/S));
  // The railing crosses different depths. Resolve bars at native resolution,
  // using their measured darkness only inside the silhouette of the balustrade.
  function visible(p,part) {
    const coverage=objects[p]/255;
    if(coverage===1||table?.[p]===255)return 0;
    const l=original[3*p+1];
    let bar=railZone[p]/255*clip((49-l)/29);
    // Horizontal dark features of the original door and baseboard should
    // change with the finish. Only continuous vertical bars cross these strips.
    if(!b && bar && (part==='skirting'||part==='interior-door')){
      const above=original[(p-W*21)*3+1],below=original[(p+W*21)*3+1];
      bar*=clip((55-Math.max(above,below))/30);
    }
    return (1-coverage)*(1-(table?.[p]||0)/255)*(1-bar);
  }
  const exportLayer=async(part,product,buf)=>{
    const {width,height}=atticRect(scene,part),url=atticUrl({scene,part,product});
    await raw(buf,width,height,4).webp(webp).toFile('public'+url);
    console.log(url);
  };
  async function layer(part,product,coverage,paint,saveBase=false) {
    const {left,top,width,height}=atticRect(scene,part);
    const buf=Buffer.alloc(width*height*4);
    for(let j=top;j<top+height;j++)for(let i=left;i<left+width;i++) {
      const p=j*W+i;
      if(!coverage[p])continue;
      const alpha=coverage[p]*((!b && part==='floor-dry' && lower?.[p] && j>485*S) ? 1 : visible(p,part));
      if(alpha<.5)continue;
      const dest=4*((j-top)*width+i-left);
      const color=paint((i+.5)/S,(j+.5)/S,p,edge[i]);
      if(!color)continue;
      for(let k=0;k<3;k++) {
        const c=buf[dest+k]=byte(color[k]);
        if(saveBase)base[3*p+k]=byte(mix(base[3*p+k],c,alpha/255));
      }
      buf[dest+3]=byte(alpha);
    }
    await exportLayer(part,product,buf);
  }
  const lower=b?null:await sharp('public/pano/masks/sotao_chegada/floor-dry@3.png').resize(W,H,{fit:'fill'}).extractChannel(0).raw().toBuffer();
  if(need('floor-dry')) {
    const coverage=await matte(mask.floor);
    if(lower)for(let p=0;p<coverage.length;p++)coverage[p]=Math.max(coverage[p],lower[p]);
    const light=await raw(original).blur(13).extractChannel(1).raw().toBuffer();
    for(const [index,id] of atticProducts['floor-dry'].entries()) {
      const sample=await wood(id);
      if(b)await sharp('public/textures/'+id+'.jpg').resize(360,270).webp({quality:90}).toFile('public/catalog/previews/sotao-'+id+'.webp');
      const tint=[[171,123,82],[218,183,149],[76,52,43]][index];
      await layer('floor-dry',id,coverage,(x,y,p,line)=>{
        const stairs=lower?.[p]>0;
        if(!stairs && y<line-.25)return;
        if(b&&x>713&&x<925&&y<488)return;
        const elevation=Math.max(.035,(y-410)/R),theta=(x-820)/R;
        const eye=b||stairs?1.52:.58;
        const dist=eye/Math.tan(elevation);
        const u=Math.sin(theta)*dist,v=Math.cos(theta)*dist;
        // A rectangular rug lives in the same horizontal plane as the boards.
        // Clipping it in UV space keeps the near edge straight even at the nadir.
        const rug=b?Math.max(Math.abs(u-.04)-1.655,.194-v,v-1.25):Infinity;
        if(rug<=0)return;
        const level=clip(Math.round(Math.log2(eye*.65/(Math.sin(elevation)**2))),0,4);
        const wall=clip((y-line)/2),contact=(1-.17*(1-wall))*(1-.23*Math.exp(-rug*86));
        if(stairs && y<798 && x>434&&x<1120) {
          // Keep the original tread noses, risers, grain and pool of stair light.
          return tint.map((c,k)=>{
            const value=original[p*3+k],mid=[175,122,79][k];
            const m=c/mid,grain=sample(u,v,level,k)-c;
            return (value<mid?value*m:c+(value-mid)*(255-c)/(255-mid))+grain*.19;
          });
        }
        let gain=clip(light[p]/126,.28,1.35);
        if(b&&x>515&&x<1140&&y<600)gain=mix(gain,1,clip((y-506)/26));
        if(y>775)gain=mix(gain,.93,clip((y-775)/28));
        const shading=contact*(gain<1?gain:.9+.1*gain);
        return [1.035,.976,.91].map((c,k)=>sample(u,v,level,k)*c*shading);
      },b&&index===0);
    }
    if(b) {
      const out='sotao_bilhar-v2';
      await raw(base).webp(webp).toFile('public/pano/hd/'+out+'.webp');
      await raw(base).resize(1774).webp({quality:91}).toFile('public/pano/'+out+'.webp');
      await raw(base).resize(640).jpeg({quality:87}).toFile('public/pano/'+out+'-thumb.jpg');
    }
  }
  if(need('wall-paint')) {
    const coverage=await matte(mask.wall);
    const stairWall=b?null:await matte(mask.stairWall);
    if(stairWall)for(let p=0;p<coverage.length;p++)coverage[p]=Math.max(coverage[p],stairWall[p]);
    for(const [id,color] of Object.entries(atticPaint)) {
      await layer('wall-paint',id,coverage,(x,y,p,line)=>{
        if(b) {
          if((x<735||x>902)&&y>=line-mask.trim(x,y))return;
        } else {
          if(lower[p]>64)return;
          if(stairWall[p]<64 && y>=line-mask.trim(x,y))return;
        }
        // Keep individual fronds, including the negative space behind them.
        const foliage=b?x>950&&x<998&&y>397&&y<437:x>597&&x<643&&y>360&&y<411;
        if(foliage && (original[3*p]<original[3*p+1]*1.14 && original[3*p+1]>original[3*p+2]*1.27 || original[3*p+1]<88))return;
        const l=original[p*3+1];
        // White bounce and direct lamp reflections keep their original colour.
        const bounce=.11+.84*clip((l-178)/68)**1.45;
        return color.map((v,k)=>original[3*p+k]*mix(v/227,1,bounce));
      });
    }
  }
  if(need('skirting')) {
    const coverage=await matte(mask.trimArea),sample=await wood('junia-nat340');
    for(const [index,id] of atticProducts.skirting.entries()) {
      await layer('skirting',id,coverage,(x,y,p,line)=>{
        const height=mask.trim(x,y)*[1.52,1.22,1][index],dy=line-y;
        if(line<=0||dy<(!b&&(x<309||x>1350)?-1.8:-.25)||dy>height)return;
        const t=dy/height;
        const gain=(.89+.10*Math.cos(x/R))*(t>.89?1.18:t<.13?.72:.90+.14*t);
        return [0,1,2].map(k=>gain*(index===0?[255,243,226][k]:index===1?sample(x/114,dy/95,2,k):[37,33,30][k]));
      });
    }
  }
  if(need('window')) {
    const coverage=await matte(skylights(b));
    await layer('window',atticProducts.window[0],coverage,(x,y,p)=>{
      const light=original[3*p+1];
      return [39,40,43].map(v=>v*.46+light*.23);
    });
  }
  const frames=doors(b);
  if(need('interior-door')) {
    const coverage=await matte(frames.map(([l,t,r,h,y,z])=>'<path fill="white" d="M'+l+' '+t+'L'+r+' '+h+'V'+z+'L'+l+' '+y+'Z"/>').join(''));
    for(const id of atticProducts['interior-door']) {
      const sample=await wood(id);
      const spec=JSON.parse(readFileSync('public/textures/'+id+'.json'));
      await layer('interior-door',id,coverage,(x,y,p)=>{
        const right=x>820;
        const [l,t,r,h,bot,end]=frames[Number(right)];
        const u=(x-l)/(r-l),v=(y-mix(t,h,u))/(mix(bot,end,u)-mix(t,h,u));
        const framing=Math.min(u,1-u,v*2.35);
        const falloff=clip((framing-.067)/.17);
        const bevel=framing<.012?.81:framing<.042?1.06:framing<.058?.53:framing<.072?.33:.92+.08*falloff;
        const lighting=(b?.98:.81)*bevel*(1-.18*(1-v)**6-.1*v+.04*Math.sin(u*3.14));
        const normal=clip((u-.065)/.87);
        return [1.035,.967,.897].map((c,k)=>lighting*c*sample(normal*spec.w,v*spec.h,0,k));
      });
    }
  }
  // The door leaves hide the original hardware, so restore a black lever
  // whenever only a door finish is chosen. Rails pass in front of both.
  if(need('door-handle'))for(const [id,{swatch}] of Object.entries(bathHandles)) {
    const part='door-handle';
    const {left,top,width,height}=atticRect(scene,part);
    const tone=v=>'rgb('+swatch.map(c=>byte(c*v+(v>1?(v-1)*78:0))).join(',')+')';
    const body=frames.map(([,,,,,,x,y],i)=>{
      const scale=b?1:.66;
      const shape='<circle r="2.55"/><rect x="-.5" y="-1.05" width="6.8" height="2.1" rx=".7"/>';
      return '<g transform="translate('+x+' '+y+') scale('+(i?scale:-scale)+' '+scale+')">'+
        '<ellipse rx="4.3" ry="3.1" fill="#61341b" opacity=".17" cy=".35"/>'+
        '<g transform="translate(.3 .72)" fill="#21150b" opacity=".62">'+shape+'</g>'+
        '<g fill="url(#metal)">'+shape+'</g><circle r="1.6" fill="'+tone(.52)+'"/>'+
        '<path fill="url(#metal)" d="M0 -1.2H6.7L7 -.6V.9L6.6 1.15H0Q-1.3 0 0 -1.2Z"/></g>';
    }).join('');
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+[left/S,top/S,width/S,height/S].join(' ')+'"><defs><linearGradient id="metal" x2="0%" y2="100%">'+[.66,1.58,1.03,.72,.36,.78].map((v,i)=>'<stop offset="'+i*20+'%" stop-color="'+tone(v)+'"/>').join('')+'</linearGradient></defs>'+body+'</svg>';
    const buf=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
    if(!b)for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
      const p=(top+y)*W+x+left;
      if(original[p*3]<39&&original[(p-8*W)*3]<45)buf[4*(y*width+x)+3]=0;
    }
    await exportLayer(part,id,buf);
  }
}
const [which,...parts]=process.argv.slice(2);
for(const name of ['bilhar','chegada'])if(!which||which===name)await render('sotao_'+name,parts);
