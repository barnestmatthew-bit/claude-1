import itertools


def overlaps(a, b):
    ba, bb = a.bounding_box(), b.bounding_box()
    return not any(ba[i] >= bb[i + 3] or bb[i] >= ba[i + 3] for i in range(3))


def interference(parts, only=None, allow=None, tol=0.01):
    """Pairs of parts whose solids overlap by more than tol mm3. only(a, b) limits the pairs checked;
    allow maps a frozenset of two name prefixes to the overlap volume allowed (crush ribs and the like)."""
    bad = []
    for a, b in itertools.combinations(parts, 2):
        if only and not only(a, b):
            continue
        if not overlaps(a.m, b.m):
            continue
        v = (a.m ^ b.m).volume()
        lim = tol
        for key, l in (allow or {}).items():
            pa, pb = tuple(key)
            if (a.name.startswith(pa) and b.name.startswith(pb)) or (a.name.startswith(pb) and b.name.startswith(pa)):
                lim = l
        if v > lim:
            bad.append((a.name, b.name, round(v, 2)))
    return bad
