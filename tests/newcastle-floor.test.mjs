import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';

const json = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const asset = path => sharp(new URL('../public' + path, import.meta.url).pathname);
const part = 'floor-dry', id = 'floor-newcastle';
const views = json('variants');
const mask = scene => '/pano/masks/' + scene + '/floor-dry@' +
  views[scene].parts[part].renders[id] + (scene === 'suite' ? '-suite' : '') + '.png';

test('Newcastle replaces Lagos across the dry floor options and has both image sizes', async () => {
  const options = json('scope').options[part];
  const laminates=options.filter(key=>!key.startsWith('vinil-'));
  assert.deepEqual(laminates, ['junia-nat340', id, 'floor-okera']);
  const product = json('products').find(p => p.id === id);
  assert.equal(product.part, part);
  await asset(product.thumb.replace('assets/', '/catalog/')).metadata();
  const kitchen = json('ia-variants').cozinha['sala/floor-dry'];
  assert.deepEqual(Object.keys(kitchen.images).sort(), [...options].sort());
  const files = [kitchen.images[id]];
  for (const scene of ['suite', 'sala_jantar', 'sala', 'sala_jantar_posicao2', 'sotao_bilhar', 'sotao_chegada']) {
    const {parts, images} = views[scene];
    const {base, renders} = parts[part];
    assert.deepEqual([base, ...Object.keys(renders)].sort(), [...laminates].sort());
    files.push(images[renders[id] - 1]);
    assert.equal((await asset(mask(scene)).metadata()).width, 5760);
  }
  for (const path of files) {
    assert.match(path, /floor-newcastle/);
    for (const [file, size] of [[path, 1774], [path.replace('/pano/', '/pano/hd/'), 5760]]) {
      const {width, height} = await asset(file).metadata();
      assert.deepEqual([width, height], [size, size / 2], file);
    }
  }
});

test('Newcastle masks keep the furniture, stair rail and rugs out of the floor', async () => {
  // Landmarks on the lower 462 rows of the 1774 px panoramas.
  for (const [scene, protectedPoints, floorPoints] of [
    ['suite', [[105,277],[386,211],[511,202],[690,153],[850,233],[1244,283],[1348,273],[1456,341]],
      [[322,285],[453,225],[595,213],[841,290],[1045,342],[1289,325],[1565,360]]],
    ['sala_jantar', [[550,287],[881,122],[893,181],[969,222],[1105,267],[1312,244]],
      [[745,236],[883,170],[995,209],[1173,248],[1456,398]]],
    ['sotao_chegada', [[844,256],[884,357],[944,218]], [[579,348],[757,204],[1056,361]]],
    ['sotao_bilhar', [[315,172],[650,300],[1000,380]], [[314,254],[1123,449],[1462,299]]],
  ]) {
    const pixels = await asset(mask(scene)).resize(1774,887).extractChannel(0).raw().toBuffer();
    const at = (x, y) => pixels[(425 + y) * 1774 + x];
    for (const [x,y] of protectedPoints) assert.ok(at(x,y) < 10, scene + ' object ' + [x,y]);
    for (const [x,y] of floorPoints) assert.ok(at(x,y) > 245, scene + ' floor ' + [x,y]);
    assert.ok(pixels.subarray(-1774).every(v => v > 245), scene + ' nadir');
  }
});
