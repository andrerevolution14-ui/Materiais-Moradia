import sharp from 'sharp';
import {geometry,matte,H} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch} from '../lib/suiteBathroom.js';

export const references={
  toilet:{'wc-91427289':'studio','wc-91427286':'essencial','wc-91427291':'neo'},
  'toilet-seat':{'tampo-nexo':'essencial','wc-82282378':'studio','wc-82264231':'neo'},
};

// Curves in the rectilinear camera of the reference renders, in pixels.
// Each row follows [column, top of lid, joint with porcelain, underside].
// The last visible column before the projecting washbasin is intentionally
// sampled inside the ceramic, never from the timber in the reference.
export const profiles={
  studio:{
    samples:[
      [372,423,467,485],[380,397,489,534],[390,383,507,580],[400,371,519,606],
      [415,357,531,648],[430,347,542,685],[450,335,554,728],[480,325,569,783],
      [500,314,578,814],[530,304,585,847],[560,295,593,867],[580,291,597,877],
      [600,284,602,885],[630,278,606,893],[660,270,608,898],[700,260,609,900],
      [745,249,605,898],[780,240,602,895],[810,233,598,889],[840,226,593,880],
      [870,219,586,872],[900,212,580,866],[930,206,572,855],[960,199,563,845],
      [990,192,554,837],[1010,190,547,830],[1025,193,542,824],
    ],
    base:[[382,458],[393,552],[413,640],[452,723],[514,813],[598,874],
          [698,898],[780,891],[874,867],[1023,823],[1080,806]],
  },
  essencial:{
    samples:[
      [361,443,466,498],[370,404,482,551],[380,389,501,582],[390,377,514,609],
      [400,368,520,629],[415,356,529,650],[430,346,538,672],[450,335,547,694],
      [480,320,557,722],[500,311,563,738],[530,299,570,755],[560,289,575,772],
      [580,283,577,783],[600,277,579,792],[630,268,581,804],[660,260,582,815],
      [700,250,580,825],[745,239,577,831],[780,231,572,832],[810,224,566,829],
      [840,217,560,825],[870,211,553,818],[900,205,545,812],[930,199,536,806],
      [960,195,527,801],[990,194,518,800],[1010,196,512,801],[1025,199,507,800],
    ],
    base:[[382,458],[392,556],[417,644],[456,723],[513,802],[605,868],
          [685,888],[758,891],[865,870],[970,837],[1080,819]],
  },
  neo:{
    samples:[
      [345,375,410,438],[350,363,418,470],[360,354,425,518],[370,348,430,567],
      [380,342,438,606],[390,340,445,656],[400,335,452,696],[415,332,464,752],
      [430,328,474,768],[450,321,489,785],[480,315,510,810],[500,308,524,827],
      [530,302,544,850],[560,294,563,873],[580,289,574,887],[600,284,582,899],
      [630,275,588,907],[660,269,589,906],[700,259,582,898],[745,247,569,885],
      [780,239,559,874],[810,231,551,865],[840,224,542,856],[870,217,533,846],
      [900,209,524,837],[930,202,515,827],[960,195,506,817],[990,191,497,807],
      [1010,198,491,800],[1025,205,486,794],
    ],
    base:[[382,458],[395,534],[415,641],[446,770],[474,804],
          [586,891],[642,909],[720,900],[877,866],[1080,796]],
  },
};

// Piecewise cubic interpolation with slope limiting at the turning points.
// Avoid overshoot at the front of the seat and preserve the curved silhouette.
export function curve(points,col=1){
  const slope=i=>(points[i+1][col]-points[i][col])/(points[i+1][0]-points[i][0]);
  const tangents=points.map((_,i)=>{
    if(!i)return slope(0);
    if(i===points.length-1)return slope(i-1);
    const a=slope(i-1),b=slope(i);
    return a*b<=0?0:2*a*b/(a+b);
  });
  return x=>{
    if(x<=points[0][0])return points[0][col];
    let i=0;
    while(i+1<points.length&&x>points[i+1][0])i++;
    if(i+1===points.length)return points[i][col];
    const span=points[i+1][0]-points[i][0],t=(x-points[i][0])/span;
    return points[i][col]+t*t*(3-2*t)*(points[i+1][col]-points[i][col])+
      span*t*(1-t)*((1-t)*tangents[i]-t*tangents[i+1]);
  };
}

// A single mounting profile makes the three independent lids interchangeable.
// The body includes its matching lid, even if a separate one isn't selected.
const front=382,back=1100;
const topEdge=curve([[front,413],[386,386],[399,363],[424,341],[452,324],
  [500,305],[555,288],[620,273],[700,254],[800,231],[900,208],
  [978,193],[1010,188],[back,187]]);
const seatJoint=curve([[front,458],[401,496],[451,553],[506,603],[561,640],
  [621,659],[676,662],[742,653],[839,621],[939,582],[back,524]]);

const radius=H/Math.PI, pitch=-.568, yaw=-.016;
const cp=Math.cos(pitch),sp=Math.sin(pitch), focal=2740*1448/1248;
const samples=6;

export async function renderToilets(part,products){
  const rect=bathroomRect(part);
  const {left,top,width,height}=rect;
  const lid=part==='toilet-seat';
  const [basin,vanity]=geometry['toilet-seat'][1];
  // A sliver of the old white lid is visible in the recess where the
  // overhanging stone meets the first drawer of the original vanity.
  const recess='M2976 1908 L2981.5 1910.5 V1914 L2977 1917 Z';
  const foreground=await matte([basin,vanity],[recess],rect);
  for(const id of products){
    const model=references[part][id];
    const {samples:landmarks,base}=profiles[model];
    const {data,info}=await sharp('scripts/variants/banho-suite/sanita/'+model+'.png')
      .removeAlpha().raw().toBuffer({resolveWithObject:true});
    if(info.width!==1448||info.height!==1086)throw Error('Referência fora da perspetiva: '+model);
    const roof=curve(landmarks,1),joint=curve(landmarks,2),bottom=curve(landmarks,3);
    const underside=curve(base);
    const u0=landmarks[0][0]+4,u1=landmarks.at(-1)[0]-3;
    const out=Buffer.alloc(width*height*4);
    for(let i=0;i<width*height;i++){
      if(foreground[i]===255)continue;
      let red=0,green=0,blue=0,alpha=0;
      // Subpixel inverse projection from the actual sphere. Accumulate in
      // premultiplied form so the old bathroom cannot bleed into a new edge.
      for(let sy=0;sy<samples;sy++){
        const y=top+Math.floor(i/width)+(sy+.5)/samples;
        const s=Math.tan((H/2-y)/radius);
        for(let sx=0;sx<samples;sx++){
          const x=left+i%width+(sx+.5)/samples;
          const lon=(x-H)/radius-yaw,cos=Math.cos(lon);
          const scale=focal/(cos*cp+s*sp);
          // Give the optional overlay a one-texel overhang. Coincident
          // antialiased edges would leave a dark outline on a light lid.
          const u=724+scale*Math.sin(lon)+(lid?3:0),v=543-scale*(s*cp-sp*cos);
          if(u<front||u>back)continue;
          const a=topEdge(u)-(lid?3.5:0),b=seatJoint(u);
          if(v<a||lid&&v>b+1)continue;
          const c=underside(u);
          if(!lid&&v>c){
            // Keep the existing floor, grout and cast shadow. Add only the
            // soft penumbra immediately under the new suspended shell.
            const falloff=Math.max(0,1-(v-c)/66);
            const shade=.18*falloff**2*Math.min(1,(u-front)/200);
            alpha+=shade;
            red+=shade*42;green+=shade*30;blue+=shade*20;
            continue;
          }
          const tx=u0+Math.min(1,(u-front)/(1070-front))*(u1-u0);
          const mid=joint(tx);
          const ty=v<=b ? mid+(roof(tx)+3-mid)*(b-v)/(b-a) :
            mid+(bottom(tx)-4-mid)*(v-b)/Math.max(1,c-b);
          const p=3*(Math.floor(ty)*info.width+Math.floor(tx));
          const base=(data[p]+2*data[p+1]+data[p+2])/4;
          const weight=model==='studio'?.05:.9;
          red+=data[p]+weight*(base-data[p]);
          green+=data[p+1]+weight*(base-data[p+1]);
          blue+=data[p+2]+weight*(base-data[p+2]);alpha++;
        }
      }
      if(!alpha)continue;
      out[4*i]=Math.round(red/alpha);
      out[4*i+1]=Math.round(green/alpha);
      out[4*i+2]=Math.round(blue/alpha);
      out[4*i+3]=Math.round((255-foreground[i])*alpha/(samples*samples));
    }
    const {size}=await sharp(out,{raw:{width,height,channels:4}}).webp({lossless:true})
      .toFile('public'+bathroomPatch(part,id));
    console.log(id,size);
  }
}
