// Bake small local layers in the same camera as the walls. All lengths in metres.
// Run from the project root: node scripts/wc-social-sanita.mjs
import sharp from 'sharp';
import {readFileSync, mkdirSync} from 'node:fs';
import {wcParts,toiletRect} from '../lib/wcSocial.js';

const root='public/pano/ia/wc_social/sanita', read=f=>JSON.parse(readFileSync('data/'+f+'.json'));
mkdirSync(root,{recursive:true});
const scope=read('scope'), products=read('products');
const panos=read('ia-variants').wc_social;
const rect=toiletRect, {left,top,width:W,height:H}=rect;
const px=2880/Math.PI, angle=Math.atan2(5,12), depth=1.482, camera=1.5;
const clamp=t=>Math.max(0,Math.min(1,t)), gauss=t=>Math.exp(-t*t);
const image=(buf,channels=4,width=W,height=H)=>sharp(buf,{raw:{width,height,channels}});
const write=(name,im)=>im.webp({quality:96,alphaQuality:100,effort:5,smartSubsample:true}).toFile(root+'/'+name+'.webp');
const svgMask=async d=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="'+left+' '+top+' '+W+' '+H+'"><path fill="white" d="'+d+'"/></svg>')).extractChannel('alpha').raw().toBuffer();
// The paper roll is closer to the camera than both the lid and the porcelain.
const paper=await svgMask('M2482 2246 L2492 2169 C2497 2137 2546 2123 2583 2134 Q2604 2139 2612 2163 C2619 2186 2629 2226 2626 2239 Q2624 2262 2595 2269 C2546 2282 2490 2269 2482 2246Z');
const cover=await svgMask(wcParts.toilet.path);
const dir=(x,y)=>[(x-2880)/px+angle,(y-1440)/px];
async function prepareTiles() {
  // Reveal the areas hidden by the original bowl only when a new one is shown.
  // Match the catalogue chip, phase and orientation of the existing floor/wall.
  // Sharp's morphology operates on dark foreground. Expand the white area
  // into the existing tile by 10 px for a feathered, halo-free transition.
  const blend=await image(cover,1).erode(18).blur(5).greyscale().raw().toBuffer();
  const base=await sharp('public/pano/hd/wc_social.webp').extract(rect).removeAlpha().raw().toBuffer();
  const line=x=>1440+px*Math.atan(camera*Math.cos((x-2880)/px+angle)/depth)-2;
  for(const kind of ['wall-tile','floor-wet']){
    const floor=kind==='floor-wet', dim=floor?512:576;
    for(const id of [...Object.keys(panos[kind].images),...floor?[]:['original']]){
      const product=products.find(m=>m.id===id);
      let chips=[];
      if(product){
        const src=sharp(product.image.replace('assets/','public/catalog/'));
        const {width:w,height:h}=await src.metadata();
        const margin=id==='urban-bege-60'?.19:.025;
        const ch=floor?h-2*Math.floor(h*margin):Math.round(h*(id.startsWith('urban-')?.288:id==='certeca-compacto-parede'?.48:.98));
        const cw=floor?ch:Math.round(w*(id.startsWith('urban-')?.592:.98));
        const n=Math.floor(cw/ch);
        for(let i=0;i<n;i++)chips.push(await src.clone().extract({left:Math.round((w-cw)/2+(cw-ch)*i/Math.max(1,n-1)),top:Math.round((h-ch)/2),width:ch,height:ch}).resize(dim,dim).removeAlpha().raw().toBuffer());
      }
      const rgba=Buffer.alloc(W*H*4);
      for(let j=0;j<H;j++)for(let i=0;i<W;i++){
        const p=j*W+i,x=left+i+.5,y=top+j+.5;
        if(!blend[p] || (floor ? y<line(x) : y>=line(x)))continue;
        const [yaw,pitch]=dir(x,y), dist=floor?camera/Math.tan(pitch):depth/Math.cos(yaw);
        const side=dist*Math.sin(yaw), forward=dist*Math.cos(yaw), h=camera-dist*Math.tan(pitch);
        const a=(floor?.73481947-forward:side+.07799375)/.6, b=floor?(side+.07799375)/.6:h/.6;
        const ia=Math.floor(a),ib=Math.floor(b);
        let s=a-ia,t=b-ib, index=0;
        if(floor) {
          const rot=((ia*3+ib+ia*ib)%4+4)%4;
          for(let k=0;k<rot;k++)[s,t]=[t,1-s];
        } else {
          const key=ia*17+ib*31+ia*ib*7+1440;
          if(key&1)s=1-s;if(key&2)t=1-t;
          if(chips.length)index=(key>>2)%chips.length;
        }
        const offset=3*(Math.round(t*(dim-1))*dim+Math.round(s*(dim-1)));
        const seam=clamp(1.02-275*Math.min(s,t,1-s,1-t));
        const d=y-line(x);
        const sun=clamp((x-2731)/198+.001*(y-2320));
        const light=floor ? .365+(.445+.155*clamp((y-2214)/80))*sun*sun*(3-2*sun)
            +.048*clamp((y-2320)/44)+.05*gauss((x-2500)/95)
          : .78+.11*clamp(h/.42)-.33*gauss((side-.095)/.18)*gauss((h-.15)/.23);
        const shade=light*(1-.12*Math.exp(-Math.abs(d)/3))*(1-.22*seam);
        for(let k=0;k<3;k++){
          let v;
          if(!product) v=base[(Math.min(39,Math.abs((j+30)%78-39))*W+i)*3+k]*(light/.86);
          else v=chips[index][offset+k]*(floor?[.925,.9,.865]:[1.015,.964,.898])[k]*shade;
          rgba[4*p+k]=Math.min(255,Math.round(v));
        }
        rgba[4*p+3]=Math.round(blend[p]*(1-paper[p]/255));
      }
      await write(kind+'-'+id,image(rgba));
    }
  }
}

// Parametric contours from the product profiles. Cross-sections are joined
// with smooth normals, then projected directly onto the spherical camera.
const S=3, w=W*S,h=H*S, N=160;
const norm=([x,y,z])=>{const d=Math.hypot(x,y,z)||1;return[x/d,y/d,z/d]};
const sub=(a,b)=>a.map((v,k)=>v-b[k]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const mix=(a,b,t)=>a.map((v,k)=>v*(1-t)+b[k]*t);
const CX=.268;
function project([x,y,z]) {
  const d=depth-y,r=Math.hypot(x,d);
  return [(2880+px*(Math.atan2(x,d)-angle)-left)*S,(1440+px*Math.atan2(camera-z,r)-top)*S,Math.hypot(r,camera-z)];
}
function ring({half,start,end,back,front,power=2},z,inset=0){
  const a=half-inset, b=start+inset, e=end-inset;
  const rf=Math.min(a,front-inset), rb=Math.min(a,back-inset);
  const pts=[];
  // Each corner carries short, tangential lead-ins to keep seams sharp.
  for(let q=0;q<4;q++){
    const f=q<2,r=f?rf:rb, side=q===1||q===2?-1:1;
    const curve=v=>Math.sign(v)*Math.pow(Math.abs(v),2/(f?power:2));
    for(let i=0;i<N/4;i++){
      const theta=(q+clamp((i-1)/(N/4-3)))*Math.PI/2;
      let u=side*(a-r)+r*curve(Math.cos(theta)),v=(f?e-r:b+r)+r*curve(Math.sin(theta));
      if(i===0||i===N/4-1){
        const offset=Math.min(.002,.35*(a-r));
        if((i===0)===(q%2===0))v+=f?-.002:.002;
        else u-=side*offset;
      }
      pts.push([CX+u,v,z]);
    }
  }
  return pts;
}
function triangle(buf,depths,A,B,C) {
  const [x0,y0]=A,[x1,y1]=B,[x2,y2]=C;
  const xMin=Math.max(0,Math.floor(Math.min(x0,x1,x2))), xMax=Math.min(w-1,Math.ceil(Math.max(x0,x1,x2)));
  const yMin=Math.max(0,Math.floor(Math.min(y0,y1,y2))), yMax=Math.min(h-1,Math.ceil(Math.max(y0,y1,y2)));
  const det=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2);
  if(Math.abs(det)<1e-6)return;
  for(let y=yMin;y<=yMax;y++)for(let x=xMin;x<=xMax;x++){
    const dx=x+.5-x2,dy=y+.5-y2;
    const a=((y1-y2)*dx+(x2-x1)*dy)/det, b=((y2-y0)*dx+(x0-x2)*dy)/det, c=1-a-b;
    if(a< -1e-6||b< -1e-6||c< -1e-6)continue;
    const i=y*w+x,d=a*A[2]+b*B[2]+c*C[2];
    if(d>depths[i])continue;
    depths[i]=d;
    for(let k=0;k<3;k++)buf[4*i+k]=a*A[3+k]+b*B[3+k]+c*C[3+k];
    buf[i*4+3]=255;
  }
}
function light(pt,n,black,finish,ao) {
  const [x,y,z]=pt,[nx,ny,nz]=n,eye=norm(sub([0,depth,camera],pt));
  const spec=light=>dot(n,norm(mix(norm(sub(light,pt)),eye,.5)));
  const wall=1-.22*Math.exp(-Math.max(0,y)/.064);
  const roll=1-.15*gauss((x-.04)/.10)*gauss((y-.44)/.14);
  const ambient=wall*roll*ao;
  const horizontal=clamp(nz);
  const sun=.476+.16*ny+.112*nx+.46*horizontal+.055*clamp(x/.47)-.12*clamp((.37-z)/.20);
  const top=finish==='lid',ceramic=finish==='body';
  const base=black?(ceramic?[45,44,43]:[49,48,47]):(top?[253,237,216]:[250,233,212]);
  const reflect=eye.map((v,k)=>2*dot(n,eye)*n[k]-v);
  const edge=(1-clamp(dot(eye,n)))**3;
  const glare=(black?1:.64)*(Math.pow(clamp(spec([.74,.65,2.4])),ceramic?240:95)*83+
    Math.pow(clamp(spec([-.3,1.34,2.22])),190)*39+
    gauss((reflect[2]-.34)/.083)*clamp(reflect[0]*2)*51+edge*35);
  const led=gauss((reflect[2]-.014)/.041)*clamp(reflect[0]*3)*35;
  const broad=gauss((reflect[0]+.35)/.29)*clamp(reflect[1]+.5)*(black?11:4)
    +gauss((nx+.56)/.17)*gauss((nz+.05)/.55)*(black?21:15)
    +gauss((nx-.42)/.07)*gauss((nz+.04)/.28)*(black?28:18)
    +gauss((nx+.12)/.12)*gauss((nz+.09)/.20)*(black?7:10)
    +gauss((x-.367)/.09)*gauss((y-.113)/.185)*horizontal*(black?17:5);
  return base.map((v,k)=>Math.min(255,(v*sun+(glare+led+broad)*[1,.948,.85][k])*ambient));
}
function loft(buf,depths,rings,black,finish){
  const rows=rings.map(({points,ao},i)=>points.map((pt,j)=>{
    const dx=sub(points[(j+1)%N],points[(j+N-1)%N]);
    const before=rings[i-1]?.points[j],after=rings[i+1]?.points[j];
    const dz=norm(mix(before?norm(sub(pt,before)):[0,0,0],after?norm(sub(after,pt)):[0,0,0],.5));
    const n=i===rings.length-1 ? [0,0,1] : norm(cross(dx,dz));
    return [...project(pt),...light(pt,n,black,finish,ao)];
  }));
  for(let r=1;r<rows.length;r++)for(let j=0;j<N;j++){
    const a=rows[r-1],b=rows[r],k=(j+1)%N;
    triangle(buf,depths,a[j],a[k],b[j]);triangle(buf,depths,a[k],b[k],b[j]);
  }
}
function solid(buf,depths,shape,z0,z1,radius,black,finish,baseAO=1,topAO=1){
  const rings=[];
  for(let q=0;q<=16;q++){
    const t=-Math.PI/2+Math.PI*q/16;
    const z=(q<=8?z0+radius:z1-radius)+radius*Math.sin(t);
    const ao=baseAO+(topAO-baseAO)*clamp((z-z0)/(z1-z0));
    rings.push({points:ring(shape,z,radius*(1-Math.cos(t))),ao});
    if(q===8)rings.push({points:ring(shape,z1-radius),ao:topAO});
  }
  // Subdivide the top in world space so the lighting and depth of the lid
  // follow the perspective of the camera even at the edge of a wide view.
  const rim=rings.at(-1).points;
  for(let k=1;k<=32;k++)rings.push({points:rim.map(pt=>mix(pt,[CX,(shape.start+shape.end)/2,z1],k/32)),ao:topAO});
  loft(buf,depths,rings,black,finish);
}
const models = [
  {id:'wc-91427289',half:.1825,end:.50,front:.178,back:.024,power:2.08,dark:true},
  {id:'wc-91427286',half:.18,end:.545,front:.176,back:.038,power:2.02,classic:true},
  {id:'wc-91427291',half:.17,end:.505,front:.074,back:.017,power:2.35},
];
export async function render(model,seat) {
  const shape={...model,start:0};
  const buf=Buffer.alloc(w*h*4), depths=new Float32Array(w*h).fill(Infinity);
  const ledge=.412, dark=!!shape.dark;
  const rows=[];
  const section=(z,width,shorter,rf,ao=1,back=shape.back)=>{
    const spec={...shape,half:shape.half*width,end:shape.end-shorter,front:rf,back};
    rows.push({points:ring(spec,z),ao});
  };
  if(shape.classic) {
    // Traditional round pan. The underside curves in under the overhanging rim.
    section(.065,.52,.16,.089,.70);
    section(.069,.59,.153,.102,.79);
    section(.082,.65,.14,.114,.87);
    section(.11,.68,.128,.119);
    section(.19,.71,.121,.124,.85);
    section(.237,.735,.12,.128,.77);
    section(.256,.77,.12,.134,.82);
    section(.269,.81,.109,.138,.77);
    section(.278,.86,.091,.15,.78);
    section(.287,.90,.062,.157,.77);
    section(.294,.94,.037,.164,.88);
    section(.305,.97,.019,.17);
    section(.323,.99,.007,.174);
    section(.35,.998,.002,.175);
    // Continuous rear mounting spine, behind the recessed front bowl.
    solid(buf,depths,{...shape,end:.135,front:.03,half:.153},.054,.369,.014,false,'body',.8,.85);
  } else {
    const round=shape.front>.12;
    const low=round?.096:.09;
    for(const [z,s,ao] of [[low,.0,.73],[low+.003,.23,.79],[low+.01,.4,.89],[low+.02,.47,.97],[.165,.60,1],[.255,.78,1],[.335,.925,1],[.38,.99,1]]){
      const size=(round?.81:.855)+(round?.19:.145)*s;
      section(z,size,(round?.103:.116)*(1-s),shape.front*size,ao);
    }
  }
  section(.394,1,0,shape.front);section(.402,1,0,shape.front,.98);
  section(.407,.995,.001,shape.front,.985);section(.410,.982,.003,shape.front-.003);
  section(.412,.96,.007,shape.front-.007,.98);
  section(.412,.92,.014,shape.front-.014,.75);
  section(.412,.86,.025,shape.front-.025,.47);
  section(.412,.58,.104,shape.front*.52,.24);
  for(let k=1,pts=rows.at(-1).points;k<=10;k++)rows.push({points:pts.map(pt=>mix(pt,[CX,.215,ledge],k/10)),ao:.2});
  loft(buf,depths,rows,dark,'body');
  const black=seat?seat==='wc-82282378':dark;
  const slim=seat==='wc-82264231'||(!seat&&shape.front<.10);
  const radius=slim?.004:.006, thickness=slim?.012:seat==='tampo-nexo'?.024:.019;
  const start=.032,base=ledge+.004;
  const f=shape.front, rf=seat==='wc-82264231'?Math.min(f,.105):seat?Math.min(shape.half-.006,f+.02):f;
  const lid={...shape,start,back:.035,front:rf-.004,half:shape.half-.004,end:shape.end-.004};
  const support={...lid,half:lid.half-.005,front:lid.front-.005,end:lid.end-.004};
  solid(buf,depths,support,base,base+.019,.006,black,'ring',.65,.91);
  solid(buf,depths,lid,base+.022,base+.022+thickness,radius,black,'lid',.72,1);
  const result=await image(buf,4,w,h).resize(W,H,{kernel:'lanczos3'}).raw().toBuffer();
  // Soft occlusion attached to the individual model, restricted to the wall
  // and floor behind the pan. The foreground roll stays in front of it.
  const silhouette=image(result).extractChannel('alpha');
  const [soft,tight]=await Promise.all([15,4].map(r=>silhouette.clone().blur(r).raw().toBuffer()));
  for(let p=0;p<W*H;p++){
    const a=4*p+3, opacity=result[a]/255, y=top+Math.floor(p/W);
    const ao=(.35*tight[p]+.60*soft[p])/255*(.95-.68*clamp((y-2020)/140));
    const total=opacity+(1-opacity)*ao;
    if(total)for(let k=a-3;k<a;k++)result[k]=Math.round(result[k]*opacity/total);
    result[a]=Math.round(total*(255-paper[p]));
  }
  await write(shape.id+(seat?'-'+seat:''),image(result));
}
if(!process.argv.includes('--models'))await prepareTiles();
if(!process.argv.includes('--tiles'))for(const m of models)for(const seat of [null,...scope.options['toilet-seat']])await render(m,seat);
