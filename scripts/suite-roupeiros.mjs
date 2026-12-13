// node scripts/suite-roupeiros.mjs
// Render a fitted wardrobe in the original suite opening. Local coordinates
// are measured in the HD sphere, not in a screenshot of the perspective view.
import {readFileSync,mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {wardrobeModels,wardrobeRect,wardrobePatch,wardrobePreview,returnRect,returnPatch} from '../lib/suiteWardrobe.js';

const root='public/pano/ia/suite/roupeiros';
mkdirSync(root,{recursive:true});
const read=name=>JSON.parse(readFileSync('data/'+name+'.json'));
const walls=read('ia-variants').suite['wall-paint'].images;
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

// The source wall variant has an unpainted fringe next to the joinery.
// Re-project clean wall samples up to the exact edges and carry the same
// correction into the reflected headboard. Do not cover the textiles.
async function wallReturn(room,wall){
  const {left,top,width,height}=returnRect;
  const buf=Buffer.alloc(width*height*4);
  const edge=[[17,635],[33,630],[48,616],[57,600],[70,594],[99,568],
    [130,542],[142,533],[151,520],[154,510],[155,384],[240,381]];
  const boundary=[[380,155],[467,154],[474,148],[489,153],[507,154],[520,151]];
  for(let y=0;y<height;y++)for(let x=14;x<width;x++){
    const limit=x>=148 && y>380 && y<520?line(boundary,y)-x:line(edge,x)-y;
    const roof=42-.061*x;
    const background=clamp((y-roof+.7)/1.5)*clamp((limit+1)/2);
    const fade=smooth((240-x)/44)*smooth((y-14)/9)*smooth((655-y)/14);
    if(!fade)continue;
    const src=sample(original,left+x,top+y);
    const tx=mix(Math.max(38,x),86,smooth((y-458)/62));
    const ty=Math.max(roof+10,Math.min(y,535-181*smooth((x-104)/32)));
    const rgb=sample(room,left+tx,top+ty);
    const shadow=1-.12*gauss((x-17)/24)-.16*gauss((y-roof)/18)
      -.11*gauss((154-x)/26)*smooth((y-361)/29)-.14*smooth((y-510)/116);
    const c=blend(src,shade(rgb,shadow),background);
    const p=(y*width+x)*4, q=((y+top)*room.w+left+x)*3;
    for(let k=0;k<3;k++){
      buf[p+k]=Math.round(c[k]);
      room.data[q+k]=Math.round(mix(room.data[q+k],c[k],fade));
    }
    buf[p+3]=Math.round(255*fade);
  }
  await sharp(buf,{raw:{width,height,channels:4}}).webp({quality:96}).toFile('public'+returnPatch(wall));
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

// Map only the part of the central mirror reflecting the painted wall.
// The headboard, pillow, ceiling and aluminium profiles remain untouched.
function reflectedWall(x,y){
  if(x<585 || x>732 || y<466 || y>1000)return 0;
  const left=586+(y-480)*.005;
  const headboard=822+smooth((x-689)/4)*185;
  const pillow=line([[690,907],[699,911],[700,934],[705,971],[718,980],[732,1000]],x);
  const top=483-.112*(x-586);
  return smooth((x-left)/2)*smooth((732-x)/1.5)*smooth((y-top)/4)
    *smooth((Math.min(headboard,pillow)-y)/2);
}

function surface(plate,paint,col,y){
  const t=(y-col.roof)/(col.base-col.roof);
  const sx=mix(col.x0,col.x1,t),sy=mix(col.y0,col.y1,t);
  const rgb=sample(plate,sx,sy);
  const weight=paint && reflectedWall(sx,sy);
  if(weight)return rgb.map((value,k)=>value*mix(1,paint[k],weight));
  return rgb;
}

// Supersample in angular space to avoid stair-stepping on thin rails.
// Out-of-silhouette pixels are transparent, except for soft contact shadows.
async function cabinet(product,room,wall){
  const kind=product.replace('v5-','').replace('wardrobe-',''),buf=Buffer.alloc(W*H*4);
  const samples=2;
  const plate=await readRGB('scripts/variants/suite-roupeiros/'+kind+'.webp');
  if(plate.w!==948 || plate.h!==1659)throw new Error('Unexpected wardrobe plate size: '+kind);
  const reference=sample(original,2890,1360);
  const paint=kind==='nymeria' && wall!=='original'
    ? sample(room,2890,1360).map((value,k)=>mix(1,value/reference[k],.91))
    : null;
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
        const rgb=surface(plate,paint,col,sy);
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
  await image.clone().webp({quality:97,alphaQuality:100,smartSubsample:true,effort:5}).toFile('public'+wardrobePatch({product,wall}));
  if(wall==='original')await preview(product,buf);
}

// A small perspective view photographed from the same eye point for the
// three swatches. Do not show the old freestanding product cutouts here.
async function preview(id,buf){
  const w=540,h=540, rgb=Buffer.alloc(w*h*3), yaw=-.664, pitch=.024;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5-w/2)/312,v=(h/2-j-.5)/312;
    const d=Math.cos(pitch)-v*Math.sin(pitch);
    const x=2880+focal*(yaw+Math.atan2(u,d));
    const y=1440-focal*Math.atan2(Math.sin(pitch)+v*Math.cos(pitch),Math.hypot(u,d));
    const p=Math.floor(x-left),q=Math.floor(y-top),k=4*(p+W*q);
    const a=p<0||q<0||p>=W||q>=H?0:buf[k+3]/255;
    const c=sample(original,x,y);
    for(let ch=0;ch<3;ch++)rgb[3*(j*w+i)+ch]=a?mix(c[ch],buf[k+ch],a):c[ch];
  }
  await sharp(rgb,{raw:{width:w,height:h,channels:3}})
    .resize(288).webp({quality:92}).toFile('public'+wardrobePreview(id));
}

for(const n of [1,2])await floorMask(n);
if(process.argv.includes('--floor-masks'))process.exit(0);
for(const product of Object.keys(wardrobeModels))await cabinet(product,original,'original');
for(const [wall,src] of Object.entries(walls)){
  const room=await readRGB('public'+src.replace('/pano/','/pano/hd/'));
  await wallReturn(room,wall);
  await cabinet('v5-wardrobe-nymeria',room,wall);
}
