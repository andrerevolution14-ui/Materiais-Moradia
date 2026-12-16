// The glass and the tray share a camera and the surveyed walls of the suite.
// Only the two exposed planes of the tray use the generated reference.
import sharp from 'sharp';
import {H,matte,showerSpace,walkIn} from './banho-suite-outline.mjs';
import {bathroomPatch,bathroomRect} from '../lib/suiteBathroom.js';

const part='shower-tray';
const rect=bathroomRect(part);
const {width,height,left,top}=rect;
const {eye,angle,west,east,rear,front,panel}=showerSpace;
const focal=H/Math.PI;
// Camera calibration of each installed reference. Each row describes
// back left, back right, front left and front right on the top surface,
// then the two ends of the bottom of the visible front fascia in pixels.
// The right ends are extrapolated behind the toilet.
export const profiles={
  'base-sanitana':{
    name:'julia',rise:.045,
    corners:[[163,286],[1355,187],[146,710],[1675,550]],
    foot:[[150,746],[1668,577]],
  },
  'wc-81976029':{
    name:'essential',rise:.033,
    corners:[[166,302],[1351,199],[153,709],[1643,546]],
    foot:[[157,732],[1643,566]],
  },
  'wc-82002243':{
    name:'neo',rise:.023,
    corners:[[161,308],[1350,202],[135,712],[1650,534]],
    foot:[[139,732],[1646,555]],
  },
};
const clamp=v=>Math.min(1,Math.max(0,v));
const byte=v=>Math.round(255*clamp(v/255));
const bell=t=>Math.exp(-t*t);
const samples=6;
const paneEdge=H+focal*(Math.atan(Math.tan(angle(2886))-1.2/panel)-.547);
const smooth=t=>clamp(t)**2*(3-2*clamp(t));

// World coordinates on the lip map to the reference quadrilateral. This
// keeps the long seams straight as the viewer turns in the panorama.
function plane([a,b,c,d]){
  const bx=b[0]-d[0],by=b[1]-d[1],cx=c[0]-d[0],cy=c[1]-d[1];
  const sx=a[0]-b[0]-c[0]+d[0],sy=a[1]-b[1]-c[1]+d[1];
  const det=bx*cy-cx*by;
  const g=(sx*cy-cx*sy)/det,h=(bx*sy-sx*by)/det;
  return (u,v)=>{
    const sa=1-u-v,sb=(1+g)*u,sc=(1+h)*v,div=1/(sa+sb+sc);
    return [(sa*a[0]+sb*b[0]+sc*c[0])*div,(sa*a[1]+sb*b[1]+sc*c[1])*div];
  };
}

export async function texture(model){
  const filename='scripts/variants/banho-suite/base-duche/'+model.name+'-instalada.png';
  const {data,info}=await sharp(filename).removeAlpha().raw().toBuffer({resolveWithObject:true});
  if(info.width!==1672||info.height!==941)throw Error('Enquadramento incorreto: '+filename);
  const project=plane(model.corners);
  // Align the front's specular highlight across the fold. The fitted
  // front is a narrow ruled surface, ending just before the floor joint.
  const [a,end]=model.corners.slice(2),[c,d]=model.foot;
  return (u,v,t)=>{
    // The generated foreground pan is a little wider than its counterpart
    // in the panorama. Keep its silhouette out of the texture samples.
    const right=smooth((u-.61)/.31);
    const inset=smooth((u-.58)/.19)*smooth((v-.37)/.28);
    const [x,y]=project(u-.028*inset,v-.072*right*4*v*(1-v));
    const s=(x-a[0])/(end[0]-a[0]);
    const tx=x+t*((c[0]-a[0])*(1-s)+(d[0]-end[0])*s);
    const ty=y+t*(c[1]+(d[1]-c[1])*s-y);
    const p=(Math.floor(ty)*info.width+Math.floor(tx))*3;
    let r=data[p],g=data[p+1],b=data[p+2];
    if(model.name==='essential'){
      // Restore the neutral steel and the contrast of the tiny brushed
      // cap before downsampling it to about 49 by 23 panorama texels.
      const distance=Math.hypot((tx-813)/59,(ty-311+.026*(tx-813))/27);
      const steel=smooth((1.09-distance)/.15);
      const luma=.24*r+.65*g+.11*b;
      const polish=byte((luma-132)*2.12+126);
      r+=(polish*1.065-r)*steel;
      g+=(polish-g)*steel;
      b+=(polish*.91-b)*steel;
    }
    if(model.name==='neo'){
      // Compress the large reflection but preserve the fine relief within it.
      const step=5*3,offset=step*info.width,green=p+1;
      const ambient=(data[green-offset]+data[green+offset]+data[green+step]+data[green-step]+4*g)/8;
      if(ambient>58){
        const value=58+32*(1-Math.exp(-(ambient-58)/46));
        const grain=8*Math.tanh((g-ambient)/5);
        const ratio=(value+grain)/Math.max(g,1);
        r*=ratio;g*=ratio;b*=ratio;
      }
    }
    return [r,g,b];
  };
}

// The front face projects slightly past the existing tiled threshold.
// Seat the glass on the flat rim for each thickness (glass depth 2.112 m).
const nosing=model=>Math.min(front,panel*(1-model.rise/eye)-.022);

function surface(model,read,behind,bowl,rails){
  const out=Buffer.alloc(width*height*4);
  const {rise}=model;
  const lip=nosing(model),depth=rear-lip;
  const rows=Array.from({length:height*samples},(_,i)=>
    1/Math.tan((top+(i+.5)/samples-H/2)/focal));
  for(let col=0;col<width;col++){
    const rays=Array.from({length:samples},(_,i)=>{
      const px=left+col+(i+.5)/samples;
      const theta=angle(px),cos=Math.cos(theta),sin=Math.sin(theta);
      const project=(z,h)=>H/2+focal*Math.atan((eye-h)*cos/z);
      const end=Math.min(rear,sin<0?-west*cos/sin:east*cos/sin);
      return {px,cos,sin,side:lip*sin/cos,edge:project(lip,rise),bottom:project(lip,0),
        back:project(end,rise),glass:project(panel,0)};
    });
    for(let row=0;row<height;row++){
      const i=row*width+col;
      const coverage=255-Math.max(bowl[i],behind?0:rails[i]);
      if(!coverage)continue;
      let R=0,G=0,B=0,A=0;
      for(const ray of rays)for(let k=0;k<samples;k++){
        const y=top+row+(k+.5)/samples;
        const {px,cos,sin,edge,bottom,side,back,glass}=ray;
        if(side< -west||side>east)continue;
        if(y<back){
          // A translucent occlusion on the installed tile follows the joint.
          // It never replaces a wall texture with the reference wall.
          const h=back-y;
          if(h>12)continue;
          const shade=(.45*bell(h/1.26)+.16*bell(h/5.5))*clamp((12-h)/3);
          R+=shade*52;G+=shade*34;B+=shade*23;A+=shade;
          continue;
        }
        if(y>bottom){
          const drop=y-bottom;
          if(drop>=9)continue;
          const shade=(.61*bell(drop/1.42)+.31*bell(drop/4.7)+.09*bell(drop/6))
            *clamp((side+west)/.009)*clamp((9-drop)/4);
          R+=shade*39;G+=shade*23;B+=shade*15;A+=shade;
          continue;
        }
        const face=y>edge;
        const distance=(eye-rise)*rows[row*samples+k];
        const u=(west+(face?side:distance*sin))/(west+east);
        const v=face?1:clamp((rear-distance*cos)/depth);
        const t=face?clamp((y-edge)/(bottom-edge)):0;
        const [r,g,b]=read(u,v,t);
        // Keep the installed reflections. Dim the side occluded by the
        // toilet and the underside where the plinth meets the floor.
        let light=(1-.23*bell((u-.84)/.14)*bell((v-.88)/.34))
          *(1-.11*bell((y-back)/1.4))*(1-.18*bell((bottom-y)/.78));
        const near=glass-y;
        if(behind){
          // Narrow reflected foot of the clear pane, inside the well.
          const side=px-paneEdge;
          const pane=smooth((side+3)/6);
          light*=1-.12*pane*bell((near-2.5)/3.6)-.12*bell(side/2)*bell((near-6)/9);
          // The edge is reflected faintly in the smooth front lip.
          if(model.name!=='neo'&&near<0)light*=1-.23*bell(side/1.2)*bell(near/10);
        }else{
          const diagonal=(px-2276)*.731+y-1999;
          const frame=y-1995+(px-2604)*.16;
          light*=1-.36*bell((diagonal-1)/5.2)*clamp((2432-px)/12)*clamp((y-1880)/12);
          light*=1-.34*bell((frame-1)/4.3)*clamp((px-2592)/10);
          // The folding door and fixed jamb soften the window reflection.
          light*=1-.14*bell((diagonal+17)/11)*clamp((2428-px)/10);
          light*=1-.105*bell((px-2592)/6)*clamp((1990-y)/30);
        }

        R+=r*light;G+=g*light;B+=b*light;
        A++;
      }
      if(!A)continue;
      out[4*i]=byte(R/A);out[4*i+1]=byte(G/A);out[4*i+2]=byte(B/A);
      out[4*i+3]=Math.round(coverage*A/(samples*samples));
    }
  }
  return out;
}

export async function renderTrays(ids){
  const bowl=await matte([walkIn.bowl],[],rect);
  const rails=await matte([walkIn.screen],[],rect);
  for(const id of ids){
    const model=profiles[id],read=await texture(model);
    for(const behind of [false,true]){
      const data=surface(model,read,behind,bowl,rails);
      const {size}=await sharp(data,{raw:{width,height,channels:4}}).webp({lossless:true})
        .toFile('public'+bathroomPatch(part,id,behind));
      console.log(id,behind?'vidro':'grelha',size);
    }
  }
}
