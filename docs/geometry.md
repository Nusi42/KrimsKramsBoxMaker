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
(`kit/print/picture.ts`).

Split into colours, every point gets the filament that looks closest, by the
distance in Oklab (`kit/print/colour.ts`); of more filaments than wanted, those
are taken that come closest to the whole picture. Points on a soft edge between
two colours go to one of the two, so no third colour runs along it. The areas
lie side by side without a gap or an overlap. What gets the bin's own filament,
the first of the list, is no part of its own.

The fonts are outlines, too (`kit/print/fonts.ts`), from which `kit/print/text.ts` sets
a line of text. They have the letters of Western European languages; another one is printed as a
frame, and a note says which.

A text or shape of its own colour names a filament by its number. The text on a plate to swap does
so, too; without a number it has the second one, if the list has two. When a filament is deleted,
what was in it gets that of the bin, and what was flush there is engraved
(`kit/work/filaments.ts`). A filament that changes its colour along the spool gives each layer the
colour that has come out by then: what the layer takes is solid along its outlines and at tops and
bottoms, and infill elsewhere, and each change to the filament takes 0.4 g more
(`kit/print/spool.ts`), over all parts of a bed together and from bed to bed. No slicer is told of
it, and pictures are not split into such a filament.

### Pockets in the shape of a picture

On a solid block a picture is cut in from above, as deep as the floor allows
(0.4 less than the block and its floor have). With **True width of the whole
picture** nothing is fitted: a point of the picture is that width divided by the
picture's points, so the outline comes out as large as the thing was, plus
**Thicker by**. What does not fit is made smaller, with a note. An SVG says its
size itself; for a photo the page works it out from a line over something of
known length. The slot for fingers goes across the middle of the pocket and
2 × 9 beyond it, as deep as the pocket.

## Labels to swap

The plates have the sizes that others use, so theirs fit too: 36, 78, 120 … wide
(a grid unit apart), 11 deep and 1.2 thick (`engine/labelplate.ts`). The ledge is
at least 14 deep and 2 thick for them. The socket has the play that is set on every
side; two round ribs at each end press 0.07 into the plate. A notch at the front
lets a fingernail under it.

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
cell's bar where two pieces get none that way.

Bow-tie keys go into pockets under the seams. Where two seams cross there is a pocket
for either way, and one key. **Tabs that click in** are part of the
left or front piece; the next one is pressed onto them from above. A tab is 2.2 high
and reaches 5 into the other piece (the short one 1.3), which counts towards the bed.
Behind a neck of 1.4 its head is 2.6 wide: that holds the pieces together sideways.
Tabs have 0.05 more play than keys, as something this small prints large; the ones without
a bump have 0.1 more. Half way up a
bump of 0.25 snaps into a groove, past the 0.55 or so of the bar beside the pocket.
With a clearance of 0.2 or more there is nothing to snap past. A guide sits 9 from
both ends of every seam, or further in where a rounded joint or a cut corner takes the
plate away: around a single tab the pieces would twist. It is a short tab, 2.4 wide at
the seam and 4.2 at its end, but without a bump, so that only one tab has to snap. The
pocket opens by 0.3 at the bottom, for a first layer that was pressed wide. For the
same reason each piece keeps 0.1 away from a seam with tabs, and 0.4 in the lowest
0.3: sides that touch jam over the length of a plate.

The list of printers (`kit/print/printers.ts`) sets the size of the bed. It has the
area for one part of one material: with two nozzles, what one of them
reaches, and where the slicer keeps a corner free, a rectangle without it.

The grid unit and the height unit belong to a design, as parts fit together only with
the same ones. A new part starts with those entered last, until a reset.

The bed belongs to the user, not to a design. Once it is chosen, every plate is split
for it, also one from a file made for another printer; the parts are laid
out on it where all of them have room, and a part that does not fit on it either way round is told.

**Split lines** set by hand take the place of the program's, for each direction by
itself; a piece larger than the bed is told. **Wide borders as strips** cuts the
border off along the grid from 8 wide on, above a rounded joint from 8 plus its
radius: less has no room for a key.

### Corners of the drawer

A corner can be cut off, round (a quarter ellipse) or notched. That is taken off
the plate, and a cell is closed when a bin in it, with its round corners, would
reach into it. What is left of such a cell is solid border.

### Stacked plates

Printed on top of each other, every second plate is upside down
(`engine/towers.ts`). Ridges then stand on ridges and undersides on undersides,
so nothing hangs over and no supports are needed; the gap, 0.25 unless set, keeps them
apart. In print, 0.2 fused with layers of 0.2; 0.25 and 0.3 came apart, with a rough
underside. The ridges are cut off by 0.4, to have something flat to meet on; bins stand
on the slopes below and do not notice. Only pieces with the same outline and
ridges, turned or mirrored, go into one tower. Click tabs, magnets and floors would
hang over: stacked plates are frames joined by keys.

### The outside edge

The bars of a plate end in a sharp ridge at the top, the outer ones too. The **edges
around the grid** are solid material outside it; in a drawer they are the least
widths and are taken from the border, and the grid gets a unit smaller where that is
not enough. The **gap to the drawer** comes off the drawer's size on every side first. The rim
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

**Extend edge bins** in the drawer plan makes a bin at the edge as much larger as the
border is wide, less 0.5 to the side of the drawer. Beside a rounded joint it ends
where the joint is at 4.75, the height at which it hangs over.

A bin of a higher layer stands on the lips of those below. It is told as loose where
below any of its cells there is no bin, one of another height, or one without a
lip. A layer adds the height without the lip, a stackable lid its own.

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

## Handle holes, drainage and round corners

A handle hole begins 2 below the lip and ends at least 2 above the rounded edge of
the floor. It keeps 3 from the round corners of the bin, and a wall that leaves it
less than 8 of height has none. A drainage hole goes through the middle of every
grid unit; near a divider it moves aside until 0.4 is left between them. The
upright corners of a compartment are at most as round as half its width.

## Lids

All lids lie in the stacking lip like the foot of a bin (`engine/lid.ts`).

| Lid     | What holds it                                                                    |
| ------- | -------------------------------------------------------------------------------- |
| Click   | springs 1.2 thick and 29 long, with a hook 8 wide that reaches 0.6 under the lip |
| Magnets | a hole in every corner of bin and lid, 1.2 of material around it                 |
| Hinge   | knuckles of 4.4 across, about 12 long, on a pin of 1.75 mm filament at the back  |

A spring lies along each edge of the lid, two along one longer than 120. It is
held at both ends only and 0.6 away from the plate, so it bends along its layers;
upright arms were too stiff in print and broke between their layers. Where a
divider is in the way of a hook, the hook moves aside by up to 7; where a label
ledge is, the spring is left out. The pin's hole is 2.1 wide in the bin, where the
pin turns, and 2 in the lid, which holds it: 1.9 was too narrow in print. The lid has nothing but its knuckles behind the pin;
so it opens by more than 90° without touching the bin.
`engine/lids.test.ts` opens and lifts them.

**Closed** over the 3D view shows a lid where it lies when it is shut (`home` in
`engine/parts.ts`). What is printed stays the same. Without a lip the foot of a
loose lid goes into the opening until its slope meets the wall: 3.8 deep at the
usual 0.95, and less where dividers or ledges stand in its way.

## What a bin holds

The inside is told from wall to wall and from the floor to where the lip or the
sliding lid begins. The volume is that of the room up to the same height
(`insideOfBin` in `engine/bin.ts`): dividers, scoops, ledges, posts and
raised texts and pictures are taken off, hollow feet count, and openings in
walls and floor do not. A block has none, nor has a riser, which has no floor,
nor a bin so low that its sliding lid leaves no height above the floor. A
divided bin tells how many compartments it has and what they hold together, in
place of a size that none of them has.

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
the joints apart, so nothing else has to lock a wall. Two ribs in each slot
stand 0.2 out from its sides, so they press 0.05 into the wall, and never more than
0.1 with less play, which was too tight in print: without
them a wall falls out when the joint is turned over. From a play of 0.2 on they do
not touch it. Arms of joints side by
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

| What                               | Size                                            |
| ---------------------------------- | ----------------------------------------------- |
| Rim, where it is upright           | 4.3 wide, from 0.7 to 2.5 up                    |
| Jaws                               | 1.2 thick, from 0.8 up                          |
| Play at the rim                    | 0 on each side: they just touch                 |
| Clamp, inside                      | 6.7 wide up to 3.2, then sloped                 |
| Clamp under a flat floor           | straight up to 4.7, 1.2 or more beside the wall |
| Clamp around the edge of the plate | 1.2 outside the plate                           |
| Outer wall, from the plate's edge  | 2 to its outside                                |

The jaws take the room of a bin's foot, so no bin fits into a cell beside a
wall. Floors with feet do: they leave out 0.25 more than the clamp takes, also at
the corner of a cell that two walls go around. A flat floor, from 4.75 up, lies on
the clamps instead, on a ledge along each wall and 0.05 from it, 0.3 at its lower edge for a first layer
that was pressed wide. Beside each wall of a cell a rib presses 0.3 into the wall and
takes up the play that is left; on the bars of the plate alone it would rock. Nothing
holds it down: it lifts out by hand, and falls out when the plate is turned over.

### Walls in a drawer plan

An area of walls keeps to its cells of the drawer's plate: the outer walls stand 2.8
inside, as at the edge of a plate. So bins and other areas can stand right beside it. As the
plate ends at the drawer's sides, nothing clamps around its edge there. Bins do not
stand on walls.

Below walls on the half grid, and only there, the cells of the plate are halved each way.
Everything else keeps whole cells. A foot or clamp for a whole cell fits neither into a halved cell
nor across the line between two cells: what stands like that in a plan is marked. Half
a cell beside such walls takes a bin with feet for the half grid.

The grid of feet and clamps follows from the place, unless the user chose one: the full grid
where every foot has a whole cell, else the half one. Walls come first, as they halve cells.
Walls on the lines of the grid keep the half grid where one of them stands on a line the full
grid does not have, and those that stand go on standing when the grid changes. A bin with a thumbscrew keeps the
full grid. On another layer the half grid is for feet that would stand on two bins at once.
Where the drawer has room for another half cell in rows and columns, the plate gets both once
something stands on one of them. Pulled edges snap to whole cells, and to half a one within a sixth of
a cell from its middle; on half cells at the plate's edge, wherever they lie on them. A plate that is ticked off as
printed is needed again when other cells are halved.

### Walls with feet, caps and floors

Walls can have feet of their own (`engine/footed.ts`). They stand in the middle
of cells, or beside the line between two cells. Every cell a wall stands in has
a foot. Where walls meet in one cell they share it: each gets the part of the
foot nearest to it, with 0.2 between them, so each piece goes in and out by
itself. On the lines an outer wall goes through and the others end at it.

| What                                     | Size                                      |
| ---------------------------------------- | ----------------------------------------- |
| Floor on the feet, tiles and flat plates | 1.2 thick, from 4.75 up                   |
| Outer wall on a line                     | 2 from the edge of the cell               |
| Inner wall on a line                     | 0.25 from the edge of the cell            |
| Cap                                      | 8 high, 1.2 of it above the walls         |
| Cap around the wall                      | 1.6 on each side, with 0.15 play and ribs |
| Reach of a cap                           | 5 beyond the crossing, less if close      |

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
closed border. The cabinet is printed on its back. Its outside, in the text and in the
view, is that of the cabinet without what its open drawers and handles add, and with the
grid on top where it has one.

## Fit tests

**Save fit test** prints the setting beside it with five values around the one set,
in steps of its own (`engine/fittest.ts`, `kit/print/fittest.ts`). The pieces come from the same functions
as the real parts, cut down to where they touch. Each has its value written on it.

## Drawer test

**Save drawer test** in the drawer plan prints three layers of 0.2 of what decides whether all
of it fits (`engine/drawertest.ts`): the outer 10 of the baseplate as four strips, cut where
the print bed ends, and each bin cut through just above the curve of its floor, a block with
holes 1 below its top. Scoops, label shelves, ledges and wall patterns are left out. With a
rounded joint in the drawer, pieces 15 long at the corners and in the middle of such a side are
as high as the plate, as its curve decides there. A strip, 12 wide and 1.2 thick, is as long as
the highest stack.

## Weight and time

The weight counts 0.7 below every surface as solid, for two lines around everything,
and 15 % of what is inside (`kit/print/estimate.ts`). The time takes 9 mm³ a second and
6 minutes for the start of each print, one for each print bed; equal bins of a plan count as
one print, as nobody knows how many of them the user lays on a bed. Compared with Bambu
Studio on eleven designs, the weight was within 16 % and the time within 25 %; bins with
many small compartments take longer than it says. A slicer knows both exactly.

## Files

A 3MF names every part's filament twice: as a material with its colour, as the
standard has it, and as a number in `Metadata/model_settings.config`, because
Bambu Studio takes neither names nor filaments of parts from the standard's
places.

3MF, STL and OBJ hold triangles, STEP holds the same body with its flat faces
joined. Round corners are 12 straight pieces per quarter. Every kind of design
is checked to be one closed body (`engine/solid.test.ts`).
