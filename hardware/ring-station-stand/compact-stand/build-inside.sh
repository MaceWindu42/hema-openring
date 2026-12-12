#!/bin/sh
# Runs inside the openscad/openscad:dev container with ring-station-stand/
# mounted at /w. Builds the compact stand (option E): its STLs, into its two
# print folders (print/hosyond-7in-pi4-compact and -pi5-compact, beside
# copies of the case files from the matching standard kit, so build those
# first with ../build.sh), its pictures (into compact-stand/images/), its
# collision checks, and the STLs the size and statics script reads (into
# compact-stand/build/). It never changes the standard kits' files.
set -u
cd /w/compact-stand
OS="openscad --backend=Manifold"
LOG=build/build.log
mkdir -p images build
rm -f images/*.png build/*.stl
: > "$LOG"
fail=0

run() { # out.stl file screen board part [extra -D]
  out=$1; f=$2; sc=$3; bd=$4; pt=$5; shift 5
  if $OS -D "screen=\"$sc\"" -D "board=\"$bd\"" -D "part=\"$pt\"" "$@" \
      --export-format binstl -o "$out" "$f" > build/last.log 2>&1; then
    echo "$out  $(grep -o "Status: *[A-Za-z]*" build/last.log | head -1)" | tee -a "$LOG"
  else
    echo "$out  FAILED" | tee -a "$LOG"; cat build/last.log >> "$LOG"; fail=1
  fi
}

# Print files (Hosyond 7 inch; the cradle and the tail do not depend on the board)
run build/cradle-hosyond-7in.stl cradle.scad hosyond7 pi4 e-cradle
run build/tail-cover-hosyond-7in.stl cradle.scad hosyond7 pi4 e-tail
run build/fit-test-option-e-hosyond-7in.stl cradle.scad hosyond7 pi4 e-fit
run build/cradle-hosyond7-pi5.stl cradle.scad hosyond7 pi5 e-cradle
run build/tail-hosyond7-pi5.stl cradle.scad hosyond7 pi5 e-tail
for p in cradle tail-cover; do
  a=build/$p-hosyond-7in.stl; b=build/$(echo $p | sed 's/-cover//')-hosyond7-pi5.stl
  if cmp -s "$a" "$b"; then echo "  $p: same for pi4 and pi5" | tee -a "$LOG"; else echo "  $p: DIFFERS between pi4 and pi5" | tee -a "$LOG"; fail=1; fi
done
# The two print folders: these three files, and the case files (and the
# case's fit test) from the matching standard kit, numbered in print order.
for bd in pi4 pi5; do
  kit=../print/hosyond-7in-$bd
  dest=../print/hosyond-7in-$bd-compact
  mkdir -p "$dest"
  cp "$kit/1-fit-test.stl" "$dest/1-fit-test.stl"
  cp build/fit-test-option-e-hosyond-7in.stl "$dest/2-fit-test-compact.stl"
  cp "$kit/2-case-front.stl" "$dest/3-case-front.stl"
  cp "$kit/3-case-back.stl" "$dest/4-case-back.stl"
  cp build/cradle-hosyond-7in.stl "$dest/5-cradle.stl"
  cp build/tail-cover-hosyond-7in.stl "$dest/6-tail-cover.stl"
  echo "  $dest: written" | tee -a "$LOG"
done

# Today's stand, from stand.scad as it is, to show the kit's file is unchanged
run build/today-stand.stl ../stand.scad hosyond7 pi4 stand
if cmp -s build/today-stand.stl ../print/hosyond-7in-pi4/4-stand.stl; then
  echo "  today's stand: identical to print/hosyond-7in-pi4/4-stand.stl" | tee -a "$LOG"
else
  echo "  today's stand: DIFFERS from print/hosyond-7in-pi4/4-stand.stl" | tee -a "$LOG"; fail=1
fi

# Collision and contact checks for every screen and board
for sc in hosyond7 td2; do
  for bd in pi4 pi5; do
    for i in 0 1 2 3 4 5 6 7; do
      f="build/echeck-$sc-$bd-$i.stl"
      $OS -D "screen=\"$sc\"" -D "board=\"$bd\"" -D 'part="e-check"' -D "e_check_id=$i" \
        --export-format binstl -o "$f" cradle.scad > build/last.log 2>&1
      if grep -q "empty" build/last.log; then echo "echeck-$sc-$bd-$i empty" | tee -a "$LOG"
      else echo "echeck-$sc-$bd-$i has geometry (volume reported below)" | tee -a "$LOG"; fi
    done
  done
done

# Pieces for the sizes and the statics (world coordinates, in use or stored)
for p in e-mass-cradle e-mass-tail e-mass-case e-mass-screen e-mass-pi e-cover-on-case e-stored-today; do
  run "build/$p.stl" cradle.scad hosyond7 pi4 "$p" -D 'show_dummies=false'
done
run build/e-use-e.stl cradle.scad hosyond7 pi4 e-use-e -D 'show_dummies=false'
run build/e-use-today.stl cradle.scad hosyond7 pi4 e-use-today -D 'show_dummies=false'
$OS -D 'screen="hosyond7"' -D 'part="e-info"' -o build/info.stl cradle.scad 2>&1 | grep EINFO | sed 's/ECHO: //; s/"//g' > build/info.txt

# Pictures. Camera: rotate x,y,z (fit to view); o: orthographic
img() { # name part rx,ry,rz [ortho] [size]
  pr=""; [ "${4:-}" = o ] && pr="--projection=o"
  $OS --render -D 'screen="hosyond7"' -D 'board="pi4"' -D "part=\"$2\"" --imgsize=${5:-1200,800} \
    --viewall --autocenter --camera=0,0,0,$3,0 $pr --colorscheme=Tomorrow -o "images/$1.png" cradle.scad > build/last.log 2>&1 \
    && echo "images/$1.png" | tee -a "$LOG"
}
img use e-assembly 66,0,200
img use-back e-assembly 62,0,25
img use-side e-assembly 90,0,90 o
img storage e-storage 55,0,200
img parts e-parts 55,0,30
img fit-test e-fit 50,0,30
img joint-section e-joint-section 90,0,0 o
img cover-section e-cover-section 90,0,0 o
img compare-use e-compare-use 75,0,180 o 1400,700
img compare-side e-compare-side 90,0,90 o 1400,700
img compare-top e-compare-top 0,0,180 o 1400,700
img compare-storage e-compare-storage 55,0,200 o 1400,700
exit $fail
