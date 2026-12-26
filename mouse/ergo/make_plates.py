"""Lay the print parts out on Bambu P1S plates (256 x 256) as plain 3MF files
(core spec only, one object per part, millimetres) that Bambu Studio opens."""
import os, uuid, zipfile, trimesh
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
CT = ('<?xml version="1.0" encoding="UTF-8"?>\n'
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>'
      '</Types>')
RELS = ('<?xml version="1.0" encoding="UTF-8"?>\n'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>'
        '</Relationships>')


def write_3mf(path, meshes):
    out = ['<?xml version="1.0" encoding="UTF-8"?>\n'
           '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
           '<metadata name="Application">Ergo mouse build script</metadata><resources>']
    for i, (name, m) in enumerate(meshes, 1):
        out.append(f'<object id="{i}" name="{name}" type="model"><mesh><vertices>')
        out.append("".join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in m.vertices))
        out.append('</vertices><triangles>')
        out.append("".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in m.faces))
        out.append('</triangles></mesh></object>')
    out.append('</resources><build>')
    out.append("".join(f'<item objectid="{i}"/>' for i in range(1, len(meshes) + 1)))
    out.append('</build></model>')
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", RELS)
        z.writestr("3D/3dmodel.model", "".join(out))


def plate(out, items):
    meshes = []
    for name, (x, y) in items.items():
        m = trimesh.load(os.path.join(HERE, "stl", f"{name}.stl"))
        m.merge_vertices(); m.remove_unreferenced_vertices()
        c = m.bounds.mean(0)
        m.apply_translation([x - c[0], y - c[1], -m.bounds[0][2]])
        assert m.is_watertight and m.volume > 0, name
        meshes.append((name, m))
    write_3mf(os.path.join(HERE, "print", out), meshes)
    return trimesh.util.concatenate([m for _, m in meshes])


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "print"), exist_ok=True)
    # the sizing test: every piece in one STL, laid out flat
    a = plate("ergo_fit_test.3mf", dict(fit_board=(115, 128), fit_slots=(150, 128)))
    a.export(os.path.join(HERE, "print", "ergo_fit_all.stl"))
    b = plate("ergo_shell.3mf", dict(ergo_pod=(128, 70), ergo_sheet=(128, 172)))
    c = plate("ergo_base.3mf", dict(ergo_base=(128, 128)))
    # the whole mouse on one plate, one colour: all three parts in one STL
    d = plate("ergo_mouse_all.3mf", dict(ergo_sheet=(128, 210), ergo_pod=(128, 128), ergo_base=(128, 44)))
    d.export(os.path.join(HERE, "print", "ergo_mouse_all.stl"))
    os.remove(os.path.join(HERE, "print", "ergo_mouse_all.3mf"))
