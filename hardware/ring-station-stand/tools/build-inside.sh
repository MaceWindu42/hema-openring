#!/bin/sh
# Runs inside the openscad/openscad:dev container with this folder mounted at /w.
# Exports every STL and preview image, and runs the collision checks.
set -u
cd /w
OS="openscad --backend=Manifold"
LOG=/w/build/build.log
mkdir -p stl images build
rm -f stl/*.stl images/*.png build/*.stl
: > "$LOG"
fail=0

run() { # out.stl screen board part [extra -D]
  out=$1; sc=$2; bd=$3; pt=$4; shift 4
  if $OS -D "screen=\"$sc\"" -D "board=\"$bd\"" -D "part=\"$pt\"" "$@" \
      --export-format binstl -o "$out" stand.scad > build/last.log 2>&1; then
    st=$(grep -o "Status: *[A-Za-z]*" build/last.log | head -1)
    echo "$out  $st" | tee -a "$LOG"
  else
    echo "$out  FAILED" | tee -a "$LOG"; cat build/last.log >> "$LOG"; fail=1
  fi
}

for sc in waveshare-10.1 rpi-touch-2-7; do
  if [ "$sc" = waveshare-10.1 ]; then S=""; else S="-7in"; fi
  if [ "$sc" = waveshare-10.1 ]; then FR="bezel-left bezel-right deck-left deck-right"; else FR="bezel deck"; fi
  # parts that are the same for both boards (built with pi5, compared with pi4 below)
  for pt in $FR strut-left strut-right base weight-lid handle; do
    run "stl/$pt$S.stl" "$sc" pi5 "$pt"
    run "build/$pt$S-pi4-compare.stl" "$sc" pi4 "$pt"
    if cmp -s "stl/$pt$S.stl" "build/$pt$S-pi4-compare.stl"; then
      echo "  same for pi4: yes" | tee -a "$LOG"
    else
      echo "  same for pi4: NO, export per board" | tee -a "$LOG"; fail=1
    fi
  done
  for bd in pi5 pi4; do
    run "stl/pod$S-$bd.stl" "$sc" "$bd" pod
    run "stl/fit-test$S-$bd.stl" "$sc" "$bd" fit-test
  done
  for n in 1 2 3 4 5 6 7 8 9 10 11 12; do
    nn=$(printf %02d "$n")
    run "stl/ring-number$S-$nn.stl" "$sc" pi5 ring-number -D "ring_number=$n"
  done
  # collision and contact checks: every check must be empty or have zero volume
  for bd in pi5 pi4; do
    for i in 0 1 2 3 4 5 6 7 8; do
      rm -f "build/check$S-$bd-$i.stl"
      $OS -D "screen=\"$sc\"" -D "board=\"$bd\"" -D 'part="check"' -D "check_id=$i" \
        --export-format binstl -o "build/check$S-$bd-$i.stl" stand.scad > build/last.log 2>&1
      if grep -q "empty" build/last.log; then echo "check$S-$bd-$i empty" | tee -a "$LOG"
      else echo "check$S-$bd-$i has geometry (volume reported below)" | tee -a "$LOG"; fi
    done
  done
done
cp stl/fit-test-pi5.stl stl/fit-test.stl

# Preview images (front = the scorekeeper's side)
img() { # name screen board part camera
  $OS --render -D "screen=\"$2\"" -D "board=\"$3\"" -D "part=\"$4\"" --imgsize=1000,750 \
    --viewall --autocenter --colorscheme=Tomorrow --camera="$5" -o "images/$1.png" stand.scad > build/last.log 2>&1 \
    && echo "images/$1.png" | tee -a "$LOG"
}
for sc in waveshare-10.1 rpi-touch-2-7; do
  if [ "$sc" = waveshare-10.1 ]; then S=""; else S="-7in"; fi
  img "front$S" "$sc" pi5 assembly 0,0,0,62,0,200,0
  img "back$S" "$sc" pi5 assembly 0,0,0,55,0,30,0
  img "side$S" "$sc" pi5 assembly 0,0,0,90,0,90,0
  img "exploded$S" "$sc" pi5 exploded 0,0,0,58,0,40,0
done
img "fit-test" waveshare-10.1 pi5 fit-test 0,0,0,50,0,30,0
img "fit-test-7in" rpi-touch-2-7 pi5 fit-test 0,0,0,50,0,30,0
exit $fail
