# The design file

**Save** writes a JSON file, **Open** reads it (`app/design-file.ts`):

```json
{
  "program": "KrimsKramsBoxMaker",
  "format": 1,
  "version": "1.0.0",
  "design": { "kind": "bin", "width": 3, "scoop": true }
}
```

A drawer plan has `plan` in place of `design`: the drawer's `width`, `depth`,
`cove` and `half`, and its `items`, each with `x`, `y` and a `design`. Where they
are not the standard, it also has settings of the drawer's baseplate under the
names they have in a design: `coveFront`, `coveBack`, `coveLeft`, `coveRight`,
`bedWidth`, `bedDepth`, `joining`, `borderStrips`, `stackPlates`, `cornerShape`,
`cornerWidth`, `cornerDepth`, `cornerBackLeft`, `cornerBackRight`,
`cornerFrontLeft` and `cornerFrontRight`; the drawer's `height`, which is only
there to warn; and `platePrinted`. An item can have a `layer`, counted from 0 on
the baseplate, `printed`, and `fixed`: the user chose the grid of its feet or clamps
(`feet` or `wallFeet` of its design). Without `fixed` that follows from its place; one that
is not the grid its place needs counts as fixed. With `half` the plate has half cells at its
edges even where nothing stands on them; the page no longer sets it, and shows only where it is on that it can be switched off.

`bedWidth` and `bedDepth` are the bed it was split for. The page takes them only from
somebody who has not chosen a printer yet; else the plate is split for that one.

A file can also have a `name`, which the user gave the work. The files that are
saved and exported are called like it.

- `format` says how to read the file. It alone decides about migrations.
- `version` is the version of the app that wrote it. It is for people: the page
  names it when a file is too new, and a file from a faulty version can be
  told from others.
- All lengths are in mm, whatever unit the page shows.
- Only what differs from the defaults is written. A setting that is missing has
  the default of its format.

A link holds the same settings after its `#`. Without `format` it is of format 1;
one whose `format` is no whole number from 1 on is refused, like a file. The browser keeps the work under one key for each format, so an older page
cannot write over newer work.

A file does not hold the model that is cut out of a block, only its place. It
does hold pictures, and settings that are switched off at the moment.

## When the format goes up

`FORMAT` goes up by one, with a step in `engine/steps.ts`, when a file that exists would mean
something else: another default, unit, name or choice, a narrower limit, or
another way to count dividers, compartments, walls or cells.

A new setting does not raise it, as long as its default changes nothing. An
older app then opens the file and names what it does not know.

One exception was made for 1.2.0: the defaults of `rimPlay` and
`mountDiameter` changed within format 1, because parts printed with the old ones
did not hold or fit. Older files that leave them out get the new ones.

With a new format:

1. Write the step from the old format to the new one into `engine/steps.ts`; that raises
   `FORMAT`. It works on the raw data, before `toDesign` and `toPlan` check it, and it writes the old default into
   files that leave it out. It runs for files, links, the stored work and every
   bin of a plan.
2. Let links name their format, and give the stored work a new key that starts
   from the old one.
3. Add a folder `tests/format-<n>/` like the one of format 1. The old folders
   stay as they are, and `tests/format.test.ts` reads them all.

## The guard

`tests/saved/` holds files as each version since 1.2.0 wrote them, with what they gave:
every setting, the number of parts and their volume. Together those of one version have every
setting at another than its default. `tests/saved.test.ts` opens them all. After a new setting it
asks for new samples: `node tests/saved.test.ts --write` writes those of the version that is
being worked on. Those of a release are never changed.
