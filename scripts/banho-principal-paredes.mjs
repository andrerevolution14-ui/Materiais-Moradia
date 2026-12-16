// wc_f2 · all coordinates refer to the unwrapped 5760 × 2880 panorama.
// Each corner is surveyed once. Sharing its depth between both faces lets a
// course turn the corner without changing height or physical size.
import {W,H} from './banho-suite-outline.mjs';

const f=H/Math.PI,eye=1.5;
import {bathroomWallSize as tile} from '../lib/materials.js';
export {tile};
const corners=[[1246,2384],[1775,2566],[2049,2081],[3081,1836],[3731,1889],[5167,2641]];
const elevation=(depth,z)=>H/2-f*Math.atan((z-eye)/depth);
const distance=y=>eye/Math.tan((y-H/2)/f);
function span(x0,d0,x1,d1,face,reverse=false){
  const angle=(x1-x0)/f,sin=Math.sin(angle);
  const length=Math.hypot(d1*Math.sin(angle),d0-d1*Math.cos(angle));
  // Symmetric cuts. Use a single piece on the short wall by the door.
  const pieces=Math.ceil(length/tile);
  return x=>{
    const a=(x-x0)/f;
    const d=sin/(Math.sin(angle-a)/d0+Math.sin(a)/d1);
    const along=length*d*Math.sin(a)/(sin*d1);
    const dd=d*d*(Math.cos(angle-a)/d0-Math.cos(a)/d1)/(f*sin);
    const du=length*d*d/(f*d0*d1*sin);
    return {face,d,dd,du,length,along,u:(reverse?length-along:along)+(pieces*tile-length)/2};
  };
}
const planes=corners.slice(1).map(([x1,y1],i)=>{
  const [x0,y0]=corners[i];
  return {x1,at:span(x0,distance(y0),x1,distance(y1),i)};
});

// Reflect the same two surfaces across the plane behind the basin. Use the
// actual courses and grain of each face, reversing only the horizontal axis.
const mirrorCorner=2726;
const rayAngle=x=>(x-2160)/f;
const depth=3.92/Math.cos(rayAngle(mirrorCorner));
const reflected=[
  span(2151,3.92/Math.cos(rayAngle(2151)),mirrorCorner,depth,4,true),
  span(mirrorCorner,depth,2936,depth*Math.sin(rayAngle(mirrorCorner))/Math.sin(rayAngle(2936)),3,true)
];
export function wallRay(x,mirror=false){
  if(mirror){
    const index=Number(x>=mirrorCorner);
    const ray=reflected[index](x);
    const original=planes[ray.face].at(planes[ray.face].x1);
    // The complete opposite wall and only the far end of the shower are visible.
    const along=index ? ray.along : ray.along*original.length/ray.length;
    return {...ray,u:original.u-along};
  }
  return (planes.find(p=>x<=p.x1) ?? planes.at(-1)).at(x);
}

// The shallow lintel continues the narrow return across the 360° seam.
export function lintelRay(x){
  const a=((x>W/2?x-W:x)-720)/f;
  const d=.218/Math.cos(a);
  const end=wallRay(1775.001);
  const along=d*Math.sin(a);
  return {face:1,d,along,length:end.length,dd:d*Math.tan(a)/f,du:d/Math.cos(a)/f,
    u:end.u+along-.488,top:elevation(d,2.563),bottom:elevation(d,2.15)};
}
function edge(x0,x1,at){
  const n=Math.ceil(Math.abs(x1-x0)/5);
  return Array.from({length:n+1},(_,i)=>{
    const x=x0+(x1-x0)*i/n;
    return x.toFixed(2)+' '+at(x).toFixed(2);
  }).join(' L');
}
// The camera stitch lifts the skirting by about a dozen pixels between the
// vanity and the WC. Follow the measured seam only at the cut, keeping
// the courses on the same flat plane.
function wallBase(x){
  const trim=13*Math.exp(-(((x-2740)/121)**2));
  return elevation(wallRay(x).d,0)+.65+trim;
}
const floor=edge(5167,1246,wallBase);
// Extend under the wall by the measured width of the marble fillet. The
// overlap keeps the seam closed even when both layers are downsampled.
const fillet=[[1246,1],[1775,1],[1970,5],[2049,2],[3081,2.3],
  [3110,4.6],[3300,5.3],[3400,3.5],[3731,3],[3810,6],[4000,4.7],[4650,4.7],[5168,2]];
const underWall=edge(5167,1246,x=>{
  const i=fillet.findIndex(([end])=>end>x);
  const [a,lo]=fillet[i-1],[b,hi]=fillet[i];
  return wallBase(x)-lo-(hi-lo)*(x-a)/(b-a);
});
export const floorPath='M5167 2772 L'+underWall+
  ' L1221 2386 Q1165 2339 1129 2306 Q782 2377 426 2326 L420 2341 L391 2380 V2410'+
  ' C360 2505 323 2565 264 2613 C201 2667 118 2710 0 2738 V2880 H5760 V2738'+
  ' Q5510 2784 5253 2794Z';
const doorTop=edge(0,1775,x=>lintelRay(x).top);
const doorBottom=edge(82,1775,x=>lintelRay(x).bottom);
const wrap=edge(5666,W,x=>lintelRay(x).top);
const reveal='M'+doorTop+' L'+edge(1775,82,x=>lintelRay(x).bottom)+' Q38 346 0 329Z';
const overLeaf='M'+wrap+' L5760 334 Q5711 311 5666 292Z';
const ledge='M'+doorBottom+' Q1485 700 1246 871 Q792 746 382 821 Q271 539 82 375Z';
const ceiling='M0 0 H5760 V257 L'+edge(W,5666,x=>lintelRay(x).top)+
  ' Q5470 221 5256 202 L5166 260 V324 C4730 325 4390 382 4145 530 C3964 652 3837 797 3736 1104 Q3390 1086 3074 1157 L2936 1105 Q2465 931 2049 954 Q1960 586 1775 429 L'+edge(1775,0,x=>lintelRay(x).top)+'Z';
const top='M1245 871 Q1491 702 1775 633 V428 Q1960 586 2049 954 Q2465 931 2937 1105 L3074 1157 Q3390 1086 3736 1103 C3837 797 3964 652 4145 530 C4390 382 4730 325 5167 323';
const glassTop='M2051 955 Q2460 935 2934 1106 V1190 L2726 1245 Q2415 1197 2109 1201 L2051 1075Z';
export const ceilingPaths=[ceiling,ledge,glassTop];
export const wallPaths=[top+' L'+floor+'Z',reveal,overLeaf];
export const mirror='M2048 951 Q2455 923 2938 1102 V1543 Q2540 1587 2048 1586Z';
export const reflection='M2051 1074 L2109 1201 Q2422 1197 2726 1245 L2934 1190 V1541 Q2540 1585 2051 1585Z';
