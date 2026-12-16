import {plate,sample} from './atelier-modelos.mjs';
import {matte} from './banho-suite-outline.mjs';

// Each outline belongs to one source view. The camera pitch changes the
// visible interior of the vessel, so a single front cutout won't work here.
const shapes={
  suite:{
    rect:[396,376,921,601,'M396 449 Q396 440 410 433 L495 389 Q521 371 582 377 L857 405 Q918 409 921 430 L918 488 Q919 505 906 518 L852 580 Q828 610 755 599 L462 550 Q402 542 399 504Z'],
    oval:[95,35,696,302,'M95 99 C95 52 179 28 303 38 C509 53 710 78 695 168 L668 243 Q638 326 427 294 Q167 260 125 202 Q106 170 95 99Z'],
    target:{rect:[3385,1933,406,177,0],oval:[3385,1933,398,177,.033],white:[3385,1937,351,216,0],studio:[3387,1934,320,236,0]},
  },
  social:{
    rect:[280,246,983,612,'M280 359 Q280 337 370 287 Q444 230 571 252 L882 301 Q984 319 983 365 L978 439 Q978 470 884 578 Q848 624 745 606 C618 582 443 536 349 502 Q288 480 280 359Z'],
    oval:[106,343,676,676,'M107 424 Q113 340 248 344 C387 346 700 429 674 547 Q655 655 542 674 C408 687 184 608 137 516 Q112 469 107 424Z'],
    target:{rect:[3406,2091,477,247,0],oval:[3406,2091,453,246,.025],white:[3406,2093,354,244,.05],studio:[3406,2093,335,252,.05]},
  },
  principal:{
    rect:[302,329,878,566,'M303 396 Q303 344 373 340 Q500 330 720 329 Q798 329 830 367 Q878 418 877 443 L870 509 Q868 547 815 552 L396 566 Q316 566 313 522 Z'],
    oval:[69,730,706,969,'M69 804 Q76 730 286 730 Q652 726 692 780 Q722 805 675 902 Q641 977 352 968 Q134 966 103 908Z'],
    target:{rect:[2421,1841,315,132,-.035],oval:[2421,1842,316,130,-.085],white:[2421,1844,240,144,-.055],studio:[2421,1844,228,147,-.055]},
  },
};
function round(x0,y0,x1,y1,rim,foot,inset){
  const m=(x0+x1)/2,w=(x1-x0)/2,r=w-inset;
  return [x0,y0,x1,y1,[
    'M',x0,rim,'C',x0,rim-.552*(rim-y0),m-.552*w,y0,m,y0,
    'S',x1,rim-.552*(rim-y0),x1,rim,
    'Q',x1,(rim+foot)/2,m+r,foot,
    'C',m+r,foot+.552*(y1-foot),m+.552*r,y1,m,y1,
    'S',m-r,foot+.552*(y1-foot),m-r,foot,
    'Q',x0,(rim+foot)/2,x0,rim,'Z',
  ].join(' ')];
}
const clamp=t=>Math.max(0,Math.min(1,t));
const byte=t=>Math.round(clamp(t/255)*255);
function source(room,id){
  const view=shapes[room],low=room==='principal';
  if(id==='cuba-retangular')return ['real-'+room,view.rect,view.target.rect];
  if(id==='cuba-oval')return ['cubas-luz',view.oval,view.target.oval];
  if(id==='lavatorio-sanitana')return ['cubas-luz',low?round(933,696,1372,991,791,899,15):round(933,19,1372,319,122,211,12),view.target.white];
  const d=id==='v5-89049188'?768:0;
  return ['cubas-studio',low?round(184+d,711,588+d,1000,792,914,9):round(205+d,25,565+d,327,130,229,10),view.target.studio];
}
export async function placeBowl(room,id,out,rect){
  const [name,[x0,y0,x1,y1,path],[cx,bottom,w,h,skew]]=source(room,id);
  const image=await plate(name);
  const {width,height}=image.info;
  const mask=await matte([path],[],{left:0,top:0,width,height});
  // Track the lower profile in the source camera. Contact must follow the
  // foot, not the rectangular bounds of the photograph or a painted oval.
  const base=new Int32Array(width);
  for(let i=0;i<mask.length;i++)if(mask[i]>126)base[i%width]=Math.floor(i/width);
  const alpha=(x,y)=>mask[y*width+x]/255;
  for(let i=0;i<out.length;i+=4){
    const dx=rect.left+(i/4)%rect.width+.5-cx;
    const dy=rect.top+Math.floor(i/4/rect.width)+.5-bottom-skew*dx;
    const u=.5+dx/w,v=1+dy/h;
    if(u<-.11||u>1.11||v<-.02||v>1.24)continue;
    const x=x0+(x1-x0)*u,y=y0+(y1-y0)*v;
    const ix=x|0,iy=y|0;
    const a=alpha(ix,iy)*(1-x%1)*(1-y%1)+alpha(ix+1,iy)*(x%1)*(1-y%1)
      +alpha(ix,iy+1)*(1-x%1)*(y%1)+alpha(ix+1,iy+1)*(x%1)*(y%1);
    const coverage=out[i+3]/255*(1-a),total=a+coverage;
    if(!total)continue;
    const rgb=a?sample(image,x,y):[0,0,0];
    const d=y-base[ix],foot=clamp((base[ix]-y0)/(y1-y0)*3-1.6);
    const contact=d>=-1?foot*Math.exp(-Math.max(0,d)/5):0;
    const soft=Math.exp(-((dx/(w*.46))**6+((v-.83)/.18)**2));
    const shade=1-.38*contact-.17*soft;
    for(let k=0;k<3;k++){
      const c=name==='cubas-studio'?rgb[k]:(rgb[k]*.32+rgb[1]*.68)*1.025;
      out[i+k]=byte((a*c+coverage*shade*out[i+k])/total);
    }
    out[i+3]=byte(total*255);
  }
}
