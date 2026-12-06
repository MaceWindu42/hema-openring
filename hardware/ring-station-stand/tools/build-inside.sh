#!/bin/sh
# Runs inside the openscad/openscad:dev container with this folder mounted at /w.
# Exports every STL and preview picture of the version 2 case and stand, and
# runs the collision checks. The older screwed 10.1 inch design lives in
# v1-waveshare-10.1/ with its own build.
#
# The STLs go straight into the print folders, one folder per screen and
# board, named in the order to print them:
#   print/<kit>/1-fit-test.stl 2-case-front.stl 3-case-back.stl 4-stand.stl
#   print/ring-numbers/ring-number-01.stl ... ring-number-12.stl
# where <kit> is hosyond-7in-pi4, hosyond-7in-pi5, touch-display-2-pi4 or
# touch-display-2-pi5. The case back and the stand do not depend on the
# board: they are built once and copied into both kits of a screen. Each
# folder's README.md is written by hand and left alone.
set -u
cd /w
OS="openscad --backend=Manifold"
LOG=/w/build/build.log
KITS="hosyond-7in-pi4 hosyond-7in-pi5 touch-display-2-pi4 touch-display-2-pi5 ring-numbers"
for k in $KITS; do mkdir -p "print/$k"; rm -f "print/$k"/*.stl; done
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
same() { # a.stl b.stl what
  if cmp -s "$1" "$2"; then echo "  $3: same for pi4 and pi5" | tee -a "$LOG"
  else echo "  $3: DIFFERS between pi4 and pi5" | tee -a "$LOG"; fail=1; fi
}

for sc in hosyond7 td2; do
  case $sc in
    hosyond7) kit=hosyond-7in ;;
    td2) kit=touch-display-2 ;;
  esac
  # parts that do not depend on the board are built with pi4, compared with
  # pi5, and copied into the pi5 kit
  run "print/$kit-pi4/3-case-back.stl" "$sc" pi4 back
  run "build/back-$sc-pi5.stl" "$sc" pi5 back
  same "print/$kit-pi4/3-case-back.stl" "build/back-$sc-pi5.stl" "back-$sc"
  cp "print/$kit-pi4/3-case-back.stl" "print/$kit-pi5/3-case-back.stl"
  run "print/$kit-pi4/4-stand.stl" "$sc" pi4 stand
  run "build/stand-$sc-pi5.stl" "$sc" pi5 stand
  same "print/$kit-pi4/4-stand.stl" "build/stand-$sc-pi5.stl" "stand-$sc"
  cp "print/$kit-pi4/4-stand.stl" "print/$kit-pi5/4-stand.stl"
  for bd in pi4 pi5; do
    run "print/$kit-$bd/2-case-front.stl" "$sc" "$bd" front
    run "print/$kit-$bd/1-fit-test.stl" "$sc" "$bd" fit-test
    # collision and contact checks: every check must be empty or have zero volume
    for i in 0 1 2 3 4 5 6 7 8; do
      f="build/check-$sc-$bd-$i.stl"
      rm -f "$f"
      $OS -D "screen=\"$sc\"" -D "board=\"$bd\"" -D 'part="check"' -D "check_id=$i" \
        --export-format binstl -o "$f" stand.scad > build/last.log 2>&1
      if grep -q "empty" build/last.log; then echo "check-$sc-$bd-$i empty" | tee -a "$LOG"
      else echo "check-$sc-$bd-$i has geometry (volume reported below)" | tee -a "$LOG"; fi
    done
  done
done
for n in 1 2 3 4 5 6 7 8 9 10 11 12; do
  nn=$(printf %02d "$n")
  run "print/ring-numbers/ring-number-$nn.stl" hosyond7 pi4 ring-number -D "ring_number=$n"
done

# Pictures. Camera: translate x,y,z, rotate x,y,z, distance (A: = fit to view)
img() { # name screen board part camera
  case "$5" in
    A:*) V="--viewall --autocenter --camera=0,0,0,${5#A:},0";;
    *) V="--camera=$5";;
  esac
  $OS --render -D "screen=\"$2\"" -D "board=\"$3\"" -D "part=\"$4\"" --imgsize=1000,750 \
    $V --colorscheme=Tomorrow -o "images/$1.png" stand.scad > build/last.log 2>&1 \
    && echo "images/$1.png" | tee -a "$LOG"
}
img front hosyond7 pi4 assembly A:66,0,160
img back hosyond7 pi4 assembly A:62,0,25
img side hosyond7 pi4 assembly A:82,0,90
img storage hosyond7 pi4 storage A:58,0,145
img storage-section hosyond7 pi4 storage-section -48,-20,75,90,0,270,400
img exploded hosyond7 pi4 exploded A:60,0,35
img fit-test hosyond7 pi4 fit-test A:45,0,20
img holes-case hosyond7 pi4 labels-case A:40,0,48
img holes-stand-front hosyond7 pi4 labels-stand-front A:60,0,215
img holes-stand-back hosyond7 pi4 labels-stand-back A:62,0,25
img holes-stand-under hosyond7 pi4 labels-under A:145,0,20
img front-td2 td2 pi5 assembly A:66,0,160
img storage-td2 td2 pi5 storage A:58,0,145
exit $fail
