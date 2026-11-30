"""Turns the preview's PBM pictures into small PNG files, each pixel drawn
2 x 2 so the text is easy to read, with a thin grey frame for the edge of
the screen. Only Python's own modules.

    python3 png.py FOLDER     every FOLDER/*.pbm becomes FOLDER/*.png
"""
import pathlib
import struct
import sys
import zlib

SCALE = 2
FRAME = 2  # pixels of frame round the picture, after scaling


def read_pbm(path):
    data = path.read_bytes()
    parts = data.split(b"\n", 2)
    if parts[0] != b"P4":
        raise ValueError(f"{path} is not a binary PBM")
    width, height = (int(n) for n in parts[1].split())
    stride = (width + 7) // 8
    bits = parts[2]
    rows = []
    for y in range(height):
        row = bits[y * stride:(y + 1) * stride]
        rows.append([(row[x // 8] >> (7 - x % 8)) & 1 for x in range(width)])
    return width, height, rows


def chunk(kind, body):
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)


def write_png(path, width, height, rows):
    # Greyscale, 8 bits: 0 ink, 255 paper, 170 frame.
    out_w = width * SCALE + 2 * FRAME
    out_h = height * SCALE + 2 * FRAME
    raw = bytearray()
    frame_row = bytes([170]) * out_w
    for _ in range(FRAME):
        raw += b"\x00" + frame_row
    for row in rows:
        line = bytearray([170]) * FRAME
        for ink in row:
            line += (b"\x00" if ink else b"\xff") * SCALE
        line += bytearray([170]) * FRAME
        for _ in range(SCALE):
            raw += b"\x00" + line
    for _ in range(FRAME):
        raw += b"\x00" + frame_row
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", out_w, out_h, 8, 0, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)


def main():
    folder = pathlib.Path(sys.argv[1])
    for pbm in sorted(folder.glob("*.pbm")):
        width, height, rows = read_pbm(pbm)
        png = pbm.with_suffix(".png")
        write_png(png, width, height, rows)
        print(f"{png.name}: {png.stat().st_size // 1024 + 1} KB")


main()
