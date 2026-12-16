// node scripts/fixed-plaster.mjs [scene]
// A single opacity map per viewpoint. Combine the existing wall silhouettes
// with the ceiling in the same projection, before downsampling the edges.
import sharp from 'sharp';
import {mkdirSync} from 'node:fs';
import {matte,suiteCeiling,W,H} from './banho-suite-outline.mjs';

const root='public/pano';
const dir=root+'/plaster';
mkdirSync(dir,{recursive:true});
sharp.cache(false);

// Paths are in the 1152 × 576 reference projection. Let the ceiling and
// wall masks overlap slightly so there is no seam along their shared edge.
const rooms={
  cozinha:{
    source:'masks/cozinha/ia--sala--wall-paint.png',
    ceiling:'M0 0 H1152 V139 C1060 38 781 38 700 201 Q596 199 511 225 V200 H339 V250 L300 251 L282 222 L268 223 L268 230 Q230 237 207 243 Q127 229 60 233 Q32 153 0 136Z',
    returns:'M700 197 Q793 44 995 68 Q1051 74 1053 82 L1053 124 L1032 141 Q873 101 742 215 V426 L723 427 L700 392Z M283 219 L338 201 V249 L287 251 L286 225Z M50 220 L62 233 L62 248 L52 235Z',
    protect:'M39 234 L60 242 V319 H53 V230Z'
  },
  sala_jantar:{
    crop:[290,2320],
    ceiling:'M0 0 H1152 V77 Q999 43 909 87 Q834 116 793 230 Q699 228 608 245 L607 229 Q530 208 438 207 C375 57 170 40 54 90 Q20 75 0 76Z',
    protect:'M671 199 H685 V205 H671Z M677 204 H679 V246 H677Z M685 214 H689 V248 H685Z M670 232 H674 V248 H670Z M721 229 H725 V250 H721Z M635 239 H639 V250 H635Z M627 251 L736 241 V245 L627 254Z'
  },
  sala_jantar_posicao2:{
    crop:[320,2270],
    ceiling:'M0 0 H1152 V88 Q1069 106 1023 208 L1022 232 L951 236 L946 211 Q898 153 801 114 Q741 152 703 216 Q609 209 550 222 Q442 191 320 195 Q238 39 0 85Z',
    returns:'M785 143 L800 130 L824 140 L824 211 L872 166 L905 188 L937 213 L937 388 L903 399 L900 313 L823 245 L823 445 L796 457 L785 367Z M1022 235 L1042 175 L1055 172 V391 L1040 378 L1040 210 L1023 225Z M950 235 H1021 V274 L1011 273 L1008 300 L966 293 V250 H954 L954 323 H950Z',
    protect:'M523 109 Q536 105 548 112 V121 H524Z M534 117 H537 V193 H534Z M524 126 H533 V234 H524Z M542 170 H548 V207 H542Z M613 156 H621 V217 H613Z M466 185 H474 V232 H466Z M453 209 Q552 187 649 182 V189 Q539 194 453 214Z M823 211 V150 L869 164Z M883 183 H900 L935 212 L928 214Z M912 216 L924 224 V359 L912 370Z'
  },
  suite:{
    source:'masks/suite/ia--wall-paint.png',
    ceiling:'M0 0 H1152 V80 Q1030 76 960 135 Q862 134 805 154 L779 164 Q735 177 688 206 L652 223 Q581 219 515 224 L432 167 L400 184 L357 175 Q308 166 232 179 Q152 85 0 82Z',
    returns:'M0 139 Q63 139 116 162 Q79 179 41 225 L0 223Z M80.5 210 Q110 191 136 178 V221 Q119 225 105 231 L80.5 228Z M0 75 Q164 79 233 166 L198 171 Q111 106 0 102Z M1007 110 Q1090 57 1152 73 V102 L1122 103 L1122 316 H1030Z M358 176 L400 182 V206 L359 201Z M689 205 Q734 176 777 164 L777 199 L691 227Z',
    protect:'M0 102 Q107 105 191 165 V205 L149 180 Q78 138 0 141Z M299 198 H314 L356 174 L363 174 V344 H299Z'
  },
  sotao_bilhar:{
    crop:[540,1720],
    ceiling:'M0 0 H1152 V121 Q1019 120 933 242 C847 227 729 237 643 270 Q606 255 578 249 Q541 256 508 272 Q361 227 210 241 Q124 117 0 121Z',
    protect:'M430 240 L479 209 L498 224 L456 248Z M660 224 L679 210 L729 241 L701 249Z M574 248 C582 38 579 2 675 4 H1030 Q1147 4 1146 115 H1136 C1119 10 1103 11 1019 11 H712 C601 11 596 24 580 248Z'
  },
  sotao_chegada:{
    crop:[170,2540],
    ceiling:'M0 0 H1152 V51 C1003 51 939 87 904 210 Q764 201 631 264 Q603 252 573 246 Q549 248 514 265 Q364 196 248 215 C222 85 144 54 0 51Z',
    protect:'M463 232 L498 211 L511 223 L477 240Z M633 223 L646 210 L681 231 L667 240Z M271 208 L282 208 V192 H317 V208 L389 214 L397 208 L419 213 V229 L433 234 L272 219Z M21 43 Q30 5 152 4 H463 C555 4 579 26 575 239 H570 C562 50 555 12 452 12 H156 Q53 13 40 44Z'
  }
};

const svg=(d,fill='white')=>'<path fill="'+fill+'" d="'+d+'"/>';
async function shape(body) {
  const xml='<svg xmlns="http://www.w3.org/2000/svg" width="5760" height="2880" viewBox="0 0 1152 576"><rect width="1152" height="576"/>'+body+'</svg>';
  return sharp(Buffer.from(xml)).extractChannel(0).raw().toBuffer();
}
// The front and the plaster share one edge, including the refraction at
// the right globe. Coordinates below are relative to the HD crop.
async function kitchenPendant(alpha) {
  const left=1520,top=660,width=1980,height=540;
  const rect={left:0,top:0,width,height};
  const path=root+'/masks/cozinha/ia--cabinet-front.png';
  const front=await sharp(path).extractChannel(0).raw().toBuffer();
  const edge=await matte([
    'M520 330 C707 349 878 381 989 414 Q1010 419 1027 434 Q1039 447 1052 447 Q1118 434 1143 428 L1180 419 V550 H520Z'
  ],[],rect);
  const soften=async (mask,sigma)=>{
    const data=await sharp(mask,{raw:{width,height,channels:1}}).blur(sigma).extractChannel(0).raw().toBuffer();
    // Normalise the integer convolution so the solid areas stay fully opaque.
    const peak=data.reduce((max,v)=>Math.max(max,v),0);
    if(peak && peak<255)for(let i=0;i<data.length;i++)data[i]=Math.round(255*data[i]/peak);
    return data;
  };
  const boundary=await soften(edge,1.7);
  const hardware=await matte([
    'M784 54 C788 26 873 26 881 54 L881 67 C875 96 790 96 784 67Z',
    'M830 83 H836 L836 246 L838 349 H827 L830 183Z',
    'M823 347 Q835 343 845 352 L846 364 L839 375 L821 363Z',
    'M664 348 Q745 346 831 354 L830 364 Q753 358 664 356Z',
    'M665 344 Q724 315 730 350 Q729 387 665 358Z',
    'M833 352 Q909 362 998 376 L994 391 Q915 372 832 362Z',
    'M991 370 L1052 383 L1046 403 L987 395Z',
    'M837 346 L901 279 L907 286 L842 353Z',
    'M880 276 L922 246 L949 259 L918 300 L889 296Z',
    'M827 354 L708 449 L715 454 L833 360Z',
    'M689 460 Q704 421 726 426 L736 441 L696 478Z',
    'M829 361 L862 427 L872 423 L840 357Z',
    'M844 404 Q853 388 870 396 L895 439 L860 446Z',
  ],[],rect);
  const metal=await soften(hardware,1.1);
  // The diagonal is slightly offset in the cabinet renders. Keep each
  // render's own arm and blend into the fixed centre of the pendant.
  const arm=await soften(await matte(['M819 349 L687 458 L712 485 L837 363Z'],[],rect),3);
  const bulbs=[[647,353],[952,244],[1068,393],[876,445],[686,475]];
  for(let y=0;y<height;y++)for(let x=172;x<1976;x++){
    const i=y*width+x,p=(y+top)*W+x+left;
    if(x>=535 && x<1170){
      // Protect the lamp in both masks. The translucent parts of the
      // globes still show the chosen cabinet colour and the white ceiling.
      let transmission=1-metal[i]/255;
      for(const [cx,cy] of bulbs){
        const d2=(x-cx)**2+(y-cy)**2;
        if(d2<8100) transmission*=1-Math.exp(-d2/1150);
      }
      const joint=Math.min(1,Math.max(0,(x-710)/42),Math.max(0,(826-x)/13))*arm[i]/255;
      front[p]=Math.round(boundary[i]*transmission*(1-joint)+255*joint);
      alpha[p]=Math.round((255-boundary[i])*transmission);
    }else if(y<480){
      alpha[p]=255-front[p];
    }
  }
  await sharp(front,{raw:{width:W,height:H,channels:1}}).toColourspace('b-w').png({compressionLevel:9}).toFile(path);
}

// Trace the actual suite panorama at HD resolution. The old paint mask
// includes parts of the headboard, so replace its coverage in this area
// instead of adding to it. The origin is (2490, 850) on the sphere.
async function suiteBedWall(alpha) {
  const rect={left:-824,top:-140,width:2380,height:1230};
  const {left,top,width,height}=rect;
  const wall=await matte([
    // Follow the ceiling and window reveal between the two curtains,
    // then the bedside table, upholstered bed, wardrobe and door frame.
    `M-824 -140 H1556 V-70 L1534 -89 V-100 L1395 -44 L1393 123
     Q1184 188 970 281 L971 921 L945 909
     Q942 560 945 216 L933 195 L894 218
     C893 380 887 520 888 868 L850 842 V761 L820 748
     L719 747 L718 756 L700 733 L699 593
     Q696 590 677 590 Q601 591 450 591 Q315 591 227 593
     Q224 593 224 597 V680 L218 686 L223 696 L224 721
     Q222 733 213 744 L207 745 L199 753 L146 797
     L125 814 L120 824 L104 837 L87.5 845
     L88 365 L85 361 L87.5 358 V253
     Q-139 91 -330 -17 Q-416 24 -495 67
     Q-499 180 -497.5 1040 L-495 1069 L-528 1078 L-527 185
     Q-605 169 -683.5 158 V29 L-708 21 Q-770 54 -824 86Z`
  ],[
    // Leave the light cast on the wall between the shade, stem and plant.
    `M729 695 Q731 660 735 630 Q764 625 796 630 Q802 660 805 695
     Q792 698 769.5 698 L770 744 L785 748 V753 H744 V748
     L766 744 L766.5 698 Q745 698 729 695Z`,
    `M792 750 Q791 740 794 726 L799 724 L796 715 L802 715
     Q803 708 810 711 L811 725 Q819 723 815 734 L818 735 L818 751Z`
  ],rect);
  for(let y=0;y<height;y++){
    wall.copy(alpha,(850+top+y)*W+2490+left,y*width,(y+1)*width);
  }
}

async function wallMask(scene,{source,crop}) {
  if(source)return sharp(root+'/'+source).resize(W,H).extractChannel(0).raw().toBuffer();
  // Only the pre-existing alpha channel is used, never the finish colour.
  const path=root+'/ia/'+scene+'/atelier/wall-paint--paint-sloop.webp';
  const [top,height]=crop;
  return sharp(path).extend({top,bottom:H-top-height,background:'#00000000'}).extractChannel(3).raw().toBuffer();
}
for(const scene of [...Object.keys(rooms),'banho_suite']){
  if(process.argv[2] && scene!==process.argv[2])continue;
  const spec=rooms[scene];
  const alpha=spec ? await wallMask(scene,spec) : await matte(...suiteCeiling);
  if(spec){
    const ceiling=await shape(svg(spec.ceiling)+(spec.returns||'').split(/ (?=M)/).map(p=>svg(p)).join('')+spec.protect.split(/ (?=M)/).map(p=>svg(p,'black')).join(''));
    for(let i=0;i<alpha.length;i++)alpha[i]=Math.max(alpha[i],ceiling[i]);
    if(scene==='cozinha')await kitchenPendant(alpha);
    if(scene==='suite'){
      await suiteBedWall(alpha);
      // The old low-resolution paint stopped short of the hinge stile.
      // Carry plaster to its measured arris without painting the frame.
      for(let y=963;y<2001;y++){
        const dy=y-822;
        const edge=1460+(dy<163?46:dy<389?41.5+(dy-163)*1.5/226:43+2*Math.max(0,dy-980)/199);
        for(let x=1490;x<edge;x++)alpha[y*W+x]=Math.round(255*Math.min(1,edge-x));
      }
      // Between the narrow leaves and the two stems the wall is visible.
      const rect={left:990,top:1120,width:500,height:790};
      const rgb=await sharp(root+'/hd/suite.webp').extract(rect).removeAlpha().raw().toBuffer();
      for(let y=0;y<rect.height;y++)for(let x=0;x<rect.width;x++){
        const p=(y*rect.width+x)*3, l=rgb[p+1];
        const shade=Math.min(1,Math.max(0,(l-68)/45));
        const wood=Math.min(1,Math.max(0,(rgb[p]-l-39)/18));
        alpha[(rect.top+y)*W+x+rect.left]=Math.round(255*(x>468 && l>88 ? 1 : shade*(1-wood)));
      }
    }
  }
  // The pole is a single point in the sphere. The light reveal cannot
  // interrupt the finish at the very top of the equirectangular image.
  alpha.fill(255,0,10*W);
  const {size}=await sharp(alpha,{raw:{width:W,height:H,channels:1}})
    .resize(W/2,H/2).greyscale().png({compressionLevel:9}).toFile(dir+'/'+scene+'.png');
  console.log(scene,Math.round(size/1024)+' KiB');
}
