// node scripts/suite-portas.mjs
// Render directly in the HD sphere. Cropped RGBA layers are reused by the
// mobile and desktop viewer, so no panorama is needed per door/handle pair.
import {mkdirSync} from 'node:fs';
import sharp from 'sharp';
import {doorPatch,doorRects} from '../lib/suiteDoors.js';

mkdirSync('public/pano/ia/suite/portas',{recursive:true});
// Only the isolated, registered layers are served to the browser.
const photos=[
  {name:'berna', door:'porta-berna-natural', handle:'puxador-sara-preto', jamb:429, top:45},
  {name:'holanda', door:'porta-holanda-branca', handle:'puxador-sara-inox', jamb:429, top:47},
  {name:'viena', door:'porta-viena-cinza', handle:'v5-handle-arosa-gold', jamb:428, top:43},
];
const clamp=t=>Math.max(0,Math.min(1,t));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));

// Local coordinates in doorRects. The cylinder crosses x=0 above the
// open passage. Both sides of that cut use the same head and grain.
const lever='M217 815 Q218 809 222 809 Q247 817 266 822 L276.5 822 C281 798 302 803 302 826 C302 851 283 853 277 836 Q267 837 261 835 L219 818 Q217 817 217 815Z';
const points=(values,direction=1)=>values.map((y,i)=>[30*i,y]).sort(([a],[b])=>direction*(a-b));
const top=points([91,91,92,93,95,97,99,102,106,110,115,120,126,133,140,147,156,
  165,175,185,196,208,221,234,249,264,281,297,315,334,355,376,399]);
const soffit=points([278,278,278,278,280,282,285,287,291,295,301,306,313,320,
  328,336,344,354,364,375,387,398,411,425,440,454],-1);
const chain=pts=>pts.map(pt=>pt.join(' ')).join(' L');
const header='M'+chain(top)+' L959 1806 L962 1806 L962 1847 L935 1869 L908 1871 Q830 1846 771.5 1819 L773.5 467 L'+chain(soffit)+' Z';
const shapes={
  entrada:[
    'M41.5 163 Q84 164 127 167 Q223 101 322 49 L347 57 L346.5 185 Q426 197 503.5 213 L502 1106 L476 1110 L468 1110 L428.5 1078 L429 257 L346 246 L343.8 1361 L319.5 1367 Q184 1271 77 1178 L45 1179 L43 980 L43 389 Z',
    lever,
    'M325 859 L325.5 808 Q327 802 336 801 L337 859Z M73 286h7v47h-7Z M74 603h6v32h-6Z M73 1056h6v43h-6Z M488 680h3v24h-3Z M488 714h3v30h-3Z',
  ],
  aro:[header],
  ombreira:['M53.5 56 Q135 52 200 51 V238 H194 L193 2053 L164 2053 L163 2060 L54 2056 L55 1800 Z'],
  banho:['M56.5 614 L57.5 588 Q80 491 122 348 Q171 208 257.5 71 L259.5 900 L259 2245 L252 2243 L223.5 2212 L223.5 1836 L74 1851 L57 1842 L58 980 Z'],
  puxador:[lever],
};
async function matte(piece) {
  const {width:w,height:h}=doorRects[piece];
  const box=piece==='puxador'?[offsetX,offsetY].join(' '):'0 0';
  const paths=shapes[piece].map((d,i)=>'<path fill="'+(i?'black':'white')+'" d="'+d+'"/>');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+box+' '+w+' '+h+'">'+paths.join('')+'</svg>';
  // Flatten before reading luminance so the transparent outer contour
  // retains fractional coverage in the sphere at every viewing distance.
  return sharp(Buffer.from(svg),{density:144}).flatten({background:'#000'})
    .resize(w,h).extractChannel(0).raw().toBuffer();
}
const read=img=>img.removeAlpha().raw().toBuffer({resolveWithObject:true});
const output=(buf,piece,id)=>{
  const {width,height}=doorRects[piece];
  return sharp(buf,{raw:{width,height,channels:4}}).webp({quality:96,alphaQuality:100,smartSubsample:true}).toFile('public'+doorPatch(piece,id));
};

// Align the generated close-ups to the HD panorama, keeping the original
// door contour and the view through it. Allow for the slight differences
// at the top, both jambs and foot of the free edge in each photograph.
const {width:W,height:H}=doorRects.entrada;
const offsetX=doorRects.puxador.left-doorRects.entrada.left;
const offsetY=doorRects.puxador.top-doorRects.entrada.top;
const entryAlpha=await matte('entrada'), leverAlpha=await matte('puxador');
function sample(rgb,x,y,k) {
  const i=Math.floor(x),j=Math.floor(y),p=3*(j*W+i),q=p+3*W;
  return mix(mix(rgb[p+k],rgb[p+3+k],x-i),mix(rgb[q+k],rgb[q+3+k],x-i),y-j);
}

function entryCoord({name,top,jamb},x,y) {
  // Keep each background out of the transparent margins. Sampling just
  // inside the jamb preserves the shadow in the reveal, even on white.
  const white=name==='holanda';
  if(x<76){
    const outside=43+2*clamp((y-980)/199);
    return [48+25*clamp((x-outside)/(74-outside)),Math.max(167,Math.min(1175,y))];
  }
  if(x>=346 && y>=184) {
    // Use a single continuous coordinate field across the upper mitre.
    // Clamp the outermost samples instead of stretching the strike plate.
    const span=clamp((x-346)/157);
    const roof=186+28*span;
    const inside=mix(245,256,clamp((x-346)/83));
    const dx=x<429 ? Math.max(348,Math.min(x,jamb-2)) : Math.min(500,Math.max(x,jamb+1.6));
    const upper=Math.max(y,roof+2);
    const dy=x<429 ? Math.min(upper,inside-1) :
      Math.min(upper,1075+30*clamp((x-429)/47));
    return [dx,dy];
  }
  const t=clamp((x-78)/244);
  if(y<193 && x<128) return [x,Math.max(y,168)];
  const head=193-172*t+28*t*t;
  const foot=1178+208*t-19*t*t;
  const edge=322.6-.002*y;
  // Keep a single black latch plate at the same coordinates under every finish.
  if(x>=edge && x<344 && y>794 && y<866){
    const shift=white?1.5:2.5;
    return [Math.min(x+shift,343),y];
  }
  const dx=x>=edge ? mix(white?323.5:322,343,clamp((x-edge)/24)) :
    x+(white?1.3:0)*t+(.0016*y-.6)*t;
  const dy=(top-49)*t*smooth((400-y)/300)+(white?0:1.6)*smooth((y-1100)/240);
  const sy=Math.max(head+dy+2,Math.min(y+dy,foot+dy-2));
  return [dx,sy];
}

async function entrance(photo,rgb) {
  const buf=Buffer.alloc(W*H*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const p=x+y*W;
    if(!entryAlpha[p])continue;
    const [sx,sy]=entryCoord(photo,x,y);
    // Each generated image has a different lever. Extend the local
    // surface beneath its outline while keeping the real cast shadow.
    const rose=Math.hypot((x-289)/15,(y-826)/23);
    const rail=y-(815+.31*(x-220));
    const pad=Math.min(rose-1,Math.max((Math.abs(rail)-10)/5,(214-x)/4,(x-280)/5));
    const reveal=smooth(-pad*3);
    const handleShadow=.18*Math.exp(-((x-289)**2/175+(y-838)**2/165));
    const jambShadow=.17*Math.exp(-(((x-80)/8)**2))*smooth((y-178)/22);
    const edge=322.6-.002*y;
    const revealShade=x>=edge?1-.19*Math.exp(-(x-edge)/10):1;
    const cornerLight=.055*Math.exp(-(((x-edge+1.6)/1.14)**2));
    const jambEdge=x-(43+2*clamp((y-980)/199));
    const bevel=x<52 ? 1-.26*Math.exp(-Math.max(0,jambEdge)*1.3)+.07*Math.exp(-((jambEdge-2)**2)) : 1;
    const contact=(1-handleShadow-jambShadow+cornerLight)*revealShade*bevel;
    for(let k=0;k<3;k++){
      const face=sample(rgb,sx,sy,k);
      const tone=photo.name==='berna' ? [.94,.98,1.065][k] : 1;
      const value=reveal?mix(face,sample(rgb,sx,sy-50,k),reveal):face;
      buf[4*p+k]=Math.round(Math.min(255,value*tone*contact));
    }
    buf[4*p+3]=entryAlpha[p];
  }
  await output(buf,'entrada',photo.door);
}

// The levers have slightly different bends and rose diameters. Sample
// their real highlights with a shared silhouette in panorama coordinates.
async function hardware({name,handle},rgb){
  const {width:w,height:h}=doorRects.puxador;
  const buf=Buffer.alloc(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const p=x+y*w;
    if(!leverAlpha[p])continue;
    const X=x+offsetX, Y=y+offsetY;
    const rose=smooth((X-274)/6);
    const t=clamp((X-221)/47);
    const center=815+14*t;
    const centerY=name==='holanda' ? 815+14*t : name==='viena' ? 813+13*t : 814+14.5*t;
    const sy=mix(centerY+(Y-center)*(name==='holanda' ? .98 : .72),
      826+(Y-826)*.91,rose);
    const sx=mix(Math.max(221,X),289+(X-289)*.88,rose);
    for(let k=0;k<3;k++)buf[4*p+k]=Math.round(sample(rgb,sx,sy,k));
    buf[4*p+3]=leverAlpha[p];
  }
  await output(buf,'puxador',handle);
}

// Use the same clean strip of the generated jamb for the bathroom trim.
// Map across the panorama seam in one coordinate system. The lighting
// comes from the bathroom itself, including the shadows under the lintel.
function trimUV(piece,x,y){
  if(piece==='banho'){
    if(y<617 && x<223) return [(y-(610-(x-57)*3.1))/430,x/260];
    return [x<223?(x-57)/166:(x-223)/36,(y-75)/2170];
  }
  const X=piece==='ombreira'?x-200:x,Y=piece==='ombreira'?y+40:y;
  if(X>=-43 && X<934 && Y<(X<774?510:467-(X-774)*.32)){
    return [(Y-91-.00032*X*X)/187,(X+45)/982];
  }
  return [X<0?(X+146)/140:X<911?(X-772)/139:(X-911)/49,(Y-90)/2010];
}

async function bathroom(piece,renders){
  const rect=doorRects[piece],{width:w,height:h}=rect;
  const file=piece==='banho'?'banho_suite':'suite';
  const {data}=await read(sharp('public/pano/hd/'+file+'.webp').extract(rect));
  const mask=await matte(piece);
  for(const {door,name,rgb} of renders){
    const buf=Buffer.alloc(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=y*w+x;
      if(!mask[p])continue;
      const [u,v]=trimUV(piece,x+.5,y+.5);
      const [r,g,b]=[data[p*3],data[p*3+1],data[p*3+2]];
      let level=.65*r+.30*g+.05*b;
      // The original panorama contains a black notch at the mitre.
      if(piece==='aro' && x>933 && y<441)level=97;
      if(piece==='banho' && x>219 && y<180)level=141+6*smooth((x-219)/32);
      const nearEdge=x>6 && x<w-7 && y>6 && y<h-7 &&
        [p-5,p+5,p-5*w,p+5*w].some(q=>!mask[q]);
      if(nearEdge && level>110 && r-g<60) {
        let total=0, count=0;
        for(const q of [p-6,p+6,p-6*w,p+6*w]){
          if(mask[q]<250 || data[q*3]-data[q*3+1]<48)continue;
          total+=.65*data[q*3]+.30*data[q*3+1]+.05*data[q*3+2];
          count++;
        }
        if(count)level=mix(level,total/count,clamp((61-(r-g))/10));
      }
      const lit=Math.pow(Math.max(0,level)/136,.76);
      for(let k=0;k<3;k++){
        const tone=name==='berna' ? [.98,1.025,1.17][k] : 1.065;
        const value=sample(rgb,432+38*clamp(u),360+630*clamp(v),k)*tone*lit;
        buf[p*4+k]=Math.round(value>239?239+16*(1-Math.exp((239-value)/16)):value);
      }
      buf[p*4+3]=mask[p];
    }
    await output(buf,piece,door);
  }
}

for(const photo of photos){
  const {data}=await read(sharp('scripts/variants/suite-portas/'+photo.name+'.webp').resize(W,H,{fit:'fill'}));
  photo.rgb=data;
  await entrance(photo,data);
  await hardware(photo,data);
}
for(const piece of ['aro','ombreira','banho'])await bathroom(piece,photos);
