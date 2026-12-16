import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {Box3,Plane,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {splitSurfaces} from '../lib/modelSurfaces.js';
import {modelFinish,meshPart} from '../lib/modelFinishes.js';
import {fixtures} from '../lib/modelFixtures.js';
import {basinModels,bathroomPatch,bathroomRect} from '../lib/suiteBathroom.js';
import {mainBathRect} from '../lib/mainBathroom.js';
import {wcBasinPatch,wcBasinRect} from '../lib/wcSocial.js';
import {neutralPorcelain} from '../lib/bathroomLight.js';
import {atticProducts,atticRect,atticUrl} from '../lib/attic.js';
import {flight} from '../scripts/sotao-degraus.mjs';

test('3D · última régua nivelada com o piso e materiais independentes no modelo real',async()=>{
  const data=readFileSync('public/models/casa.glb');
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'');
  splitSurfaces(scene);
  const groups={};
  scene.traverse(m=>{
    if(!m.isMesh)return;
    const k=meshPart(m.userData,m.name);
    if(k)(groups[k]??=[]).push(m);
  });
  const steps=scene.getObjectByName('Degraus_sótão');
  const flooring=groups['sotao/floor-dry'];
  assert.ok(flooring.includes(steps));
  assert.ok(!flooring.some(m=>m.name.includes('ripa_vertical')));
  const height=Math.max(...flooring.filter(m=>m!==steps).map(m=>new Box3().setFromObject(m).max.y));
  const levels=new Set();
  let top=0;
  for(const i of steps.geometry.index.array){
    const p=new Vector3().fromBufferAttribute(steps.geometry.attributes.position,i).applyMatrix4(steps.matrixWorld);
    top=Math.max(top,p.y);levels.add(Math.floor((p.y-299.9)*.06));
  }
  assert.ok(Math.abs(height-top)<.02);
  assert.equal(levels.size,19);
  for(const room of ['wc-suite','wc-comum','wc-servico']){
    const key=room+'/basin',vanity=room+'/bath-furniture';
    const original=groups[key].find(m=>m.name.startsWith('Bloco_'));
    assert.ok(original);
    const niche=modelFinish('bath-furniture','movel-nicho');
    const reset=fixtures(scene,new Plane(),groups,{[vanity]:niche});
    assert.ok(original.visible&&original.parent.visible);
    reset();
    for(const id of Object.keys(basinModels)){
      const undo=fixtures(scene,new Plane(),groups,{[key]:modelFinish('basin',id),[vanity]:niche});
      assert.ok(!original.visible);
      const deck=scene.getObjectByName('Tampo contínuo');
      const cut=deck.geometry.parameters.shapes.holes;
      assert.equal(cut.length,basinModels[id].inset?1:0);
      assert.ok(scene.getObjectByName('Móvel de gaveta e nicho').children.length>=10);
      undo();
      assert.ok(original.visible&&!scene.getObjectByName('Cuba'));
    }
  }
});

test('As três faces da pedra permanecem neutras nas três casas de banho',async()=>{
  for(const [id,m] of Object.entries(basinModels))if(m.inset){
    const files=[
      [bathroomPatch('basin',id),bathroomRect('basin'),[[3050,1810],[3080,1911],[3735,1850]]],
      [wcBasinPatch(id),wcBasinRect,[[3110,1978],[3400,2181],[3712,2134]]],
      ['/pano/ia/wc_f2/atelier/basin--'+id+'.webp',mainBathRect('wc_f2','basin'),[[2220,1802],[2400,1883],[2650,1815]]],
    ];
    for(const [file,{left,top,width},samples] of files){
      const pixels=await sharp('public'+file).raw().toBuffer();
      for(const [x,y] of samples){
        const i=4*((y-top)*width+x-left),[r,g,b,a]=pixels.subarray(i,i+4);
        assert.ok(a>240&&g>110&&Math.max(r,g,b)-Math.min(r,g,b)<9,file+' '+[x,y,r,g,b,a]);
      }
    }
  }
  const porcelain=new Uint8ClampedArray([255,220,192,255,41,38,34,255]);
  neutralPorcelain(porcelain);
  assert.ok(porcelain[0]-porcelain[2]<6);
  assert.deepEqual([...porcelain.slice(4)],[41,38,34,255]);
});

test('Os seis pavimentos incluem os dois lanços e o patamar, sem cobrir o corrimão',async()=>{
  const scene='sotao_chegada',part='floor-dry';
  const {top,width}=atticRect(scene,part),images=new Set();
  assert.deepEqual(flight(-.2,3.7),[-.2*.58,3.7*.58,.58]);
  for(const product of atticProducts[part]){
    const pixels=await sharp('public'+atticUrl({scene,part,product})).raw().toBuffer();
    const at=(x,y)=>4*((Math.floor(y*5760/1640)-top)*width+Math.floor(x*5760/1640));
    for(const [x,y] of [[739,472],[759,531],[911,714]])assert.equal(pixels[at(x,y)+3],255,product);
    assert.equal(pixels[at(828,573)+3],0);
    images.add(pixels.subarray(at(759,531),at(759,531)+56).toString('hex'));
  }
  assert.equal(images.size,6);
});
