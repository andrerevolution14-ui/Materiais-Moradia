// Extend the matte to the actual edge of the wooden handrail. The strip
// follows a straight line in this rectilinear camera, not on the sphere.
export function refineRail(mask,w,h){
  const k=h/Math.PI,cp=Math.cos(.86),sp=-Math.sin(.86);
  for(let i=0;i<w;i++){
    const a=(i+.5-w/2)/k+.055,s=Math.sin(a),c=Math.cos(a);
    for(let j=1600;j<h;j++){
      const b=Math.tan((h/2-j-.5)/k),z=cp*c+sp*b;
      if(z<=0)continue;
      const x=550+480*s/z,y=395-480*(cp*b-sp*c)/z;
      // Keep the first nosing continuous with the upper landing.
      if(x>309&&x<519&&y>95&&y<108)mask[j*w+i]=255;
      if(y<107||y>690||x<479||x>530)continue;
      const d=526.25-.0596*y-x;
      if(Math.abs(d)<9)mask[j*w+i]=Math.round(255*Math.max(0,Math.min(1,d+.5)));
    }
  }
}

// Coordinates are ratios of forward distance to camera height. Each pair is
// the measured top and foot of one riser in the original landing panorama.
// Inverting the sphere gives a separate tread plane and vertical plane.
// The selected plank texture runs along the same world axis on both flights.
const upper=[
  [3.004,2.462,.58],[2.192,1.841,.720],[1.596,1.384,.86],
  [1.170,1.038,.99],[.853,.764,1.12],[.592,.535,1.26],
  [.378,.344,1.40],[.208,.188,1.53],[.0595,.0487,1.66]
];
const lower=[[.722,3.55],[.683,3.36],[.635,3.20],[.583,3.06],[.518,2.94],
  [.451,2.79],[.376,2.64],[.287,2.52],[.188,2.37],[.087,2.25]];
const clamp=t=>Math.max(0,Math.min(1,t));
export function flight(rx,rz){
  if(rx<0){
    for(let i=0;i<upper.length;i++){
      const [top,bottom,h]=upper[i];
      if(rz>=top)return [rx*h,rz*h,h];
      if(rz>bottom){
        const f=clamp((top-rz)/(top-bottom)),height=h*(1-f)+(upper[i+1]?.[2]??1.8)*f;
        return [rx*height,top*h-.135*f,height];
      }
    }
  }else{
    for(const [edge,h] of lower){
      if(rz>=edge)return [rx*h,rz*h,h];
    }
  }
  // The turning landing passes through the pole and the 0/360 seam.
  return [rx*1.8,rz*1.8,1.8];
}

// Remove the original wood colour from the irradiance. Compress specular
// peaks at the window, while keeping the real gradient on each riser.
export function stepLight(l,local){
  const tone=(.65*l+.35*local)/126;
  return tone<=1?Math.max(.14,tone):1+.37*(tone-1);
}
