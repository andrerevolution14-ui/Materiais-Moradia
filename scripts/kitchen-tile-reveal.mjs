import sharp from 'sharp';

// Coordinates in the native 1050 × 370 backsplash crop. Trace the underside
// of the cabinet and the silhouette at the counter, including the objects
// that stand in front of the back edge of the selected worktop.
const light = [[57,77],[86,76.8],[154,75.2],[260,72.1],[400,69.2],[570,65.8],
  [730,64],[890,63.4],[961,63.2],[994,57.8]];
const sill = [[57,269],[68,267],[100,263.5],[118,260.7],[127,259.2],[151,256],
  [175,258],[242,262.5],[303,266.4],[432,274],[550,281],[650,286.7],
  [748,289],[824,291.5],[963,293.8],[994,336]];
const props = [
  [[119,259],[122,262],[127,265],[135,266.7],[149,267.4],[159,266.3],[165,265],[168,262],[171,257]],
  [[255,263.5],[257.4,268.7],[260,270.1],[277,271.2],[288,270.6],[291.2,267.8],[292,265.4]],
  [[847,290.5],[849,300.6],[852,303],[873,304],[880.6,301.6],[882.1,291]],
  [[889.4,291.4],[892,303],[898,306],[918,306],[930,302.6],[933.6,292.8]]
];
function heightAt(points,x) {
  const i=points.findIndex(([end])=>end>=x);
  if(i<=0) return points[i===0 ? 0 : points.length-1][1];
  const [a,y]=points[i-1],[b,z]=points[i];
  return y+(z-y)*(x-a)/(b-a);
}
const clamp = (v,lo=0,hi=1) => Math.min(hi,Math.max(lo,v));
const gaussian = v => Math.exp(-v*v);
const lightColor = [255,233,186];
const joints = [303,498,727];

export async function finishReveal(photo, crop, size, maskPath) {
  const mask=Buffer.alloc(crop.width*crop.height);
  const ceramic=await sharp('scripts/variants/cozinha-bege-superficie.png').extractChannel(0).raw().toBuffer();
  for(let x=57;x<=994;x++) {
    const top=heightAt(light,x), back=heightAt(sill,x);
    const prop=props.find(points=>x>=points[0][0] && x<=points.at(-1)[0]);
    const bottom=prop ? Math.max(back,heightAt(prop,x)) : back;
    const sideShade=.12*clamp((152-x)/3);
    const reveal=14*gaussian((x-59.7)/1.35)-4*gaussian((x-61.1)/.9);
    const corner=11*Math.exp(-Math.abs(x-151.4)/6)+13*gaussian((x-151.4)/.85);
    const seamDistance=Math.min(...joints.map(j=>Math.abs(x-j)));
    const arris=6*gaussian(seamDistance/.85);
    const strip=clamp((x-60)/10)*clamp((976-x)/14);
    for(let y=Math.floor(top-3);y<=Math.ceil(bottom+1);y++) {
      const p=y*crop.width+x, d=y-top;
      // Partial coverage at native resolution keeps the contour antialiased
      // when the same mask is scaled to the phone's panorama.
      const alpha=clamp((d+2.7)/2.2)*clamp((bottom-y+.6)/1.2)*
        clamp(x-57.5+.003*(y-top))*clamp(994-x);
      mask[p]=Math.round(255*alpha);
      if(!alpha) continue;

      const tile=ceramic[p]/255;
      const toe=13*Math.exp(-Math.max(0,back-y)/2.2);
      const falloff=Math.exp(-Math.max(0,d)/8);
      const core=gaussian((d-1.6)/2.35);
      for (let k=0;k<3;k++) {
        const i=p*3+k;
        const shade=tile*(sideShade*photo[i]+reveal+corner+toe+arris);
        const lit=photo[i]-shade;
        const glow=strip*tile*(.29*falloff+.60*core);
        photo[i]=clamp(Math.round(lit+(lightColor[k]-lit)*glow),0,255);
      }
    }
  }
  await sharp(mask,{raw:{width:crop.width,height:crop.height,channels:1}})
    .extend({left:crop.left,top:crop.top,right:size.width-crop.left-crop.width,
      bottom:size.height-crop.top-crop.height,background:'#000'})
    .greyscale().png().toFile(maskPath);
  return photo;
}
