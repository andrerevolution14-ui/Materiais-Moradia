/* Rebuild the kitchen's three continuous floor finishes.
   node scripts/kitchen-floor.mjs
   Original panoramas, furniture and prior variants remain available. */
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';

// Recreate the aligned lighting source and shared furniture/floor contours.
execFileSync(process.execPath, ['scripts/kitchen-detail.mjs'], {stdio:'inherit'});
execFileSync(process.execPath, ['scripts/texture-render.mjs', 'cozinha', 'sala/floor-dry', 'floor',
  'junia-nat340', 'floor-lagos', 'floor-okera'], {
  stdio: 'inherit',
  env: {...process.env, MASK: 'ia--sala--floor-dry',
    MASKHD: 'public/pano/masks/cozinha/ia--sala--floor-dry-detail-v4.png',
    // Lighting comes from the same restored photograph as the furniture,
    // including the contact shadows outside the new leg silhouettes.
    BASEHD: 'work/cozinha-natural/detail-projected.webp',
    SUFFIX: '-natural-v4', ANGLE: '65', SIG: '3', FLOOR_ALBEDO: '0.36',
    TEXTURES: JSON.stringify({'floor-lagos':'floor-lagos-ref-v4'}),
    FLOOR_LIGHT: '1.12,1,0.82', FLOOR_CONTACT: '1', QUALITY: '94', LAYER: '1'},
});

const path = 'data/ia-variants.json';
const variants = JSON.parse(readFileSync(path, 'utf8'));
const floor = variants.cozinha['sala/floor-dry'];
// The unselected view needs the same repair, without recording a customer choice.
floor.none = floor.images['junia-nat340'];
writeFileSync(path, JSON.stringify(variants, null, 1) + '\n');
