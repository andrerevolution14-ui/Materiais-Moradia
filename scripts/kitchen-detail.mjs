/* Integrate the restored furniture photograph without changing selectable
   surfaces or the silhouettes used by the floor mask. Originals stay intact.
   node scripts/kitchen-detail.mjs */
import sharp from 'sharp';
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';

const W = 5760, H = W / 2, dir = 'work/cozinha-natural';
mkdirSync(dir, {recursive:true});
const camera = {yaw:-.5, pitch:-.53, ty:Math.tan(105 * Math.PI / 360) * 1600 / 1800,
  ow:1800, oh:1600, a:.7407, bx:0, by:1, width:W, feather:.08};
execFileSync(process.execPath, ['scripts/photo-into-pano.mjs', 'public/pano/hd/cozinha.webp',
  'public/pano/details/cozinha-furniture-v1.webp', `${dir}/detail-projected.webp`, JSON.stringify(camera)], {stdio:'inherit'});
const raw = f => sharp(f).removeAlpha().resize(W,H).raw().toBuffer();
const gray = f => sharp(f).greyscale().resize(W,H).extractChannel(0).raw().toBuffer();
const [base, detail, floor, cabinet] = await Promise.all([
  raw('public/pano/hd/cozinha.webp'), raw(`${dir}/detail-projected.webp`),
  gray('public/pano/masks/cozinha/ia--sala--floor-dry.png'),
  gray('public/pano/masks/cozinha/ia--cabinet-front.png'),
]);
const mask = Buffer.alloc(W * H), cy=Math.cos(camera.yaw), sy=Math.sin(camera.yaw), cp=Math.cos(camera.pitch), sp=Math.sin(camera.pitch);
const tx=camera.ty * camera.ow/camera.oh;
const smooth = v => { const t=Math.max(0,Math.min(1,v)); return t*t*(3-2*t); };
// Restored legs have physical thickness; update their shared silhouette in the
// base image and floor mask together instead of clipping them into needles.
// Coordinates belong to the approved 1330×1182 furniture photograph.
const legs = [
  [[508,747],[557,728],[574,971],[553,985],[541,975]],
  [[456,783],[473,775],[475,819],[468,823],[464,820]],
  [[580,830],[598,861],[603,1004],[595,1010],[589,998]],
  [[671,930],[693,931],[684,1129],[678,1140],[670,1136],[668,1128]],
  [[773,906],[793,883],[770,1064],[765,1069],[758,1065]],
  [[872,801],[892,804],[843,977],[837,982],[830,977]],
  [[947,793],[962,784],[927,901],[921,907],[916,902]],
];
const svg=`<svg width="1330" height="1182" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="black"/>${legs.map(p=>`<polygon points="${p.map(q=>q.join(',')).join(' ')}" fill="white"/>`).join('')}</svg>`;
const legMask=await sharp(Buffer.from(svg)).blur(.55).greyscale().extractChannel(0).raw().toBuffer();
// Old tapered tips can extend beyond the restored feet. Those pixels are now
// floor, otherwise a thin duplicate remains below an otherwise correct leg.
const tipCleanup = [[658,1128,699,1240],[751,1063,790,1145],[580,1004,620,1080],
  [532,977,581,1040],[821,977,854,1050],[907,903,939,970],[456,820,482,850]];
const newFloor=Buffer.from(floor), legDetail=Buffer.alloc(W*H);
for (let y=0;y<H;y++) for(let x=0;x<W;x++) {
  const p=y*W+x, yaw=((x+.5)/W-.5)*Math.PI*2, pitch=(.5-(y+.5)/H)*Math.PI;
  const dx=Math.sin(yaw)*Math.cos(pitch), dy=Math.sin(pitch), dz=Math.cos(yaw)*Math.cos(pitch);
  const rx=cy*dx-sy*dz, hh=sy*dx+cy*dz, ry=cp*dy-sp*hh, rz=sp*dy+cp*hh;
  if(rz<=0) continue;
  const u=(rx/rz/tx+1)/2*1800, v=(1-ry/rz/camera.ty)/2*1600;
  const qx=Math.round(u*camera.a+camera.bx), qy=Math.round(v*camera.a+camera.by);
  const leg=qx>=0&&qx<1330&&qy>=0&&qy<1182 ? legMask[qy*1330+qx]/255 : 0;
  legDetail[p]=Math.round(255*leg);
  const clean=tipCleanup.some(([x0,y0,x1,y1])=>qx>=x0&&qx<=x1&&qy>=y0&&qy<=y1);
  newFloor[p]=Math.round((clean?255:floor[p])*(1-leg));
  // Furniture and centrepiece only; architectural material choices remain independent.
  const region=smooth((u-390)/60)*smooth((1515-u)/60)*smooth((v-390)/60)*smooth((1595-v)/55);
  mask[p]=Math.round(255*region*(1-floor[p]/255)*(1-cabinet[p]/255));
}
// Recede from the original outlines. The restored detail must not introduce
// doubled silhouettes when the source photograph differs by a few pixels.
const inset=await sharp(mask,{raw:{width:W,height:H,channels:1}}).blur(1.1).linear(1.1,-25.5).extractChannel(0).raw().toBuffer();
const out=Buffer.from(base);
for(let p=0;p<W*H;p++) {
  const a=Math.max(legDetail[p], Math.min(mask[p],inset[p]))/255;
  for(let k=0;k<3;k++) out[p*3+k]=Math.round(base[p*3+k]*(1-a)+detail[p*3+k]*a);
}
await sharp(out,{raw:{width:W,height:H,channels:3}}).webp({quality:94,effort:5}).toFile('public/pano/hd/cozinha-natural-v3.webp');
await sharp(out,{raw:{width:W,height:H,channels:3}}).resize(1774,887).webp({quality:90,effort:5}).toFile('public/pano/cozinha-natural-v3.webp');
await sharp(newFloor,{raw:{width:W,height:H,channels:1}}).png().toFile('public/pano/masks/cozinha/ia--sala--floor-dry-detail-v3.png');
console.log('Kitchen furniture detail integrated.');
