// node scripts/suite-roupeiros.mjs
// Render a fitted wardrobe in the original suite opening. Local coordinates
// are measured in the HD sphere, not in a screenshot of the perspective view.
import {mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {wardrobeModels,wardrobeRect,wardrobePatch,wardrobePreview,flushWardrobe,exposedFloorPatch,exposedFloorRect} from '../lib/suiteWardrobe.js';
import {surfaceProducts} from '../lib/atelier.js';
import {lin,srgb,loadTex,sampleGround} from './texture-sampling.mjs';
import {shadePlaster} from '../lib/plaster.js';

const root='public/pano/ia/suite/roupeiros';
mkdirSync(root,{recursive:true});
const {left,top,width:W,height:H}=wardrobeRect;
const readRGB=async path=>{
  const {data,info}=await sharp(path).removeAlpha().raw().toBuffer({resolveWithObject:true});
  return {data,w:info.width,h:info.height};
};
const clamp=t=>Math.max(0,Math.min(1,t)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t)),gauss=t=>Math.exp(-t*t);
function sample({w,h,data},x,y){
  x=Math.max(0,Math.min(x,w-1.01));y=Math.max(0,Math.min(y,h-1.01));
  const i=x|0,j=y|0,a=x-i,b=y-j,p=3*(i+j*w),q=p+3*w;
  const channel=k=>mix(mix(data[p+k],data[p+k+3],a),mix(data[q+k],data[q+k+3],a),b);
  return [channel(0),channel(1),channel(2)];
}
const shade=(color,f)=>color.map(value=>value*f);
const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
function line(points,x){
  for(let i=1;i<points.length;i++){
    const [x0,y0]=points[i-1],[x1,y1]=points[i];
    if(x<=x1)return mix(y0,y1,clamp((x-x0)/(x1-x0)));
  }
  return points.at(-1)[1];
}

// The end panel returns all the way to the casing. At the far end of
// the run the bed hides the toe kick. Keep that silhouette on every finish.
// The final two blended pixels of the old wall start at x=62. Cover
// them with the end panel to avoid a bright hairline beside the trim.
const jamb=62, corner=262, end=679.5;
const originalPlinth=[[95,1158],[corner,1241],[310,1214],[374,1174],
  [430,1137],[479,1101],[530,1063],[560,1040],[601,1008],[641,976],[end,943]];
const duvet=[[474,1310],[479,1177],[490,1151],[500,1133],[520,1108],[545,1078],[565,1053],
  [590,1026],[610,1000],[624,988],[650,967],[665,953],[673,945],[678,934],[690,931],
  [702,922],[713,913],[722,897],[736,885],[760,868]];
const rug=[[188,1375],[200,1369],[245,1343],[275,1324],[330,1287],[360,1266],[390,1242],[460,1188],[478,1176]];
const original=await readRGB('public/pano/hd/suite.webp');

// In the old multi-product renders the wardrobe and door also change with
// the floor. Keep the existing floor mask outside this corner. Follow the
// actual door jamb and carpet here so their colour does not change.
async function floorMask(n){
  const file='public/pano/masks/suite/floor-dry@'+n;
  const {data,info}=await sharp(file+'.png').extractChannel(0).raw().toBuffer({resolveWithObject:true});
  const scale=5760/info.width;
  const threshold=[[1400,2000],[1536,2000],[1595,2045],[1682,2115],[1780,2190],[1804,2183],
    [1805,1801],[1888,1855],[1889,1900],[1930,1932],[1963,1929],[1995,1918]];
  for(let i=0;i<info.width;i++){
    const x=(i+.5)*scale,u=x-left;
    if(x<1460||u>680)continue;
    // The base panorama (no selection) still has the original short return.
    const floor=u<95?line(threshold,x):top+line(originalPlinth,u);
    const carpet=u<188||u>480?Infinity:top+line(rug,u)+1;
    const edge=u>=474?top+line(duvet,u):carpet;
    for(let j=Math.floor(1760/scale);j<2270/scale;j++){
      const y=(j+.5)*scale;
      // Beyond the far edge of the rug the original mask resumes on the
      // exposed floor. Inside it, clear even the old soft fringe.
      if(u>=188 && y>2135+.16*(u-188))continue;
      const below=clamp(.5+(y-floor)/scale);
      data[j*info.width+i]=Math.round(255*below*clamp(.5+(edge-y)/scale));
    }
  }
  await sharp(data,{raw:{width:info.width,height:info.height,channels:1}}).toColourspace('b-w').png().toFile(file+'-suite.png');
}

// Inverse projection. A straight vertical joint is a meridian. A horizontal
// joint interpolates in tangent space between the traced ceiling and floor.
// The fitted opening is independent of the freestanding catalogue sizes.
const focal=2880/Math.PI;
const slope=y=>Math.tan((1440-top-y)/focal);
// A line in space projects to a great circle in an equirectangular image.
// Interpolate the rays, not the pixels, so seams stay straight while panning.
function rail(x,x1,y1,x2,y2){
  return (slope(y1)*Math.sin((x2-x)/focal)+slope(y2)*Math.sin((x-x1)/focal))/Math.sin((x2-x1)/focal);
}
function column(x){
  const side=x<corner;
  const upper=side?rail(x,jamb,148,corner,72):rail(x,corner,72,end,343);
  const lower=side?rail(x,jamb,1168,corner,1241):rail(x,corner,1241,end,943);
  const roof=1440-top-focal*Math.atan(upper),base=1440-top-focal*Math.atan(lower);
  return {x,side,roof,base,edge:Math.min(line(duvet,x),x<478?line(rug,x):H)};
}

// AI finish plates, 948 × 1659. Trace the near jamb, corner and far jamb
// separately. Sample slightly inside the silhouette to keep the generated
// ceiling, floor, bedding and walls out of the panorama, even at full zoom.
const plates={
  classic:{
    ceiling:[[78,187],[175,146],[275,105],[319,87],[425,140],[525,196],[625,260],[725,332],[847,428]],
    bottom:[[78,1457],[175,1496],[275,1533],[319,1549],[425,1490],[525,1427],[625,1356],[725,1277],[847,1168]],
  },
  parisot:{
    ceiling:[[79,183],[175,145],[275,109],[326,90],[425,139],[525,197],[625,261],[725,330],[845,427]],
    bottom:[[79,1452],[175,1492],[275,1528],[326,1547],[425,1488],[525,1425],[625,1353],[725,1272],[845,1165]],
  },
  nymeria:{
    ceiling:[[77,174],[175,137],[275,104],[318,90],[425,142],[525,198],[625,264],[725,338],[836,432]],
    bottom:[[78,1459],[175,1497],[275,1534],[319,1548],[425,1484],[525,1420],[625,1351],[725,1276],[836,1175]],
  },
};

function plateColumn({ceiling,bottom},col){
  const t=col.side?(col.x-jamb)/(corner-jamb):(col.x-corner)/(end-corner);
  const position=points=>col.side?mix(points[0][0],points[3][0],t):mix(points[3][0],points.at(-1)[0],t);
  const x0=position(ceiling),x1=position(bottom);
  return {...col,x0,x1,y0:line(ceiling,x0)+1,y1:line(bottom,x1)-2};
}

function surface(plate,col,y){
  const t=(y-col.roof)/(col.base-col.roof);
  const sx=mix(col.x0,col.x1,t),sy=mix(col.y0,col.y1,t);
  return sample(plate,sx,sy);
}

// Supersample in angular space to avoid stair-stepping on thin rails.
// Out-of-silhouette pixels are transparent, except for soft contact shadows.
async function cabinet(product){
  const kind=product.replace('v5-','').replace('wardrobe-',''),buf=Buffer.alloc(W*H*4);
  const samples=2;
  const plate=await readRGB('scripts/variants/suite-roupeiros/'+kind+'.webp');
  if(plate.w!==948 || plate.h!==1659)throw new Error('Unexpected wardrobe plate size: '+kind);
  for(let i=0;i<W;i++){
    const rays=Array.from({length:samples},(_,s)=>plateColumn(plates[kind],column(i+(s+.5)/samples)));
    const {edge,base,roof}=column(i+.5);
    for(let j=Math.max(0,Math.floor(roof-51));j<Math.min(H,base+43,edge);j++){
      const x=i+.5,y=j+.5;
      const dx=Math.max(0,jamb-x,x-end),dy=Math.max(0,roof-y,y-base);
      const distance=Math.hypot(dx,dy);
      const ao=(y>base?.44:.265)*gauss(distance/4)+(y>base?.17:.09)*gauss(distance/21);
      const besideDoor=i<jamb && j>264+i*.19 && j<1168;
      const alpha=clamp(edge-j)*(besideDoor?smooth((i-jamb+4)/4):1);
      const p=4*(j*W+i);
      let n=0,r=0,g=0,b=0;
      if(distance<1)for(const col of rays)if(col.x>=jamb && col.x<=end)for(let k=0;k<samples;k++){
        const sy=j+(k+.5)/samples;
        if(sy<col.roof||sy>col.base)continue;
        const rgb=surface(plate,col,sy);
        r+=rgb[0];g+=rgb[1];b+=rgb[2];n++;
      }
      const total=n+(samples*samples-n)*ao;
      if(!total)continue;
      buf[p]=Math.round(255*clamp(r/total/255));
      buf[p+1]=Math.round(255*clamp(g/total/255));
      buf[p+2]=Math.round(255*clamp(b/total/255));
      buf[p+3]=Math.round(255*total*alpha/(samples*samples));
    }
  }
  const image=sharp(buf,{raw:{width:W,height:H,channels:4}});
  await image.clone().webp({quality:97,alphaQuality:100,smartSubsample:true,effort:5}).toFile('public'+wardrobePatch({product}));
  await preview(product,buf);
}

// The flush doors sit on one plane behind the original cabinet, starting
// at the plaster strip beside the jamb. Map four equal widths in world
// space, using the measured edges of the lacquered doors in the reference.
const near=82, far=566;
const seams=[100.5,386,569,711,827];
const upperEdge=[[100,199],[200,239],[370,310],[500,365],[630,421],[825,505]];
const lowerEdge=[[100,1449],[300,1375],[415,1332],[500,1300],[630,1248],[825,1170]];
function flushColumn(x){
  const u=Math.min(x,far);
  const ceiling=rail(u,near,155,far,341),ground=rail(u,near,1162,far,933);
  const t=clamp(Math.sin((u-near)/focal)*slope(933)/(ground*Math.sin((far-near)/focal)));
  const panel=Math.min(3,Math.floor(t*4));
  const sx=x<near?x*100/near:x>far?827+(x-far)*.82:mix(seams[panel],seams[panel+1],4*t-panel);
  const roof=x>far?341+.017*(x-far):680-focal*Math.atan(ceiling);
  const base=x>far?933+.078*(x-far):680-focal*Math.atan(ground);
  const old=column(x),lip=line(originalPlinth,x);
  return {x,sx,roof,base,old,lip,y0:line(upperEdge,sx),y1:line(lowerEdge,sx)};
}

// Extend the original warm oak into the recovered floor space. The
// generated floor stops at the bedding, so sample inside its clean area.
function oak(plate,col,y){
  const {x,base}=col;
  const u=clamp((x-near)/(far-near));
  const sx=105+(Math.min(x,far)-near)*1.01+.5*Math.max(0,x-far),sy=line(lowerEdge,sx)+5+(y-base)*.96;
  const roomLight=1-.18*u-.07*smooth((x-470)/95);
  const color=sample(plate,sx,sy);
  return color.map((v,k)=>v*roomLight*[.99,.96,.91][k]);
}
const contact=(col,y)=>(1-.47*gauss((y-col.base)/1.9)-.18*gauss((y-col.base)/14))
  *(1-.17*gauss((col.old.edge-y)/14));
function floorAlpha(col,y,overlay=false){
  const {x,base,lip,old}=col;
  // The replacement floor must stay opaque throughout the base patch's
  // feather. Fading the two together leaves a stripe of the original oak.
  const threshold=smooth((x-70)/20+(overlay?.6:0)-Math.max(0,y-base-4)/28);
  return clamp(y-base+.5)*clamp(old.edge-y+.5)*threshold
    *smooth(((overlay?690:686)-x)/(overlay?4:7))*smooth((lip+(overlay?71:40)-y)/29);
}
const put=(buf,p,rgb,opacity)=>{
  for(let k=0;k<3;k++)buf[p+k]=Math.round(255*clamp(rgb[k]/255));
  buf[p+3]=Math.round(255*clamp(opacity));
};
async function flushCabinet(){
  const photo=await readRGB('scripts/variants/suite-roupeiros/raso.png');
  if(photo.w!==948||photo.h!==1659)throw Error('Unexpected image size for flush wardrobe');
  const buf=Buffer.alloc(W*H*4),lightMask=Buffer.alloc(W*H*4);
  const cols=Array.from({length:W},(_,i)=>flushColumn(i+.5));
  for(const col of cols){
    const {x,sx,roof,base,old,lip,y0,y1}=col;
    if(x<=jamb || x>718)continue;
    for(let j=Math.max(0,Math.floor(old.roof-85));j<Math.min(H,old.edge,lip+52);j++){
      const y=j+.5,p=4*(W*j+Math.floor(x));
      if(y>=base){
        const opacity=floorAlpha(col,y);
        if(opacity)put(buf,p,shade(oak(photo,col,y),contact(col,y)),opacity/clamp(y-base+.5));
        continue;
      }
      const alpha=smooth((x-jamb)/16)*smooth((718-x)/32)*smooth((y-old.roof+85)/58)
        *(1-smooth((x-680)/16)*(1-smooth((y-292)/40)));
      if(!alpha)continue;
      lightMask[p]=255;
      let color;
      if(y<roof-1.6){
        // Continue the ceiling light behind the old projecting corner.
        // Keep the original downlight and the wall beyond it untouched.
        const ceiling=sample(photo,sx,Math.max(1,y0-(roof-y)*1.12-4));
        color=shade(ceiling,.94-.035*gauss((roof-y)/19));
      }else if(x<near || x>far){
        const u=x<near?Math.min(sx,98):mix(Math.max(830,sx),834,smooth((y-706)/164));
        const v=mix(511,1166,clamp((y-roof)/(base-roof)));
        const plaster=sample(photo,u,x<near?y*photo.h/H:v);
        const shadow=1-.12*gauss((x-far)/17)-.1*gauss((roof-y)/26);
        color=shade(plaster,shadow);
        if(x>far&&y>base-22){
          const skirting=base-y;
          color=shade(plaster,(1-.2*gauss(skirting/3)+.19*gauss((skirting-17)/1.2))*shadow);
        }
      }else{
        lightMask[p]=205;
        const v=clamp((slope(y)-slope(roof))/(slope(base)-slope(roof)));
        const sy=mix(y0+3,y1-3,v);
        color=sample(photo,sx,sy);
        // Narrow recessed shadow gaps at the upper and lower reveals.
        const reveal=Math.min(y-roof,base-y);
        color=shade(color,1-.58*gauss(reveal/1.1)-.13*gauss(reveal/5));
      }
      put(buf,p,color,alpha);
    }
  }
  // The viewer white-balances the room before compositing the wardrobe.
  // Apply the same finish to the newly exposed plaster, never to the floor.
  shadePlaster(buf,lightMask);
  await sharp(buf,{raw:{width:W,height:H,channels:4}}).webp({quality:97,alphaQuality:100,smartSubsample:true})
    .toFile('public'+wardrobePatch({product:flushWardrobe}));
  await preview(flushWardrobe,buf);
  for(const id of surfaceProducts['floor-dry'])if(id!=='junia-nat340')await exposedFloor(id,photo,cols);
}

// Match the suite floor projection in newcastle-floor.mjs and vinyl.mjs.
// Only this strip of previously hidden floor changes with the selection.
async function exposedFloor(id,photo,cols){
  const {width,height}=exposedFloorRect;
  const dx=exposedFloorRect.left-left,dy=exposedFloorRect.top-top;
  const buf=Buffer.alloc(width*height*4),eye=1.6;
  const material=id==='floor-okera'?null:await loadTex(id);
  for(let i=0;i<width;i++){
    const col=cols[i+dx],theta=(2880-left-col.x)/focal;
    for(let j=0;j<height;j++){
      const y=j+dy+.5,a=floorAlpha(col,y,true);
      if(!a)continue;
      const wood=oak(photo,col,y);
      let rgb;
      if(material){
        const r=-eye/slope(y);
        const grain=sampleGround(material,r*Math.cos(theta),r*Math.sin(theta),0,0,eye,1/focal);
        const light=lin[Math.round(.213*wood[0]+.715*wood[1]+.072*wood[2])]/.345;
        rgb=grain.map((c,k)=>srgb(c*light*[1.07,1,.92][k]));
      }else{
        // The brown Okera finish in the room is a photograph, not a scan.
        rgb=wood.map((v,k)=>v*[.306,.275,.25][k]);
      }
      put(buf,4*(j*width+i),shade(rgb,contact(col,y)),a);
    }
  }
  await sharp(buf,{raw:{width,height,channels:4}}).webp({quality:96,alphaQuality:100,smartSubsample:true})
    .toFile('public'+exposedFloorPatch(id));
}

// A small perspective view photographed from the same eye point for each swatch.
async function preview(id,buf){
  const w=540,h=540, rgb=Buffer.alloc(w*h*3), yaw=-.664, pitch=.024;
  const plaster=id===flushWardrobe?await sharp('public/pano/plaster/suite.png').resize(original.w,original.h).extractChannel(0).raw().toBuffer():null;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5-w/2)/312,v=(h/2-j-.5)/312;
    const d=Math.cos(pitch)-v*Math.sin(pitch);
    const x=2880+focal*(yaw+Math.atan2(u,d));
    const y=1440-focal*Math.atan2(Math.sin(pitch)+v*Math.cos(pitch),Math.hypot(u,d));
    const p=Math.floor(x-left),q=Math.floor(y-top),k=4*(p+W*q);
    const a=p<0||q<0||p>=W||q>=H?0:buf[k+3]/255;
    const c=sample(original,x,y);
    if(plaster)shadePlaster(c,[plaster[Math.floor(y)*original.w+Math.floor(x)]]);
    for(let ch=0;ch<3;ch++)rgb[3*(j*w+i)+ch]=a?mix(c[ch],buf[k+ch],a):c[ch];
  }
  await sharp(rgb,{raw:{width:w,height:h,channels:3}})
    .resize(288).webp({quality:92}).toFile('public'+wardrobePreview(id));
}

if(process.argv.includes('--raso')){await flushCabinet();process.exit(0);}
for(const n of [1,2])await floorMask(n);
if(process.argv.includes('--floor-masks'))process.exit(0);
for(const product of Object.keys(wardrobeModels)) {
  if(product===flushWardrobe)await flushCabinet();
  else await cabinet(product);
}
