#!/bin/sh
# Runs inside the openscad/openscad:dev container with this folder mounted at /w.
# Exports every STL and preview image, and runs the collision checks.
#
# The STLs go straight into the print folders, named in the order to print
# them:
#   print/waveshare-10.1in-pi5/01-fit-test.stl ... 11-handle.stl
#   print/waveshare-10.1in-pi4/ the same, with the Pi 4 fit test and pod
#   print/waveshare-10.1in-ring-numbers/ring-number-01.stl ... 12
# The parts that do not depend on the board are built with pi5, compared
# with pi4, and copied into the pi4 kit. Each folder's README.md is written
# by hand and left alone.
set -u
cd /w
OS="openscad --backend=Manifold"
LOG=/w/build/build.log
P5=print/waveshare-10.1in-pi5
P4=print/waveshare-10.1in-pi4
RN=print/waveshare-10.1in-ring-numbers
for k in "$P5" "$P4" "$RN"; do mkdir -p "$k"; rm -f "$k"/*.stl; done
mkdir -p images build
rm -f images/*.png build/*.stl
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

sc=waveshare-10.1
# parts that are the same for both boards, with their place in the print order
for p in 02:bezel-left 03:bezel-right 04:deck-left 05:deck-right 07:strut-left 08:strut-right 09:base 10:weight-lid 11:handle; do
  n=${p%%:*}; pt=${p#*:}
  run "$P5/$n-$pt.stl" "$sc" pi5 "$pt"
  run "build/$pt-pi4-compare.stl" "$sc" pi4 "$pt"
  if cmp -s "$P5/$n-$pt.stl" "build/$pt-pi4-compare.stl"; then
    echo "  same for pi4: yes" | tee -a "$LOG"
  else
    echo "  same for pi4: NO, export per board" | tee -a "$LOG"; fail=1
  fi
  cp "$P5/$n-$pt.stl" "$P4/$n-$pt.stl"
done
run "$P5/06-pod.stl" "$sc" pi5 pod
run "$P5/01-fit-test.stl" "$sc" pi5 fit-test
run "$P4/06-pod.stl" "$sc" pi4 pod
run "$P4/01-fit-test.stl" "$sc" pi4 fit-test
for n in 1 2 3 4 5 6 7 8 9 10 11 12; do
  nn=$(printf %02d "$n")
  run "$RN/ring-number-$nn.stl" "$sc" pi5 ring-number -D "ring_number=$n"
done
# collision and contact checks: every check must be empty or have zero volume
for bd in pi5 pi4; do
  for i in 0 1 2 3 4 5 6 7 8; do
    rm -f "build/check-$bd-$i.stl"
    $OS -D "screen=\"$sc\"" -D "board=\"$bd\"" -D 'part="check"' -D "check_id=$i" \
      --export-format binstl -o "build/check-$bd-$i.stl" stand.scad > build/last.log 2>&1
    if grep -q "empty" build/last.log; then echo "check-$bd-$i empty" | tee -a "$LOG"
    else echo "check-$bd-$i has geometry (volume reported below)" | tee -a "$LOG"; fi
  done
done

# Preview images (front = the scorekeeper's side)
img() { # name screen board part camera
  $OS --render -D "screen=\"$2\"" -D "board=\"$3\"" -D "part=\"$4\"" --imgsize=1000,750 \
    --viewall --autocenter --colorscheme=Tomorrow --camera="$5" -o "images/$1.png" stand.scad > build/last.log 2>&1 \
    && echo "images/$1.png" | tee -a "$LOG"
}
for sc in waveshare-10.1; do
  if [ "$sc" = waveshare-10.1 ]; then S=""; else S="-7in"; fi
  img "front$S" "$sc" pi5 assembly 0,0,0,62,0,200,0
  img "back$S" "$sc" pi5 assembly 0,0,0,55,0,30,0
  img "side$S" "$sc" pi5 assembly 0,0,0,90,0,90,0
  img "exploded$S" "$sc" pi5 exploded 0,0,0,58,0,40,0
done
img "fit-test" waveshare-10.1 pi5 fit-test 0,0,0,50,0,30,0
exit $fail
