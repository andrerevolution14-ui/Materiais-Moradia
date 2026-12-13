"""Rebuild the three WC social floor layers from the catalogue swatches.
Run from the repository root with Python, NumPy, OpenCV, Pillow and Node with sharp.
"""
from pathlib import Path
import subprocess
import cv2 as cv
import numpy as np
from PIL import Image

PANOS = Path('public/pano')
ROOM = 'wc_social'
# Coordinates on a 1600px nadir view (115° horizontal FoV). The wall edge,
# roll, underside of the pan, floating vanity and open door all occlude the floor.
OUTLINE = [
    (622,417),(625,421),(630,424.5),(635,427.5),(642,429.5),(648,430.5),
    (654,430.5),(659,430),(664,428),(670,424),(674,420),(676,418),
    (681,422),(690,428),(701,435),(705,437),(710,445),(716,452),
    (724,459),(733,463.5),(742,465),(752,463.5),(760,461),
    (768,456),(774,448),(782,435),(792,420),(797,408),(803,403),
    (808,395),(812,386),(813.5,373),(814.5,356),(819,342),(822,325),
    (824,310),(825,292),(824.5,272),(822,254),(819,242),
    (894.5,214.5),(868.5,376),(869.5,381),(891,432),(920,511),
    (947,594),(964,643.5),(976,638),(1020,619),(1085,593),
    (1096.5,633),(1005,683),(991,703),(838,900),
    (837,906),(831,905),(818,905),(815,900),(804,888),(798,875),
    (789,850),(780,825),(771,800),(760,775),(749,750),(738,725),
    (728,700),(717.5,675),(704,640),(696,620),(688,600),(677,570),
    (662,530),(650,500),(638,470),(631,450),(627,440),(623,429),
]
N = 1600
FOCAL = (N/2)/np.tan(np.deg2rad(115)/2)
# In this projection the long wall meets the floor at (696,620) and
# (771,800). Anchor a full row there and trim the pieces at the opposite wall.
ANGLE = np.arctan2(180,75)
CAMERA_HEIGHT_M = 1.50
METRES_PER_PIXEL = CAMERA_HEIGHT_M/FOCAL
# All three previews share Urban Bege's layout, independent of catalogue sizes.
TILE_SIZE_M = .60
FINISHES = ('urban-bege-60', 'certeca-compacto-pavimento', 'certeca-gaia-cinza')


def floor_map(width):
    height = width//2
    # All geometry sits in the lower hemisphere. Process just its occupied band.
    first = int(height*.69)
    y,x = np.ogrid[first:height,:width]
    yaw = ((x+.5)/width-.5)*2*np.pi
    pitch = (.5-(y+.5)/height)*np.pi
    radius = FOCAL / np.tan(-pitch)
    u = np.asarray(N/2-.5 + radius*np.sin(yaw),np.float32)
    v = np.asarray(N/2-.5 - radius*np.cos(yaw),np.float32)

    # Supersample the small orthographic silhouette before mapping it into 360°.
    left,top = 605,200
    scale = 4
    local = np.zeros((720*scale,510*scale),np.uint8)
    vertices = np.rint((np.array(OUTLINE)-[left,top])*scale).astype(np.int32)
    cv.fillPoly(local,[vertices],255,cv.LINE_AA)
    mask = cv.remap(local,(u-left)*scale,(v-top)*scale,cv.INTER_LINEAR)
    return first, u, v, mask


def floor_light(photo, mask, u, v):
    # Normalised convolution samples only floor pixels even close to the WC.
    # Preserve the measured cast shadows; remove the veining of the original marble.
    weight = np.asarray(mask>235,np.float32)
    lum = cv.cvtColor(photo,cv.COLOR_BGR2GRAY).astype(np.float32)
    def blur(a):
        return cv.GaussianBlur(a,(0,0),10)
    smooth = blur(lum*weight)/np.maximum(blur(weight),.0001)
    reference = np.percentile(smooth[weight>0],73)
    shade = np.clip(smooth/reference,.30,1.14)
    # The source has a panorama stitching flare around the nadir. In the
    # open foreground only, let the measured contact lighting settle to a
    # diffuse field. Work in floor coordinates to avoid radial streaks.
    transition = np.clip((v-590)/135,0,1)
    transition = transition*transition*(3-2*transition)
    foreground = .97 + .018*np.clip((u-750)/200,-1,1)
    return shade*(1-transition) + foreground*transition


def tile_grid(u, v):
    # Square dimensions and continuous planar UVs hold through the panorama seam.
    span = TILE_SIZE_M
    x,y = (u-696)*METRES_PER_PIXEL,(v-620)*METRES_PER_PIXEL
    a = (x*np.cos(ANGLE)+y*np.sin(ANGLE)+.13)/span
    b = (-x*np.sin(ANGLE)+y*np.cos(ANGLE))/span
    i,j = np.floor(a).astype('int32'),np.floor(b).astype('int32')
    s,t = (a-i).astype('float32'),(b-j).astype('float32')
    # Rotate the manufacturer's swatch per piece without mirroring the grout.
    rot = (i*3+j+i*j)%4
    us = np.select([rot==0,rot==1,rot==2],[s,t,1-s],default=1-t)
    vs = np.select([rot==0,rot==1,rot==2],[t,1-s,1-t],default=s)
    tone = (1+.004*((i*17+j*31)%5-2))[:,:,None]

    # Two millimetres of grouting. Integrate the subpixel edge instead of drawing
    # a pixel-width line which would widen/shimmer when the visitor looks across it.
    def joint(q):
        dx = np.gradient(q,axis=1)
        dy = np.gradient(q,axis=0)
        footprint = np.maximum(.0003,np.hypot(dx,dy)*span)
        dist = abs(q-np.rint(q))*span
        lo,hi = dist-.5*footprint,dist+.5*footprint
        return np.maximum(0,(np.minimum(hi,.001)-np.maximum(lo,-.001))/footprint)
    seam = np.maximum(joint(a),joint(b))[:,:,None]
    return us*510+.5, vs*510+.5, tone, seam


def ceramic(product, grid, light):
    us,vs,tone,seam = grid
    image = cv.imread(str(next(Path('public/catalog/media').glob(product+'.*-*.webp'))))
    h,w = image.shape[:2]
    # The Urban product photograph has a white surround; Certeca uses full-face scans.
    margin = .19 if product=='urban-bege-60' else .025
    side = cv.resize(image[int(h*margin):int(h*(1-margin)),int(w*margin):int(w*(1-margin))],
                     (512,512),interpolation=cv.INTER_AREA)
    texture = cv.remap(side,us,vs,cv.INTER_LINEAR).astype('float32')
    texture *= tone
    grout = np.median(side.reshape(-1,3),axis=0)*.78
    texture += (grout-texture)*seam
    # Match the warm downlight and the matte surface in the reference photograph.
    exposure = np.array([.865,.9,.925],np.float32)
    return np.rint(texture*light[:,:,None]*exposure).clip(0,255).astype('uint8')


def main():
    photo = cv.imread(str(PANOS/'hd'/f'{ROOM}.webp'))
    first,u,v,mask = floor_map(photo.shape[1])
    light = floor_light(photo[first:],mask,u,v)
    # The approximate footprint is for illumination only. The final silhouette
    # shares the same curves as the interactive sanitary fittings.
    subprocess.run(['node', 'scripts/wc-social-outline.mjs'], check=True)
    allowed = cv.dilate(mask,np.ones((33,33),np.uint8))>0
    grid = tile_grid(u,v)
    for product in FINISHES:
        surface = ceramic(product,grid,light)
        # Pad the independent layer beyond the visible edge for antialiasing and
        # resampling on mobile. Only the shared mask controls final coverage.
        layer = photo.copy()
        layer[first:][allowed] = surface[allowed]
        image = Image.fromarray(cv.cvtColor(layer,cv.COLOR_BGR2RGB))
        filename = f'floor-wet--{product}.webp'
        image.save(PANOS/'hd/ia'/ROOM/filename,quality=94,method=4)
        image.resize((1774,887),Image.Resampling.LANCZOS).save(PANOS/'ia'/ROOM/filename,quality=92,method=4)


if __name__ == '__main__':
    main()
