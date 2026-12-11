/* Rebuild the kitchen's three continuous floor finishes.
   node scripts/kitchen-floor.mjs
   Original panoramas, furniture and prior variants remain available. */
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';

execFileSync(process.execPath, ['scripts/texture-render.mjs', 'cozinha', 'sala/floor-dry', 'floor',
  'junia-nat340', 'floor-lagos', 'floor-okera'], {
  stdio: 'inherit',
  env: {...process.env, MASK: 'ia--sala--floor-dry',
    MASKHD: 'public/pano/masks/cozinha/ia--sala--floor-dry.png',
    SUFFIX: '-plano-v2', ANGLE: '65', SIG: '8', FLOOR_ALBEDO: '0.36',
    FLOOR_LIGHT: '1.12,1,0.82', LAYER: '1'},
});

const path = 'data/ia-variants.json';
const variants = JSON.parse(readFileSync(path, 'utf8'));
const floor = variants.cozinha['sala/floor-dry'];
// The unselected view needs the same repair, without recording a customer choice.
floor.none = floor.images['junia-nat340'];
writeFileSync(path, JSON.stringify(variants, null, 1) + '\n');
