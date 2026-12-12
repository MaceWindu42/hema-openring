"""Sizes and a rough tip-over and sliding check: today's stand against option E.

Usage: python statics.py build      (after build.sh has written build/*.stl and build/info.txt)

Masses: the printed parts from their STL at 15 % infill (the same estimate as
tools/stl_report.py), the case 0.13 kg, the screen 0.25 kg and the Pi 0.06 kg,
each at the centroid of its model in use, and 300 g of M12 washers shared over
the weight pockets (filled from the bottom, the same pockets in both stands).

A push square to the glass (backwards and a little down, as the screen leans
back by `tilt`) at the middle of the picture and at its top edge. It tips when
the push's moment about the rearmost support line reaches the weight's.
Sliding: the push's backward part against friction, mu 0.5 for rubber feet
and 0.25 for bare PETG on a table (both guesses). Heights are measured from
the stand's underside; the 2 mm of the rubber feet is ignored.
"""
import ast
import math
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
from stl_report import read_stl, stats, estimate  # noqa: E402

TILT = 20.0
M_CASE, M_SCREEN, M_PI, M_WASHERS = 0.130, 0.250, 0.060, 0.300
G = 9.81
MU_RUBBER, MU_PETG = 0.5, 0.25
STEEL = 7.85e-3          # g/mm3
WASHER_AREA = math.pi / 4 * (24.0 ** 2 - 13.0 ** 2)   # M12 washer, mm2


def centroid(tris):
    v = 0.0
    c = [0.0, 0.0, 0.0]
    for a, b, d in tris:
        dv = (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0])
              + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6.0
        v += dv
        for i in range(3):
            c[i] += dv * (a[i] + b[i] + d[i]) / 4.0
    return [x / v for x in c]


def part(path, mass=None):
    tris = read_stl(path)
    vol, area, size, lo = stats(tris)
    if mass is None:
        mass = estimate(vol, area)[2] / 1000.0
    return {"m": mass, "c": centroid(tris), "size": size, "vol": vol}


def info(path):
    d = {}
    for line in open(path, encoding="utf-8"):
        line = line.strip().replace("EINFO ", "")
        for key, val in re.findall(r"(\w+) (\[[^a-z]*?\]|-?[\d.]+)(?= [a-z_]|$)", line):
            try:
                d[key] = ast.literal_eval(val)
            except (ValueError, SyntaxError):
                pass
    return d


def washers(coins, tops):
    per_mm = STEEL * WASHER_AREA                      # g per mm of stack
    cap = per_mm * sum(tops)
    f = min(1.0, M_WASHERS * 1000 / cap)
    m = [per_mm * h * f / 1000 for h in tops]
    c = [sum(mi * p[0] for mi, p in zip(m, coins)) / sum(m),
         sum(mi * p[1] for mi, p in zip(m, coins)) / sum(m),
         sum(mi * h * f / 2 for mi, h in zip(m, tops)) / sum(m)]
    return {"m": sum(m), "c": c}, cap / 1000


def combine(parts):
    m = sum(p["m"] for p in parts)
    return m, [sum(p["m"] * p["c"][i] for p in parts) / m for i in range(3)]


def tip_force(W, yg, yr, pa):
    s, c = math.sin(math.radians(TILT)), math.cos(math.radians(TILT))
    arm = pa[2] * c - (pa[1] - yr) * s
    return W * (yg - yr) / arm


def slide_force(W, mu):
    s, c = math.sin(math.radians(TILT)), math.cos(math.radians(TILT))
    return mu * W / (c - mu * s)


def slide_two(W, yg, ya, yb, pa, mua, mub):
    """Push at which it slides with the weight on two support lines: A (rubber) and B (tail end)."""
    s, c = math.sin(math.radians(TILT)), math.cos(math.radians(TILT))
    F = 0.0
    while F < 100:
        nz = W + F * s
        na = (W * (yg - yb) - F * (pa[2] * c - (pa[1] - yb) * s)) / (ya - yb)
        nb = nz - na
        if na < 0:
            return None                                  # tips first
        if F * c >= mua * na + mub * nb:
            return F
        F += 0.01
    return None


def main(build):
    inf = info(os.path.join(build, "info.txt"))
    pts = {"middle of the picture": inf["push_mid"], "top of the picture": inf["push_top"]}
    case = part(os.path.join(build, "e-mass-case.stl"), M_CASE)
    scr = part(os.path.join(build, "e-mass-screen.stl"), M_SCREEN)
    pi = part(os.path.join(build, "e-mass-pi.stl"), M_PI)
    today = part(os.path.join(build, "today-stand.stl"))
    cradle = part(os.path.join(build, "e-mass-cradle.stl"))
    tail = part(os.path.join(build, "e-mass-tail.stl"))
    wash, cap = washers(inf["coins"], inf["coin_tops"])

    print("Sizes (bounding boxes, mm and litres)")
    def box(name, path):
        p = part(path, 1)
        sz = p["size"]
        print(f"  {name:44s} {sz[0]:6.1f} x {sz[1]:6.1f} x {sz[2]:6.1f}  {sz[0] * sz[1] * sz[2] / 1e6:5.2f} L")
        return sz[0] * sz[1] * sz[2] / 1e6
    print(" Stored")
    lt = box("today: stand with the case in it", os.path.join(build, "e-stored-today.stl"))
    lc = box("E: cradle", os.path.join(build, "e-mass-cradle.stl"))
    lv = box("E: case with the cover on", os.path.join(build, "e-cover-on-case.stl"))
    print(f"  {'E: total, two pieces':44s} {'':26s}  {lc + lv:5.2f} L  ({(lc + lv) / lt * 100:.0f} % of today)")
    print(" In use (case and stand, no leads)")
    box("today", os.path.join(build, "e-use-today.stl"))
    box("E: cradle, tail and case", os.path.join(build, "e-use-e.stl"))

    print("\nMasses (kg) and centres (y towards the scorekeeper, z up)")
    for n, p in [("today's stand", today), ("E cradle", cradle), ("E tail", tail), ("case", case),
                 ("screen", scr), ("Pi", pi), ("washers", wash)]:
        print(f"  {n:14s} {p['m']:.3f}  y {p['c'][1]:7.1f}  z {p['c'][2]:6.1f}")
    print(f"  (the pockets hold about {cap:.2f} kg of washers when full)")

    y_today_feet = inf["feet_today"][2][1]
    y_e_feet = inf["feet_e"][2][1]
    setups = [
        ("today, rear feet", [today, case, scr, pi], y_today_feet, False),
        ("today, rear edge of the base", [today, case, scr, pi], inf["y_rear"], False),
        ("E, cradle alone (no tail), rear feet", [cradle, case, scr, pi], y_e_feet, False),
        ("E, with the tail (far end)", [cradle, tail, case, scr, pi], inf["y_tail_end"], True),
    ]
    print("\nPush square to the glass needed to tip it backwards, and to slide it (N)")
    print(f"  {'':40s} {'no washers':>22s} {'300 g of washers':>22s}")
    print(f"  {'':40s} {'middle':>10s} {'top':>11s} {'middle':>11s} {'top':>10s}")
    rows = []
    for name, parts, yr, has_tail in setups:
        out = []
        for w in (False, True):
            m, cg = combine(parts + ([wash] if w else []))
            W = m * G
            out += [tip_force(W, cg[1], yr, pts["middle of the picture"]),
                    tip_force(W, cg[1], yr, pts["top of the picture"])]
        print(f"  {name:40s} {out[0]:10.1f} {out[1]:11.1f} {out[2]:11.1f} {out[3]:10.1f}")
        rows.append((name, parts, yr, has_tail))
    print("\n  Sliding (backwards, at the top of the picture):")
    for name, parts, yr, has_tail in rows:
        res = []
        for w in (False, True):
            m, cg = combine(parts + ([wash] if w else []))
            W = m * G
            txt = f"{slide_force(W, MU_RUBBER):.1f} on rubber feet"
            if has_tail:
                ya = inf["feet_e"][0][1]
                f2 = slide_two(W, cg[1], ya, yr, pts["top of the picture"], MU_RUBBER, MU_PETG)
                txt += f", {f2:.1f} if the bare tail carries its share" if f2 else ", tips first if the bare tail carries its share"
            res.append(txt)
        print(f"  {name:40s} no washers {res[0]}; with washers {res[1]}")
        m, cg = combine(parts)
    print(f"\n  Total weight in use: today {combine([today, case, scr, pi])[0]:.2f} kg, "
          f"E {combine([cradle, tail, case, scr, pi])[0]:.2f} kg (plus 0.30 kg of washers in either)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "build"))
