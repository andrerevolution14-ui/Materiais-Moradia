// Rebuild the kitchen wall layouts from the original kitchen photographs.
import sharp from 'sharp';
import {readFileSync, writeFileSync} from 'node:fs';
import {finishReveal} from './kitchen-tile-reveal.mjs';

const crop = {left:2500, top:1320, width:1050, height:370};
const panoramaWidth = 5760;
const extraRadius = .85; // pixels on each side at native panorama resolution
const profiles = {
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

// The four vertical bays in the beige source are each about as wide on the
// wall plane as the whole opening is high. A single course gives square
// faces, with the original vertical joints and perspective on both returns.
const beigeRows = [
  [[59,100],[150,100],[300,98],[500,96],[730,95],[961,96],[991,92]],
      [[59,134],[150,130],[300,131],[500,133],[700,135],[961,135],[991,142]],
      [[59,168],[150,162],[240,164],[310,165],[510,171],[704,174],[962,175],[991,190]],
      [[59,202],[150,194],[240,197],[310,200],[510,208],[705,214],[962,215],[991,238]],
      [[59,235],[150,226],[242,230],[315,234],[450,241],[515,245],[705,252],[962,255],[991,286]]
];
const beigeOcclusions = [
  [], [],
  [[372,398],[754,823]],
  [[264,280],[337,429],[754,807],[846,884],[907,919]],
  [[118,172],[256,291],[336,429],[770,830],[847,881],[891,930]]
];

function squareBeige(photo) {
  const {width} = crop;
  const result = Buffer.from(photo);
  const index = (x,y) => (y*width+x)*3;
  // Leaves cross several of the old rows. Detect their yellow-green pixels
  // locally and keep a small antialiasing margin around the silhouette.
  function leaf(x,y) {
    if (x<88 || x>218 || y<149 || y>231) return false;
    for (let dy=-1; dy<=1; dy++) for (let dx=-1; dx<=1; dx++) {
      const i=index(x+dx,y+dy);
      if (2*photo[i+1]-photo[i]-photo[i+2]>1) return true;
    }
    return false;
  }
  for (const [row, points] of beigeRows.entries()) {
    for (let segment=1; segment<points.length; segment++) {
      const [x0,y0]=points[segment-1], [x1,y1]=points[segment];
      for (let x=x0; x<x1; x++) {
        if (beigeOcclusions[row].some(([lo,hi])=>x>=lo && x<=hi)) continue;
        const guide=y0+(y1-y0)*(x-x0)/(x1-x0);
        const outer=4.5;
        for (let y=Math.ceil(guide-outer); y<=guide+outer; y++) {
          if (leaf(x,y)) continue;
          // Adjacent strips of the same tile supply real grain. Copy in the
          // column direction so vertical joints survive every crossing.
          const distance=y-guide;
          const weight=Math.min(1,Math.max(0,outer-Math.abs(distance)));
          const above=y-7, below=y+7;
          // Do not clone the shoulder of the board, the spoon, or a leaf
          // into the wall when it is only a few pixels from the joint.
          const nearProp = (x>85 && x<220 && y>145) || (x>249 && x<291 && y>170) ||
            (x>331 && x<435 && y>140) || (x>844 && x<937 && y>180);
          const matchesBackground = (n) => {
            if (leaf(x,n)) return false;
            if (!nearProp) return true;
            const i=index(x,y), j=index(x,n);
            const ref=photo[i]-photo[i+2], candidate=photo[j]-photo[j+2];
            return Math.abs(ref-candidate)<16 && Math.abs(photo[i+1]-photo[j+1])<38;
          };
          const useAbove=matchesBackground(above), useBelow=matchesBackground(below);
          if (!useAbove && !useBelow) continue;
          const blend=useAbove && useBelow ? .5+distance/14 : Number(useBelow);
          const j=index(x,y), a=index(x,above), b=index(x,below);
          for (let k=0;k<3;k++) {
            const texture=photo[a+k]*(1-blend)+photo[b+k]*blend;
            result[j+k]=Math.round(photo[j+k]*(1-weight)+texture*weight);
          }
        }
      }
    }
  }
  return result;
}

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

// Project the four ceramic faces extracted from the design reference onto
// the panorama. The control points are the ends of the LED and counter at
// each joint. Objects in front of the wall have zero coverage in the matte.
async function applySandFinish(photo) {
  const asset = 'scripts/variants/cozinha-bege-';
  const [atlas, coverage, softCoverage] = await Promise.all([
    sharp(asset+'referencia.webp').removeAlpha().raw().toBuffer({resolveWithObject:true}),
    sharp(asset+'superficie.png').extractChannel(0).raw().toBuffer(),
    sharp(asset+'superficie.png').blur(5).extractChannel(0).raw().toBuffer()
  ]);
  const panelSize = atlas.info.height;
  const cuts = [
    [56,72,269],[151,71,257],[303,66,266],[498,63,278],
    [727,60,289],[963,58,293],[992,52,333]
  ];
  const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));
  const yaw = x => 2*Math.PI*((crop.left+x+.5)/panoramaWidth-.5);
  const elevation = y => Math.tan(Math.PI*(.5-(crop.top+y+.5)/(panoramaWidth/2)));
  const out = Buffer.from(photo);
  for (let section=0; section<cuts.length-1; section++) {
    const [left,topA,bottomA] = cuts[section];
    const [right,topB,bottomB] = cuts[section+1];
    const side = section===0 || section===cuts.length-2;
    const panel = clamp(section-1,0,3);
    const normal = .441 + (section===0 ? -Math.PI/2 : section===5 ? Math.PI/2 : 0);
    const planeX = x => Math.tan(yaw(x)-normal);
    for (let x=left; x<right; x++) {
      const t=(x-left)/(right-left);
      const u=(planeX(x)-planeX(left))/(planeX(right)-planeX(left));
      const s=clamp(side ? .6-.3*u : u,0,1)*(panelSize-1);
      const col=Math.floor(s), fx=s-col;
      const top=topA+(topB-topA)*t, bottom=bottomA+(bottomB-bottomA)*t;
      const start=elevation(top), span=elevation(bottom)-start;
      const edge=x-left <= right-x ? x-left : x-right;
      const joint=-24*Math.exp(-((edge/.9)**2))+7*Math.exp(-(((edge-1.25)/.8)**2));
      for (let y=Math.floor(top); y<=Math.ceil(bottom); y++) {
        const pixel=y*crop.width+x;
        if (!coverage[pixel]) continue;
        const v=clamp((elevation(y)-start)/span,0,1)*(panelSize-1);
        const row=Math.floor(v), fy=v-row;
        const at=(i,j)=>(j*atlas.info.width+panel*panelSize+i)*3;
        const a=at(col,row), b=at(Math.min(col+1,panelSize-1),row);
        const step=row<panelSize-1 ? 3*atlas.info.width : 0;
        const blend=coverage[pixel]/255*(.24+.58*softCoverage[pixel]/255);
        for (let k=0;k<3;k++) {
          const sample = offset => atlas.data[a+k+offset]*(1-fx)+atlas.data[b+k+offset]*fx;
          const face = (sample(0)*(1-fy)+sample(step)*fy)*(side ? .9 : 1);
          const index=pixel*3+k;
          out[index]=clamp(Math.round(photo[index]*(1-blend)+(face+joint)*blend),0,255);
        }
      }
    }
  }
  return out;
}

const manifest = 'data/ia-variants.json';
const variants = JSON.parse(readFileSync(manifest,'utf8'));
const wall = variants.cozinha['wall-tile'];
for(const id of ['urban-bege-30', ...Object.keys(profiles)]) {
  const square = id === 'urban-bege-30';
  const name = 'wall-tile--' + id;
  const url = '/pano/ia/cozinha/'+name+(square ? '-areia-remate.webp' : '-juntas.webp');
  const hd = 'public/pano/hd/ia/cozinha/'+name+'.webp';
  const original = await sharp(hd).extract(crop).removeAlpha().raw().toBuffer();
  const updated = square ? await applySandFinish(squareBeige(original)) : widen(original,profiles[id]);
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
  if (square) {
    const mask = 'ia--wall-tile-areia-remate';
    await finishReveal(updated,crop,hdSize,'public/pano/masks/cozinha/'+mask+'.png');
    wall.masks = {...wall.masks,[id]:mask};
  }
  await savePatch(updated,crop,hdSize,'public'+url.replace('/pano/','/pano/hd/'));

  // Apply the signed colour difference to the original mobile image. Resize
  // in panorama coordinates so both tiers align even at fractional pixels.
  const sd = 'public/pano/ia/cozinha/'+name+'.webp';
  const size = await sharp(sd).metadata();
  const scale = size.width / panoramaWidth;
  const left = Math.floor(crop.left*scale), top = Math.floor(crop.top*scale);
  const rect = {left,top,width:Math.ceil((crop.left+crop.width)*scale)-left,
    height:Math.ceil((crop.top+crop.height)*scale)-top};
  let mobile;
  if (square) {
    // Downsampling the completed square layout avoids ghosts of the old
    // horizontal joints produced by the independent mobile JPEG/WebP source.
    mobile = await sharp('public'+url.replace('/pano/','/pano/hd/'))
      .resize(size.width,size.height).extract(rect).removeAlpha().raw().toBuffer();
  } else {
    const delta = Buffer.alloc(updated.length);
    for(let i=0;i<delta.length;i++) delta[i]=Math.max(0,Math.min(255,128+updated[i]-original[i]));
    const fullDelta = await sharp(delta,{raw}).extend({left:crop.left,top:crop.top,
      right:hdSize.width-crop.left-crop.width,bottom:hdSize.height-crop.top-crop.height,
      background:'#808080'}).raw().toBuffer();
    const smallDelta = await sharp(fullDelta,{raw:{width:hdSize.width,height:hdSize.height,channels:3}})
      .resize(size.width,size.height,{kernel:'linear'}).extract(rect).raw().toBuffer();
    mobile = await sharp(sd).extract(rect).removeAlpha().raw().toBuffer();
    for(let i=0;i<mobile.length;i++) mobile[i]=Math.max(0,Math.min(255,mobile[i]+smallDelta[i]-128));
  }
  await savePatch(mobile,rect,size,'public'+url);
  wall.images[id]=url;
}
writeFileSync(manifest, JSON.stringify(variants,null,1)+'\n');
