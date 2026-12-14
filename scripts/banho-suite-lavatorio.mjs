// All references share a 1448 × 1086 rectilinear camera. Work on small
// sections of the actual sphere, with the same UV grid as the cabinet.
import sharp from 'sharp';
import {geometry,walkIn,matte,W} from './banho-suite-outline.mjs';
import {basinModels,bathroomRect,bathroomPatch,screenPreview,isInsetBasin,lowBasinTap} from '../lib/suiteBathroom.js';

const dir='scripts/variants/banho-suite/lavatorio/';
const width=1448,height=1086,frame={width,height,left:0,top:0};
const radius=2880/Math.PI,cp=Math.cos(-.493),sp=Math.sin(-.493),f=1280*width/1400;
const read=name=>sharp(dir+name+'.png').removeAlpha().raw().toBuffer();
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const byte=t=>Math.max(0,Math.min(255,Math.round(t)));
const rail=x=>111.6+.123*x;
const detailRect=bathroomRect('basin-back');
const offset=(x,y)=>3*(Math.floor(y)*width+Math.floor(x));

function ray(x,y){
  const a=(x-2880)/radius-.531,b=Math.tan((1440-y)/radius);
  const c=Math.cos(a),z=cp*c+sp*b;
  return [724+f*Math.sin(a)/z,543-f*(cp*b-sp*c)/z];
}
async function bake(part,id,paint,steps=3){
  const rect=bathroomRect(part);
  const rgba=Buffer.alloc(rect.width*rect.height*4);
  for(let i=0;i<rect.width*rect.height;i++){
    const x=rect.left+i%rect.width,y=rect.top+Math.floor(i/rect.width);
    let r=0,g=0,b=0,a=0;
    for(let v=0;v<steps;v++)for(let u=0;u<steps;u++){
      const [px,py]=ray(x+(u+.5)/steps,y+(v+.5)/steps);
      const pixel=paint(px,py,i,y*W+x);
      if(!pixel)continue;
      const [rgb,k,opacity]=pixel;
      r+=rgb[k]*opacity;g+=rgb[k+1]*opacity;b+=rgb[k+2]*opacity;a+=opacity;
    }
    if(!a)continue;
    rgba[i*4]=byte(r/a);rgba[i*4+1]=byte(g/a);rgba[i*4+2]=byte(b/a);
    rgba[i*4+3]=byte(255*a/(steps*steps));
  }
  const file='public'+bathroomPatch(part,id);
  const info=await sharp(rgba,{raw:{width:rect.width,height:rect.height,channels:4}})
    .webp({quality:98,alphaQuality:100,smartSubsample:true}).toFile(file);
  console.log(file,info.size);
}

// Reconstruct the ceramic and its reflection only where the old mixer
// was. Elsewhere the selected tiles, sill and mirror remain untouched.
export function extendBasinWall(mask,mirror){
  const {left,top,width,height}=detailRect;
  for(let y=top;y<top+height;y++)for(let x=left;x<left+width;x++){
    const [u,v]=ray(x+.5,y+.5);
    mask[y*W+x]=255;
    mirror[y*W+x]=v<rail(u)&&x>3217?255:0;
  }
}
let background,restore;
export async function writeBasinBack(id,tiles){
  background??=await read('tampo');
  if(!restore){
    const mask=await matte([...geometry['basin-tap'][0],geometry.basin[1][1],
      'M3266 1627 L3297 1623 V1653 H3266Z'],[],detailRect);
    // libvips erodes dark pixels, expanding the white repair area.
    restore=await sharp(mask,{raw:{width:detailRect.width,height:detailRect.height,channels:1}})
      .greyscale().erode(6).blur(1.25).raw().toBuffer();
  }
  await bake('basin-back',id,(x,y,i,p)=>{
    const a=restore[i]/255;
    if(!a)return;
    const d=y-rail(x);
    const half=1.8+clamp((x-580)/430);
    if(Math.abs(d)<half)return [[30,18,12],0,a];
    if(tiles)return [tiles,p*3,a];
    // Match the warmer illuminated area of the original wall under the spout.
    const k=offset(x,d>0?Math.max(y,rail(x)+6):Math.min(y,rail(x)-6));
    if(d<0)return [background,k,a];
    // With short mixers the whole lit strip below the mirror is exposed.
    // Fade the repair into the wall light instead of leaving a warm outline.
    const fill=smooth((x-630)/55)*smooth((915-x)/68);
    const falloff=clamp((x-735)/144);
    const shadow=18*Math.exp(-d/28)+6*smooth((y-290)/65);
    const light=[248-23*falloff,224-27*falloff,204-25*falloff];
    return [light.map((v,c)=>background[k+c]*(1-fill)+(v-shadow)*fill),0,a];
  },2);
}

// Chrome and black taps are separate from the vessel. Only the metal and
// its reflection are replaced. The rim occludes the bottom of the stem.
const taps={
  preto:{
    source:'branco',
    outline:[
      'M832 316 L837 177 L838 171 V158 L812 167 L797 165 V161 L838 148 V144 Q854 137 875 143 L874 172 L871 174 L874 177 L868 320 Z',
      'M724 246 L846 192 Q862 195 859 210 L741 269 L740 272 H727 C716 272 709 256 724 246Z',
      'M879 219 L881 167 L883 162 V139 L912 140 L931 145 V149 L912 147 L911 162 L913 166 V175 L943 166 Q950 169 948 181 L911 191 L910 223 Z',
    ],
  },
  cromado:{
    source:'cromado',
    outline:[
      'M830 312 L833 179 L835 176 L834 160 L803 168 L792 167 V164 L834 152 V148 Q853 142 870 148 L869 176 L871 180 L866 316 Z',
      'M711 274 Q720 241 743 235 L845 196 Q856 197 854 209 L745 250 Q734 254 726 278 L711 276 Z',
      'M879 218 L882 166 L884 162 L883 140 L909 138 L943 134 V137 L911 144 L909 163 L911 167 V177 L957 164 Q970 160 974 182 L964 184 L960 175 L911 189 L909 222 Z',
    ],
  },
};

async function mixer(id){
  const {source,outline}=taps[id],rgb=await read(source),mask=await matte(outline,[],frame);
  await bake('basin-mixer',id,(x,y)=>{
    // Continue the stem down to the lower rim of the Sanitana.
    const v=x>877?y:Math.min(y+28,287);
    const p=offset(x,v);
    if(x>877?y>=rail(x)-1:y>=316)return; // keep the reflected fitting above the frame
    return [rgb,p,mask[p/3]/255];
  },4);
}

// The two Studios share a single presentation width and foot line.
// Register each reference from its own centre rather than moving the
// camera, the cabinet or the fixtures. Measurements in the UI remain
// the manufacturer's dimensions.
const studioWidth=528;
const vessels={
  'lavatorio-sanitana':{
    file:'branco',cx:749,span:506,y0:298,y1:598,
    edge:'M496 395 C496 341 609 298 748 298 C888 298 1001.5 341 1001.5 391 Q1002 466 976 523 C909 626 583 626 520 520 Q496 471 496 395Z',
    reflection:'M896 190 Q971 185 1042 203 Q1113 222 1108 249 L887 225Z',
  },
  'v5-89049184':{
    file:'preto',cx:745,span:422,y0:293,y1:594,
    edge:'M534 391 C534 336 627 293 745 293 C861 293 955.5 336 955.5 391 L949 492 C940 628 548 628 539 492 Z',
    reflection:'M899 192 Q971 178 1050 200 Q1103 215 1094 246 L893 225 Z',
  },
  'v5-89049188':{
    file:'bege',cx:757,span:407,y0:306,y1:591,
    edge:'M553.5 398 C553.5 347 644 306 757 306 C870 306 960 347 960 398 L955 490 C949 624 567 624 559 490 Z',
    reflection:'M899 185 Q979 175 1037 195 Q1094 207 1080 244 L893 226Z',
  },
};
const bottle=[
  'M518 334 L512 241 Q512 225 530 219 L531 204 H545 L546 216 Q566 223 566 240 L570 333 C569 345 519 345 518 334Z',
  'M531 214 L531 194 L525 193 L522 174 L504 173 L504 167 L535 159 L542 160 L545 190 L536 195 L536 209Z',
  'M581 181 V164 L578 155 L598 153 L611 150 L614 152 L603 158 L603 175 L600 183 Z',
];

async function renderBowl(id,top,deck,soap){
  const m=vessels[id],rgb=await read(m.file);
  const mask=await matte([m.edge],[],frame);
  const reflection=await matte([m.reflection],[],frame);
  const studio=m.file!=='branco';
  const sx=studio?studioWidth/m.span:1, sy=studio?326/(m.y1-m.y0):1;
  const bottom=studio?598:m.y1;
  // Retain the reference contact shadow. Use the same marble for the
  // exposed countertop in each option, including the front and returns.
  const centre=749;
  function paint(x,y,i){
    const j=offset(x,y);
    const u=m.cx+(x-centre)/sx,v=m.y1+(y-bottom)/sy;
    const k=offset(u,v),p=k/3;
    if(mask[p])return [rgb,k,deck[i]===255?1:mask[p]/255];
    if(y<260&&x>880&&x<1160){
      const vx=909+(x-909)/(studio?1.13:1);
      const vy=rail(vx)+(y-rail(x))/(studio?1.07:1);
      const index=offset(vx,vy);
      if(vx>911&&y<rail(x)-1&&reflection[index/3]){
        return [rgb,index,reflection[index/3]/255];
      }
    }
    const a=soap[j/3]/255;
    if(a)return [top,j,deck[i]===255?1:a];
    if(!deck[i])return;
    if(v>420&&v<650&&Math.abs(u-m.cx)<m.span*.5+65&&y<429.3+.2848*x){
      const feather=smooth((v-420)/42)*smooth((650-v)/30)*smooth((m.span*.5+60-Math.abs(u-m.cx))/42);
      const ref=offset(u,v);
      const shade=clamp(1-(rgb[k+1]+2)/(top[ref+1]+2));
      if(shade>.025){
        const t=1-feather*(shade-.025);
        return [[top[j]*t,top[j+1]*t,top[j+2]*t],0,deck[i]/255];
      }
    }
    return [top,j,deck[i]/255];
  }
  await bake('basin',id,paint);
  const crop=studio?{left:m.cx-276,top:150,width:552,height:480}:{left:415,top:102,width:690,height:600};
  await sharp(dir+m.file+'.png').extract(crop)
    .resize(460,400).webp({quality:95}).toFile('public'+screenPreview(id));
}
// A recessed sink exposes the whole stem and a thin contact shadow. The
// standing taps reuse the same fittings as the vessels above. The shorter
// mixer has its own silhouette and reflection, both behind the mirror rail.
async function deckTap(id){
  const low=id===lowBasinTap;
  const {source,outline}=low?{
    source:'bauedge',
    outline:[
      'M818 402V341L775 351L774 358Q754 357 742 351L744 346Q734 344 734 329L818 292V263Q760 276 759 260L818 239Q846 232 878 239V282L874 290L878 292L877 402Q850 418 818 402Z',
      'M903 216L904 184L977 169L1001 171L998 176L958 188L956 224Z'
    ]
  }:taps[id==='torneira-hao'?'cromado':'preto'];
  const rgb=await read(source),mask=await matte(outline,[],frame);
  const foot=low?30:18,center=low?847:849;
  const stem=source==='branco'?851:848;
  await bake('basin-deck-tap',id,(x,y)=>{
    const reflected=x>878;
    const v=reflected?y:low?y+18:Math.min(y,283);
    if(reflected&&y>=rail(x)-1)return;
    const k=offset(x,v);
    const t=clamp((y-283)/103);
    const dx=(x-(stem+(center-stem)*t))/foot, end=386+7*Math.sqrt(clamp(1-dx*dx));
    if(low||reflected||y<283){
      if(mask[k/3])return [rgb,k,mask[k/3]/255];
    }else if(Math.abs(dx)<1 && y<end){
      const sample=offset(stem+dx*16,v);
      return [rgb,sample,1];
    }
    const shadow=Math.exp(-(((x-center)/(foot+6))**2+((y-389)/9)**2));
    if(shadow>.002)return [[53,35,23],0,shadow*.5];
  },4);
}

async function renderInset(id,deck,soap){
  const file=basinModels[id].name.toLowerCase();
  const rgb=await read(file);
  await bake('basin',id,(x,y,i)=>{
    const k=offset(x,y);
    const a=Math.max(soap[k/3]||0,deck[i]);
    if(a)return [rgb,k,a/255];
  });
  await sharp(dir+file+'.png').extract({left:218,top:82,width:1035,height:900})
    .resize(460,400).webp({quality:95}).toFile('public'+screenPreview(id));
}

export async function renderBasins(ids){
  const deck=await matte([walkIn.basin],[],bathroomRect('basin'));
  const soap=await matte(bottle,[],frame);
  if(ids.some(isInsetBasin)){
    for(const id of [lowBasinTap,'torneira-hao','torneira-hao-preta'])await deckTap(id);
    for(const id of ids.filter(isInsetBasin))await renderInset(id,deck,soap);
  }
  const raised=ids.filter(id=>!isInsetBasin(id));
  if(raised.length){
    const top=await read('tampo');
    for(const id of Object.keys(taps))await mixer(id);
    for(const id of raised)await renderBowl(id,top,deck,soap);
  }
}
