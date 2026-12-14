// Paint is fixed throughout the house. Ceramic cladding is a separate finish.
export const isPaintPart = part => part==='wall-paint' || part==='ceiling-paint' || part==='ceiling';
export const isWhitePlaster = name => /^pintura mate\b/i.test(name);

// In older 3D models the lintel above a window can share the frame's tag.
// The same white material is also used on configurable doors and skirting.
export function fixedPlasterMesh(part, materialName) {
  return isPaintPart(part) || (part==='window' && isWhitePlaster(materialName));
}

// The same matte white finish in both resolutions, before any furniture or
// ceramic layers. Masks are in panorama space and never follow the camera.
const views = {
  'cozinha-natural-v5-modulos':'cozinha',
  sala_jantar:'sala_jantar',
  sala_jantar_posicao2:'sala_jantar_posicao2',
  suite:'suite',
  banho_suite:'banho_suite',
  'sotao_bilhar-v2':'sotao_bilhar',
  sotao_chegada:'sotao_chegada',
};

export function plasterScene(url) {
  const name=/^\/pano\/(?:hd\/)?([^/]+)\.webp$/.exec(url)?.[1];
  return Object.hasOwn(views,name) ? views[name] : null;
}

const clamp=x=>Math.min(1,Math.max(0,x));
const neutral=[1,1,1];

// The artist's lighting is baked into the render. Lift the diffuse whites,
// compress the highlights and retain a little of the bounced colour. The
// dining camera also applies a white balance after all layers are composed.
export function shadePlaster(pixels,mask,balance=neutral) {
  const [red,green,blue]=balance;
  for(let i=0;i<pixels.length;i+=4){
    if (!mask[i]) continue;
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    const l=.25*r+.65*g+.10*b;
    const weight=mask[i]/255*clamp((l-45)/56);
    const high=Math.max(0,l-126);
    const value=high ? 170+1.25*high/(1+high*(1.25/85-1/129)) : 170*l/126;
    const warm=.21+.42*clamp((r-b-68)/44)+.18*clamp((r-226)/29);
    pixels[i]=Math.min(255,r+weight*((value+warm*(r-l))/red-r));
    pixels[i+1]=Math.min(255,g+weight*((value+warm*(g-l))/green-g));
    pixels[i+2]=Math.min(255,b+weight*((value+warm*(b-l))/blue-b));
  }
}

// Work in horizontal strips to avoid two additional full-size HD buffers on iPad.
export function applyPlaster(ctx,mask,balance) {
  const {width,height}=ctx.canvas;
  const strip=document.createElement('canvas');
  strip.width=width;
  strip.height=Math.min(192,height);
  const g=strip.getContext('2d',{willReadFrequently:true});
  g.imageSmoothingQuality='high';
  for(let top=0;top<height;top+=strip.height){
    const rows=Math.min(strip.height,height-top);
    g.drawImage(mask,0,-top,width,height);
    const pixels=ctx.getImageData(0,top,width,rows);
    shadePlaster(pixels.data,g.getImageData(0,0,width,rows).data,balance);
    ctx.putImageData(pixels,0,top);
  }
  strip.width=strip.height=1;
}
