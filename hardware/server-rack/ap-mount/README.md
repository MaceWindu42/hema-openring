# Access point mount

A printed mount for a UniFi U7 Lite access point, so it can stand on top of the server rack or hang face down from a tripod or light stand. Original design, MIT licence. **Not printed or tried on a real access point yet.**

![The mount on its rack base, with the access point's outline](preview.png)

## Where to put the access point

- **At an event: up high, face down.** On a light stand at 2 to 2.5 m near the middle of the rings, the signal goes over people instead of through them. This is the way it is made to work, like on a ceiling.
- **On top of the rack:** fine for club nights, testing and small rooms. The lead from the PoE adapter on the rack's top shelf is only a few centimetres long.

## How it works

Two printed parts, and the mounting ring from the access point's own box:

1. **The puck** (130 mm across, hides behind the 171.5 mm access point). The access point's mounting ring screws onto it with two M3 screws. Ubiquiti does not publish the ring's hole spacing, so the puck has eight slots that run out from the middle: turn the ring until two of its holes sit over a pair of slots. A groove under each slot holds the M3 nut so it cannot turn. The network lead runs in the channel across the top and out at the edge (the arrow underneath points to that side). A 1/4 inch camera-thread nut sits in the middle.
2. **The rack base** (100 mm square). It sticks to the rack's top panel and has a 1/4 inch bolt pointing up. The puck screws onto it.

The same puck screws onto anything with a 1/4 inch camera thread:

- a camera tripod
- a light stand with an umbrella swivel bracket (lets the access point hang face down at any angle)
- a speaker or microphone stand, with a 5/8 inch to 1/4 inch thread adapter

## Print

The four files are in [stl/](stl/), numbered in the order to print them. **[Download them as one zip](https://github.com/MaceWindu42/hema-openring/releases/download/print-files/openring-print-ap-mount.zip)**, or open a file and use the download button.

PETG, flat side down, no supports. 3 walls, 15% infill.

| File | Part | About |
|---|---|---|
| [stl/1-fit-test.stl](stl/1-fit-test.stl) | Thin copy of the puck's top. **Print this first** | 35 g, about an hour |
| [stl/2-nut-test.stl](stl/2-nut-test.stl) | Checks the 1/4 inch nut, the 1/4 inch bolt head and an M3 nut fit | 5 g |
| [stl/3-puck.stl](stl/3-puck.stl) | The puck | 80 g |
| [stl/4-rack-base.stl](stl/4-rack-base.stl) | Base for the top of the rack | 25 g |

Weights are estimates.

## Buy

- 1 hex nut, 1/4"-20 (for the puck)
- 1 hex bolt, 1/4"-20 × 1/2" (for the rack base)
- 2 pan-head screws M3 × 20, with 2 M3 nuts and 2 washers (ring to puck)
- A pair of 3M Dual Lock strips or similar, to hold the rack base on the rack's top panel and take it off again
- For hanging it up: a light stand that reaches 2.5 m and an umbrella swivel bracket with a 1/4 inch stud, about $35 together. Or a camera tripod you already have

## Putting it together

1. Lay the access point's mounting ring on the **fit test** piece and turn it until two of its screw holes sit over two slots. If no pair lines up, measure the hole spacing and change `slot_r0`, `slot_r1` or `slot_n` in [ap-mount.scad](ap-mount.scad).
2. Drop the 1/4 inch nut into the pocket in the middle of the puck, from the top.
3. Screw the ring onto the puck: M3 screws down through the ring and the slots, nuts in the grooves underneath.
4. Plug the network lead into the access point, lay the lead in the channel, and twist the access point onto its ring.
5. Screw the puck onto the rack base, the tripod or the swivel bracket until snug.

## Changing it

Every size is a named number at the top of [ap-mount.scad](ap-mount.scad). To build the parts again, from this folder:

```
openscad -D 'part="puck"' -o stl/3-puck.stl ap-mount.scad
```

Parts are `fit_test` (saved as `stl/1-fit-test.stl`), `nut_test` (`stl/2-nut-test.stl`), `puck` (`stl/3-puck.stl`), `rack_base` (`stl/4-rack-base.stl`), and `all` for a preview.

## Not checked yet

- The mounting ring's size and hole spacing (not published; the slots cover 16 to 60 mm from the middle)
- Whether the network plug and its boot fit the 11 × 7 mm channel under the access point
- Whether the access point sits flat on the puck when twisted onto its ring
