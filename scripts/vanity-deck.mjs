// The generated reference is an orthographic 2×2 atlas, without a tap.
// Invert the homography of the actual deck, not the silhouette of the bowl.
import sharp from 'sharp';
const atlas=await sharp('scripts/variants/atelier/pedra-unica.png').removeAlpha().raw().toBuffer({resolveWithObject:true});
const {data,info:{width,height}}=atlas;
const clamp=t=>Math.max(0,Math.min(1,t));
function plane(x,y){
  const f=2880/Math.PI,yaw=(x-2880)/f,d=1/Math.tan((y-1440)/f);
  return [Math.sin(yaw)*d,Math.cos(yaw)*d];
}
const flat=(x,y)=>[x,y];
export function deckReader(id,corners,spherical=true){
  const project=spherical?plane:flat;
  const [[x,y],[a,b],[c,d],[e,f]]=corners.map(([u,v])=>project(u,v));
  const det=(a-c)*(f-d)-(e-c)*(b-d);
  const g=((x-a+c-e)*(f-d)-(y-b+d-f)*(e-c))/det;
  const h=((a-c)*(y-b+d-f)-(b-d)*(x-a+c-e))/det;
  const cell=id==null?3:['v5-83856274','v5-92575881','v5-96182247'].indexOf(id);
  if(cell<0)throw Error('Cuba desconhecida '+id);
  function stone(cell,u,v){
    const sx=(cell%2)*width/2+8+clamp(u)*(width/2-17);
    const sy=(cell>>1)*height/2+8+clamp(v)*(height/2-17);
    const p=((sy|0)*width+(sx|0))*3,tx=sx%1,ty=sy%1;
    const i=p+1,j=i+3*width;
    const value=(data[i]*(1-tx)+data[i+3]*tx)*(1-ty)+(data[j]*(1-tx)+data[j+3]*tx)*ty;
    const luma=value-.46*Math.max(0,231-value);
    return [luma,luma+.35,luma+1.6];
  }
  function read(px,py){
    const [X,Y]=project(px,py);
    const A=(1+g)*a-x-g*X,B=(1+h)*e-x-h*X,C=(1+g)*b-y-g*Y,D=(1+h)*f-y-h*Y;
    const u=((X-x)*D-(Y-y)*B)/(A*D-B*C),v=((Y-y)*A-(X-x)*C)/(A*D-B*C);
    if(cell===3)return stone(3,u,v);
    // Keep an unbroken margin all around. Fade into the blank field
    // before the atlas boundary to avoid streaks at the cut edge.
    const s=(u-.5)*1.28+.5,t=(v-.54)*1.06+.5;
    const weight=clamp(Math.min(s,t,1-s,1-t)*23);
    if(!weight)return stone(3,u,v);
    const basin=stone(cell,s,t);
    if(weight===1)return basin;
    return stone(3,u,v).map((c,k)=>c+(basin[k]-c)*weight);
  }
  read.edge=(u,v)=>stone(3,u,1-.31*clamp(v));
  return read;
}
