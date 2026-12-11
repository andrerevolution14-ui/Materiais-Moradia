/* The photograph and floor mask use the same camera and pixel coordinates.
   Replacing a finish must never expose an old furniture silhouette.
   node scripts/kitchen-detail.mjs */
import sharp from 'sharp';
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';

const W=5760,H=W/2,dir='work/cozinha-natural';
mkdirSync(dir,{recursive:true});
const camera={yaw:-.5,pitch:-.53,ty:Math.tan(105*Math.PI/360)*1600/1800,
  ow:1800,oh:1600,a:.7407,bx:0,by:1,width:W,feather:.015,quality:96};
execFileSync(process.execPath,['scripts/photo-into-pano.mjs','public/pano/hd/cozinha.webp',
  'public/pano/details/cozinha-furniture-v1.webp',`${dir}/detail-projected.webp`,JSON.stringify(camera)],{stdio:'inherit'});
const raw=f=>sharp(f).removeAlpha().resize(W,H).raw().toBuffer();
const gray=f=>sharp(f).greyscale().resize(W,H).extractChannel(0).raw().toBuffer();
const [base,detail,floor,cabinet,photoMask]=await Promise.all([
  raw('public/pano/hd/cozinha.webp'),raw(`${dir}/detail-projected.webp`),
  gray('public/pano/masks/cozinha/ia--sala--floor-dry.png'),
  gray('public/pano/masks/cozinha/ia--cabinet-front.png'),
  sharp('public/pano/details/cozinha-floor-mask-v4.png').greyscale().extractChannel(0).raw().toBuffer(),
]);
const QW=1330,QH=1182,cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw),cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch),tx=camera.ty*camera.ow/camera.oh;
const smooth=v=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
const sample=(x,y)=>{
  const x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;
  const at=(i,j)=>photoMask[Math.max(0,Math.min(QH-1,j))*QW+Math.max(0,Math.min(QW-1,i))];
  return (at(x0,y0)*(1-fx)+at(x0+1,y0)*fx)*(1-fy)+(at(x0,y0+1)*(1-fx)+at(x0+1,y0+1)*fx)*fy;
};
const out=Buffer.from(base),newFloor=Buffer.from(floor);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const p=y*W+x,yaw=((x+.5)/W-.5)*Math.PI*2,pitch=(.5-(y+.5)/H)*Math.PI;
  const dx=Math.sin(yaw)*Math.cos(pitch),dy=Math.sin(pitch),dz=Math.cos(yaw)*Math.cos(pitch);
  const rx=cy*dx-sy*dz,hh=sy*dx+cy*dz,ry=cp*dy-sp*hh,rz=sp*dy+cp*hh;
  if(rz<=0)continue;
  const u=(rx/rz/tx+1)/2*1800,v=(1-ry/rz/camera.ty)/2*1600;
  const qx=u*camera.a+camera.bx,qy=v*camera.a+camera.by;
  // The blend boundary is on empty floor / background, never through a chair.
  const region=smooth((u-300)/60)*smooth((1580-u)/60)*smooth((v-385)/60)*smooth((1595-v)/55);
  if(qx>=0&&qx<QW-1&&qy>=0&&qy<QH-1){
    const a=region*(1-cabinet[p]/255);
    for(let k=0;k<3;k++)out[p*3+k]=Math.round(base[p*3+k]*(1-a)+detail[p*3+k]*a);
    newFloor[p]=Math.round(floor[p]*(1-region)+sample(qx,qy)*region);
  }
  // The old panorama contains a tapered tip beyond the photograph's border.
  if(qx>=658&&qx<=699&&qy>=1143&&qy<=1240)newFloor[p]=255;
}
await sharp(out,{raw:{width:W,height:H,channels:3}}).webp({quality:94,effort:5}).toFile('public/pano/hd/cozinha-natural-v4.webp');
await sharp(out,{raw:{width:W,height:H,channels:3}}).resize(1774,887).webp({quality:90,effort:5}).toFile('public/pano/cozinha-natural-v4.webp');
await sharp(newFloor,{raw:{width:W,height:H,channels:1}}).png().toFile('public/pano/masks/cozinha/ia--sala--floor-dry-detail-v4.png');
console.log('Kitchen photograph and complete furniture contours aligned.');
