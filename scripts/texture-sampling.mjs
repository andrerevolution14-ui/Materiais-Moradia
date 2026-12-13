// Shared by the photographic material renders and the dining room overlays.
import sharp from 'sharp';
import {readFileSync} from 'node:fs';

export const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
export const srgb = v => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };

// ---- textura com pirâmide de mip (para não cintilar ao longe)
export async function loadTex(id) {
  const meta = JSON.parse(readFileSync(`public/textures/${id}.json`, 'utf8'));
  let img = sharp(`public/textures/${id}.jpg`).removeAlpha(), {width: w0, height: h0} = await img.metadata();
  const levels = [];
  for (let w = w0, h = h0; w >= 8 && h >= 8; w >>= 1, h >>= 1) {
    const d = await sharp(`public/textures/${id}.jpg`).removeAlpha().resize(w, h).raw().toBuffer(), f = new Float32Array(w * h * 3);
    for (let i = 0; i < f.length; i++) f[i] = lin[d[i]];
    levels.push({w, h, f});
  }
  return {meta, levels};
}
function sampleLevel(L, u, v, wrap = true) {
  if (wrap) { u -= Math.floor(u); v -= Math.floor(v); } else { u = Math.min(0.9999, Math.max(0, u)); v = Math.min(0.9999, Math.max(0, v)); }
  const x = u * L.w - 0.5, y = v * L.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (xx, yy, k) => { xx = ((xx % L.w) + L.w) % L.w; yy = wrap ? ((yy % L.h) + L.h) % L.h : Math.min(L.h - 1, Math.max(0, yy)); return L.f[(yy * L.w + xx) * 3 + k]; };
  const o = [0, 0, 0];
  for (let k = 0; k < 3; k++) o[k] = (at(x0, y0, k) * (1 - fx) + at(x0 + 1, y0, k) * fx) * (1 - fy) + (at(x0, y0 + 1, k) * (1 - fx) + at(x0 + 1, y0 + 1, k) * fx) * fy;
  return o;
}
export function sample(T, u, v, texels, wrap = true) {
  const lod = Math.max(0, Math.min(T.levels.length - 1, Math.log2(Math.max(1, texels))));
  const lo = Math.floor(lod), hi = Math.min(lo + 1, T.levels.length - 1), f = lod - lo;
  const a = sampleLevel(T.levels[lo], u, v, wrap);
  if (!f) return a;
  const b = sampleLevel(T.levels[hi], u, v, wrap);
  return a.map((v, k) => v * (1 - f) + b[k] * f);
}
// The floor footprint is elongated at grazing angles. Isotropic mip selection
// blurs the grain in both directions. Filter only along its actual long axis.
function sampleFloor(T, u, v, dx, dy) {
  const W = T.levels[0].w, H = T.levels[0].h;
  const ax = dx[0] * W, ay = dx[1] * H, bx = dy[0] * W, by = dy[1] * H;
  const xx = ax * ax + bx * bx, yy = ay * ay + by * by, xy = ax * ay + bx * by;
  const major = Math.sqrt(Math.max(0, (xx + yy + Math.hypot(xx - yy, 2 * xy)) / 2));
  const minor = Math.abs(ax * by - ay * bx) / Math.max(major, 1e-8);
  const footprint = Math.max(1, minor, major / 8), taps = Math.max(1, Math.min(8, Math.ceil(major / footprint)));
  if (taps === 1) return sample(T, u, v, footprint);
  const angle = .5 * Math.atan2(2 * xy, xx - yy), du = Math.cos(angle) * major / W, dv = Math.sin(angle) * major / H;
  const color = [0, 0, 0];
  for (let i = 0; i < taps; i++) {
    const offset = (i + .5) / taps - .5, c = sample(T, u + du * offset, v + dv * offset, footprint);
    for (let k = 0; k < 3; k++) color[k] += c[k] / taps;
  }
  return color;
}

// U runs along the boards, V across them. Differentiate the two axes on
// the ground plane so the grain and joints stay sharp towards the horizon.
export function sampleGround(texture,u,v,originU,originV,eye,step) {
  const {w,h}=texture.meta;
  const x=u-originU, y=v-originV, r=Math.hypot(x,y);
  const radial=step*(r*r+eye*eye)/(eye*Math.max(r,1e-8));
  return sampleFloor(texture,u/w,v/h,[y*step/w,-x*step/h],[x*radial/w,y*radial/h]);
}
