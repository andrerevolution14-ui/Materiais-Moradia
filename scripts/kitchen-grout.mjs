// Widen the existing grout in each original kitchen photograph, retaining its
// perspective, colours and interruptions behind the objects on the counter.
import sharp from 'sharp';
import {readFileSync, writeFileSync} from 'node:fs';

const crop = {left:2500, top:1320, width:1050, height:370};
const panoramaWidth = 5760;
const extraRadius = .85; // pixels on each side at native panorama resolution
const profiles = {
  'urban-bege-30': {
    sign: 1,
    rows: [
      [[59,100],[150,100],[300,98],[500,96],[730,95],[961,96],[991,92]],
      [[59,134],[150,130],[300,131],[500,133],[700,135],[961,135],[991,142]],
      [[59,168],[150,162],[240,164],[310,165],[510,171],[704,174],[962,175],[991,190]],
      [[59,202],[150,194],[240,197],[310,200],[510,208],[705,214],[962,215],[991,238]],
      [[59,235],[150,226],[242,230],[315,234],[450,241],[515,245],[705,252],[962,255],[991,286]]
    ],
    columns: [[303,77,304,264],[498,72,499,275],[727,70,727,286]],
    // Each gap is a visible object, or an interruption already in the photo.
    gaps: [[],[],[[93,200],[371,399],[753,824]],[[89,214],[261,285],[337,434],[752,810],[845,884],[897,926]],
      [[98,173],[252,293],[334,433],[752,837],[845,936]]]
  },
  'urban-branco-30': {
    sign: -1,
    rows: [[[59,169],[161,162],[311,164],[506,169],[630,172],[731,174],[962,176],[991,196]]],
    columns: [[312,78,311,267],[507,76,507,275],[731,71,731,286]],
    gaps: [[[99,201],[371,404],[752,825]]]
  },
  'certeca-compacto-parede': {
    sign: -1,
    rows: [
      [[59,136],[158,131],[280,132],[428,134],[594,136],[730,137],[962,138],[998,149]],
      [[59,202],[158,193],[279,198],[428,204],[595,210],[735,214],[962,216],[998,246]]
    ],
    columns: [[280,80,280,258],[427,78,427,174],[595,76,595,279],[779,73,779,156]],
    gaps: [[],[[94,222],[251,279],[336,433],[752,809],[853,880],[900,928]]]
  }
};

function widen(photo, profile) {
  const {width} = crop;
  const out = Buffer.from(photo);
  const index = (x,y) => (y * width + x) * 3;
  const luma = (x,y) => {
    const i = index(x,y);
    return .2126*photo[i] + .7152*photo[i+1] + .0722*photo[i+2];
  };
  function stroke(horizontal, along, guide) {
    const pixel = (t,n) => horizontal ? index(t,n) : index(n,t);
    const brightness = (t,n) => horizontal ? luma(t,n) : luma(n,t);
    // Find the narrow light/dark ridge close to the traced seam. A median
    // along the tangent rejects isolated speckles in the ceramic texture.
    const expected = Math.round(guide);
    let centre = expected, strongest = 0;
    for(let n=expected-2;n<=expected+2;n++) {
      const responses = [-2,0,2].map(dt => {
        const t = along + dt;
        return profile.sign * (brightness(t,n) - (brightness(t,n-3)+brightness(t,n+3))/2);
      }).sort((a,b)=>a-b);
      if(responses[1] > strongest) { centre=n; strongest=responses[1]; }
    }
    if(strongest < 6) return;
    const weight = Math.min(1,(strongest-6)/12);
    for(let offset=-4;offset<=4;offset++) {
      if(!offset) continue;
      const inward = centre + Math.sign(offset)*Math.max(0,Math.abs(offset)-extraRadius);
      const n = Math.floor(inward), f = inward - n;
      const a = pixel(along,n), b = pixel(along,n+1), dst = pixel(along,centre+offset);
      const edgeFade = Math.min(1,(4.5-Math.abs(offset))/2);
      for(let k=0;k<3;k++) {
        const sample = photo[a+k]*(1-f)+photo[b+k]*f;
        const change = profile.sign * (sample - photo[dst+k]);
        if(change<=0) continue;
        const value = photo[dst+k] + profile.sign*change*weight*edgeFade;
        out[dst+k] = Math.round(profile.sign>0 ? Math.max(value,out[dst+k]) : Math.min(value,out[dst+k]));
      }
    }
  }
  profile.rows.forEach((points,row) => {
    for(let i=1;i<points.length;i++){
      const [x0,y0]=points[i-1], [x1,y1]=points[i];
      for(let x=x0;x<x1;x++) {
        if(profile.gaps[row].some(([lo,hi])=> x>=lo && x<=hi)) continue;
        stroke(true,x,y0+(y1-y0)*(x-x0)/(x1-x0));
      }
    }
  });
  for(const [x0,y0,x1,y1] of profile.columns) {
    for(let y=y0;y<=y1;y++) stroke(false,y,x0+(x1-x0)*(y-y0)/(y1-y0));
  }
  return out;
}

const manifest = 'data/ia-variants.json';
const variants = JSON.parse(readFileSync(manifest,'utf8'));
const wall = variants.cozinha['wall-tile'];
for(const [id,profile] of Object.entries(profiles)) {
  const name = 'wall-tile--' + id;
  const url = '/pano/ia/cozinha/'+name+'-juntas.webp';
  const hd = 'public/pano/hd/ia/cozinha/'+name+'.webp';
  const original = await sharp(hd).extract(crop).removeAlpha().raw().toBuffer();
  const updated = widen(original,profile);
  // Outside the original mask the browser displays the room photograph. A
  // flat lossless surround keeps the overlay small without altering the wall.
  const raw = {width:crop.width, height:crop.height, channels:3};
  async function savePatch(data, rect, size, path) {
    await sharp(data,{raw:{width:rect.width,height:rect.height,channels:3}})
      .extend({left:rect.left,top:rect.top,right:size.width-rect.left-rect.width,
        bottom:size.height-rect.top-rect.height,background:'#000'})
      .webp({lossless:true,effort:5}).toFile(path);
  }
  const hdSize = await sharp(hd).metadata();
  await savePatch(updated,crop,hdSize,'public'+url.replace('/pano/','/pano/hd/'));

  // Apply the signed colour difference to the original mobile image. Resize
  // in panorama coordinates so both tiers align even at fractional pixels.
  const sd = 'public/pano/ia/cozinha/'+name+'.webp';
  const size = await sharp(sd).metadata();
  const scale = size.width / panoramaWidth;
  const left = Math.floor(crop.left*scale), top = Math.floor(crop.top*scale);
  const rect = {left,top,width:Math.ceil((crop.left+crop.width)*scale)-left,
    height:Math.ceil((crop.top+crop.height)*scale)-top};
  const delta = Buffer.alloc(updated.length);
  for(let i=0;i<delta.length;i++) delta[i]=Math.max(0,Math.min(255,128+updated[i]-original[i]));
  const fullDelta = await sharp(delta,{raw}).extend({left:crop.left,top:crop.top,
    right:hdSize.width-crop.left-crop.width,bottom:hdSize.height-crop.top-crop.height,
    background:'#808080'}).raw().toBuffer();
  const smallDelta = await sharp(fullDelta,{raw:{width:hdSize.width,height:hdSize.height,channels:3}})
    .resize(size.width,size.height,{kernel:'linear'}).extract(rect).raw().toBuffer();
  const mobile = await sharp(sd).extract(rect).removeAlpha().raw().toBuffer();
  for(let i=0;i<mobile.length;i++) mobile[i]=Math.max(0,Math.min(255,mobile[i]+smallDelta[i]-128));
  await savePatch(mobile,rect,size,'public'+url);
  wall.images[id]=url;
}
writeFileSync(manifest, JSON.stringify(variants,null,1)+'\n');
