"""ARM-1 game-ready check for Maya (Dec 9 portfolio piece).

Paste into Maya's Script Editor (Python tab) and run, or:
    import runpy; runpy.run_path(r"<folder>/arm1_maya_check.py")
Put this file next to ARM1_LOD0.fbx, ARM1_LOD1.fbx, ARM1_LOD2.fbx and arm1_pivots.json.

What it does:
1. Imports the three LOD files and groups them under an LOD group (ARM1_LODGroup).
2. Counts triangles per LOD and compares them with the budgets in arm1_pivots.json.
3. Measures texel density per mesh (pixels per metre on a 2048 map) from face world area and UV area.
4. Checks every segment's pivot sits on its joint (within 0.1 cm), so the arm can be animated per joint.
5. Prints a report and writes arm1_maya_report.txt next to this file.
Nothing is deleted or saved; the scene is yours to save.
"""
import json
import math
import os

import maya.cmds as cmds
import maya.mel as mel

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:  # pasted into the Script Editor
    HERE = cmds.fileDialog2(fileMode=3, caption="Folder with the ARM1 FBX files")[0]

CFG = json.load(open(os.path.join(HERE, "arm1_pivots.json")))
TEX = CFG["texture"]
TD_TARGET = CFG["td_target"]
PIVOT_TOL_CM = 0.1


def to_maya_cm(p):
    """Blender Z-up metres -> Maya Y-up centimetres (FBX exported with -Z forward, Y up)."""
    x, y, z = p
    return (x * 100.0, z * 100.0, -y * 100.0)


def import_lod(level):
    path = os.path.join(HERE, "ARM1_%s.fbx" % level)
    if not cmds.pluginInfo("fbxmaya", q=True, loaded=True):
        cmds.loadPlugin("fbxmaya")
    before = set(cmds.ls(assemblies=True))
    mel.eval('FBXImport -f "%s"' % path.replace("\\", "/"))
    new = [a for a in cmds.ls(assemblies=True) if a not in before]
    grp = cmds.group(new, name="ARM1_%s" % level)
    return grp


def meshes_under(node):
    shapes = cmds.listRelatives(node, allDescendents=True, type="mesh", fullPath=True) or []
    return sorted({cmds.listRelatives(s, parent=True, fullPath=True)[0] for s in shapes
                   if not cmds.getAttr(s + ".intermediateObject")})


def triangles(mesh):
    return cmds.polyEvaluate(mesh, triangle=True)


def texel_density(mesh):
    faces = mesh + ".f[*]"
    world = sum(cmds.polyEvaluate(faces, worldFaceArea=True))  # cm^2
    uv = sum(cmds.polyEvaluate(faces, uvFaceArea=True))
    if world <= 0 or uv <= 0:
        return 0.0
    return TEX * math.sqrt(uv / (world / 10000.0))  # px per metre


def segment_name(node):
    short = node.split("|")[-1]
    for suffix in ("_LOD0", "_LOD1", "_LOD2"):
        short = short.replace(suffix, "")
    return short


def main():
    lines = ["ARM-1 game-ready check", ""]
    groups = {lvl: import_lod(lvl) for lvl in ("LOD0", "LOD1", "LOD2")}
    ok = True

    lines.append("Triangles")
    for lvl, grp in groups.items():
        total = sum(triangles(m) for m in meshes_under(grp))
        budget = CFG["budget"][lvl]
        flag = "ok" if total <= budget else "OVER"
        ok &= total <= budget
        lines.append("  %s  %6d / %6d  %s" % (lvl, total, budget, flag))

    lines += ["", "Texel density, LOD0 (px/m on a %d map, target %d)" % (TEX, TD_TARGET)]
    tds = []
    for m in meshes_under(groups["LOD0"]):
        td = texel_density(m)
        tds.append(td)
        lines.append("  %-22s %6.0f" % (segment_name(m), td))
    if tds:
        spread = (max(tds) - min(tds)) / max(1.0, sum(tds) / len(tds))
        lines.append("  spread between segments: %.0f%% %s" % (spread * 100, "ok" if spread < 0.15 else "UNEVEN"))
        ok &= spread < 0.15

    lines += ["", "Pivots, LOD0 (cm, Maya Y-up)"]
    for m in meshes_under(groups["LOD0"]):
        seg = segment_name(m)
        want = CFG["pivots"].get(seg)
        if want is None:
            continue
        got = cmds.xform(m, q=True, worldSpace=True, rotatePivot=True)
        want = to_maya_cm(want)
        err = math.sqrt(sum((a - b) ** 2 for a, b in zip(got, want)))
        flag = "ok" if err <= PIVOT_TOL_CM else "OFF by %.2f cm" % err
        ok &= err <= PIVOT_TOL_CM
        lines.append("  %-22s %s" % (seg, flag))

    # LOD group so the switch distances can be previewed in the viewport.
    lod0 = meshes_under(groups["LOD0"])
    if lod0:
        cmds.select([groups["LOD0"], groups["LOD1"], groups["LOD2"]], replace=True)
        try:
            cmds.LevelOfDetailGroup()
            lines += ["", "LOD group created from ARM1_LOD0, ARM1_LOD1, ARM1_LOD2."]
        except Exception as exc:  # older Maya versions name this differently
            lines += ["", "LOD group not created (%s); group them by hand." % exc]

    lines += ["", "RESULT: %s" % ("all checks pass" if ok else "something needs fixing (see above)")]
    report = "\n".join(lines)
    print(report)
    with open(os.path.join(HERE, "arm1_maya_report.txt"), "w") as f:
        f.write(report + "\n")
    return ok


main()
