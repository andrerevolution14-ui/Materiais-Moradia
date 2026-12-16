// Run from the project root. Provide the original artwork as the first argument
// to refresh the web photo. The icon outlines are shared by every size.
import {readFileSync,writeFileSync} from 'node:fs';
import sharp from 'sharp';
const svg=readFileSync('public/icon.svg','utf8');
const raster=(size,square=false)=>sharp(Buffer.from(square?svg.replace('rx="13"','rx="0"'):svg),{density:720})
  .resize(size,size).png().toBuffer();
for(const size of [180,192,512]){
  const name=size===180?'apple-touch-icon':'icon-'+size;
  writeFileSync('public/icons/'+name+'.png',await raster(size,true));
}
const sizes=[16,32,48,64];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);
header.writeUInt16LE(sizes.length,4);
const images=[];
let offset=header.length;
for(const [i,size] of sizes.entries()){
  const png=await raster(size),entry=6+i*16;
  header[entry]=header[entry+1]=size;
  header.writeUInt16LE(1,entry+4);
  header.writeUInt16LE(32,entry+6);
  header.writeUInt32LE(png.length,entry+8);
  header.writeUInt32LE(offset,entry+12);
  images.push(png);
  offset+=png.length;
}
writeFileSync('public/favicon.ico',Buffer.concat([header,...images]));
const photo='public/atelier-materiais.webp';
if(process.argv[2])await sharp(process.argv[2]).resize(1536,1024).webp({quality:90}).toFile(photo);
const typography=Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="shade" x1="0%" y1="100%" x2="83%" y2="18%">
    <stop stop-color="#15100d" stop-opacity=".85"/><stop offset="1" stop-color="#15100d" stop-opacity="0"/>
  </linearGradient></defs>
  <rect width="1200" height="630" fill="url(#shade)"/>
  <g fill="#fffbf6">
    <text x="64" y="431" font-family="Helvetica, sans-serif" font-size="24" letter-spacing="8">DOMAINE</text>
    <text x="246" y="432" font-family="Georgia, serif" font-style="italic" font-size="34">XXV</text>
    <text x="60" y="522" font-family="Georgia, serif" font-size="68">Escolha de materiais</text>
    <text x="64" y="573" font-family="Helvetica, sans-serif" font-size="20" letter-spacing="3">OLIVEIRINHA · AVEIRO</text>
  </g>
</svg>`);
await sharp(photo).resize(1200,630).composite([{input:typography}])
  .jpeg({quality:90,mozjpeg:true}).toFile('public/domaine-xxv-materiais.jpg');
