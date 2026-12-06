"""Report size, volume and an estimated print time and filament for STL files.

Usage: python stl_report.py [--md] file.stl [file.stl ...]

Each file is named with its folder, as the print folders reuse file names.

The print time and filament figures are ESTIMATES from the part volume and
surface area, not from a slicer. Assumptions (PETG on a Bambu Lab A1):
  - 0.2 mm layers, 3 walls, 4 top and 4 bottom layers, 15 % infill;
  - the shell is taken as surface area x 1.0 mm (about 3 walls of 0.42 mm);
  - extruded volume = shell + 15 % of the rest of the solid volume;
  - average effective flow 5.5 mm3/s including travel, plus 6 min for heating
    and levelling;
  - PETG density 1.27 g/cm3.
Bed fit: the part's bounding box in its print orientation must be at most
the bed size minus the margin on each side (A1: 256 x 256 x 256, margin 10).
"""
import struct
import sys

BED = (256.0, 256.0, 256.0)
MARGIN = 10.0
SHELL_MM = 1.0
INFILL = 0.15
FLOW = 5.5          # mm3/s average
OVERHEAD_MIN = 6.0
DENSITY = 1.27      # g/cm3


def read_stl(path):
    with open(path, "rb") as f:
        data = f.read()
    tris = []
    if data[:5] == b"solid" and b"facet" in data[:400]:
        verts = []
        for line in data.decode("ascii", "replace").splitlines():
            line = line.strip()
            if line.startswith("vertex"):
                verts.append(tuple(float(v) for v in line.split()[1:4]))
                if len(verts) == 3:
                    tris.append(verts)
                    verts = []
        return tris
    n = struct.unpack("<I", data[80:84])[0]
    off = 84
    for _ in range(n):
        vals = struct.unpack("<12f", data[off:off + 48])
        tris.append((vals[3:6], vals[6:9], vals[9:12]))
        off += 50
    return tris


def stats(tris):
    vol = 0.0
    area = 0.0
    lo = [1e9] * 3
    hi = [-1e9] * 3
    for a, b, c in tris:
        vol += (a[0] * (b[1] * c[2] - b[2] * c[1])
                - a[1] * (b[0] * c[2] - b[2] * c[0])
                + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6.0
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        cx, cy, cz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        area += 0.5 * (cx * cx + cy * cy + cz * cz) ** 0.5
        for p in (a, b, c):
            for i in range(3):
                lo[i] = min(lo[i], p[i])
                hi[i] = max(hi[i], p[i])
    size = [hi[i] - lo[i] for i in range(3)] if tris else [0, 0, 0]
    return abs(vol), area, size, lo


def estimate(vol, area):
    shell = min(vol, area * SHELL_MM)
    extruded = shell + INFILL * (vol - shell)
    minutes = extruded / FLOW / 60.0 + OVERHEAD_MIN
    grams = extruded / 1000.0 * DENSITY
    return extruded, minutes, grams


def main(argv):
    md = "--md" in argv
    files = [a for a in argv if a != "--md"]
    if md:
        print("| File | Size in print orientation (mm) | Fits A1 with 10 mm margin | Volume (cm3) | Est. filament (g) | Est. time |")
        print("|---|---|---|---|---|---|")
    ok_all = True
    for path in files:
        tris = read_stl(path)
        vol, area, size, lo = stats(tris)
        ext, minutes, grams = estimate(vol, area)
        fits = all(size[i] <= BED[i] - 2 * MARGIN for i in range(2)) and size[2] <= BED[2] - MARGIN
        ok_all = ok_all and fits
        on_bed = abs(lo[2]) < 0.05
        # The file and its folder (print/<kit>/1-fit-test.stl shows as
        # <kit>/1-fit-test.stl): the kits use the same file names.
        name = "/".join(path.replace("\\", "/").split("/")[-2:])
        h, m = divmod(int(round(minutes)), 60)
        t = f"{h} h {m:02d} min" if h else f"{m} min"
        if md:
            print(f"| {name} | {size[0]:.0f} x {size[1]:.0f} x {size[2]:.0f} | {'yes' if fits else 'NO'} | {vol / 1000:.1f} | {grams:.0f} | {t} |")
        else:
            print(f"{name}: tris={len(tris)} size={size[0]:.1f}x{size[1]:.1f}x{size[2]:.1f} "
                  f"vol={vol / 1000:.2f}cm3 area={area / 100:.0f}cm2 fits={fits} on_bed={on_bed} "
                  f"est={grams:.0f}g {t}")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
