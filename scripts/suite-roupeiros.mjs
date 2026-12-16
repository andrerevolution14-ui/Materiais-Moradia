// node scripts/suite-roupeiros.mjs
// Render a fitted wardrobe in the original suite opening. Local coordinates
// are measured in the HD sphere, not in a screenshot of the perspective view.
import {mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {wardrobeModels,wardrobeRect,wardrobePatch,wardrobePreview,flushWardrobe,originalWardrobe} from '../lib/suiteWardrobe.js';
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
    // The fitted opening covers this edge on every finish.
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
  original:{
    ceiling:[[95,157],[160,122],[210,98],[262,74],[410,162],[508,228],[585,281],[677,342]],
    bottom:originalPlinth,
  },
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

const variants='scripts/variants/suite-roupeiros/';
const lacquer=await readRGB(variants+'raso.png');
const whiteSide=await readRGB(variants+'classic.webp');

// Preserve the photographed end panel and toe kick in the freestanding
// version. The lacquered front reuses the Classic's plain ivory end.
function plateColumn(kind,col){
  if(kind==='raso' && !col.side){
    const t=Math.sin((col.x-corner)/focal)*slope(943)/(slope(col.base)*Math.sin((end-corner)/focal));
    const sx=lacquerX(clamp(t));
    return {...col,x0:sx,x1:sx,y0:line(upperEdge,sx)+3,y1:line(lowerEdge,sx)-4};
  }
  const {ceiling,bottom}=plates[kind==='raso'?'classic':kind];
  const t=col.side?(col.x-jamb)/(corner-jamb):(col.x-corner)/(end-corner);
  const position=points=>col.side?mix(points[0][0],points[3][0],t):mix(points[3][0],points.at(-1)[0],t);
  const x0=position(ceiling),x1=position(bottom);
  return {...col,x0,x1,y0:line(ceiling,x0)+1,y1:line(bottom,x1)-2};
}

function looseSurface(plate,col,y){
  const t=(y-col.roof)/(col.base-col.roof);
  const sx=mix(col.x0,col.x1,t),sy=mix(col.y0,col.y1,t);
  if(plate!==lacquer)return sample(plate,sx,sy);
  if(col.side)return sample(whiteSide,sx,sy);
  const height=(slope(y)-slope(col.roof))/(slope(col.base)-slope(col.roof));
  const color=sample(plate,sx,mix(col.y0,col.y1,height));
  shadePlaster(color,[205]);
  return shade(color,1-.28*gauss((col.x-corner)/1.6)-.38*gauss((col.base-y)/5));
}

const seams=[100.5,386,569,711,827];
const upperEdge=[[100,199],[200,239],[370,310],[500,365],[630,421],[825,505]];
const lowerEdge=[[100,1449],[300,1375],[415,1332],[500,1300],[630,1248],[825,1170]];
function lacquerX(t){
  const panel=Math.min(3,Math.floor(t*4));
  return mix(seams[panel],seams[panel+1],4*t-panel);
}

// A single opening for the original oak, the three catalogue finishes
// and the four flush leaves. The side and front return meet at x=262.
// Project the reveals in wall space so the head stays straight at any yaw.
const opening={start:294,stop:673,head:.022};
const faceDepth=(x)=>rail(x,corner,72,end,343);
const across=x=>Math.sin((x-corner)/focal)*slope(343)/(faceDepth(x)*Math.sin((end-corner)/focal));
const start=across(opening.start),stop=across(opening.stop);
function frontColumn(x){
  const u=clamp((across(Math.max(corner,x))-start)/(stop-start));
  // Map the whole face (including its handles) into the smaller opening.
  const a=(end-corner)/focal;
  const t=Math.atan2(u*Math.sin(a), (1-u)*slope(343)/slope(72)+u*Math.cos(a))/a;
  return {u,t};
}
function fittedColumn(x,kind){
  const col=column(x);
  const ceiling=slope(col.roof),height=ceiling-slope(col.base);
  const {u,t}=frontColumn(x);
  const common={...col,ceiling,height,u};
  if(col.side)return common;
  if(kind==='raso'){
    const sx=lacquerX(u);
    return {...common,sx,y0:line(upperEdge,sx)+4,y1:line(lowerEdge,sx)-4};
  }
  const {ceiling:top,bottom}=plates[kind];
  const sx=mix(top[3][0]+3,top.at(-1)[0]-2,t);
  return {...common,sx,y0:line(top,sx)+2,y1:line(bottom,sx)-3};
}
// The generated plaster reference keeps the room's existing footprint.
// Map the two faces on separate rays. The wall is independent of the leaf
// material, even at the skirting and above the doorway.
const wall=await readRGB(variants+'pladur.png');
if(wall.w!==948 || wall.h!==1659)throw Error('Unexpected plaster reference size');
const sideRoof=[[76,179],[133,159],[210,132],[288,104],[328,89]];
const sideFloor=[[72,1457],[152,1487],[226,1515],[290,1537],[331,1549]];
const frontRoof=[[328,89],[372,110],[440,144],[528,192],[640,259],[700,300],[780,360],[830,413],[847,429]];
const frontFloor=[[331,1549],[374,1525],[440,1491],[528,1440],[640,1365],[700,1314],[780,1247],[838,1191],[847,1177]];
const lintel=[[369,136],[440,175],[528,225],[640,295],[700,337],[780,395],[830,434],[836,439]];
function plasterSample(col,y){
  const {x,roof,base,side}=col;
  const h=(y-roof)/(base-roof);
  if(side){
    const t=(x-jamb)/(corner-jamb);
    const sx=mix(78,mix(328,331,h),t);
    const sy=mix(line(sideRoof,sx),line(sideFloor,sx)-1,h);
    return sample(wall,sx,sy);
  }
  if(x<opening.start){
    const t=(x-corner)/(opening.start-corner);
    const sx=mix(mix(328,331,h),mix(367,370,h),t);
    return sample(wall,sx,mix(line(frontRoof,sx),line(frontFloor,sx)-1,h));
  }
  if(x>=opening.stop){
    const sx=mix(840,847,(x-opening.stop)/(end-opening.stop));
    return sample(wall,sx,mix(line(frontRoof,sx),line(frontFloor,sx)-2,h));
  }
  const sx=mix(369,836,(x-opening.start)/(opening.stop-opening.start));
  const top=680-focal*Math.atan(col.ceiling-opening.head*col.height);
  const sy=mix(line(frontRoof,sx),line(lintel,sx)-3,(y-roof)/(top-roof));
  return sample(wall,sx,sy);
}

// Feather the plaster into the ceiling and the adjacent walls without
// crossing the bedroom downlight, opening or the selectable door trim.
function wallJunction(x,y,col){
  const {roof,side}=col;
  const beside=x<jamb;
  if(beside && y>=257+.2*x)return null;
  const sx=side?mix(78,328,(x-jamb)/(corner-jamb)):mix(328,847,(x-corner)/(end-corner));
  const sourceTop=side?line(sideRoof,sx):line(frontRoof,sx);
  const sy=sourceTop+(y-(x>end?343:roof))*1.24;
  let a=smooth((y-roof+81)/57)*smooth(x/49)*smooth((700-x)/20);
  if(x>end)a*=smooth((395-y)/50);
  if(beside)a*=smooth((257+.2*x-y)/13);
  if(!a)return null;
  const rgb=sample(wall,sx,sy);
  return {rgb,alpha:a};
}

function fittedSurface(plate,kind,col,y){
  const {x,sx,y0,y1,roof,base,ceiling,height}=col;
  const v=(ceiling-slope(y))/height;
  if(x<opening.start || x>=opening.stop || v<opening.head)return plasterSample(col,y);
  const dy=680-focal*Math.atan(ceiling-opening.head*height);
  const t=kind==='raso'?(v-opening.head)/(1-opening.head):(y-dy)/(base-dy);
  const rgb=sample(plate,sx,mix(y0,y1,t));
  if(kind==='raso')shadePlaster(rgb,[205]);
  // The door plane sits just inside the white plaster, leaving a narrow,
  // shaded reveal. Scale the gap with perspective along the run.
  const gap=Math.min(col.u*1.2,(1-col.u)*1.2,v-opening.head);
  const ao=1-.48*gauss(gap/.0022)-.17*gauss(gap/.012)-.08*gauss((v-opening.head)/.048)
    -.20*gauss((base-y)/2);
  return shade(rgb,ao);
}

// Supersample in angular space to avoid stair-stepping on thin rails.
// Out-of-silhouette pixels are transparent, except for soft contact shadows.
async function cabinet(product,kind,plate,fitted){
  const buf=Buffer.alloc(W*H*4);
  if(!fitted && product===originalWardrobe)return preview(product,buf,false);
  const samples=2;
  for(let i=0;i<W;i++){
    const rays=Array.from({length:samples},(_,s)=>{
      const x=i+(s+.5)/samples;
      return fitted?fittedColumn(x,kind):plateColumn(kind,column(x));
    });
    const center=column(i+.5),{edge,base,roof}=center;
    for(let j=Math.max(0,Math.floor(roof-81));j<Math.min(H,base+43,edge);j++){
      const x=i+.5,y=j+.5;
      if(fitted && (i<jamb || y<roof || (x>end && y<395))){
        const junction=wallJunction(x,y,center);
        if(junction){
          const p=4*(j*W+i);
          buf[p]=junction.rgb[0];buf[p+1]=junction.rgb[1];buf[p+2]=junction.rgb[2];
          buf[p+3]=Math.round(255*junction.alpha);
        }
        continue;
      }
      const dx=Math.max(0,jamb-x,x-end),dy=Math.max(0,roof-y,y-base);
      const distance=Math.hypot(dx,dy);
      const ao=(y>base?.44:.265)*gauss(distance/4)+(y>base?.17:.09)*gauss(distance/21);
      const besideDoor=i<jamb && j>264+i*.19 && j<1168;
      const alpha=clamp(edge-j)*(besideDoor?smooth((i-jamb+4)/4):1);
      const p=4*(j*W+i);
      let n=0,r=0,g=0,b=0;
      if(distance<1)for(const col of rays)if(col.x>=jamb && col.x<=end)for(let k=0;k<samples;k++){
        const sy=j+(k+.5)/samples;
        if((!fitted && sy<col.roof)||sy>col.base)continue;
        const rgb=fitted?fittedSurface(plate,kind,col,sy):looseSurface(plate,col,sy);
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
  await image.clone().webp({quality:97,alphaQuality:100,smartSubsample:true,effort:5}).toFile('public'+wardrobePatch({product,fitted}));
  await preview(product,buf,fitted);
}

const plaster=await sharp('public/pano/plaster/suite.png').resize(original.w,original.h).extractChannel(0).raw().toBuffer();

// A small perspective view photographed from the same eye point for each swatch.
async function preview(id,buf,fitted){
  const w=540,h=540, rgb=Buffer.alloc(w*h*3), yaw=-.664, pitch=.024;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const u=(i+.5-w/2)/312,v=(h/2-j-.5)/312;
    const d=Math.cos(pitch)-v*Math.sin(pitch);
    const x=2880+focal*(yaw+Math.atan2(u,d));
    const y=1440-focal*Math.atan2(Math.sin(pitch)+v*Math.cos(pitch),Math.hypot(u,d));
    const p=Math.floor(x-left),q=Math.floor(y-top),k=4*(p+W*q);
    const a=p<0||q<0||p>=W||q>=H?0:buf[k+3]/255;
    const c=sample(original,x,y);
    shadePlaster(c,[plaster[Math.floor(y)*original.w+Math.floor(x)]]);
    for(let ch=0;ch<3;ch++)rgb[3*(j*w+i)+ch]=a?mix(c[ch],buf[k+ch],a):c[ch];
  }
  await sharp(rgb,{raw:{width:w,height:h,channels:3}})
    .resize(288).webp({quality:92}).toFile('public'+wardrobePreview(id,fitted));
}

const onlyLacquer=process.argv.includes('--raso');
if(!onlyLacquer && !process.argv.includes('--fronts'))for(const n of [1,2])await floorMask(n);
if(!process.argv.includes('--floor-masks')){
  for(const product of [originalWardrobe,...Object.keys(wardrobeModels)]){
    if(onlyLacquer && product!==flushWardrobe)continue;
    const kind=product===originalWardrobe?'original':product.replace('v5-','').replace('wardrobe-','');
    const plate=kind==='classic'?whiteSide:kind==='raso'?lacquer:kind==='original'
      ? {data:await sharp('public/pano/hd/suite.webp').extract(wardrobeRect).removeAlpha().raw().toBuffer(),w:W,h:H}
      : await readRGB(variants+kind+'.webp');
    if(kind!=='original' && (plate.w!==948 || plate.h!==1659))throw Error('Unexpected image size: '+kind);
    for(const fitted of [false,true])await cabinet(product,kind,plate,fitted);
  }
}
