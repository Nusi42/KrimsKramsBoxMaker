# KrimsKramsBoxMaker Release History
DISCLAIMER: These release notes are AI generated and might contain incorrect statements.

## v1.5.5 — 2027-01-02

- **New: See a bin with its lid on.** Choose Closed over the 3D view, and cut it open to see how the lid holds. Your exported files stay the same.
- **New: See how much a bin holds.** The line below the view gives the inside size and the volume. For a divided bin, it gives the number of compartments and what they hold together.
- **New: Buttons to zoom in, zoom out and show all.**
- **Improved: Open now takes STL files and pictures too,** not only designs.
- **Improved: File names follow the page's language.** If you give no name, a German page saves “Box-2x3x6”, for example. In English the names stay as they were.
- **Improved: Settings are easier to use.** Material is now three buttons, with a note on how much heat each stands. Angles and percentages have a slider, with ° or % behind the number.
- **Improved: The page explains itself more.** The cut-open button says why it does nothing when you press it, and reset says when all settings are standard already. On small screens, the view's buttons wait behind the eye.
- **Fixed: Settings counted as changed when you had changed nothing,** such as the usual filaments on a new page. Choosing PLA now counts as a change.
- **Fixed: Some texts printed an empty frame** where they held a special space or an invisible mark, as copied texts often do.
- **Fixed: STEP files turned letters outside plain English into underscores in names.** The names are now kept.

🎬 "Here's looking at you, kid." — Casablanca (1942)

## v1.5.4 — 2027-01-02

- **Improved: The hint after a 3MF export now fits every slicer.** With several filaments, it says to open the file with Import, not as a project, if filaments are missing. OrcaSlicer needs this too, not only Bambu Studio.

🎬 "Open the pod bay doors, HAL." — 2001: A Space Odyssey (1968)

## v1.5.3 — 2027-01-02

- **New: A reminder for Bambu Studio after you export.** When you save a 3MF with several filaments, the page tells you to open it with Import, not “Load project”, which leaves it with only one filament.

🎬 "You must choose. But choose wisely." — Indiana Jones and the Last Crusade (1989)

## v1.5.2 — 2027-01-01

- **Fixed: Some letters were printed as empty frames without a word,** in Polish, Turkish or Russian text, for example. The page now names the letters that the chosen font lacks. They still print as frames.
- **Fixed: An accent entered separately from its letter was not joined to it.** The two now make one accented letter.

🎬 "What we've got here is failure to communicate." — Cool Hand Luke (1967)

## v1.5.1 — 2027-01-01

- **Improved: See your choices as pictures.** Many short lists, such as Filled with, Base and Joined by, now show small pictures to click.
- **Fixed: On the grid showed a split baseplate packed for printing.** The pieces and keys now lie where they belong, and the sizes are those of the whole plate.
- **Fixed: A baseplate with keys got one key too many where two split lines cross.** It is no longer counted or printed.
- **Fixed: Some pieces of a narrow baseplate could be left without a key.** They now get short keys, except where there is no room. Pieces printed earlier have no pockets for them, so print those again.
- **Fixed: Your latest changes could get lost** if you left the page right after making them, or if the browser could not read your saved work.
- **Fixed: Settings for Bin walls moved under your pointer** as you added spare parts. The “To print” list now stands at the end of Parts to print.
- **Fixed: Some drawings could not be dropped or pasted** on systems that do not say what kind of file they are.

🎬 "Are you the Keymaster?" — Ghostbusters (1984)

## v1.5.0 — 2027-01-01

- **New: Texts, pictures and labels stand out from the start.** There are now two filaments, a dark and a light one, and what you add is raised. Each has its own Look and Filament, including the text on a plate to swap. Work you saved before keeps its colours.
- **New: A hint on your first visit leads you to your printer.** There you can also say whether it changes filaments by itself. If changing filaments would take long, One filament puts everything into one.
- **New: Choose the Material, PLA, PETG or ASA,** so that weight and cost fit what you print.
- **New: Work more easily in the Drawer plan and in drawings.** Add a bin puts one in without pulling it open. Pull the handles of a text or picture to resize it. Names in the plan are easier to read, and Front shows which way round it is.
- **Improved: More room on phones and small windows.** Fold the settings away or drag them to the size you like. In narrow views, one button holds the view directions.
- **Improved: The page explains itself better.** A number it cannot take now says why. Play settings are now called Clearance, mm or inches moved into the “…” menu, and shadows in the 3D view look softer.
- **Fixed: Drawer plan could lose or change things.** Clicked walls, compartments and thumbscrew threads now stay when you move or resize. Removing bins on several layers, Copy, Undo and half cells at the edge now behave.
- **Fixed: Undo could take away the STL model you had chosen to cut out.** Choosing a model is now a step of its own.
- **Fixed: Deleting a filament could make a flush text disappear.** It is now engraved instead.
- **Fixed: Your File name lost signs such as / or :,** and a cabinet's outside size could differ between the text and the 3D view.

🎬 "Follow the yellow brick road." — The Wizard of Oz (1939)

## v1.4.0 — 2026-12-31

- **New: Resize bins and bin walls right in the Drawer plan.** Click one and pull its handles, with a mouse or a finger. Edges snap to whole cells, and to half a cell near its middle.
- **Improved: Copy and remove the chosen bin beside Plan and In 3D.** The two buttons work in both views, and the Delete key removes it, too.
- **Improved: Half units now work without a switch.** The Half units switch is gone. Just put bins or walls where you want them: Grid under bin walls, and Feet for bins, offer Automatic, which takes the half grid only where it is needed. The baseplate gets half cells at its edge once something stands there. Plans you saved before keep their grids.
- **Improved: The arrow keys move the chosen bin by a whole cell,** and with Shift by half a cell.
- **Improved: Know when to print again.** The page tells you when a change means that printed parts need another grid, and unticks them. After removing a bin, it reminds you that Undo brings it back.
- **Improved: Fill free cells with bins and Copy look for whole cells first.** Half cells are used only where needed.
- **Fixed: After one bin stood between two cells, every new bin in the Drawer plan got feet for the half grid.** Now only those that need them do. The same goes for new bin walls.

🎬 "Size matters not." — The Empire Strikes Back (1980)

## v1.3.0 — 2026-12-31

- **New: Put Bin walls into a Drawer plan.** Under Pull open, choose Bin walls and pull open an area on the grid, beside your bins or over the whole drawer. Click single walls in or out to shape the compartments.
- **New: Plan walls on the half grid too,** where they stand every 21 mm. Only the baseplate cells below them are halved. If you move such walls later, print the baseplate again.
- **New: Check the fit before a long print with Save drawer test** in Drawer plan. In a few thin layers it prints the baseplate's edge and the outline of every bin, plus a strip as long as the bins are high.
- **New: Choose Slightly glossy as a filament's finish,** for plain PLA or PETG in the preview.
- **Improved: See more truly how a filament that changes its colour will look.** A wide floor or top now shows several colours, and the colours fall closer to where they will print.
- **Fixed: Drawer plan accepted some bins between two cells that do not fit the baseplate.** The page now warns you and suggests Half grid or moving them. New bins pulled open there get feet for the half grid.
- **Fixed: Soft shadows in the 3D view flickered.** They now stay steady while you turn the view.
- **Fixed: Changing from one part of the app to another could leave the 3D view empty** and the settings scrolled down. Bins, Bin walls, Drawer plan and the others now each keep their own view and place.
- **Fixed: Scroll bars could appear when you zoomed in on the 3D view.**

🎬 "You shall not pass!" — The Lord of the Rings: The Fellowship of the Ring (2001)

## v1.2.1 — 2026-12-31

- **Improved: The app's name and the icons of Open and Save stay visible in smaller windows.** In narrow windows the top bar takes two lines.
- **Improved: Add a filament now picks a colour that stands apart from those you already have,** so you can tell the new one from the others.

🎬 "You're gonna need a bigger boat." — Jaws (1975)

## v1.2.0 — 2026-12-31

- **New: Cut a pocket in the shape of a tool.** Set Filled with to Solid block, then under Pocket for a tool choose From a picture… and open an SVG drawing or a photo. Use Measure… to set the true size, and Room for fingers, wide to grip the tool.
- **New: Swap labels on your bins.** Set Text is to On a plate to swap, and small plates press into a socket on the label ledge.
- **New: Three more lids.** A Lid can now click under the lip, be held by magnets, or swing on a hinge made from a piece of 1.75 mm filament.
- **New: Give bins Handle holes, Drainage holes and Rounded corners inside,** to lift them out, let water through and wipe them more easily.
- **New: Stack bins in layers in Drawer plan.** Choose the Layer, and enter Drawer: inside height. The page warns when a bin does not stand firmly or the bins get too high.
- **New: Fill a drawer plan faster.** Use Fill free cells with bins, and Extend edge bins to the drawer's sides to use up the space along the edge.
- **New: Tick off what is already printed** in the list of parts in Drawer plan. The export leaves it out.
- **New: Fit a baseplate to an awkward drawer.** Corners of the drawer can be cut off, round or notched. You can set a Gap to the drawer and your own Split lines, and print Wide borders as strips.
- **Improved: Enter the edges of a baseplate around a small drawing of it.** It shows what comes of them and how many units fit.
- **New: Print stacked baseplates.** Frame-style pieces of the same shape are printed on top of each other as a tower, without supports, and then pried apart.
- **New: Find the right clearance with Save fit test.** A small print tries five values, so sliding lids, joints, magnets and other tight fits come out right on your printer.
- **Improved: Choose your Printer once, in the “…” menu.** Every plate is split for it. The Print bed view, formerly Laid out, is now there for every part and packs them onto as few beds as it takes. Each bed is saved as its own 3MF, together in one ZIP. For printers that do not change the filament by themselves, A print bed for each filament, in the same menu, keeps parts of different filaments apart.
- **New: See parts as they come off the printer,** with layers, sheen and soft shadows. Plain view brings back plain colours and lines, and Cut open lets you look inside.
- **New: Name your filaments and pick a finish,** Matt, Silk or Translucent, for the preview. The names go into the 3MF.
- **New: Use a filament that changes its colour along the spool,** such as a ready spool like Rainbow. The 3D view shows which colour each layer gets.
- **Improved: Choose a filament for texts and pictures of their own colour.** You pick one of the Filaments in the printer, which now have a group of their own.
- **Improved: See roughly how much filament and time a print takes,** instead of the most it could weigh, and how often a single nozzle has to change the filament. Enter your filament's price in the “…” menu to see the cost too. In Drawer plan, use Weight, time and cost.
- **Improved: Settings explain themselves.** A small drawing over the 3D view shows what a setting measures or does. A setting without effect is greyed out and says why, and rows above the one you are using stay put.
- **New: Drop or paste designs, STL files and pictures onto the page.** Give your work a File name, and use the new button Reset to standard settings, which also resets a whole drawer plan.
- **Improved: Work faster.** Many lengths have a slider, Shift+1 to Shift+4 turn the view, and Ctrl+O and Ctrl+S open and save. New parts start with the Grid unit and Height unit you entered last.
- **Fixed: Baseplate pieces with Tabs that click in did not fit together as they should when printed.** They now go together and stay level along the seam.
- **Fixed: Bin walls fell out of joints and caps, flat floors rocked and screw holes were too tight.** All of these now fit better, and so do walls clamped onto the rims. Saved designs that used the usual Play at the rim or Mounting screw diameter get the new values.
- **Fixed: Large pictures could stop your work from being kept, and a cut-out STL model was lost.** Both are now there on your next visit.
- **Fixed: The page could keep building forever when the browser ran out of memory, and the 3D view could stay empty after your computer slept.** Both now recover.

🎬 "Like a glove!" — Ace Ventura: Pet Detective (1994)

## v1.1.0 — 2026-12-29

- **New: Click the pieces of a split baseplate together.** Under Joined by, choose Tabs that click in. The tabs are part of the plate, so there are no keys to print. Loose bow-tie keys are still there.
- **New: Pick your Printer from a list,** and Print bed width and Print bed depth are filled in for you. Your print bed is remembered for new baseplates and drawer plans.
- **New: Set up how the baseplate splits right in Drawer plan.** Choose your Printer, the print bed size and how the pieces are joined.
- **New: Leave out the drawer's rounded joint on any side.** Use Sides with the joint for a drawer that is not curved all around, in a baseplate or in Drawer plan.
- **New: Use the app right in your browser from its website,** with nothing to download. Once you have opened it there, it also works without a network.
- **Improved: Custom edges, formerly Each side by itself,** now starts every side with the Extra width you had already set. The switch stays in place when you turn it on.

🎬 "You complete me." — Jerry Maguire (1996)

## v1.0.0 — 2026-12-29

- **New: Design Gridfinity bins in any size,** half units too, with the Height in units, millimetres or inches, or use Custom size to fill a drawer to its very side. Choose a stacking lip, a slim one or a plain Top edge, a flat, stackable or sliding lid, and magnet or screw holes.
- **New: Arrange the inside your way.** Set Columns and Rows, click dividers away, and add removable dividers, scoops and label ledges. With Extra walls, ledges, scoops you can put them anywhere, at any angle.
- **New: Make holders for your things.** Fill a bin with round, hexagonal or rectangular holes, or cut out the shape of your own STL file. Patterns such as honeycomb open up walls and floors.
- **New: Put texts and pictures on bins,** on label ledges, floors and walls, engraved, raised or as parts of their own for another colour. A picture can be split into the colours of your filaments, and Bambu Studio reads their numbers from the 3MF.
- **New: Build Bin walls instead of a whole bin.** Click the walls you want. They stand in joints on a baseplate, clamp onto its rims or stand on feet of their own, with caps and floors to go with them. The page counts the parts to print.
- **New: Make baseplates that fit your drawer,** light or solid, in any shape, with magnets or screws, split into pieces that fit your printer. Add a strong outside edge with a rim, or round the underside for a drawer whose floor curves up into the sides.
- **New: Print your own drawer cabinets.** Their drawers take Gridfinity bins or have compartments, scoops, labels and pictures of their own.
- **New: Plan a whole drawer.** In Drawer plan, type in what your drawer measures and pull bins open on the grid. See it all in 3D, and Export every bin and the baseplate into one file, each counted.
- **New: See your design in 3D and click right into it.** A click on a part opens its settings, and lines beside the model show how large it is, in mm or inches.
- **New: One HTML file that works offline,** with nothing to install and nothing sent anywhere, in 23 languages. Start from Templates, use Save and Open to keep your designs, and Export as 3MF, STL, STEP or OBJ.

🎬 "If you build it, he will come." — Field of Dreams (1989)
