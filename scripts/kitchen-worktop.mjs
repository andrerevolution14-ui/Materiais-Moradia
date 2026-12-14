// Bake the six alternate tops at the same camera as the kitchen panorama.
// Run from the repository root with node scripts/kitchen-worktop.mjs.
import sharp from 'sharp';
import {readFileSync,writeFileSync} from 'node:fs';
import {crop,counterY,saveLayer,saveMask} from './kitchen-tile-reveal.mjs';

const file='data/ia-variants.json';
const read=name=>JSON.parse(readFileSync('data/'+name+'.json','utf8'));
const products=read('products'), options=read('scope').roomOptions.cozinha.worktop;
const source=id=>products.find(p=>p.id===id).image.replace('assets/','public/catalog/');
const {width,height}=crop;
const raw={width,height,channels:3};
const fallback=await sharp('public/pano/hd/cozinha-natural-v5-modulos.webp').extract(crop).removeAlpha().raw().toBuffer();
const clamp=(x,high=1)=>Math.min(high,Math.max(0,x));
const byte=x=>Math.round(clamp(x,255));
const falloff=x=>Math.exp(-x*x);
const mix=(a,b,t)=>a+(b-a)*t;

// Work in HD crop coordinates. The original accessories are slightly lower
// than their ceramic counterparts. In that case protect their silhouettes.
// With a selected wall, its own contact shadows are drawn over the stock.
// Extend the hidden edge behind the return. When both antialiased edges
// merely abut, the original dark photograph bleeds through the join.
const plane=withWall=>(withWall ? 'M58 266 L71 260 ' : 'M58 269 L64 265 ')+
  'L137 247 L267 254 L440 268 L624 282 L790 288 L963 292 L1002 344 V361 '+
  'C800 356 607 352 426 333 Q221 312 58 281 Z';
const objects='M111 240 H172 L168 249 Q167 261 153 261 H128 Q115 260 115 251 Z '+
  'M251 242 H288 L287 264 Q287 272 270 271 Q254 271 254 266 Z '+
  'M327 249 L425 256 L421 269 Q420 273 414 272 L335 266 Q329 266 327 261 Z '+
  'M846 266 H934 V304 Q927 312 894 308 L888 303 L884 308 Q850 313 847 304Z';
const basin='M487 316 L555 286 L728 294 L700 331Z';
async function silhouette(withWall) {
  const shape='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'">'+
    '<path d="'+plane(withWall)+'" fill="white"/><path d="'+basin+(withWall?'':objects)+'" fill="black"/></svg>';
  // Use luminance, with the transparent exterior flattened to black.
  return sharp(Buffer.from(shape)).flatten({background:'black'}).extractChannel(0).raw().toBuffer();
}
const maskName='ia--worktop-stone-v1';
await saveMask(await silhouette(false),maskName);
await saveMask(await silhouette(true),maskName+'-wall');

// Source only the photographed material, inside the white margins of the
// catalogue sheet. Sample along the slab and fold the grain over the lip.
async function texture(path,rect) {
  const w=1200,h=320;
  const pixels=await sharp(path).extract(rect).resize(w,h,{fit:'fill'}).removeAlpha().raw().toBuffer();
  return (u,v,k)=>pixels[3*(Math.round(clamp(v)*(h-1))*w+Math.round(clamp(u)*(w-1)))+k];
}
const marble=await texture(source('kitchen-silestone-marquina'),{left:10,top:757,width:2180,height:520});
const mineral=await texture(source('certeca-bali-grafite'),{left:20,top:86,width:1560,height:421});
const limestone=await texture(source('certeca-onix-verde'),{left:16,top:118,width:1360,height:410});
// An uninterrupted strip avoids a transverse plank joint near the tap.
const walnut=await texture('public/textures/floor-okera.jpg',{left:12,top:833,width:2024,height:174});
const finishes={
  'bancada-preto-mate':{base:[34,34,35],grain:mineral,mean:163,strength:.26,sheen:.08},
  'kitchen-silestone-marquina':{base:[21,21,23],grain:marble,mean:15,strength:.76,sheen:.66},
  'bancada-betao':{base:[142,144,146],grain:mineral,mean:163,strength:.91,sheen:.11},
  'bancada-calcario':{base:[222,199,164],grain:limestone,mean:120,strength:.78,sheen:.24},
  'bancada-verde':{base:[37,77,66],grain:limestone,mean:120,strength:1.04,sheen:.49},
  'bancada-nogueira':{base:[108,68,46],grain:walnut,mean:69,strength:1.04,sheen:.18}
};
const sample=({base,grain,mean,strength},u,v,k)=>base[k]+(grain(u,v,1)-mean)*strength;

// Interpolate the top and the front edge independently in spherical space.
const section=[
  // x, wall, bevel, lip
  [58,268,270,281],[142,249,281,294],[210,254,289,303],[270,258,297,312],
  [350,263,307,323],[430,270,316,332],[490,275,322,338],[580,283,329,345],
  [700,290,335,352],[822,293,340,356],[964,294,344,360],[1002,343,345,360]
];
function heightAt(x,k) {
  const j=section.findIndex(([end])=>end>=x);
  if(j<1)return section[j===0?0:section.length-1][k];
  const a=section[j-1],b=section[j];
  return mix(a[k],b[k],(x-a[0])/(b[0]-a[0]));
}
const illuminant=[1.06,.977,.87];
async function render(id,finish) {
  const rgb=Buffer.from(fallback);
  for(let x=53;x<1008;x++){
    const back=heightAt(x,1),lip=heightAt(x,2),bottom=heightAt(x,3);
    for(let y=243;y<367;y++){
      const i=3*(y*width+x);
      const depth=clamp((y-back)/Math.max(1,lip-back));
      const face=clamp(y-lip+.5);
      const u=(x-136+depth*80)/(830+depth*115);
      const v=.04+.83*depth+.12*clamp((y-lip)/(bottom-lip));
      const reflection=clamp((fallback[i+1]-24)/142);
      // The top spans only a few dozen rows in the panorama. Integrate the
      // slab over each pixel's depth so fine veins don't turn into dots.
      const footprint=face ? .12/(bottom-lip) : .83/Math.max(1,lip-back);
      const samples=Math.min(16,Math.ceil(320*footprint));
      let relief=0;
      for(let j=0;j<samples;j++){
        relief+=finish.grain(u,v+((j+.5)/samples-.5)*footprint,1);
      }
      relief=(relief/samples-finish.mean)*finish.strength;
      const contact=.19*falloff((y-back)/4)+.17*falloff((x-783)/13)*falloff((y-315)/10);
      const shadow=(1-.31*falloff((x-79)/70)-.23*falloff((x-985)/90))*
        (1-.32*face-contact-.36*falloff((bottom-y)/2.3));
      const edge=falloff((y-lip)/.84);
      for(let k=0;k<3;k++){
        const diffuse=(finish.base[k]+relief)*illuminant[k]*shadow;
        const shine=finish.sheen*(1-face)*reflection;
        const reflected=mix(diffuse,fallback[i+k]*.94+16,shine);
        rgb[i+k]=byte(reflected+edge*(16+finish.sheen*30)+(1-face)*(4+8*depth));
      }
    }
  }
  await saveLayer(rgb,null,maskName,'worktop--'+id+'-stone-v1');
}
const preview=id=>'public/catalog/previews/worktop--'+id+'.webp';
for(const [id,finish] of Object.entries(finishes)){
  await render(id,finish);
  const w=360,h=168,swatch=Buffer.alloc(w*h*3);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++){
    swatch[(y*w+x)*3+k]=byte(sample(finish,.04+.54*x/w,y/h,k));
  }
  await sharp(swatch,{raw:{width:w,height:h,channels:3}}).webp({quality:95}).toFile(preview(id));
}
// In the first three photographs the marble wall extends onto the counter
// behind the plant and board. Expose the counter up to the new ceramic edge
// by projecting the clear material just in front of those objects. Keep
// the original photographs for the unchanged marble and for future builds.
async function extendBackEdge(id) {
  const file='worktop--'+id;
  const src=await sharp('public/pano/hd/ia/cozinha/'+file+'.webp').extract(crop).removeAlpha().raw().toBuffer();
  const dst=Buffer.from(src);
  for(let x=58;x<552;x++){
    const back=counterY(x);
    // Sample rows clear of the old objects, stopping before the front bevel.
    const start=267+2*clamp((x-62)/55)+8*clamp((x-165)/94)+
      3*clamp((x-282)/70)+7*clamp((x-429)/105);
    const fade=clamp((x-61)/16)*clamp((547-x)/72);
    for(let y=Math.floor(back)-5;y<start+4;y++){
      const depth=Math.max(0,y-back);
      const v=start+Math.abs(y-start)*.28;
      const weight=fade*clamp((start+4-y)/6);
      const shade=1-.23*falloff(depth/4)-.16*falloff((x-128)/65)*falloff(depth/16);
      for(let c=0;c<3;c++){
        const i=3*(y*width+x)+c,j=3*(Math.floor(v)*width+x)+c;
        const material=mix(src[j],src[j+3*width],v-Math.floor(v));
        dst[i]=byte(mix(src[i],material*shade,weight));
      }
    }
  }
  const name=file+'-nicho';
  await saveLayer(dst,null,maskName,name);
  return '/pano/ia/cozinha/'+name+'.webp';
}
const wallImages={};
for(const [id,rect] of Object.entries({
  'kitchen-17521245':[550,1100,570,254],
  'kitchen-92014042':[608,1110,574,184],
  'kitchen-silestone-calacatta':[170,726,1140,532],
})){
  wallImages[id]=await extendBackEdge(id);
  const [left,top,width,height]=rect;
  await sharp(source(id)).extract({left,top,width,height}).resize(360,168).webp({quality:95}).toFile(preview(id));
}
const text=readFileSync(file,'utf8'), kitchen=JSON.parse(text).cozinha;
const format=room=>JSON.stringify(room,null,1).replaceAll('\n','\n ');
const original=format(kitchen);
if(!text.includes(original))throw new Error('Unexpected kitchen manifest format');
const counter=kitchen.worktop;
counter.masks={};
for(const id of options){
  if(!finishes[id])continue;
  counter.images[id]='/pano/ia/cozinha/worktop--'+id+'-stone-v1.webp';
  counter.masks[id]=maskName;
}
counter.wallMask=maskName+'-wall';
counter.wallImages=wallImages;
writeFileSync(file,text.replace(original,format(kitchen)));
