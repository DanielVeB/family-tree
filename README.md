# Family Tree

A private, client-side family tree app. Family data stays in your browser unless you explicitly use Google Drive to open or save a tree or use photos.

**Privacy:** Your data stays in your browser unless you choose a Google Drive feature. Drive photo loading sends folder identifiers and relative file names to Google; photos you choose to upload are sent to your Drive folder. Export your file regularly, because browser storage can be cleared.

**Prywatność:** Twoje dane pozostają w przeglądarce, chyba że wybierzesz funkcję Google Drive. Wczytywanie zdjęć wysyła identyfikatory folderów i względne nazwy plików do Google; wybrane zdjęcia są przesyłane do folderu Drive. Regularnie eksportuj plik, ponieważ pamięć przeglądarki może zostać wyczyszczona.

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

To use photos and memories, open the tree using a Google Drive folder link.
The folder must contain at most one JSON file: if there is none, the app
creates an empty tree there; if there are several, leave only one. Other files
and subfolders are ignored. Share the folder with everyone who should see it.
In a person's details, open **Photos and memories** and upload an image or enter
a path relative to the folder. Uploaded photos are saved to the folder
immediately and remain there if the editor is cancelled. A person can have one
profile photo and up to three birth photos; each wedding and custom memory can
have up to three photos. Custom memories can include notes and several people,
and appear once in the timeline. Uploads accept JPEG, PNG, GIF, or WebP images
up to 20 MB each. People with view-only access can see memories and photos but
cannot upload or save changes. The existing Google sign-in requests full
Drive access; the app uses it for the Drive features you choose.

Your exported JSON contains photo paths, not the photo files. Memories and
photos are hidden when a local JSON file or a direct Drive JSON link is opened,
but their data is preserved. Each viewer needs their own Drive access, and
photos are unavailable offline. Renaming or moving photos can break their
paths; duplicate names in a folder can make a path ambiguous. Removing a
reference or memory does not delete the original photos from Drive.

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

To enable Google Drive tree access and linked photos, set
`VITE_GOOGLE_DRIVE_CLIENT_ID` in your local environment before running the app.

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
