// Bake small independent layers for the rear wall and each exposed shower.
// Use the reference frame of banho-suite-ceramica, in metres.
import sharp from 'sharp';
import {geometry,matte,W} from './banho-suite-outline.mjs';
import {bathroomRect,bathroomPatch,screenPreview} from '../lib/suiteBathroom.js';

const dir='scripts/variants/banho-suite/duche/';
const rect=bathroomRect('shower-tap');
const {width,height,left,top}=rect;
const n=width*height;
const clamp=t=>Math.max(0,Math.min(1,t));
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const bell=t=>Math.exp(-t*t);
const byte=x=>Math.round(Math.max(0,Math.min(255,x)));
const raw=(b,channels=4)=>sharp(b,{raw:{width,height,channels}});
const blur=(a,sigma)=>raw(a,1).greyscale().blur(sigma).raw().toBuffer();
const url=(part,id,open)=>'public'+bathroomPatch(part,id,open);
const rail=()=>matte(geometry['shower-tap'][1],[],rect);

// The original enclosure is closer to the camera. Its profiles must stay
// in front of both the wall repair and the new fittings.
async function save(part,id,open,rgba){
  if(!open){
    const mask=await rail();
    for(let i=0;i<n;i++)rgba[i*4+3]=Math.round(rgba[i*4+3]*(1-mask[i]/255));
  }
  const file=url(part,id,open);
  const info=await raw(rgba).webp({quality:98,alphaQuality:100,smartSubsample:true}).toFile(file);
  console.log(file,info.size);
}

async function repairMask(){
  const old=await matte(geometry['shower-tap'][0],[],rect);
  const soft=await blur(old,6);
  // Remove the detached shadow below the old overhead bracket and the
  // small reflection above it, including on the original limestone.
  const mask=Buffer.alloc(n);
  for(let i=0;i<n;i++){
    const x=left+i%width,y=top+Math.floor(i/width);
    const head=smooth((x-2480)/53)*smooth((2700-x)/52)*
      smooth((y-1154)/34)*smooth((1370-y)/91);
    const hose=smooth((x-2455)/32)*smooth((2640-x)/39)*
      smooth((y-1418)/35)*smooth((1808-y)/41);
    mask[i]=byte(255*Math.max(head,hose,smooth(soft[i]/22),old[i]/255));
  }
  return mask;
}
let repair;
export async function writeShowerWall(id,open,tiles){
  repair??=await repairMask();
  const parent=bathroomRect('shower-back');
  const src=tiles
    ? rawWall(tiles)
    : await sharp(dir+'wall.png').resize(760,980,{fit:'fill'}).removeAlpha()
      .extract({left:left-parent.left,top:top-parent.top,width,height}).raw().toBuffer();
  const data=Buffer.alloc(n*4);
  for(let i=0;i<n;i++){
    if(!repair[i])continue;
    for(let c=0;c<3;c++)data[i*4+c]=src[i*3+c];
    data[i*4+3]=repair[i];
  }
  await save('shower-wall',id,open,data);
}

function rawWall(tiles){
  const rgb=Buffer.alloc(n*3);
  for(let y=0;y<height;y++){
    const start=((y+top)*W+left)*3;
    tiles.copy(rgb,y*width*3,start,start+width*3);
  }
  return rgb;
}

// In-situ reference coordinates, 1105 × 1424. Trace the edges separately
// from the cast shadows so a tile joint can run through the latter. Keep
// overlapping hardware paths separate, especially at the hose couplings.
const models={
  'duche-essential':{
    name:'essential',axis:438.5,mixer:766,scale:591,upper:478,lower:522,neutral:.49,
    parts:[
      'M430.5 757 L430.5 182 Q430 158 450 151 L528 127 C547 121 559 134 559 153 L559 179 H561 V192 H539 V179 H542 V151 Q542 140 534 141 L453 164 Q445 167 445 185 L446 757 Z',
      'M462 212 C463 185 615 181 637 203 Q640 206 637 222 C635 250 473 250 463 224 Z',
      'M431 297 C403 292 399 333 426 335 L436 334 V322 C458 325 459 296 437 299 L430 299 Z',
      'M428 529 H433 V545 H428 Z M416 528 H424 V535 H416 Z M409 533 L474 533 C481 532 481 552 473 556 L409 556 C403 555 402 534 409 533 Z',
      'M460 535 L475 452 Q453 436 471 410 C494 376 539 401 521 438 Q510 454 492 456 L477 532 Z',
      'M362 757 C363 731 398 733 400 754 Z M454 755 C455 733 486 731 492 755 Z',
      'M358 754 L522 751 V712 Q525 709 528 712 V752 Q539 761 529 780 L357 784 Q350 770 358 754 Z',
      'M432 781 H446 V794 H432 Z',
    ],
    hose:'M465 553 C463.5 610 470.5 649 480 700 C492 766 510 886 509 951 C509 1020 495 1074 463.5 1074 C426 1074 415 1017 425 925 C434 858 438.5 834 439 792',
    gauge:8.3,
  },
  'wc-97142910':{
    name:'envol',axis:429,mixer:772,scale:550,upper:472,lower:495,neutral:.09,
    parts:[
      'M422.5 764 L422.5 204 Q421 165 440 155 L522 123 C541 116 555 132 554 158 V161 H541 V151 Q541 129 525 136 L446 168 Q436 174 435.5 198 V764 Z',
      'M449 197 C450 163 611 143 644 176 C659 195 616 223 537 227 C480 230 444 213 449 197 Z',
      'M422 315 C405 298 383 325 395 341 Q407 354 423 343 L423 334 L436 329 V315 Z',
      'M453 485 L453 351 Q460 348 469 351 V485 Z M406 485 V473 H411 V485 Z',
      'M400 482 L467 482 Q474 491 468 505 H400 Q394 496 400 482 Z M455 504 H466 V517 H455 Z',
      'M369 791 C341 792 339 753 364 750 Q378 747 386 761 L438 760 Q455 739 474 758 H487 V720 H493 V758 Q504 765 497 785 L469 786 Q458 793 443 786 H382 Q375 791 369 791 Z',
      'M422 783 H436 V806 H434 V819 H424 V806 H422 Z',
    ],
    hose:'M460.5 514 C460 602 548 720 546.5 890 C546 986 524 1059 475 1059 C421 1059 416 987 423 890 Q429 841 429 814',
    gauge:7.6,
  },
  'wc-91795226':{
    name:'icone',axis:451,mixer:744,scale:593,upper:468,lower:535,neutral:.58,
    parts:[
      'M443.5 732 V190 Q443 158 461 151 L536 122 Q560 116 559 147 V151 H561 V161 H539 V152 H542 Q544 136 538 137 L466 164 Q458 168 458 192 V731 Z',
      'M456 186 C456 155 637 148 645 182 C650 217 461 220 456 186 Z',
      'M444 321 Q423 316 420 334 Q418 357 444 352 L460 344 V322 Z M442 720 H459 V737 H442 Z',
      'M469 472 L484 403 Q481 397 477 392 C465 367 497 330 520 342 C550 354 534 395 505 402 Q500 405 499 416 L487 475 Z',
      'M424 474 H431 V467 H436 V474 L482 474 Q490 482 484 498 L425 497 Q418 492 424 474 Z',
      'M364 732 L370 732 Q388 708 406 731 L490 730 Q507 710 523 731 H534 Q541 743 534 757 H518 Q509 764 497 757 H402 Q387 765 375 758 H364 Q360 747 364 732 Z M442 755 H456 V776 H442 Z',
    ],
    hose:'M473.5 496 C466 590 494 735 514 857 C533 989 524 1062 477 1062 C443 1062 426 1014 435 930 C440 867 447 837 449 773',
    gauge:8,
  },
};

const focal=2880/Math.PI,depth=2.97,eye=1.5;
const angle=x=>(x-2880)/focal+.547;
const mid=depth*Math.tan(angle(2542));
const elevation=eye-depth*Math.tan((1569-1440)/focal)/Math.cos(angle(2542));
const refWidth=1105,refHeight=1424;
const read=file=>sharp(dir+file+'.png').removeAlpha().raw().toBuffer();
async function silhouette({parts,hose,gauge}){
  const paths=parts.map(d=>'<path d="'+d+'"/>').join('');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1105" height="1424">'+
    '<rect width="100%" height="100%"/><g fill="white">'+paths+
    '<path d="'+hose+'" stroke="white" fill="none" stroke-width="'+gauge+'" stroke-linecap="round"/></g></svg>';
  return sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
}

// Separate illumination from stone detail using the bare wall as a
// reference. Normalize the shadow samples around all hardware edges.
// This preserves the direction, falloff and widening penumbra of the
// downlight without printing any limestone onto the selected tile.
async function shadowField(rgb,empty,alpha){
  const count=refWidth*refHeight;
  const pair=Buffer.alloc(count*3);
  const dilated=await sharp(alpha,{raw:{width:refWidth,height:refHeight,channels:1}})
    .greyscale().dilate(3).raw().toBuffer();
  for(let i=0;i<count;i++){
    if(dilated[i]>8)continue;
    const k=3*i;
    const ratio=(rgb[k]+2*rgb[k+1]+rgb[k+2])/(empty[k]+2*empty[k+1]+empty[k+2]+1);
    pair[k]=byte(ratio*210);
    pair[k+1]=255;
  }
  const blurred=await sharp(pair,{raw:{width:refWidth,height:refHeight,channels:3}})
    .blur(3).raw().toBuffer();
  const field=Buffer.alloc(count);
  for(let y=103;y<1147;y++){
    const ratio=x=>{const p=3*(y*refWidth+x);return blurred[p]/(blurred[p+1]||1)*255/210;};
    const side=ratio(300),right=ratio(698);
    for(let x=306;x<700;x++){
      const p=y*refWidth+x;
      if(blurred[p*3+1]<8)continue;
      const base=side+(right-side)*(x-300)/398;
      const fade=smooth((x-310)/47)*smooth((695-x)/68)*smooth((y-111)/45)*smooth((1146-y)/34);
      const weight=.91+.105*bell((y-395)/200);
      const cast=clamp((base-ratio(x)-.022)*weight);
      field[p]=byte(255*cast*fade);
    }
  }
  return sharp(field,{raw:{width:refWidth,height:refHeight,channels:1}}).greyscale().blur(3).raw().toBuffer();
}

async function project(model,empty){
  const {name,axis,mixer,scale,upper,lower,neutral}=model;
  const rgb=await read(name+'-instalado');
  const alpha=await silhouette(model);
  const shadow=await shadowField(rgb,empty,alpha);
  // Preserve local contrast around jets and ribs after the panorama's
  // minification. Never enhance stone detail outside the silhouette.
  const local=await sharp(rgb,{raw:{width:refWidth,height:refHeight,channels:3}})
    .greyscale().blur(1.65).raw().toBuffer();
  const out=Buffer.alloc(n*4);
  // Follow the same wall plane as the tile grid. Sample both metal
  // and shadow in one pass so their contact lines stay aligned.
  const samples=6;
  for(let i=0;i<width;i++)for(let j=0;j<height;j++){
    let a=0,r=0,g=0,b=0;
    for(let u=0;u<samples;u++){
      const theta=angle(left+i+(u+.5)/samples);
      const delta=depth*Math.tan(theta)-mid;
      const x=Math.floor(axis+scale*delta);
      if(x<304||x>=702)continue;
      const z=depth/Math.cos(theta);
      for(let v=0;v<samples;v++){
        const h=eye-z*Math.tan((top+j+(v+.5)/samples-1440)/focal);
        const above=h-elevation;
        const y=Math.floor(mixer-above*(above>0?upper:lower));
        if(y<100||y>=1147)continue;
        const p=y*refWidth+x,k=3*p;
        const hardware=alpha[p]/255,shade=shadow[p]/255*(1-hardware);
        if(hardware+shade===0)continue;
        const lum=rgb[k]*.24+rgb[k+1]*.65+rgb[k+2]*.11;
        // Correct the reference white balance while retaining the warm
        // downlight in the highlights and the cool glint from the window.
        const grey=neutral*(1-.46*smooth((lum-145)/95));
        const level=(lum-117)*1.14+119+.42*(lum-local[p]);
        a+=hardware+shade;
        r+=hardware*(level+(rgb[k]-lum)*(1-grey))+shade*25;
        g+=hardware*(level+(rgb[k+1]-lum)*(1-grey))+shade*16;
        b+=hardware*(level+(rgb[k+2]-lum)*(1-grey))+shade*11;
      }
    }
    if(!a)continue;
    const p=(j*width+i)*4;
    out[p]=byte(r/a);
    out[p+1]=byte(g/a);
    out[p+2]=byte(b/a);
    out[p+3]=byte(255*a/(samples*samples));
  }
  return out;
}

export async function renderColumns(ids){
  const empty=await read('wall');
  for(const id of ids){
    const model=models[id];
    const column=await project(model,empty);
    await save('shower-tap',id,true,column);
    await save('shower-tap',id,false,column);
    await sharp(dir+model.name+'-instalado.png')
      .extract({left:195,top:84,width:598,height:520})
      .resize(460,400).webp({quality:95}).toFile('public'+screenPreview(id));
  }
}
