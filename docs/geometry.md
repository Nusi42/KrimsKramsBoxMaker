# Geometry

What the parts measure and why. The numbers live once, in `engine/spec.ts`;
this page says how they fit together. All lengths are millimetres.

## Sources

Gridfinity is an invention of Zack Freedman. The dimensions here follow the
community's [specification](https://gridfinity.xyz/specification/).

## Grid

| What                     | Size                                           |
| ------------------------ | ---------------------------------------------- |
| Grid unit                | 42 × 42                                        |
| Height unit              | 7                                              |
| Gap between bin and grid | 0.5 in total, so one unit is 41.5 wide outside |
| Corner radius            | 3.75 for a bin, 4 for a baseplate cell         |

A bin of `n` height units is `n × 7` high without its stacking lip. The lip
adds 3.8. **Height is** offers three other ways to give the height; they end
in the same measure (`binSize` in `engine/bin.ts`).

## The three profiles

Foot, socket and lip are the same shape three times: a 45° slope, a straight
piece, a 45° slope. "Inset" is how far the outline lies inside the widest one.

| Foot of a bin |       | Socket of a plate |       | Stacking lip |       |
| ------------- | ----- | ----------------- | ----- | ------------ | ----- |
| height        | inset | height            | inset | height       | inset |
| 0             | 2.95  | 0                 | 2.85  | 0            | 2.6   |
| 0.8           | 2.15  | 0.7               | 2.15  | 0.7          | 1.9   |
| 2.6           | 2.15  | 2.5               | 2.15  | 2.5          | 1.9   |
| 4.75          | 0     | 4.65              | 0     | 4.4          | 0     |

The lip would end in a knife edge at 4.4; it is cut off at 3.8, where it is
still 0.6 wide. Below the body's top it goes on straight for 1.2 and then
slopes back to the wall at 45°, so it prints without supports. The slim lip
leaves out its lowest slope for a wider opening.

`engine/fit.test.ts` puts the parts into each other and measures what they
share: nothing where they belong, something as soon as they are moved.

## Texts and pictures

A mark keeps 1.5 from the walls, the rounded edge and the scoop of its
compartment, gets smaller where it would not fit, and stops at that border when
it is moved. In an L-shaped compartment it stays in the largest rectangle.
Hollow feet and risers have no closed floor and carry none.

| Surface | Deepest                                           | Highest            |
| ------- | ------------------------------------------------- | ------------------ |
| Floor   | the floor less 0.4, or half of it if that is more | 1 below the top    |
| Wall    | the wall less 0.4, or half of it if that is more  | 0.2                |
| Ledge   | 0.6 of its 1                                      | the ledge sinks so |

Two bins side by side have 0.5 between them, so two raised walls still pass.
Patterns leave the place of a mark closed.

A picture is read as grey values at up to 800 pixels. Its outlines run between
the pixels, where the value crosses the limit (marching squares); the limit is
Otsu's unless set by hand. A relief has one outline for each step
(`engine/picture.ts`).

Split into colours, every point gets the filament that looks closest, by the
distance in Oklab (`engine/colour.ts`); of more filaments than wanted, those
are taken that come closest to the whole picture. Points on a soft edge between
two colours go to one of the two, so no third colour runs along it. The areas
lie side by side without a gap or an overlap. What gets the bin's own filament,
the first of the list, is no part of its own.

`npm run fonts` writes the fonts' outlines from their
packages into `engine/fonts.ts`.

## Magnets and screws

A hole sits 8 from the edges of its grid unit, in the foot and in the plate,
so that magnets meet. A foot gets one only where 0.4 of its bottom is left
around it: at a grid of 42 full and half feet have room, quarter feet do not.

The usual magnet is 6 × 2; the hole is 6.5 wide. Ribbed holes hold a magnet
without glue. Where a screw hole goes on above a magnet hole, two steps of one
layer (0.2) each give the printer edges to bridge between.

The thumbscrew thread is M15 × 1.5: a circle whose centre goes round once per
pitch.

## Lite base and riser

The feet of a lite base are hollow. Their shell is measured across the slope,
so the inside is moved in by the shell times √2 and stays as thick on the
slopes as asked for. A riser has no floor at all and lifts what stands in it.

## Baseplates

A frame has no floor. Every other style stands on one, which grows where
magnets, screw heads or weights need the room. A screw head goes in below a
magnet in the same place, so their depths add up. Split plates are cut on the
grid lines into pieces that fit the bed and are about equally large. They are
joined where two bars cross a seam, or with a short joint in the middle of each
cell's bar where none does.

Bow-tie keys go into pockets under the seams. **Tabs that click in** are part of
the left or front piece; the next one is pressed onto them from above. A tab is
2.2 high and reaches 5 into the other piece (the short one 1.4), which counts
towards the bed. Behind a neck of 1.6 its head is 2.8 wide: that holds the pieces
together sideways. Half way up a bump of 0.2 snaps into a groove, past the
0.55 or so of the bar beside the pocket. With a clearance of 0.2 or more there is
nothing to snap past. The pocket opens by 0.3 at the bottom, for a first layer
that was pressed wide.

The list of printers (`app/printers.ts`) sets the size of the bed. It has the
area for one part of one material: with two nozzles, what one of them
reaches, and where the slicer keeps a corner free, a rectangle without it.

### The outside edge

The bars of a plate end in a sharp ridge at the top, the outer ones too. **Extra
width** puts solid material around the grid; in a drawer it is taken from the
border, and the grid gets a unit smaller where that is not enough. The rim
stands only outside the cells, so bins keep their play.

Corners are rounded only as far as the narrowest place of the edge allows, so
that no socket is cut: over an edge of width _e_ up to
((_e_ + 4) × √2 − 4 − _t_) / (√2 − 1), which leaves _t_ = 1.2 of the edge at the
corner, or all of a narrower one. A corner is never rounder than half the plate,
and beside a cell that was left out no rounder than a socket.

In some drawers the floor meets the sides in a hollow curve, like a silicone
joint. A joint of radius _r_ reaches _r_ − √(_r_² − (_r_ − _z_)²) into the drawer at
height _z_. The plate, and the rim on it, is cut back by that much along its
outline in steps of one layer (0.2), each as far as the joint reaches at the
layer's lower side. On the floor that is all of _r_, of which 1.2 may go under
the outer bars; so the edge is at least _r_ − 1.2 wide on every side with a joint,
and the grid gets smaller where the drawer has no room for that. A side without
a joint keeps its straight edge, up to the corner.

## Bins of a free size

**Custom size** sets the outside itself. As many whole units
as fit have feet, at the side or corner chosen; the rest hangs over on the other
side at 4.75, above the 4.65 of a baseplate and its solid border. Half and
quarter feet also go below the rest where a whole one of them fits. **Cut feet
below the rest** adds narrower ones, from 8 wide on.

In the drawer plan the feet need cells, and the rest may lie on the border up to
the side of the drawer. A bin whose grid unit is not 42 takes up its real size from
the corner of its first cell. Its feet fit no cell, so only an overlap with
another bin or the side of the drawer is refused.

## Elements

Walls, ledges and scoops put in by hand (`engine/elements.ts`) are aligned with
the rectangle around them to a side or corner of the room between the outer
walls, and then moved; their middle never leaves that room. Without a length
they go from wall to wall. Walls and ledges end where dividers do; a ledge is 1
thick with a slope of 45° below it. Texts and pictures do not avoid them.

## Item holders

The bevel at a hole's rim is never wider than half the wall between two holes,
less 0.1: so 0.2 of the wall is left at the top, and the holes stay apart.

## Walls and joints

Joints and walls take the place of a bin (`engine/walls.ts`). A joint has the
foot of a bin of one unit, or half of one, and stands on its middle; so walls
run from the middle of one cell to the middle of another, and the outermost
ones have half a cell outside them. **Width** and **Depth** count the cells the
joints take on the baseplate.

| What                                    | Size                               |
| --------------------------------------- | ---------------------------------- |
| Wall                                    | 1.6 thick, from 4.75 up to the top |
| Play on each side of it and at its ends | 0.15                               |
| Joint around the wall                   | 1.6 on each side                   |
| Depth of a slot                         | 5, less where joints stand close   |

The top is at `n × 7`, like the body of a bin; there is no stacking lip. The
slots are open at the top only, and the foot is their floor. The baseplate holds
the joints apart, so nothing else has to lock a wall. Arms of joints side by
side keep 1 between them; where less than 2 of a slot is left, there is an error
in place of parts.

Walls in one line are one piece until they reach another wall or the longest
length; there a joint has to be. Above 300 parts each kind is made once, with
the number needed in its name.

### Walls clamped onto the rims

Walls can also sit right on the lines of the grid (`engine/rim.ts`): two jaws
reach down on both sides of the rim between two cells. What is below the top of
the rim is cut to the sockets, so a clamp follows the round corners where rims
cross. Walls that meet are cut to a point towards each other.

| What                               | Size                              |
| ---------------------------------- | --------------------------------- |
| Rim, where it is upright           | 4.3 wide, from 0.7 to 2.5 up      |
| Jaws                               | 1.2 thick, from 0.8 up            |
| Play at the rim                    | 0.05 on each side, can be below 0 |
| Clamp, inside                      | 6.8 wide up to 3.2, then sloped   |
| Clamp around the edge of the plate | 1.25 outside the plate            |
| Outer wall, from the plate's edge  | 2 to its outside                  |

The jaws take the room of a bin's foot, so no bin fits into a cell beside a
wall. Floors do: they leave out 0.25 more than the clamp takes, also at the
corner of a cell that two walls go around.

### Walls with feet, caps and floors

Walls can have feet of their own (`engine/footed.ts`). They stand in the middle
of cells, or beside the line between two cells. Every cell a wall stands in has
a foot. Where walls meet in one cell they share it: each gets the part of the
foot nearest to it, with 0.2 between them, so each piece goes in and out by
itself. On the lines an outer wall goes through and the others end at it.

| What                                     | Size                                 |
| ---------------------------------------- | ------------------------------------ |
| Floor on the feet, tiles and flat plates | 1.2 thick, from 4.75 up              |
| Outer wall on a line                     | 2 from the edge of the cell          |
| Inner wall on a line                     | 0.25 from the edge of the cell       |
| Cap                                      | 8 high, 1.2 of it above the walls    |
| Cap around the wall                      | 1.6 on each side, with 0.15 play     |
| Reach of a cap                           | 5 beyond the crossing, less if close |

The walls are lower by 1.2 where a cap sits, so its top is level with theirs,
and it stays within the outside size. Caps are printed upside down. An outer
wall on a line stands further in than an inner one because a cap needs that
room outside it. So the outermost crossings are closer together, and caps reach
only as far as leaves 1 between them there.

Walls always go on for at least 4 above the feet or clamps and the floors beside
them. Low walls get a cap that is less deep: its slot takes up to 0.6 of what
the wall has there, so it ends above everything below.

Cells without a wall can have a floor. Neighbouring ones are one piece until it
is larger than **Largest floor** each way. Tiles have feet; flat plates lie on
the baseplate. Equal pieces are counted together, however they are turned.

## Drawer cabinets

A drawer is a bin with a flat base and without a lip (`drawerDesign` in
`engine/cabinet.ts`): 0.4 lower and narrower on each side than its room. With a
grid for bins its floor is 4.65 higher and the grid is cut into it; without one
it can have everything a bin has inside. Its size in millimetres is the outside
of one drawer; as many whole units as fit are in the middle of it.

The handle is 40 wide and 14 deep, and stands 6 from the side of the drawer
where it is not in the middle. A text on the front takes the wider side beside
it. The openings of a cabinet's wall pattern keep away from the shelves by the
closed border. The cabinet is printed on its back.

## Files

A 3MF names every part's filament twice: as a material with its colour, as the
standard has it, and as a number in `Metadata/model_settings.config`, because
Bambu Studio takes neither names nor filaments of parts from the standard's
places.

3MF, STL and OBJ hold triangles, STEP holds the same body with its flat faces
joined. Round corners are 12 straight pieces per quarter. Every kind of design
is checked to be one closed body (`engine/solid.test.ts`).
