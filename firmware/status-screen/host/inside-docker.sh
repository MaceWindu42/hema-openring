#!/bin/sh
# Run by build.sh inside the openring-status-screen-builder container: the
# board's program, then the PC tests and preview from the same code.
set -eu
src=/work/firmware/status-screen
out=$src/out
version=${OPENRING_FW_VERSION:?set OPENRING_FW_VERSION}

echo "== The board's program, version $version"
cd "$src"
pio run -e xiao_esp32s3
build=$PLATFORMIO_WORKSPACE_DIR/build/xiao_esp32s3
mkdir -p "$out/screens"
rm -f "$out"/openring-status-screen-*.bin "$out"/screens/*
cp "$build/merged.bin" "$out/openring-status-screen-$version.bin"
cp "$build/firmware.bin" "$out/openring-status-screen-$version-app.bin"

echo "== The PC tests and preview"
libs=$PLATFORMIO_WORKSPACE_DIR/libdeps/xiao_esp32s3
# The Adafruit GFX the board was built with: the version pinned in
# platformio.ini.
gfx_version=$(sed -n 's|^ *adafruit/Adafruit GFX Library@||p' "$src/platformio.ini")
gfx=""
for dir in "$libs"/Adafruit\ GFX\ Library*; do
  grep -qx "version=$gfx_version" "$dir/library.properties" 2>/dev/null && gfx=$dir
done
[ -n "$gfx" ] || { echo "Adafruit GFX Library $gfx_version is not in $libs" >&2; exit 1; }
host=/tmp/host
mkdir -p "$host"
# Adafruit GFX and the drawing code see the Arduino stand-in (ARDUINO=100);
# the message reader uses ArduinoJson's plain C++ side, as it would anywhere.
flags="-std=c++17 -O1 -Wall -I$src/host/shim -I$src/lib/screen -I$libs/ArduinoJson/src -I$libs/QRCode/src"
gcc -c -O1 -I"$libs/QRCode/src" "$libs/QRCode/src/qrcode.c" -o "$host/qrcode.o"
# shellcheck disable=SC2086 # flags is one word per flag, on purpose
g++ $flags -DARDUINO=100 -I"$gfx" -c "$gfx/Adafruit_GFX.cpp" -o "$host/gfx.o"
# shellcheck disable=SC2086
g++ $flags -DARDUINO=100 -I"$gfx" -c "$src/lib/screen/layout.cpp" -o "$host/layout.o"
# shellcheck disable=SC2086
g++ $flags -c "$src/lib/screen/protocol.cpp" -o "$host/protocol.o"
for program in test render; do
  # shellcheck disable=SC2086
  g++ $flags -DARDUINO=100 -I"$gfx" "$src/host/$program.cpp" "$host/protocol.o" "$host/layout.o" "$host/gfx.o" "$host/qrcode.o" -o "$host/$program"
done
"$host/test"
"$host/render" "$src/host/examples.txt" "$out/screens"
python3 "$src/host/png.py" "$out/screens"
rm -f "$out"/screens/*.pbm
ls -l "$out" "$out/screens"
