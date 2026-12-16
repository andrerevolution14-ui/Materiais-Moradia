import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {wetTiles} from '../lib/materials.js';
import sharp from 'sharp';
import {alignWcWall,wallY} from '../lib/wcSocial.js';

const root = new URL('../public/', import.meta.url);
const data = JSON.parse(await readFile(new URL('../data/ia-variants.json',import.meta.url)));
const floor = data.wc_social['floor-wet'];

// Sample the rendered files in floor coordinates, in metres from the Urban
// Bege grout origin. A seam is darker than the tile faces 12 mm either side.
function groutContrast(pixels, width, axis, distance) {
  const focal = 800 / Math.tan(115*Math.PI/360);
  const sample = (a,b) => {
    const u = 696-799.5 + (5*(a-.13)+12*b)*focal/(13*1.5);
    const v = 620-799.5 + (12*(a-.13)-5*b)*focal/(13*1.5);
    const x = Math.floor(width*(.5+Math.atan2(u,-v)/(2*Math.PI)));
    const y = Math.floor(width/2*(.5+Math.atan2(focal,Math.hypot(u,v))/Math.PI));
    return pixels[y*width+x];
  };
  let score = 0;
  for (let i=0; i<160; i++) {
    const at = delta => axis==='column' ? sample(distance+delta,.11+.41*i/160)
      : sample(-.11+.70*i/160,distance+delta);
    score += (at(-.012)+at(.012))/2 - (at(-.001)+at(0)+at(.001))/3;
  }
  return score/160;
}

test('WC social uses the catalogue grid for each floor finish in preview and HD',async()=>{
  for (const [product,path] of Object.entries(floor.images)) for (const hd of [false,true]) {
    const url = hd ? path.replace('/pano/','/pano/hd/') : path;
    const {data,info} = await sharp(new URL(url.slice(1),root).pathname)
      .greyscale().raw().toBuffer({resolveWithObject:true});
    for (const axis of ['column','row']) {
      const label = product+' '+info.width+' '+axis;
      const contrast = d => groutContrast(data,info.width,axis,d);
      const spacing=axis==='column'?wetTiles[product].w:wetTiles[product].h;
      // The return is shorter than 90 cm. Check for no additional
      // cuts in it and measure the through-joint on the longer axis.
      if(axis==='row'){
        for(const v of [.25,.4,.6])assert.ok(Math.abs(contrast(v))<6,label+' unexpected joint at '+v);
        continue;
      }
      const seam=spacing===.9?spacing:0;
      assert.ok(contrast(seam)*(product==='piso-marquina'?-1:1)>2,label+' joint '+seam+' contrast '+contrast(seam));
      const middle=Math.min(spacing*.5,.4);
      assert.ok(contrast(middle)<6,label+' extra joint at '+middle);
    }
  }
});

test('WC social ceramic follows the wall and keeps the sanitary fittings clear', async () => {
  const file = new URL('pano/masks/wc_social/'+floor.mask+'.png',root);
  const {data:alpha, info} = await sharp(file.pathname).extractChannel(0).raw().toBuffer({resolveWithObject:true});
  assert.equal(info.width,5760);
  const at = (x,y) => alpha[y*info.width+x];
  for (const [label,x,y] of [
    ['pan underside',2720,2322], ['roll',2538,2261], ['vanity',3600,2483],
    ['door',5381,2670], ['marble wall',2377,2521],
    ['seat lip',2917,2125], ['pan base',2665,2322], ['door frame',5455,2681],
    ['wall at 0°',0,2747], ['wall at 360°',5759,2747],
  ]) assert.equal(at(x,y),0,label);
  for (const [label,x,y] of [
    ['wall perimeter',2427,2531],['under WC',2687,2411],
    ['vanity shadow',3307,2501],['nadir',5040,2878],
    ['rim outside',2917,2208],['right curve',2900,2257],['lower curve',2890,2268],
    ['under pan edge',2850,2299],['lower right',2830,2312],
    ['floor at 0°',0,2761],['floor at 360°',5759,2761],
  ]) assert.equal(at(x,y),255,label);
  for (const x of [0,100,500,1200,1800,2300,5640,5700,5759]) {
    let y = info.height-1;
    while (y>2048 && at(x,y)>127) y--;
    const yaw = 2*Math.PI*((x+.5)/info.width-.5);
    const r = (800/Math.tan(115*Math.PI/360))/Math.tan(((y+1)/info.height-.5)*Math.PI);
    const u = 799.5+r*Math.sin(yaw), v = 799.5-r*Math.cos(yaw);
    assert.ok(Math.abs((u-696)*12-(v-620)*5)/13 < .36, 'straight wall at '+x);
  }
  assert.equal(floor.none,floor.images['urban-bege-60']);
  for (const path of Object.values(floor.images)) for (const width of [1774,5760]) {
    const url = width===5760 ? path.replace('/pano/','/pano/hd/') : path;
    const {width:w,height:h} = await sharp(new URL(url.slice(1),root).pathname).metadata();
    assert.deepEqual([w,h],[width,width/2]);
  }
});

test('WC panorama seam extends only the wall into the gap at each resolution',()=>{
  for (const width of [1774,4096,5760]) {
    const scale=width/5760, seam=wallY(.5/scale)*scale;
    const ctx={
      getImageData(x,y,w,h) {
        const data = new Uint8ClampedArray(w*h*4).fill(255);
        data.fill(125,0,Math.floor(seam-y-15*scale)*w*4);
        return {width:w, data};
      },
      putImageData({width:w,data},x,y) {
        const sample = offset => data[(Math.floor(seam)-y+offset)*w*4];
        assert.equal(sample(-1),125,'wall covers old floor at '+width);
        assert.equal(sample(2),255,'floor preserved at '+width);
      }
    };
    alignWcWall(ctx,width,width/2);
  }
});
