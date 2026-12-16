import {facade} from './atelier-modelos.mjs';
// Bake the vanity models in the original spherical camera.
// Run from the project root with node scripts/wc-social-movel.mjs
import {mkdirSync,readFileSync} from 'node:fs';
import sharp from 'sharp';
import {vanityModels,vanityPreview,vanityRect,wcParts} from '../lib/wcSocial.js';

const output='public/pano/ia/wc_social/movel';
mkdirSync(output,{recursive:true});
const {left,top,width,height}=vanityRect;
const clamp=t=>Math.max(0,Math.min(1,t));
const mix=(a,b,t)=>a+(b-a)*t;
const gaussian=t=>Math.exp(-t*t);
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const px=2880/Math.PI, angle=Math.atan2(12,5);
const mask=async part=>sharp('public/pano/masks/wc_social/ia--'+part+'.png')
  .extract(vanityRect).extractChannel(0).raw().toBuffer();
const [floor,wall]=await Promise.all([mask('floor-wet'),mask('wall-tile')]);
const basin=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+
  [left,top,width,height].join(' ')+'"><path fill="white" d="'+wcParts.basin.path+'"/></svg>')).extractChannel('alpha').raw().toBuffer();
// The lip of the vessel overhangs its base. Cast a tight contact shadow
// at the foot and a larger, softer one towards the front of the shelf.
const shadow=async radius=>sharp(basin,{raw:{width,height,channels:1}}).blur(radius).greyscale().raw().toBuffer();
const [contact,ambient]=await Promise.all([shadow(3),shadow(19)]);

// UV coordinates of the three fronts and the end panel, measured on the
// 1440 px catalogue photo. Read the original high resolution product as a
// texture. Keep the vertical grain and remove the studio perspective.
const products=JSON.parse(readFileSync('data/products.json'));
const play=products.find(p=>p.id==='movel-play-carvalho');
const {data:oak,info}=await sharp(play.image.replace('assets/','public/catalog/')).removeAlpha().raw().toBuffer({resolveWithObject:true});
const faces=[[445,398,655,591],[701,635,910,823],[956,866,1161,1056]];
function wood(side,u,v,row){
  const [a,b,c,d]=faces[row];
  const t=side ? 1-clamp(u) : clamp(u);
  const x=(side ? mix(396,541,t) : mix(554,1087,t))*info.width/1440;
  const y=(side ? mix(mix(373,413,t),mix(997,1147,t),clamp(v))
    : mix(mix(a,b,t),mix(c,d,t),clamp(v)))*info.height/1440;
  const i=Math.floor(x), j=Math.floor(y), f=x-i,g=y-j;
  const p=3*(i+j*info.width), q=p+3*info.width;
  const sample=k=>mix(mix(oak[p+k],oak[p+k+3],f),mix(oak[q+k],oak[q+k+3],f),g);
  return [sample(0)*1.07,sample(1)*.988,sample(2)*.91];
}

// The photographed counter is slightly bowed in the stitched panorama.
// Interpolate its measured edges rather than projecting a straight screen line.
const counter=[[3021,1983],[3061,2007],[3121,2043],[3181,2076],[3241,2106],[3301,2134],
  [3361,2158],[3421,2179],[3501,2203],[3561,2219],[3601,2229],[3640,2238],
  [3671,2192],[3701,2145],[3731,2093],[3761,2037],[3791,1971]];
function edgeAt(x){
  const k=counter.findIndex(([u])=>u>x);
  if(k<=0)return x<3021?1983:1971;
  const [x0,y0]=counter[k-1], [x1,y1]=counter[k];
  return mix(y0,y1,(x-x0)/(x1-x0));
}
// Front and side meet on one vertical arris. Project into cabinet coordinates
// in metres, with a perspective correction for the measured countertop and
// the floor cutout shared by all three floor finishes.
function column(x){
  const side=x>3640, yaw=(x-2880)/px-angle;
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  const r=side ? -.19527/sin : .54/cos;
  const u=side ? (r*cos-.54)/.505 : (r*sin+.87068)/.67541;
  const lip=edgeAt(x), rim=lip+(side?19-5*u:14.5+5*u);
  // Follow the measured lower edge without stretching the last texel
  // across the radius at the corner of the original floating cabinet.
  const bottom=side ? 2491-1.385*(x-3640)-.0024*(x-3640)**2
    : 2240+.756*(x-3027)-.000546*(x-3027)**2;
  const ztop=Math.tan((rim-1440)/px), zbottom=Math.tan((bottom-1440)/px);
  return {x,side,u,lip,rim,ztop,zbottom};
}

// Glazed ceramic shelf in the reflected light of the mirror.
// Avoreli retains its original wooden counter.
function shelf(c,y,p) {
  const d=y-c.lip;
  if(d<0){
    const side=gaussian((c.x-3180)/85)+gaussian((c.x-3650)/85);
    const near=clamp((y-1950)/113);
    const dark=(.27-.065*side)*clamp(ambient[p-width*10]/128);
    const foot=(.09+.37*near)*clamp(contact[p-width*2]/165);
    const back=gaussian((y-1970-.143*(c.x-3791))/8)*smooth((c.x-3640)/78);
    const light=(.943+.034*side-.12*back)*(1-dark)*(1-foot);
    const gloss=gaussian((d+2)/1.9)*18+gaussian((c.x-.37*d-3735)/13)*11;
    return multiply([249,238,222],light,gloss);
  }
  const shade=c.side ? .63-.09*c.u : .818+.045*c.u;
  const spec=gaussian((d-.7)/1.2)*47+gaussian((y-c.rim+1.3)/1.2)*12;
  return [246,237,226].map(v=>v*shade+spec);
}
const multiply=(color,light,highlight=0)=>[color[0]*light+highlight,color[1]*light+highlight*.96,color[2]*light+highlight*.89];
const almond=[164,175,161], ivory=[242,242,242];
function finish(c,v,model) {
  const {u,side}=c;
  // Diffuse falloff from the mirror light, occlusion at walls and edges.
  const shade=(side ? .698-.13*u-.132*gaussian((1-u)/.15) : .93+.051*gaussian((u-.2)/.36)-.031*u)
    *(1-.108*v-.054*gaussian((1-v)/.155));
  const arris=side ? u : 1-u;
  const edge=gaussian((arris-.002)/.00255);
  const rim=gaussian((1-v)/.005);
  const roll=gaussian((u-.18)/.105)+.50*gaussian((u-.91)/.065);
  if(model==='ripado'||model==='nicho')return multiply(facade(model,u,v,side),shade*(1-.18*Math.exp(-v/.016)-.17*rim),edge*14);
  if(side){
    const occlusion=1-.37*Math.exp(-v/.016);
    const panel=model==='play'?wood(true,u,v,0):model==='key'?ivory:almond;
    return multiply(panel,shade*occlusion*(1-.20*rim),edge*21+roll*4);
  }
  const bounce=gaussian((u-.67)/.34)*gaussian((v-.91)/.18)*5;
  if(model==='play'){
    const row=Math.min(2,Math.floor(v*3)), t=v*3-row;
    const a=wood(false,u,(t-.115)/.885,row);
    const sideTrim=smooth((u-.97)/.004);
    const reveal=t<.115 && u>.018 && u<.97;
    if(reveal){
      const groove=.245+.38*smooth(t/.115)-.18*gaussian((u-.961)/.017);
      return multiply(a,shade*groove);
    }
    const line=gaussian((t-.116)/.017),cut=gaussian((1-t)/.015);
    const split=gaussian((u-.970)/.003);
    return multiply(a,shade*(1-.30*sideTrim-.67*split-.38*cut*(1-sideTrim)-.13*rim),
      29*line*(1-sideTrim)+edge*8+bounce);
  }
  if(model==='key'){
    // Recessed V pull between the fixed fascia and two hinged doors.
    const delta=Math.abs(u-.5), cut=.18, end=.252-.108*delta;
    const recessed=v>=cut && v<end;
    const channel=recessed ? .43+.39*smooth((v-cut)/(end-cut)) : 1;
    const seam=v>=end?gaussian(delta/.00265):0;
    const reflected=roll*10+8*gaussian((u-.49)/.08)*gaussian((v-.29)/.14);
    const shadow=1-.36*Math.exp(-v/.014)-.58*seam-.20*rim-.16*gaussian((v-cut)/.005);
    const bevel=gaussian((v-end-.004)/.005)+.55*gaussian((delta-.004)/.0025)*(v>end);
    return multiply(ivory,(shade-.033)*shadow*channel,reflected+19*bevel+edge*22+bounce);
  }
  // Avoreli: two slab drawers and two folded, colour-matched pulls.
  const t=v<.5?v:v-.5, delta=Math.abs(u-.5);
  const seam=gaussian((v-.5)/.0055);
  const occlusion=1-.35*Math.exp(-v/.025)-.76*seam;
  const shadow=gaussian((t-.061)/.04)*smooth((.143-delta)/.026);
  if(t>.006 && t<.055 && delta<.119-.01*smooth((t-.033)/.022)){
    const rollOff=gaussian((t-.052)/.007);
    return multiply(almond,shade*(t<.019?1.18:1.034-.34*rollOff),
      23*gaussian((t-.02)/.004)+12*gaussian((delta-.115)/.003));
  }
  return multiply(almond,shade*occlusion*(1-.47*shadow),
    4*roll+edge*25+bounce+14*gaussian((v-.509)/.003));
}

// Render the same wall-mounted fronts in a small three-quarter product view.
// The original catalogue photos remain available to the other rooms.
async function preview(id,model) {
  const size=920, h=800, rgba=Buffer.alloc(size*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<size;x++){
    const side=x>=700;
    const u=side ? (x-700)/138 : (x-82)/618;
    const lip=side ? 174-u*98 : 129+45*u;
    const back=x<220 ? 129-(x-82)*98/138 : 31+(x-220)*45/618;
    const v=(y-lip-25)/(side?512-u*16:496+16*u);
    if(u<0||u>1||y<back||v>=1)continue;
    let rgb;
    if(y<lip){
      rgb=model==='avoreli' ? multiply(wood(false,1-(lip-y)/116,x/size,0),1.08) : [244,245,246];
    }else if(v<0){
      rgb=multiply(model==='avoreli' ? [172,134,96] : [223,224,225],side ? .79 : 1);
    }else{
      rgb=finish({u,side},v,model);
    }
    const p=(y*size+x)*4;
    for(let k=0;k<3;k++)rgba[p+k]=Math.round(255*clamp(rgb[k]/255));
    rgba[p+3]=255;
  }
  await sharp(rgba,{raw:{width:size,height:h,channels:4}}).resize(460,400)
    .webp({quality:95,alphaQuality:100}).toFile('public'+vanityPreview(id));
}

const samples=3;
const tangent=Float64Array.from({length:height*samples},(_,i)=>Math.tan((top+(i+.5)/samples-1440)/px));
for(const id of Object.keys(vanityModels)){
  const model=id.split('-')[1];
  await preview(id,model);
  const rgba=Buffer.alloc(width*height*4);
  for(let i=0;i<width;i++){
    const cols=Array.from({length:samples},(_,s)=>column(left+i+(s+.5)/samples));
    for(let j=0;j<height;j++){
      const n=j*width+i, x=left+i, y=top+j;
      if(x<3021||x>=3791||y<1920||y>2496||basin[n]===255||floor[n]===255||wall[n]===255)continue;
      let red=0,green=0,blue=0,alpha=0;
      for(const c of cols)for(let k=0;k<samples;k++){
        const py=y+(k+.5)/samples,tan=tangent[j*samples+k];
        let rgb;
        if(py<c.rim){
          if(model==='avoreli')continue;
          rgb=shelf(c,py,n);
          rgb[3]=255-wall[n];
        } else if(c.x>=3027 && c.x<3789.5 && floor[n]+wall[n]<255){
          const v=clamp((tan-c.ztop)/(c.zbottom-c.ztop));
          rgb=finish(c,v,model);
          rgb[3]=255-floor[n]-wall[n];
        }
        if(!rgb || rgb[3]<=0)continue;
        const a=rgb[3]*(1-basin[n]/255);
        red+=rgb[0]*a; green+=rgb[1]*a; blue+=rgb[2]*a; alpha+=a;
      }
      if(alpha){
        for(const [k,val] of [red/alpha,green/alpha,blue/alpha,alpha/(samples*samples)].entries())
          rgba[n*4+k]=Math.round(255*clamp(val/255));
      }
    }
  }
  await sharp(rgba,{raw:{width,height,channels:4}}).webp({quality:97,alphaQuality:100,smartSubsample:true,effort:5}).toFile(output+'/'+id+'.webp');
}
