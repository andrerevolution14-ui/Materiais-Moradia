import {placeBowl} from './banho-cubas.mjs';
// All references share a 1448 × 1086 rectilinear camera. Work on small
// sections of the actual sphere, with the same UV grid as the cabinet.
import {deckReader} from './vanity-deck.mjs';
import sharp from 'sharp';
import {geometry,walkIn,matte,W} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch,isInsetBasin,lowBasinTap} from '../lib/suiteBathroom.js';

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
  if(part==='basin'&&!isInsetBasin(id))await placeBowl('suite',id,rgba,rect);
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

const bottle=[
  'M518 334 L512 241 Q512 225 530 219 L531 204 H545 L546 216 Q566 223 566 240 L570 333 C569 345 519 345 518 334Z',
  'M531 214 L531 194 L525 193 L522 174 L504 173 L504 167 L535 159 L542 160 L545 190 L536 195 L536 209Z',
  'M581 181 V164 L578 155 L598 153 L611 150 L614 152 L603 158 L603 175 L600 183 Z',
];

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

export async function renderBasins(ids){
  const deck=await matte([walkIn.basin],[],bathroomRect('basin'));
  const soap=await matte(bottle,[],frame);
  const top=await read('tampo');
  for(const id of [lowBasinTap,'torneira-hao','torneira-hao-preta'])await deckTap(id);
  for(const id of Object.keys(taps))await mixer(id);
  for(const id of ids){
    const read=deckReader(isInsetBasin(id)?id:null,[[505,306],[1273,435],[1131,741],[156,475]],false);
    await bake('basin',id,(x,y,i)=>{
      const j=offset(x,y);
      if(soap[j/3]){
        const body=top[j+1];
        const porcelain=[0,1,2].map(k=>body*.93+.07*top[j+k]);
        return [porcelain,0,Math.max(soap[j/3],deck[i])/255];
      }
      if(!deck[i])return;
      const front=475+(x-156)*266/975;
      const side=1131+(741-y)*142/306;
      const back=306+(x-505)*129/768;
      const d=Math.max(y-front,x-side);
      const onSide=x>1131+.08*(y-741);
      const rgb=d>0?read.edge(onSide?(y-435)/306:(x-156)/975,d/(onSide?65:156)):read(x,y);
      const shade=d>0?(onSide?.665:.85)+.09*Math.exp(-d/2.5)-.044*clamp(d/115):
        .988-.145*Math.exp(-Math.max(0,y-back)/13)-.19*Math.exp(-(((x-543)/43)**2+((y-335)/13)**2));
      return [rgb.map(v=>v*shade),0,deck[i]/255];
    });
  }
}
