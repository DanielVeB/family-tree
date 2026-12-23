# Family Tree

A private, client-side family tree app. Family data stays in your browser unless you explicitly open or save a file through Google Drive.

**Privacy:** Your data stays in your browser. Nothing is uploaded unless you choose the Google Drive link feature. Export your file regularly, because browser storage can be cleared.

**Prywatność:** Twoje dane pozostają w przeglądarce. Nic nie jest przesyłane. Regularnie eksportuj plik, ponieważ pamięć przeglądarki może zostać wyczyszczona.

Exported files contain personal data. Store them securely and share them only with people you trust. See the [JSON file format guide](docs/file-format.md) for the file structure and relationship rules.

People can optionally have a gender (`female` or `male`), a birth date, and a death date. Dates use `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`; older files without these fields continue to work unchanged. The app suggests gender from a person's first name. To adjust the name exceptions, add entries to `maleNamesEndingInA` or `femaleNamesNotEndingInA` in [`src/config/gender-names.json`](src/config/gender-names.json).

Each person stores a `metaData` object with their `layer` and `order`. Layers
start at 0 for the top row; order starts at 0 from the left within each row.
Both values are nonnegative integers. Parents are always above children;
partners and explicit siblings normally share a layer. Each connected part
starts at layer 0 with consecutive levels, and every row has consecutive
orders. Files without these values are not accepted. The app repairs gaps and
duplicate positions when loading a valid file.

Use **People** to explore a small tree showing one person, their parents,
siblings, partners, and children. Use the orientation and zoom controls to
adjust the mini tree, or pinch to zoom. Its orientation is remembered separately
from the full tree. Select a person to
see their tree, or use the info button beside their name to edit their details.
The `+` number on another person's card counts all stored connections to that
person; it can differ from the number of people shown because some siblings
are inferred and two people can have more than one connection. The selected
person's card shows an info button instead. Open **All people** to browse the
whole family by part and generation. Use **Tree** to return to the pannable
family diagram and its layout controls.
Phones start in People view and larger screens start in Tree view; your manual
choice is remembered in this browser.

Open **Timeline** to play dated family events, and adjust playback speed from
0.5 to 5 seconds per slide.

Open **Calendar** beside Timeline on desktop, or from the header menu on mobile,
to browse birth, death, and wedding anniversaries by month. Select a day to see
its events, and find upcoming events within 30 days and recent events from the
previous 14 days. Dates without a day and month are omitted. February 29 events
appear on February 28 in non-leap years.

Use **Import a file** to load a previously exported family tree. On desktop
Chrome, Edge, and Opera, **Export** opens a native save dialog the first time
and later exports overwrite that selected file. Firefox, Safari (including
iPhone), and Android Chrome download a new copy with the same chosen name; the
browser may add a number when that name already exists. Use **Export as…** to
choose another name or location. The selected file is forgotten when you
reload the app. Importing replaces the open tree; the app asks for confirmation
first if it has changes that were not exported.

You can also open a shared tree from a Google Drive link. When a tree is loaded
from Drive, **Save to Drive** overwrites that same file (after Google sign-in
and only with edit access). Local export remains available as a separate action.
The browser remembers links and names for up to three recently opened Drive
files on this device. Clearing browser storage removes this list.

## Run locally

```sh
npm install
npm run dev
```

To enable Google Drive link open/save, set `VITE_GOOGLE_DRIVE_CLIENT_ID` in
your local environment before running the app.

## Test and build

```sh
npm test
npm run lint
npm run build
```

To format the code, run `npm run format`.

## Live site

https://danielveb.github.io/family-tree/

The site is deployed to GitHub Pages when changes are pushed to `main`. In the repository settings, configure **Pages → Build and deployment → Source** to **GitHub Actions**.
