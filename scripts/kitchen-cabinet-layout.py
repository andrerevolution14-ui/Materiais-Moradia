"""Reproject the upper cabinet doors in the kitchen's registered panoramas.

Run from the repository root with Python, OpenCV, NumPy and Pillow.
"""
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image

PANOS = Path('public/pano')
WIDTH = 5760
LEFT, TOP, W, H = 2460, 940, 1090, 505
# The upper horizontal reveal fixes the wall's orientation in the panorama.
# Equal distances on this wall are not equal distances in panorama pixels.
NORMAL = .513
ENDS = [98, 1022]
X_GUIDE = [80, 98, 130, 170, 200, 250, 305, 400, 495, 620, 740, 900, 1022]
TOP_EDGE = [193, 188, 180, 169, 157, 145, 131, 111, 94, 78, 66, 56, 52]
BOTTOM_EDGE = [454, 453, 452, 451, 450, 448, 446, 443, 440, 438, 436, 435, 435]
LAMP_X = [80, 98, 110, 125, 140, 150, 160, 170, 180, 190, 200, 214]
LAMP_Y = [171, 181, 184, 185, 184, 182, 180, 175, 168, 160, 148, 112]

# Input front edges are measured on the individual registered photographs.
# The first sample is just inside the first full door, past the narrow filler.
PROFILES = {
    'cozinha-natural-v5': ([137, 307.4, 498.3, 742.6, 1022.5], 98, 1, 0, 0),
    'ia/cozinha/cabinet-front--kitchen-79941204-liso-v2':
        ([141, 303.7, 493.9, 740.6, 1021.6], 92, 0, -3, -5),
    'ia/cozinha/cabinet-front--kitchen-88491382':
        ([161, 307.3, 497.9, 743.2, 1022.5], 98, 2, 0, 0),
    'ia/cozinha/cabinet-front--kitchen-84269162-liso-v2':
        ([149, 306.7, 495.4, 741.4, 1020.7], 81, -1, -4, -5),
}


def plane(x):
    return np.tan(((LEFT + x + .5) / WIDTH - .5) * 2 * np.pi - NORMAL)


def pixel(u):
    return ((np.arctan(u) + NORMAL) / (2 * np.pi) + .5) * WIDTH - LEFT - .5


def smooth(value):
    t = np.clip(value, 0, 1)
    return t * t * (3 - 2 * t)


def line(x, heights):
    return np.interp(x, X_GUIDE, heights)


def lamp(x, shift):
    return np.interp(x, LAMP_X, LAMP_Y) + shift


def reface(source, profile):
    joints, old_left, top_shift, bottom_shift, lamp_shift = profile
    y, x = np.indices((H, W), dtype=np.float64)
    divisions = np.linspace(*plane(np.asarray(ENDS)), 5)
    sx = pixel(np.interp(plane(x), divisions, plane(np.array(joints))))
    upper = np.asarray(TOP_EDGE) + top_shift
    lower = np.asarray(BOTTOM_EDGE) + bottom_shift
    top, bottom = line(x, upper), line(x, lower)
    progress = (y-top)/(bottom-top)
    src_top, src_bottom = line(sx, upper), line(sx, lower)
    sy = src_top + progress*(src_bottom-src_top)

    # The pendant stands in front of the doors. If a donor lands on glass,
    # use grain from the same column a few pixels below its silhouette.
    donor_lamp = lamp(sx, lamp_shift)
    sy = np.where((sx<211) & (sy<donor_lamp+2), donor_lamp+2, sy)
    alpha = smooth((x-97.2)/1.4) * smooth((1022.5-x)/1.45)
    alpha *= smooth((y-top+1.25)/1.5) * smooth((bottom+3-y)/2.5)
    glass = np.where(x < 211, smooth((y-lamp(x,lamp_shift)-.5)/1.4), 1)
    alpha *= glass

    # Extend the perpendicular end panel up to the common corner. This also
    # removes the old vertical line left outside the front by two source renders.
    if old_left < ENDS[0]:
        side = (x > old_left-18) & (x < ENDS[0])
        distance = ENDS[0] - x
        side_x = old_left-3 - distance*(old_left-(old_left-18)-3)/(ENDS[0]-(old_left-18))
        sx = np.where(side, side_x, sx)
        sy = np.where(side, y, sy)
        side_coverage = smooth((x-(old_left-18))/4)*smooth((452-y)/3)*glass
        alpha = np.where(side, side_coverage, alpha)

    mapped = cv.remap(source, sx.astype('float32'), sy.astype('float32'),
                      cv.INTER_CUBIC, borderMode=cv.BORDER_REPLICATE).astype(float)
    # A fine contact shadow at the actual corner gives the front a finished edge.
    corner = np.exp(-((x-98.8)/1.05)**2)*.10 + np.exp(-np.maximum(x-99,0)/12)*.032
    mapped *= (1-np.where(x>=98,corner,0))[:,:,None]
    return np.rint(source + (mapped-source)*alpha[:,:,None]).clip(0,255).astype('uint8'), alpha


def render(name, profile):
    path = Path(name + '.webp')
    high = np.array(Image.open(PANOS/'hd'/path).convert('RGB'))
    source = high[TOP:TOP+H, LEFT:LEFT+W]
    finished, alpha = reface(source, profile)
    output = Path(name + '-modulos.webp')
    high[TOP:TOP+H, LEFT:LEFT+W] = finished
    Image.fromarray(high).save(PANOS/'hd'/output, quality=94, method=5)

    # Keep the existing mobile photograph away from the edited run. Resize
    # the premultiplied patch with the exact panorama pixel-centre offset.
    mobile = np.array(Image.open(PANOS/path).convert('RGB'))
    scale = mobile.shape[1]/WIDTH
    x0, y0 = int(LEFT*scale), int(TOP*scale)
    x1, y1 = int(np.ceil((LEFT+W)*scale)), int(np.ceil((TOP+H)*scale))
    transform = np.float32([[scale,0,(LEFT+.5)*scale-.5-x0],
                            [0,scale,(TOP+.5)*scale-.5-y0]])
    def downsample(values):
        filtered = cv.GaussianBlur(values.astype('float32'),(0,0),.46/scale)
        return cv.warpAffine(filtered, transform, (x1-x0,y1-y0))
    weight = downsample((alpha>0).astype('float32'))[:,:,None]
    replacement = downsample(finished*(alpha>0)[:,:,None])
    region = mobile[y0:y1,x0:x1]
    region[:] = np.rint(replacement+region*(1-weight)).clip(0,255).astype('uint8')
    Image.fromarray(mobile).save(PANOS/output, quality=91, method=5)


if __name__ == '__main__':
    for name, profile in PROFILES.items():
        render(name, profile)
