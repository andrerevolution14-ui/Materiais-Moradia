/* Bake the catalogue hardware into registered SD and HD material layers.
   Run from the repository root with node scripts/kitchen-handles.mjs. */
import sharp from 'sharp';

const width = 5760;
const radiansPerPixel = 2 * Math.PI / width;
const wallYaw = 0.513;
const origin = [2550, 1300], patchWidth = 980, patchHeight = 470;
const directory = 'public/pano';
const toUnit = px => Math.tan((px + 0.5 - width / 2) * radiansPerPixel - wallYaw);

// Actual boundaries in the registered panorama, measured separately at each row.
// Heights follow the photographed doors. Four nominal 600 mm modules set the scale.
const rows = [
  {edges: [2558, 2708, 2917, 3183, 3482], heights: [1393, 1387, 1380, 1376, 1375], inset: 55},
  {edges: [2564, 2723, 2929, 3183, 3483], heights: [1604, 1630, 1652, 1671, 1681], inset: -62},
];
const doors = rows.flatMap(({edges, heights, inset}) => {
  const us = edges.map(toUnit);
  const depth = 2400 / (us.at(-1) - us[0]);
  const ys = heights.map((y, i) => depth * Math.hypot(1, us[i]) *
    Math.tan((width / 4 - y - 0.5) * radiansPerPixel));
  return edges.slice(1).map((_, i) => ({
    x: depth * (us[i] + us[i+1]) / 2, y: (ys[i] + ys[i+1]) / 2 + inset, depth,
  }));
});

// Millimetres, per the Axel and Sara supplier technical sheets. The Axel grip
// is knurled between the plain end sections; Sara is a continuous brushed tube.
const finishes = [
  {id:'kitchen-85470477', length:180, diameter:10, depth:33, tint:[28,28,27], shine:[64,62,58], knurled:true},
  {id:'kitchen-85470478', length:180, diameter:10, depth:33, tint:[118,91,48], shine:[126,107,74], knurled:true},
  {id:'kitchen-84335821', length:179, diameter:12, depth:32, tint:[82,82,79], shine:[141,141,136], knurled:false},
];
const holeSpacing = 128;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a,b,x) => {const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t);};

// Ray vs. finite cylinder, including both machined end caps. X and Z are the
// bar and post axes respectively. All coordinates are local to the same door.
function hitCylinder(ray, center, axis, halfLength, radius, hit) {
  const sideA = axis === 0 ? 2 : 0, sideB = 1;
  const a = ray[sideA] ** 2 + ray[sideB] ** 2;
  const b = ray[sideA]*center[sideA] + ray[sideB]*center[sideB];
  const c = center[sideA] ** 2 + center[sideB] ** 2 - radius ** 2;
  const disc = b*b-a*c;
  if (disc >= 0 && a > 1e-10) {
    const t = (b-Math.sqrt(disc))/a, along = ray[axis]*t-center[axis];
    if (t > 0 && t < hit.t && Math.abs(along) <= halfLength) {
      const n = [0,0,0];
      n[sideA] = (ray[sideA]*t-center[sideA])/radius;
      n[sideB] = (ray[sideB]*t-center[sideB])/radius;
      Object.assign(hit, {t,n,along,axis});
    }
  }
  if (Math.abs(ray[axis]) < 1e-8) return;
  const facing = -Math.sign(ray[axis]);
  const t = (center[axis]+facing*halfLength)/ray[axis];
  if (t <= 0 || t >= hit.t) return;
  const da = ray[sideA]*t-center[sideA], db = ray[sideB]*t-center[sideB];
  if (da*da+db*db > radius*radius) return;
  const n = [0,0,0]; n[axis] = facing;
  Object.assign(hit, {t,n,along:facing*halfLength,axis});
}

function metal(hit, ray, finish) {
  const [nx,ny,nz] = hit.n;
  const incidence = ray[0]*nx+ray[1]*ny+ray[2]*nz;
  const ry = ray[1]-2*incidence*ny, rz = ray[2]-2*incidence*nz;
  const window = Math.exp(-((ry-.38)**2)/.085) * smooth(-.3,.5,-rz);
  const ceiling = smooth(-.2,.82,ry);
  const reflection = .13 + .47*ceiling + .76*window;
  const light = .66 + .30*Math.max(0, .38*nx+.74*ny-.56*nz);
  let grip = 1;
  if (finish.knurled && hit.axis === 0 && Math.abs(hit.along)<54) {
    const phase = Math.atan2(ny,-nz)*9;
    grip = .91+.065*Math.sin(hit.along*2.7+phase)*Math.sin(hit.along*2.7-phase);
  }
  return finish.tint.map((v,k) => clamp((v*light+finish.shine[k]*reflection)*grip, 0, 255));
}

function render(finish) {
  const rgba = Buffer.alloc(patchWidth*patchHeight*4);
  const samples = 4;
  for (const door of doors) {
    const {x,y,depth} = door, radius = finish.diameter/2;
    const barDepth = depth-finish.depth+radius;
    const bar = [x,y,barDepth], postDepth = (barDepth+depth)/2;
    const posts = [-1,1].map(side => [x+side*holeSpacing/2,y,postDepth]);
    const cx = ((Math.atan2(x,depth)+wallYaw)/radiansPerPixel+width/2)-origin[0];
    const cy = width/4-Math.atan2(y,Math.hypot(x,depth))/radiansPerPixel-origin[1];
    // Only sample a conservative box around this physical fitting.
    for (let j=Math.max(0,Math.floor(cy-24));j<Math.min(patchHeight,cy+35);j++) {
      for (let i=Math.max(0,Math.floor(cx-80));i<Math.min(patchWidth,cx+75);i++) {
        const color=[0,0,0]; let coverage=0;
        for (let sy=0;sy<samples;sy++) for (let sx=0;sx<samples;sx++) {
          const az = (origin[0]+i+(sx+.5)/samples-width/2)*radiansPerPixel-wallYaw;
          const el = (width/4-origin[1]-j-(sy+.5)/samples)*radiansPerPixel;
          const ray = [Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)];
          const hit = {t:Infinity};
          hitCylinder(ray,bar,0,finish.length/2,radius,hit);
          for (const post of posts) hitCylinder(ray,post,2,depth-postDepth,radius*.84,hit);
          if (Number.isFinite(hit.t)) {
            const rgb = metal(hit,ray,finish);
            rgb.forEach((v,k)=>color[k]+=v);
            coverage++; continue;
          }
          // The two feet cast tight contact shadows. The projecting bar casts
          // a softer shadow below and left, on whatever finish the client chose.
          const dx=ray[0]*depth/ray[2]-x, dy=ray[1]*depth/ray[2]-y;
          const footDistance=Math.hypot(Math.abs(dx)-holeSpacing/2,dy);
          const contact=.43*Math.exp(-.5*(footDistance/(radius*1.1))**2);
          const end=Math.max(0,Math.abs(dx+8)-finish.length/2);
          const cast=.23*Math.exp(-.5*((dy+13)**2+end**2)/8**2);
          coverage+=1-(1-contact)*(1-cast);
        }
        const index=j*patchWidth+i, a=Math.round(255*coverage/samples**2);
        if (!a) continue;
        for (let k=0;k<3;k++) rgba[4*index+k]=Math.round(color[k]/coverage);
        rgba[4*index+3]=a;
      }
    }
  }
  return rgba;
}
for (const finish of finishes) {
  const tile = render(finish);
  const buffer = Buffer.alloc(width * width / 2 * 4);
  const stride = patchWidth * 4;
  for (let j = 0; j < patchHeight; j++) {
    tile.copy(buffer, ((origin[1]+j)*width+origin[0])*4, j*stride, (j+1)*stride);
  }
  const master = sharp(buffer,{raw:{width,height:width/2,channels:4}});
  const maskName = finish.knurled ? 'ia--handle' : 'ia--handle--sara';
  if (finish.id !== 'kitchen-85470478') {
    await master.clone().extractChannel(3).png().toFile(directory+'/masks/cozinha/'+maskName+'.png');
  }
  for (const [prefix, target] of [['hd/', width], ['',1774]]) {
    // Resize premultiplied RGBA first: partially covered edge pixels must
    // retain the metal colour when the existing compositor applies the mask.
    const rgb = await master.clone().resize(target,target/2).raw().toBuffer();
    await sharp(rgb,{raw:{width:target,height:target/2,channels:4}})
      .removeAlpha().webp({lossless:true,effort:5})
      .toFile(directory+'/'+prefix+'ia/cozinha/handle--'+finish.id+'.webp');
  }
}
