import json, urllib.request, io, sys
import numpy as np
from PIL import Image
OUT = sys.argv[1]
def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read()
PICK = {'asphalt': 'asphalt_track', 'grass': 'leafy_grass', 'gravel': 'gravel', 'sand': 'sand_01', 'concrete': 'concrete_wall_008'}
for ours, ph in PICK.items():
    f = json.loads(get(f'https://api.polyhaven.com/files/{ph}'))
    def img(key):
        for k in [key, key.lower(), key.capitalize()]:
            if k in f: return Image.open(io.BytesIO(get(f[k]['1k']['jpg']['url'])))
        raise KeyError(key + ' in ' + ','.join(f.keys()))
    diff = np.asarray(img('Diffuse').convert('RGB'), dtype=np.float32) / 255
    # Detail map: keep the photo's variation but average near-white, so the track's colour tints it.
    diff = diff / diff.mean(axis=(0, 1), keepdims=True) * 0.9
    Image.fromarray((np.clip(diff, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/{ours}-albedo.jpg', quality=82, optimize=True)
    img('nor_gl').convert('RGB').save(f'{OUT}/{ours}-normal.jpg', quality=82, optimize=True)
    img('Rough').convert('L').resize((512, 512), Image.LANCZOS).save(f'{OUT}/{ours}-rough.jpg', quality=82, optimize=True)
    print(ours, '<-', ph)
