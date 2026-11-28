import json, os, sys, urllib.request, concurrent.futures as cf
OUT = '/tmp/gtwork/ph'
def get(url): 
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read()
def fetch_model(name, res='1k'):
    files = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
    g = files['gltf'][res]['gltf']
    d = f'{OUT}/{name}'; os.makedirs(d + '/textures', exist_ok=True)
    jobs = [(g['url'], f'{d}/{name}_{res}.gltf')] + [(v['url'], f'{d}/{k}') for k, v in g['include'].items()]
    for url, path in jobs:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if not os.path.exists(path): open(path, 'wb').write(get(url))
    return name, sum(os.path.getsize(p) for _, p in jobs)
names = sys.argv[1:]
with cf.ThreadPoolExecutor(6) as ex:
    for n, size in ex.map(fetch_model, names): print(n, round(size / 1e6, 1), 'MB')
