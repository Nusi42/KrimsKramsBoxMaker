# KrimsKramsBoxMaker

Design [Gridfinity](https://gridfinity.xyz/) bins, baseplates and drawer
cabinets, look at them in 3D and save them for your 3D printer. It runs in the
browser, online or offline. Everything is computed on your device; nothing is
sent anywhere.

![A bin with compartments, scoops and labels, with its settings on the left](docs/media/bin.png)

## Get it

- **Website**: <https://nusi42.github.io/KrimsKramsBoxMaker/>. Once opened, it
  also works without a network.
- **Offline file**: the `…_offline.html` of the
  [latest release](https://github.com/Nusi42/KrimsKramsBoxMaker/releases/latest).
  One file, nothing to install: open it in a browser.
- **Windows app**: the `…-setup.exe` of the same release. It is not signed, so
  Windows SmartScreen warns the first time.

## What it makes

**Bins** in any size, half units too, with the height in units, millimetres or
inches:

- compartments of any layout, removable dividers, scoops, and labels with text
- holders with round, hexagonal or rectangular holes, sized for batteries,
  bits, cards and collets, or with your own STL model cut out
- walls and floors with honeycomb, Voronoi, star lattice and other patterns
- holes for magnets and screws, a thumbscrew thread, half and quarter feet
- hollow feet that save filament, risers, and flat, stackable or sliding lids

**Baseplates**, light or solid, with magnets or screws, in any shape, fitted to
your drawer and split into pieces that fit your printer.

**Drawer cabinets** whose drawers take bins.

**Drawer plans**: give the inside of a drawer, pull bins open on its grid, and
save everything there is to print at once.

| ![A basket with honeycomb walls](docs/media/basket.png) | ![A holder with round holes](docs/media/holder.png)          |
| ------------------------------------------------------- | ------------------------------------------------------------ |
| ![A baseplate for magnets](docs/media/baseplate.png)    | ![The plan of a drawer with eight bins](docs/media/plan.png) |

Save as **3MF** or **STL** for the slicer, **STEP** for CAD programs, or
**OBJ**. **Copy link** shares a design as a link, **Keep…** saves it as a file
to open again.

The dimensions and how they fit together: [docs/geometry.md](docs/geometry.md).

## Development

Needs Node 24 or newer; the Windows app also needs Rust and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
npm ci                            # also turns on the git hooks
npx playwright install chromium   # once, for the page tests
npm run dev                       # the page, at the address it prints
npm run vite:build                # dist/index.html: website and offline file
npm run tauri:dev                 # the Windows app
npm run check                     # every check there is
```

`engine/` turns a design into solids and files and knows nothing of the page;
`app/` is the page, `app/src-tauri/` the window around it. See
[CONTRIBUTING.md](CONTRIBUTING.md) and [docs/releasing.md](docs/releasing.md).

## Credits

Gridfinity was invented by [Zack Freedman](https://www.youtube.com/@ZackFreedman)
([the video that started it](https://www.youtube.com/watch?v=ra_9zU-mnl8)).
KrimsKramsBoxMaker is independent of him.
[Manifold](https://github.com/elalish/manifold) computes the solids.

## License

[MIT](LICENSE)
