// node scripts/newcastle-floor.mjs [suite cozinha ...]
// Sample the manufacturer's four Newcastle planks in the project catalogue.
// This is an offline UV atlas. The browser only requests the chosen view.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import sharp from 'sharp';

const id='floor-newcastle', part='floor-dry';
const json=name=>JSON.parse(readFileSync('data/'+name+'.json','utf8'));
const variants=json('variants'), kitchen=json('ia-variants').cozinha['sala/floor-dry'];
const mix=(a,b,t)=>a+(b-a)*t;
async function atlas(){
  const product=json('products').find(p=>p.id===id);
  const {data,info}=await sharp(product.image.replace('assets/','public/catalog/')).removeAlpha().raw().toBuffer({resolveWithObject:true});
  // Outer corners of each top face in the 1440 px catalogue view, excluding
  // the tongue, bevel and cast shadow. Interpolate each face independently.
  const boards=[
    [[384,347],[520,292],[1434,720],[1294,796]],
    [[328,453],[472,396],[1433,868],[1282,953]],
    [[83,466],[235,406],[1141,882],[982,963]],
    [[3,577],[160,514],[1104,1037],[933,1129]],
  ];
  const sample=(face,u,v,out,p,gain)=>{
    const at=k=>mix(mix(face[0][k],face[1][k],v),mix(face[3][k],face[2][k],v),u)*info.width/1440;
    const x=at(0),y=at(1),a=Math.floor(x),b=Math.floor(y),q=3*(b*info.width+a),r=q+3*info.width;
    for(let k=0;k<3;k++){
      const c=mix(mix(data[q+k],data[q+3+k],x-a),mix(data[r+k],data[r+3+k],x-a),y-b);
      out[p+k]=Math.round(Math.min(255,c*gain));
    }
  };
  // Three board lengths per row, multi-row stagger. Vary direction and
  // start positions, with continuous joins across all four atlas edges.
  const length=1024,depth=154,width=3*length,height=12*depth;
  const pixels=Buffer.alloc(width*height*3);
  const offsets=[.23,.84,.48,.12,.58,.94,.33,.74,.39,.02,.57,.91];
  for(let y=0;y<height;y++){
    const row=Math.floor((y+31)/depth)%12,dy=(y+31)%depth;
    for(let x=0;x<width;x++){
      const l=(x+Math.round(length*offsets[row]))%width;
      const col=Math.floor(l/length),dx=l%length;
      const i=(row*3+col*(row%2?1:3)+Math.floor(row/4))%4;
      const u=(dx+.5)/length,v=(dy+.5)/depth,rev=(row+col)%2;
      const bevel=dx===0||dy===0?.73:dx===1||dy===1?1.044:1;
      const gain=bevel*(1+.023*Math.sin(5.1*row+1.9*col));
      sample(boards[i],.01+.98*(rev?1-u:u),.042+.916*(rev?1-v:v),pixels,(y*width+x)*3,gain);
    }
  }
  await sharp(pixels,{raw:{width,height,channels:3}}).jpeg({quality:96,chromaSubsampling:'4:4:4'}).toFile('public/textures/'+id+'.jpg');
  // Approximate scale for the simulation, in metres.
  writeFileSync('public/textures/'+id+'.json',JSON.stringify({w:3.84,h:2.304})+'\n');
}

// Paths are measured from row 425 of the 1774 px panorama. Rasterise at
// full panorama resolution, with anti-aliasing along furniture silhouettes.
const outlines={
  suite:[
    // Bathroom threshold, plant, door, wardrobe, rug and the balcony.
    'M0 349 Q150 347 280 281 L295 274 Q333 242 359 199 L365 218 Q368 227 393 227 Q413 227 417 219 L424 191 L471 191 L548 250 L556 249 L556 130 L581 147 L581 160 L597 170 L614 166 L666 190 Q704 169 757 132 L735 166 L732 171 Q691 205 643 233 Q749 260 879 261 Q973 262 1069 251 Q1143 242 1190 232 L1190 229 L1089 173 L1083 176 Q1075 146 1057 127 L1069 125 Q1124 166 1194 194 L1194 203 L1203 203 L1205 207 L1212 207 L1214 210 L1220 210 L1222 213 L1226 213 L1226 217 L1236 222 '+
    // Curved underside of the armchair, including both feet.
    'L1224 229 Q1219 231 1221 251 Q1222 258 1241 270 L1237 288 Q1238 293 1247 290 L1254 277 Q1337 314 1438 327 L1446 345 Q1451 351 1466 347 L1459 326 Q1476 326 1482 318 Q1489 321 1493 315 Q1501 296 1504 248 Q1572 327 1729 349 L1774 349 L1774 462 H0 Z',
  ],
  sala_jantar:[
    // Outside edges from the skirting round the sideboard and the table.
    'M0 360 L84 340 Q206 379 389 361 Q503 400 635 409 Q683 383 697 167 L703 167 L705 174 Q716 178 725 174 L728 152 Q805 151 861 137 L861 132 L896 146 L915 140 L914 104 Q1026 127 1159 139 L1162 123 L1224 123 L1241 158 L1245 183 C1270 234 1292 286 1353 322 C1447 380 1608 375 1774 353 V462 H0 Z',
    // Seats and apron.
    'M852 113 L914 118 L917 99 L977 111 L978 141 L1014 153 L1017 168 L972 184 L917 162 L915 143 L894 148 L855 132 Z',
    'M1014 125 L1110 135 L1110 166 L1130 169 Q1133 173 1107 214 L1104 217 L1019 198 Z',
    'M1176 119 L1232 115 L1241 154 L1174 155 Z',
  ],
  sala:[
    'M0 396 C200 383 366 315 503 173 L519 172 L519 168 L631 165 L734 151 L792 145 L807 132 L805 99 L824 103 L899 80 L1006 74 L986 75 L983 90 L981 75 L958 75 L958 94 L954 94 L954 75 L952 98 L916 111 L916 160 L1099 225 L1139 232 L1145 225 L1147 184 C1204 423 1552 427 1774 382 V462 H0 Z',
    'M542 174 L741 150 L798 135 L917 163 L920 189 L1098 224 C1079 405 1039 447 848 447 C628 447 573 438 542 174 Z',
    'M895 78 L889 116 L892 116 L899 84 L903 84 L903 105 L906 105 L908 84 L912 84 L912 110 L917 110 L917 85 L921 85 L921 110 L926 110 L926 84 L933 104 L960 94 L960 74 Z',
  ],
  sala_jantar_posicao2:[
    'M0 350 C218 400 384 302 496 132 L645 136 L1035 103 L1092 103 L1152 188 L1229 279 L1269 264 Q1365 224 1391 183 L1404 168 L1448 118 L1460 118 L1471 98 L1472 85 L1489 58 L1505 58 L1511 73 L1539 74 L1539 98 L1564 98 L1575 135 L1582 135 L1598 183 L1601 183 C1643 265 1695 324 1774 350 V462 H0 Z',
    // Curved table, chair backs, legs and the upholstered chair nearest the camera.
    'M601 87 L1062 103 L1130 313 L1127 320 L1104 321 L1101 341 L1089 340 L1091 321 L1004 314 L1004 356 L979 356 L980 310 Q761 287 601 87 Z',
    'M522 93 L617 105 L618 159 L611 160 L615 166 L635 164 L637 122 L646 125 L646 197 L650 216 L645 219 L647 230 L636 230 L633 220 L624 221 L626 233 L620 234 L618 222 L568 228 L572 243 L669 227 L746 293 Q755 305 741 320 L753 373 L738 377 L720 329 L568 359 Q554 388 541 405 L527 404 L545 357 L537 355 L530 325 L521 325 L529 291 L520 282 L526 264 L521 198 L524 171 Z',
    'M1088 193 L1150 186 L1153 111 L1226 112 L1220 248 L1227 307 L1219 307 L1203 255 L1114 274 Z',
    'M585 359 Q592 343 649 345 L716 377 C893 339 789 313 926 344 L1087 357 Q1100 360 1108 377 Q1115 391 1144 414 Q1262 412 1265 442 C1176 458 860 452 723 442 Q590 433 585 359 Z',
  ],
  sotao_bilhar:[
    'M0 263 Q141 257 288 178 L317 185 L354 150 L354 144 Q463 159 573 135 L574 150 L589 158 L589 179 L611 192 Q530 220 435 227 C451 321 469 377 535 402 C650 453 1067 442 1185 417 C1288 398 1331 363 1356 219 Q1278 216 1185 192 L1212 175 L1212 155 L1226 145 L1226 138 Q1340 153 1435 139 C1531 208 1651 261 1774 263 V462 H0 Z',
  ],
  sotao_chegada:[
    // Preserve the rail and the lower hallway. Trace both stair flights.
    'M0 401 Q237 401 334 315 Q404 329 473 325 L473 316 L535 310 L535 299 L589 289 L589 277 L633 263 L633 247 L669 232 L669 216 L696 201 L696 184 L719 171 L719 154 L737 140 L737 125 L752 116 L752 101 L757 100 L857 109 Q841 211 809 310 Q780 395 666 417 L666 435 L777 446 L1034 448 L991 438 L991 429 L1008 428 C943 410 912 379 899 286 L987 277 L993 284 L998 284 L1005 292 L1012 291 L1021 300 L1027 299 L1041 309 L1048 307 L1066 318 L1074 316 L1100 328 L1108 325 L1145 337 L1155 333 L1207 344 L1213 338 Q1329 355 1459 334 Q1540 399 1774 401 V462 H0 Z',
  ],
};
// Table and chair feet in the dining view. Keep the floor between the
// legs, even when they are only a few pixels apart in the smaller view.
const feet=[
  [865,132,862,177,5],[894,144,893,197,6],[906,143,907,165,3],
  [919,161,915,216,7],[933,168,933,179,4],[962,181,962,194,5],
  [970,182,969,241,8],[1008,155,1014,211,7],[1028,201,1019,257,8],
  [1058,208,1058,223,5],[1100,215,1106,278,9],[1124,178,1127,235,6],
  [1136,137,1134,211,9],[1154,138,1154,157,4],[1180,154,1174,206,5],
  [1229,154,1233,180,4],[1235,154,1241,206,5],[994,115,993,143,5],
];
function leg([x,y,a,b,w]){
  return 'M'+(x-w/2)+' '+y+' L'+(a-w*.43)+' '+b+' h'+w*.86+' L'+(x+w/2)+' '+y+' Z';
}
async function mask(scene,name){
  const filename='public/pano/masks/'+scene+'/'+name+'.png';
  const [ground,...objects]=outlines[scene];
  if(scene==='sala_jantar')objects.push(...feet.map(leg));
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="5760" height="2880" viewBox="0 -425 1774 887">'+
    '<rect y="-425" width="1774" height="887"/><path fill="white" d="'+ground+'"/>'+
    objects.map(d=>'<path d="'+d+'"/>').join('')+'</svg>';
  await sharp(Buffer.from(svg)).extractChannel(0).png({compressionLevel:9}).toFile(filename);
  return filename;
}

const settings={
  suite:[90,.345],cozinha:[65,.36],sala_jantar:[90,.285],
  sotao_bilhar:[90,.30],sotao_chegada:[0,.295],sala:[90,.32],sala_jantar_posicao2:[90,.37],
};
await atlas();
const scenes=process.argv.slice(2);
for(const scene of scenes.length?scenes:Object.keys(settings)){
  const [angle,albedo]=settings[scene],isKitchen=scene==='cozinha';
  const spec=variants[scene],index=spec?.parts[part].renders[id];
  const name=isKitchen?kitchen.mask:part+'@'+index+(scene==='suite'?'-suite':'');
  const file=isKitchen?'public/pano/details/cozinha-floor-mask-v5.png':await mask(scene,name);
  const asset=isKitchen?kitchen.images[id]:spec.images[index-1];
  execFileSync(process.execPath,['scripts/texture-render.mjs',scene,isKitchen?'sala/floor-dry':part,'floor',id],{
    stdio:'inherit',env:{...process.env,MASK:name,MASKHD:file,ASSET:asset,
      BASEHD:isKitchen?'public/pano/hd/cozinha-natural-v5.webp':'public/pano/hd/'+scene+'.webp',
      ANGLE:String(angle),SIG:'3',FLOOR_ALBEDO:String(albedo),FLOOR_LIGHT:'1.07,1,0.92',
      FLOOR_CONTACT:'1',FLOOR_STEPS:scene==='sotao_chegada'?'1':'0',QUALITY:'94',LAYER:'1'},
  });
}
