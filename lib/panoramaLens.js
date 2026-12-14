// Shift the optical centre instead of tilting the whole camera for interiors.
// Fade out the shift at steep angles so the nadir and zenith remain reachable.
// The shader and every hotspot use this same projection.
export function panoramaLens(view,w,h) {
  const tx=Math.tan(view.fov*Math.PI/360)*Math.min(1,w/h/1.4473684);
  if(!view.verticalCorrection) return {tx,ty:tx*h/w,pitch:view.pitch,shift:0};
  const t=Math.max(0,Math.min(1,(Math.abs(view.pitch)-.38)/.69));
  const offset=view.pitch*view.verticalCorrection*(1-t*t*(3-2*t));
  return {tx,ty:tx*h/w,pitch:view.pitch-offset,shift:Math.tan(offset)};
}

export function project(view,w,h,yaw,pitch) {
  const lens=panoramaLens(view,w,h);
  const a=yaw-view.yaw, forward=Math.cos(a)*Math.cos(pitch), up=Math.sin(pitch);
  const cp=Math.cos(lens.pitch),sp=Math.sin(lens.pitch);
  const depth=sp*up+cp*forward;
  if(depth<=.05)return null;
  const x=Math.sin(a)*Math.cos(pitch)/depth;
  const y=(cp*up-sp*forward)/depth-lens.shift;
  return {x:(.5+.5*x/lens.tx)*w,y:(.5-.5*y/lens.ty)*h};
}
