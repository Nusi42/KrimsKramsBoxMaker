<!-- The GitHub front page centres its banner and shows its images at full width, which only HTML can do; the banner image is the title. -->
<!-- markdownlint-disable MD033 MD041 -->

<p align="center">
  <img src="docs/media/banner.svg" alt="KrimsKramsBoxMaker: a screw, a battery, a key, a button, a nut and a coin drop into the compartments of an orange bin." width="100%">
</p>

<p align="center">
  <b>Design Gridfinity bins, baseplates and drawer cabinets, see them in 3D, and save them for your 3D printer.</b><br>
  one HTML file · nothing to install · works offline · 3MF, STL, STEP, OBJ
</p>

<p align="center">
  <a href="https://nusi42.github.io/KrimsKramsBoxMaker/"><b>Open it in your browser</b></a>
</p>

<p align="center">
  <a href="#a-tour">Tour</a> ·
  <a href="#what-it-makes">Features</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#how-it-is-built">Architecture</a> ·
  <a href="#license">License</a>
</p>

---

<img src="docs/media/hero.gif" alt="An empty bin gets wider, is divided into six compartments, gets scoops and raised labels in a second colour, is turned around in 3D, and the page changes to its dark colours." width="100%">

## Why “KrimsKrams”?

_Krimskrams_ is German for the stuff in that one drawer: three odd screws, a
key to nothing, batteries of unknown charge, and the thing you must not throw
away because it belongs to something. It cannot be sorted. But it can be given
a box that fits exactly, and this makes the box.

## A tour

### Click a divider, lose a divider

Set columns and rows, then click walls in the layout to join compartments. The
bin on the right is the real solid, rebuilt with every click, not a sketch
of it.

<img src="docs/media/dividers.gif" alt="Dividers are clicked away in the layout and compartments merge in the 3D view; a click brings one back." width="100%">

### Holes for the things you own

Batteries, hex bits, SD cards, collets: pick one and the block fills with as
many holes as fit. Anything else goes by its measurements, or give an STL file
and its shape is cut out.

<img src="docs/media/holders.gif" alt="A bin becomes a holder for AA batteries, then for hex bits, SD cards and 18650 cells." width="100%">

### A pocket for the pliers

Take a photo from above with a ruler beside the tool, or bring an SVG. Put a line
on the ruler, say how long it is, and the pocket comes out at the true size,
with a little clearance and a slot for your fingers.

<img src="docs/media/pocket.gif" alt="A drawing of a wrench is opened, its length is measured with a line, and its shape is cut into a solid bin at its true size; then a slot for fingers is added." width="100%">

### The cutlery drawer

Knives, forks and spoons need long slots; teaspoons do not. Type where the
dividers go, click away the ones in the way, and write on the floor what is
supposed to be where, in a second colour if you like. Long, narrow slots get their
text lengthwise. At 6 × 6 units it fits a 256 mm print bed.

<img src="docs/media/cutlery.gif" alt="A large bin is divided into three long slots and two short ones, with Knives, Forks, Spoons, Misc and Tea written on the floor." width="100%">

### Write on it, draw on it

Texts and pictures go on label ledges, on the floor and on the outside of the
walls. Drag them where they belong and turn them by their handle. Seven fonts
are built in. A picture becomes a shape, lines, dots or a relief. What you add
stands out at once: raised, in the filament that differs most from the bin. You
can have it engraved, flush or in another filament instead.

<img src="docs/media/marks.gif" alt="The words “Do not wake” and a sleeping cat are placed on a bin's floor by dragging them in a drawing; then the cat goes on the front wall, too." width="100%">

### One picture, all your filaments

Your printer changes colours by itself? Two filaments are there to begin with, a
dark and a light one. Put in those you have, as hex, RGB or CMYK, with a name if
you like, and matt, slightly glossy, silk or translucent for the preview. A
rainbow spool works, too: the preview shows which colour comes out in each layer.
Every text, label and shape chooses one of them. Say how many a picture may use:
it is split into those that look closest, one part for each, flush with the bin
or raised. In the 3MF every part already has the number of its filament, and
Bambu Studio reads it. Where the many changes would take long, one button puts
all into one filament.

<img src="docs/media/colours.gif" alt="Four filaments are entered; then a picture of a clownfish on a bin's floor is split into orange, white and black parts in a blue bin." width="100%">

### The sock drawer

Seven days, eight compartments. The eighth is for the odd ones, whose partners
are surely coming back. Honeycomb walls let the air in.

<img src="docs/media/socks.gif" alt="A deep bin is divided into eight compartments labelled Mon to Sun and Odd, and gets honeycomb walls." width="100%">

### Walls with holes, on purpose

Honeycomb, Voronoi, star lattice, bricks and five more. They save filament,
and you can see what is inside.

<img src="docs/media/patterns.gif" alt="The walls of a basket change from honeycomb to Voronoi, star lattice, bricks and triangles." width="100%">

### Plan the whole drawer

Type in what your drawer measures and pull bins open on the grid. Pull their handles to
resize them, drag them elsewhere, copy or delete them right there, with a mouse or a finger. **Export** puts
every bin and the baseplate into one file, each counted. One click shows the
whole drawer in 3D, and a click on a bin there opens its settings.

One click fills the free cells, another one extends the bins at the edge to the
drawer's sides. A second layer stacks bins on bins, and the page tells you when
it gets too high for the drawer. Instead of bins you can pull open an area of single walls and
click its compartments together, beside the bins or over the whole drawer. Half
units work wherever you need them: only what needs it gets feet for the half grid, and only the
cells below such walls are halved in the baseplate. Tick what is printed; the next export leaves it out.

<img src="docs/media/plan.gif" alt="Bins of different sizes and an area of single walls are pulled open on the grid of a drawer until it is full; then all of it is shown in 3D." width="100%">

### Just the walls

No whole bin needed? Click the walls you want. The page works out the L, T,
cross, straight and end joints, and how many of each. The joints click into a
baseplate, the walls slide in from above, and next year you rearrange them.

Or clamp the walls right onto the rims of the baseplate, exactly on the lines
of the grid. Or give them feet of their own. Either way they stand by
themselves, caps hold their tops together, and floors fill the cells between.

<img src="docs/media/floors.gif" alt="Walls are clamped onto the rims of a baseplate, with caps on their corners; floors with a honeycomb pattern fill the space between, and all parts are laid out for printing." width="100%">

<img src="docs/media/walls.gif" alt="Walls are clicked into a drawing of a grid; the 3D view beside it follows at once, then every wall gets a honeycomb pattern." width="100%">

### Your drawer is 11.3 cm wide

Of course it is. Give the bin any size, say where it meets the grid, and put
walls, ledges and scoops where you want them, crooked ones too.

<img src="docs/media/elements.gif" alt="A bin gets a width in millimetres and its feet are aligned to a corner; then a ledge and a turned wall are put in and moved with the mouse." width="100%">

### Baseplates in the shape of your problem

A post in the corner? Click the cells away.

<img src="docs/media/baseplate.gif" alt="Cells are clicked out of a baseplate's corners, and the plate is turned around." width="100%">

### No drawer? Print some

A cabinet's drawers take bins, or have compartments, labels and scoops of
their own. `Bolts;Nuts;Lost` puts one word on each.

<img src="docs/media/cabinet.gif" alt="The drawers of a cabinet get three compartments with scoops and a word each on the front; the cabinet's sides get a honeycomb pattern." width="100%">

## What it makes

- **Bins** in any size, half units too, with the height in units, millimetres
  or inches, with or without the lip that makes them stackable
  - or in any size in millimetres, aligned to the grid where you want it, to fill
    a drawer to its very side
  - single walls, ledges and scoops anywhere, at any angle
  - compartments of any layout, removable dividers, scoops and label ledges
  - texts in seven fonts and converted pictures, on ledges, floors and walls,
    split into the colours of your filaments
  - holders with round, hexagonal or rectangular holes, or your own STL cut out
  - pockets in the shape of a tool, from a photo or an SVG, at their true size
  - labels to swap, on small plates of the usual sizes
  - holes to carry a bin by, drainage holes, and corners as round as you like
  - patterns in walls and floors
  - holes for magnets and screws, a thumbscrew thread, half and quarter feet
  - hollow feet that save filament, risers, and lids: flat, stackable,
    sliding, clicking in, held by magnets, or on a hinge
- **Bin walls**: single walls and the joints that hold them on a baseplate, or
  walls clamped onto the baseplate's rims or with feet, caps and floors, plus spare ones, in full and half units
- **Baseplates**, light or solid, with magnets or screws, in any shape, fitted
  to your drawer and split into pieces that fit your printer: pick it from a
  list. The pieces click into each other or are joined by keys. The outside edge is as strong
  as you like on every side, with a rim, and a rounded underside where the
  drawer's floor curves up into its sides. The drawer's corners may be cut off,
  round or notched, you can set the split lines yourself, and plates can be
  printed as a stack, one on top of the other
- **Drawer cabinets** whose drawers take bins, or have an inside like a bin:
  compartments, scoops, labels, patterns, texts and pictures, one word for each
  drawer; the cabinet itself has patterns and texts, too
- **Parts as they come off the printer**: the 3D view shows layers, sheen and soft
  shadows; a button beside it switches to plain colours and lines.
- **A 3D view to click in**: what the pointer is on lights up, and a click opens
  its settings. Lines beside the model say how large it is, in mm or inches. A button
  cuts the model open, to look at what is inside
- **Keys for what you do often**: undo, save, the views, the plan; the “…” menu lists them
- **Drawer test**: a few layers of the plate's edge and of every bin's outline, to lay
  into the drawer and see whether all of it fits before you print it
- **Drawer plans** that save everything there is to print at once, with the
  settings of each bin beside the plan, in several layers, with a list to tick off.
  Areas of single walls stand beside the bins, or fill the whole drawer
- **Your printer** is chosen once, in the menu, where a hint leads on your first visit: plates are split for its bed, parts
  are laid out on it, and what does not fit is told
- **Undo** for everything, and one button that resets what is open: the part, or
  the whole drawer plan
- **Close the page** whenever you like: your work is there on the next visit, with its
  pictures and the model you cut out. It stays in your browser.
- **Drop or paste** a design, an STL file or a picture onto the page, and give your
  work a name; its files are called like it. Without one they say what is in them, in the
  language of the page: `bin-2x3x6`, or `Box-2x3x6` in German
- **Fit tests**: a small print with five values of a clearance, so that lids,
  joints, magnets and plates fit on your printer at the first try
- **Drawings that say what a setting does**, over the 3D view while you use it, on a
  phone, too: from where to where it measures, how a lid holds, and your picture
  before and after a change
- **No setting that does nothing in silence**: it is greyed out and says why, and a
  number that does not fit says what is used in its place
- **How much goes in**: the inside of a bin in mm or inches, and its volume in ml, litres or
  fl oz
- **Weight, time and cost** before you slice, roughly, for PLA, PETG or ASA, and how
  often one nozzle has to change the filament. The price of your filament goes
  into the “…” menu

The page speaks 23 languages: English, العربية, বাংলা, Čeština, Deutsch, Español,
Français, हिन्दी, Bahasa Indonesia, Italiano, 日本語, 한국어, Nederlands, Polski,
Português, Русский, Svenska, Türkçe, Українська, اردو, Tiếng Việt, 简体中文 and
繁體中文. It starts in your browser's; the “…” menu changes it. The translations were
made by a machine, so corrections are welcome: they are in `app/lang/`.

**On the grid**, over the 3D view, shows the parts where they belong, a baseplate in pieces
put together. **Print bed** shows them as they will be printed, turned and packed
onto as few beds as it takes. **Closed** puts a bin's lid on, to see how it sits; cut open, it
shows how the lid holds. Each bed is a 3MF of its own. Choose your printer in the
“…” menu, so that its bed is the right one. If it does not change the filament by itself,
say so there: new texts then begin in the filament of the bin, and **A print bed for
each filament** sorts the parts by colour.

Export as **3MF** or **STL** for the slicer, **STEP** for CAD programs, or
**OBJ**; the page remembers which one you use. **Save** keeps a design to go on with later, in a
small file that later versions still read
([docs/design-file.md](docs/design-file.md)). It holds your pictures, but not an
STL model you cut out.

If the slicer shows only one filament for a 3MF of several, open the file with **Import**, not
as a project. Bambu Studio is one that needs this.

## Getting started

Open [**the website**](https://nusi42.github.io/KrimsKramsBoxMaker/).
Once it was open, it also works there without a network.

Or keep it as a file:

1. Download
   [**KrimsKramsBoxMaker.html**](https://github.com/Nusi42/KrimsKramsBoxMaker/releases/latest/download/KrimsKramsBoxMaker.html)
   from the latest release.
2. Open it in a browser.

That was the installation. Everything is computed on your device; nothing is
sent anywhere, and the file needs no network. What changed in each version is in
[HISTORY.md](HISTORY.md).

## How it is built

```mermaid
flowchart LR
  subgraph file [KrimsKramsBoxMaker.html]
    page["The page<br/>settings, drawer plan"]
    viewer["3D view<br/>(WebGL 2)"]
    subgraph worker [Worker]
      engine["engine/<br/>design to solids"]
      kernel["Manifold<br/>(WebAssembly)"]
    end
  end
  files["3MF · STL · STEP · OBJ"]
  page -- design --> engine
  engine <--> kernel
  engine -- triangles --> viewer
  engine --> files
```

`engine/` turns a design into solids and files and knows nothing of the page;
`app/` is the page. Vite puts it all into one file. The dimensions and how they
fit together: [docs/geometry.md](docs/geometry.md).

To work on it you need Node 24 or newer:

```sh
npm ci                            # also turns on the git hooks
npx playwright install chromium   # once, for the page tests
npm run dev                       # the page, at the address it prints
npm run build                     # dist/index.html, the whole program
npm run check                     # every check there is
```

The animations on this page are recorded from the program itself with
`npm run readme:media`. See [CONTRIBUTING.md](CONTRIBUTING.md) and
[docs/releasing.md](docs/releasing.md).

## Credits

Gridfinity was invented by [Zack Freedman](https://www.youtube.com/@ZackFreedman)
([the video that started it](https://www.youtube.com/watch?v=ra_9zU-mnl8)).
KrimsKramsBoxMaker is independent of him.
[Manifold](https://github.com/elalish/manifold) computes the solids.
The fonts are Nunito, Inter, Oswald, Caveat and Saira Stencil One (SIL Open Font
License 1.1) and Roboto Slab (Apache License 2.0); **About** shows the licences.

## License

[MIT](LICENSE)
