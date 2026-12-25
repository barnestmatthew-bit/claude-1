"""Lay the print parts out on Bambu P1S plates (256 x 256) as 3MF files for Bambu Studio."""
import os, trimesh
HERE = os.path.dirname(os.path.abspath(__file__))
def plate(out, items):
    sc = trimesh.Scene()
    for name, (x, y) in items.items():
        m = trimesh.load(os.path.join(HERE, "stl", f"{name}.stl"))
        c = m.bounds.mean(0)
        m.apply_translation([x - c[0], y - c[1], -m.bounds[0][2]])
        sc.add_geometry(m, node_name=name, geom_name=name)
    sc.export(os.path.join(HERE, "print", out))
    return trimesh.util.concatenate(list(sc.dump()))
if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "print"), exist_ok=True)
    a = plate("ergo_fit_test.3mf", dict(fit_board=(115, 128), fit_peg=(160, 118), fit_hole=(160, 140)))
    b = plate("ergo_shell.3mf", dict(ergo_pod=(128, 70), ergo_sheet=(128, 172)))
    c = plate("ergo_base.3mf", dict(ergo_base=(128, 128)))
    for n, m in (("fit", a), ("shell", b), ("base", c)):
        m.export(f"/tmp/claude-0/s/532398131089/scratchpad/plate_{n}.stl")
