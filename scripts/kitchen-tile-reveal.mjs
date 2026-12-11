import sharp from 'sharp';

// Coordinates in the native 1050 × 370 backsplash crop. Trace the underside
// of the cabinet and the silhouette at the counter, including the objects
// that stand in front of the back edge of the selected worktop.
const light = [[57,77],[86,76.8],[154,75.2],[260,72.1],[400,69.2],[570,65.8],
  [730,64],[890,63.4],[961,63.2],[994,57.8]];
const sill = [[57,269],[68,267],[100,263.5],[118,260.7],[127,259.2],[151,256],
  [175,258],[242,262.5],[303,266.4],[432,274],[550,281],[650,286.7],
  [748,289],[824,291.5],[963,293.8],[994,336]];
const profiles = {
  'urban-bege-30': {left:151, right:963, surface:'cozinha-bege-superficie.png'},
  'urban-branco-30': {left:161, right:963, objects:'cozinha-branco-objetos.png'},
  'certeca-compacto-parede': {left:158, right:962, objects:'cozinha-compacto-objetos.png'}
};
function heightAt(points,x) {
  const i=points.findIndex(([end])=>end>=x);
  if(i<=0) return points[i===0 ? 0 : points.length-1][1];
  const [a,y]=points[i-1],[b,z]=points[i];
  return y+(z-y)*(x-a)/(b-a);
}
const clamp = (v,lo=0,hi=1) => Math.min(hi,Math.max(lo,v));
const gaussian = v => Math.exp(-v*v);
const donorGuide=[[57,73],[154,72],[498,63],[963,57],[994,54]];
const lightColor = [255,238,201];

async function foreground(profile, crop) {
  const name = profile.objects || profile.surface;
  const matte = await sharp('scripts/variants/'+name).extractChannel(0).raw().toBuffer();
  if (profile.objects) return matte;
  // The sand variant already has a detailed surface matte, including the
  // gaps between leaves. Invert it only inside each object's own bounds.
  const items = [[88,145,218,269],[254,177,291,272],[334,143,432,275],
    [846,204,883,304],[889,185,935,306]];
  const objects=Buffer.alloc(matte.length);
  for(const [x0,y0,x1,y1] of items) {
    for(let x=x0;x<=x1;x++) {
      const wallEdge=heightAt(sill,x);
      for(let y=y0;y<=y1;y++) {
        const p=y*crop.width+x;
        if(y<wallEdge-1) objects[p]=255-matte[p];
      }
    }
  }
  // Below the back edge of the countertop only the silhouettes extend the layer.
  const feet=[
    [[119,259],[122,262],[127,265],[135,266.7],[149,267.4],[159,266.3],[165,265],[168,262],[171,257]],
    [[255,263.5],[257.4,268.7],[260,270.1],[277,271.2],[288,270.6],[291.2,267.8],[292,265.4]],
    [[847,290.5],[849,300.6],[852,303],[873,304],[880.6,301.6],[882.1,291]],
    [[889.4,291.4],[892,303],[898,306],[918,306],[930,302.6],[933.6,292.8]]];
  for(const outline of feet){
    for(let x=Math.ceil(outline[0][0]);x<=outline.at(-1)[0];x++){
      const end=heightAt(outline,x);
      for(let y=Math.floor(heightAt(sill,x)-1);y<=Math.ceil(end);y++)
        objects[y*crop.width+x]=Math.round(255*clamp(end-y+.5));
    }
  }
  return objects;
}

export async function finishReveal(photo, crop, size, maskPath, id) {
  const profile=profiles[id], objects=await foreground(profile,crop);
  const mask=Buffer.alloc(crop.width*crop.height);
  const source=Buffer.from(photo);
  const cast=await sharp(objects,{raw:{width:crop.width,height:crop.height,channels:1}})
    .blur(3).extractChannel(0).raw().toBuffer();
  const shelf=[113,93,76];
  const underside=[177,151,121];
  for(let x=57;x<=994;x++){
    const front=heightAt(light,x)-9.8;
    const leftRun=clamp((x-57)/(profile.left-57));
    const rightRun=clamp((994-x)/(994-profile.right));
    const inset=Math.min(leftRun,rightRun);
    // Three planes meet at each rear corner. In panorama pixels a horizontal
    // surface below eye level and one overhead converge in opposite directions.
    const span=9+(13.5+5*(x-57)/937)*inset;
    const rear=front+span;
    const bottom=heightAt(sill,x);
    const inner=Math.min(x-profile.left,profile.right-x);
    const side=clamp(.5-inner/1.5);
    const joint=Math.exp(-Math.abs(inner)/8);
    const ledEnds=clamp((x-profile.left+4)/9)*clamp((profile.right-x+4)/9);
    const faceExposure=1-side*(.17+.12*inset)-.085*joint;
    const donorTop=heightAt(donorGuide,x);
    for(let y=Math.floor(front-2);y<=Math.ceil(bottom+20);y++){
      const p=y*crop.width+x;
      const item=objects[p]/255;
      const a=clamp((y-front+1.6)/1.7)*clamp(x-57.5+.003*(y-front))*clamp(994-x);
      mask[p]=Math.round(255*a*Math.max(clamp(bottom-y+.55),item));
      if(!mask[p]) continue;
      const d=y-front, h=y-rear;
      const wallWeight=clamp(h+.5);
      if(wallWeight<1){
        const t=clamp(d/span);
        // A shaded front lip, softly lit soffit and a separate recessed LED
        // are all fixed to the room, independent of cabinet colour.
        const bounce=.25+.45*t-.14*side-.12*joint+.08*Math.sin((x-57)*.0034);
        const lip=1-.27*Math.exp(-Math.max(0,d)/1.15);
        const led=(.85*gaussian((t-.72)*span/1.25)+.19*gaussian((t-.72)*span/4.5))*ledEnds;
        for(let k=0;k<3;k++){
          const colour=(shelf[k]+(underside[k]-shelf[k])*bounce)*lip;
          photo[3*p+k]=Math.round(colour+(lightColor[k]-colour)*clamp(led));
        }
      }
      if(wallWeight>0){
        const clearY=143;
        const srcY=y<clearY ? donorTop+(y-rear)*(clearY-donorTop)/(clearY-rear) : y;
        const row=Math.floor(srcY), frac=srcY-row;
        const edgeShade=.085*Math.exp(-h/2.5)+.07*Math.exp(-Math.abs(bottom-y)/2.3);
        // Shadows cast by the photographed accessories land on the wall only.
        const shadow=cast[(y-4)*crop.width+x-9]/255;
        const shade=faceExposure*(1-edgeShade)*(1-.14*shadow);
        const bounce=(.12+.05*ledEnds)*Math.exp(-h/12);
        for(let k=0;k<3;k++){
          const j=3*p+k, i=3*(row*crop.width+x)+k;
          const material=source[i]+(source[i+3*crop.width]-source[i])*frac;
          const lit=material*shade+(lightColor[k]-material*shade)*bounce;
          const surface=lit*(1-item)+source[j]*item;
          photo[j]=Math.round(clamp(photo[j]*(1-wallWeight)+surface*wallWeight,0,255));
        }
      }
    }
  }
  await sharp(mask,{raw:{width:crop.width,height:crop.height,channels:1}})
    .extend({left:crop.left,top:crop.top,right:size.width-crop.left-crop.width,
      bottom:size.height-crop.top-crop.height,background:'#000'})
    .greyscale().png().toFile(maskPath);
}
