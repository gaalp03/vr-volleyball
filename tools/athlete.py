"""Bake the clothed athlete's visible skin and IK weights into one indexed mesh.

Run from the repo root with NumPy, FFmpeg and the CC0 MakeHuman files listed in
assets/CREDITS.md in a single directory. No MakeHuman runtime is needed.
"""
import base64
import subprocess
import json
from pathlib import Path
import sys
from collections import defaultdict
import numpy as np

source = Path(sys.argv[1])
groups = defaultdict(list)
coords = []
texcoords = []
body_uv = []
for row in (source / 'base.obj').read_text().splitlines():
    if row.startswith('v '):
        coords.append([float(x) for x in row.split()[1:]])
    elif row.startswith('vt '):
        texcoords.append([float(x) for x in row.split()[1:3]])
    elif row.startswith('g '):
        group = row[2:]
    elif row.startswith('f '):
        if group == 'body':
            body_uv.append([int(k.split('/')[1])-1 for k in row.split()[1:]])
        groups[group].append([int(k.split('/')[0])-1 for k in row.split()[1:]])
v = np.array(coords)
for file, influence in [('caucasian-male-young', 1), ('universal-male-young-maxmuscle-averageweight', .78)]:
    t = np.loadtxt(source / (file+'.target'))
    v[t[:, 0].astype(int)] += influence * t[:, 1:4]

# Coordinates are in decimeters. All exported coordinates use millimeters.
joints = {k[6:]: v[np.unique(np.array(f))].mean(axis=0) for k, f in groups.items() if k.startswith('joint-')}
j = ['head', 'neck']
for side in ('r', 'l'):
    j.extend(side+'-'+name for name in ('shoulder','elbow','hand','upper-leg','knee','ankle'))
weights = np.zeros((len(v), len(j)))
for name, entries in json.loads((source / 'default_weights.mhw').read_text())['weights'].items():
    start = 2 if name.endswith('.R') else 8
    if name.startswith('upperarm'): b = start
    elif name.startswith('lowerarm'): b = start+1
    elif name.startswith(('wrist', 'metacarpal', 'finger')): b = start+2
    elif name.startswith('upperleg'): b = start+3
    elif name.startswith('lowerleg'): b = start+4
    elif name.startswith(('foot', 'toe')): b = start+5
    elif name.startswith(('neck','clavicle','shoulder','spine')): b = 1
    else: b = 0
    for i, w in entries:
        weights[i, b] += w
body = np.array(groups['body'])
center = v[body].mean(axis=1)
x, y, z = center.T
arms = weights[body][:,:,[2,3,4,8,9,10]].sum(axis=2).mean(axis=1)
# The player's tailored kit covers shoulders, trunk and upper thighs.
keep = ((y > 6.28) & (abs(x) < 1.2)) | (y < -.38) | ((arms > .52) & (abs(x) > 1.86) & (y < 5.38))
# The uniform hides the ends of the limb meshes. Taper their seam allowances
# inside the cloth to avoid skin poke-through as the hip and elbow flex.
def tuck(a, b, where, fraction, width):
    start, end = joints[a], joints[b]
    axis = end - start
    u = ((v - start) @ axis) / (axis @ axis)
    t = np.clip((fraction - u) / width, 0, 1) * where
    v[:] += (start + u[:, None] * axis - v) * (t * .62)[:, None]

for side, sign in [('l', 1), ('r', -1)]:
    tuck(side+'-upper-leg', side+'-knee', (v[:, 1] < .1) & (sign*v[:,0]>0), .54, .24)
    tuck(side+'-shoulder', side+'-elbow', (v[:, 1] > 3.2) & (sign*v[:,0]>1.65), .56, .28)
neck = (v[:,1]>6) & (v[:,1]<6.98) & (abs(v[:,0])<1.53)
v[neck,0] = np.clip(v[neck,0], -.54,.54)
quads = body[keep]
ids, local = np.unique(quads, return_inverse=True)
# Pack only a low-frequency tint per exposed vertex. Sample both sides of
# UV seams and average in source index space before reordering vertices.
uv = np.array(texcoords)[np.array(body_uv)[keep]]
pixels = subprocess.check_output([
    'ffmpeg', '-loglevel', 'error', '-i', str(source/'young_lightskinned_male_diffuse.png'),
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'
])
image = np.frombuffer(pixels, dtype=np.uint8).reshape((2048,2048,3))
p = np.round(np.clip(uv, 0, 1)*2047).astype(int)
samples = image[2047-p[:,:,1],p[:,:,0]]
rgb = np.zeros_like(v)
np.add.at(rgb, quads, samples)
rgb[ids] /= np.bincount(quads.flatten())[ids,None]
# Each value modulates the individual player's skin pigment.
tint = np.clip(np.round((rgb / [219,162,132]) ** 1.15 * 128), 49, 175)

def morph(name):
    target = np.loadtxt(source / (name+'.target'))
    delta = np.zeros_like(v)
    delta[target[:,0].astype(int)] = target[:,1:4]
    delta[v[:,1]<7] = 0
    return delta

blink = morph('eye-left-closure') + morph('eye-right-closure')
smile = .83*morph('mouth-corner-puller') + .51*(morph('eyebrows-left-up')+morph('eyebrows-right-up'))
strain = .54*morph('mouth-depression') + .13*morph('mouth-open') + .54*(morph('eyebrows-left-down')+morph('eyebrows-right-down'))
# Put animated vertices first. A blink only needs a small contiguous
# buffer update. Quantize displacements in tenths of a millimeter.
deltas = np.round(np.stack((blink,smile,strain))[:,ids] * 1000)
deltas[np.abs(deltas)<2] = 0
active = np.any(deltas!=0, axis=(0,2))
order = np.argsort(~active,kind='stable')
ids = ids[order]
local = np.argsort(order)[local]
assert np.max(np.abs(deltas)) <= 127

def pack(data):
    return base64.b64encode(data.tobytes()).decode('ascii')

expression = {name:pack(delta[active].astype(np.int8)) for name,delta in zip(['blink','smile','strain'],deltas)}
expression['tone'] = pack(tint[ids].astype(np.uint8))
Path('src/face-data.js').write_text('// CC0 vertex tints and expressions. Generated by tools/athlete.py. See assets/CREDITS.md.\nexport default '
                                   + json.dumps(expression, separators=(',',':')) + ';\n')
print(np.sum(active), 'animated face vertices')

local = local.reshape(-1,4)
faces = local[:, [0,1,2,0,2,3]].reshape(-1).tolist()
skin = weights[ids].copy()
for k,(x,y,z) in enumerate(v[ids]):
    if y > 6.0 and abs(x) < 1.65:
        skin[k] = 0
        skin[k,0] = np.clip((y-6.55)/.76, 0, 1)
        skin[k,1] = 1-skin[k,0]
    else:
        first = (2 if x < 0 else 8) + (3 if y < 0 else 0)
        skin[k,:first] = 0
        skin[k,first+3:] = 0
        if skin[k].sum() < .001:
            skin[k,first] = 1
bones = np.argsort(-skin, axis=1)[:,:2]
values = np.take_along_axis(skin, bones, axis=1)
mix = np.round(values[:,1] / values.sum(axis=1) * 255).astype(int)
def mm(p):
    return np.round(p * 100).astype(int)
packed = np.column_stack((mm(v[ids]),bones,mix))
output = dict(pivots=mm(np.array([joints[k] for k in j])).tolist(),
              vertices=packed.flatten().tolist(), indices=faces)
Path('src/athlete-data.js').write_text('// CC0 geometry. Generated by tools/athlete.py. See assets/CREDITS.md.\nexport default '
                                       + json.dumps(output, separators=(',',':')) + ';\n')
print(len(ids), 'vertices,', len(faces)//3, 'triangles')

# The XR hand shares the athlete's source mesh, but retains all three
# phalanges per digit. The thumb points towards +X on the left hand.
def unit(vec):
    return vec / np.linalg.norm(vec)

origin = joints['l-hand']
back = unit(origin - (joints['l-finger-2-1'] + joints['l-finger-5-1']) * .5)
across = joints['l-finger-2-1'] - joints['l-finger-5-1']
up = unit(np.cross(back, across))
basis = np.column_stack((np.cross(up, back), up, back))
rest = (v - origin) @ basis
cut = (center[:, 0] > 4) & (center[:, 2] > 1) & (rest[body,2].mean(axis=1) < .26)
ids, local = np.unique(body[cut], return_inverse=True)
local = local.reshape(-1,4)
faces = local[:, [0,1,2,0,2,3]].reshape(-1).tolist()
skin = np.zeros((len(v), 16))
pivots = []
source_weights = json.loads((source / 'default_weights.mhw').read_text())['weights']
for digit in range(1,6):
    for joint in range(1,5):
        pivot = joints[f'l-finger-{digit}-{joint}']
        pivots.append((pivot - origin) @ basis)
        if joint < 4:
            for i, w in source_weights[f'finger{digit}-{joint}.L']:
                skin[i, (digit-1)*3 + joint] += w
skin[:,0] = np.maximum(0, 1-skin.sum(axis=1))
bones = np.argsort(-skin[ids],axis=1)[:,:2]
values = np.take_along_axis(skin[ids],bones,axis=1)
mix = np.round(values[:,1] / values.sum(axis=1) * 255).astype(int)
# Use tenths of a millimeter here for smoother fingertips at arm's length.
packed = np.column_stack((mm(rest[ids]*10),bones,mix))
output = dict(pivots=mm(np.array(pivots)*10).tolist(),
              vertices=packed.flatten().tolist(), indices=faces)
Path('src/hand-data.js').write_text('// CC0 geometry. Generated by tools/athlete.py. See assets/CREDITS.md.\nexport default '
                                   + json.dumps(output, separators=(',',':')) + ';\n')
print('XR hand:',len(ids), 'vertices,', len(faces)//3, 'triangles')
