# AGENTS.md: Family Tree App

Instructions for AI coding agents working on this project. Read this file and `DESIGN.md` before making changes. `DESIGN.md` is the source of truth for all visual styling; this file is the source of truth for requirements, architecture, and rules.

## 1. Project Summary

A simple, modern family tree web app that runs in every modern browser, on both mobile and desktop.

- Users **import a JSON file** with their family data, edit the tree in the app (add and delete people and relationships), and **export a new JSON file**.
- The app is **fully client-side**. There is no backend or database. The user can authorize Google Drive to open and save a tree and to load linked photos.
- Supports **two languages: English (EN) and Polish (PL)**, switchable at runtime.
- Hosted for free on **GitHub Pages** from a public repository.
- Keep everything simple. Prefer fewer features, fewer dependencies, and less code.

## 2. Non-Negotiable Rules

1. **No sensitive or real family data in the repository, ever.** This includes code, tests, fixtures, screenshots, docs, commit messages, and issues. Use only clearly fake sample data (for example "Jan Przykładowy", "Anna Testowa").
2. **User data stays in the browser except for explicitly chosen Google Drive features.** User-authorized Drive requests may read or save the tree and read or upload photos to the chosen folder. No analytics, telemetry, error-reporting services, third-party scripts, CDN-loaded fonts or libraries at runtime. Bundle everything.
3. **No backend and no server-side code.** The build output must be plain static files.
4. **Do not add dependencies casually.** Justify each new dependency in the PR or commit message. Prefer the platform (browser APIs) over libraries.
5. **Follow `DESIGN.md` for all styling.** Do not invent new colors, fonts, shadows, or radii.
6. **No hardcoded user-facing strings.** Every label, button, message, placeholder, `aria-label`, and error goes through the translation layer, with both English and Polish provided (see section 7a).

## 3. Tech Stack

| Concern | Choice |
|---------|--------|
| Language | TypeScript (strict mode) |
| Framework | React (function components + hooks) |
| Build tool | Vite |
| State | React state + `useReducer` (or Zustand if the reducer gets unwieldy). No Redux. |
| Validation | `zod` for import validation and data schema |
| Pan/zoom | `d3-zoom` (or pointer events if simpler). Do not import all of D3. |
| Tree layout | Evaluate a small layout library (such as `relatives-tree`) before writing a custom layout. Keep the layout code isolated so it can be swapped. |
| Styling | Plain CSS with CSS variables from `DESIGN.md` (CSS modules are fine). No UI framework, no Tailwind unless asked. |
| i18n | `i18next` + `react-i18next`, with EN and PL resources bundled into the app (no runtime fetching) |
| Persistence | `localStorage` or IndexedDB autosave of the current tree |
| Offline/install | PWA via `vite-plugin-pwa` (manifest + service worker) |
| Tests | Vitest + React Testing Library |
| Lint/format | ESLint + Prettier |
| Hosting | GitHub Pages via GitHub Actions |

## 4. Hosting and Deployment (GitHub Pages)

- The site is served from `https://<username>.github.io/<repo-name>/`, so Vite must set `base: '/<repo-name>/'` in `vite.config.ts`. Never hardcode absolute paths like `/assets/...`; use relative or `import.meta.env.BASE_URL`.
- GitHub Pages has no server-side routing fallback. **Use hash-based routing** (`/#/...`) or avoid routes entirely. Deep-link refreshes must not produce a 404.
- Deploy with a GitHub Actions workflow (`.github/workflows/deploy.yml`):
    - Trigger on push to `main`.
    - Steps: checkout, setup Node (LTS), `npm ci`, `npm run lint`, `npm test`, `npm run build`, upload `dist` with `actions/upload-pages-artifact`, deploy with `actions/deploy-pages`.
    - Repo setting: Pages source = GitHub Actions.
- The PWA manifest `start_url` and `scope` and the service worker scope must match the base path.

## 5. Data Model

The tree is a versioned graph of nodes (people) and typed edges (relationships).
The in-memory tree already has the JSON shape expected by future import/export:

```ts
interface PersonNode {
  id: string;
  data: PersonData;
  metaData: { layer: number; order: number; [key: string]: unknown };
}

type PartialDate = string; // YYYY, YYYY-MM, or YYYY-MM-DD
interface PersonData {
  firstName: string;
  lastName?: string;
  gender?: "female" | "male";
  dateOfBirth?: PartialDate;
  dateOfDeath?: PartialDate;
  profilePhoto?: string;
  birthPhotos?: string[];
  [key: string]: unknown;
}

interface TreeEdge {
  from: string;
  to: string;
  type: "child" | "sibling" | "marriage";
  dateOfMarriage?: PartialDate;
  photos?: string[]; // marriage only, up to three relative Drive paths
}

interface FamilyTree {
  version: 1 | 2;
  nodes: PersonNode[];
  edges: TreeEdge[];
  photoFolderId?: string;
  memories?: Memory[];
  [key: string]: unknown;
}

interface Memory {
  id: string;
  title: string;
  date: PartialDate;
  personIds: string[];
  notes?: string;
  photos?: string[];
}
```

| Edge type | Meaning and direction | Duplicate comparison |
|-----------|-----------------------|----------------------|
| `child` | `to` is a child of `from` (directed) | Ordered pair |
| `sibling` | The people are siblings (undirected) | Either pair order is identical |
| `marriage` | The people are married partners (undirected) | Either pair order is identical |

Rules:
- IDs are generated in the browser with `crypto.randomUUID()`, never derived from names.
- First names are required, trimmed, and 1–100 characters. Last names are optional, trimmed, and 0–100 characters.
- Gender, date of birth, and date of death are optional. Partial dates use `YYYY`, `YYYY-MM`, or `YYYY-MM-DD` with valid calendar values. Empty values are omitted, and import never fills missing fields.
- Edge endpoints must exist, self-edges and duplicate edges are invalid, and child edges must not form ancestry cycles.
- Marriage edges may have an optional `dateOfMarriage` partial date; this field is invalid on other relationship types, omitted when empty, and never filled in on import.
- Relation types are declared in one place with the schema in `src/model/`; extend this definition alongside its UI label.
- Zod schemas preserve unknown node, `data`, edge, and top-level fields for forward compatibility.
- `metaData.layer` and `metaData.order` are required nonnegative integers. Levels start at 0, and order starts at 0 from left to right within each part's level. Import repairs level gaps and duplicate/gapped orders; files without either field are rejected.
- Child edges always point from a lower layer to a higher layer. Marriage and explicit sibling edges normally stay on the same layer. Each connected part starts at layer 0, with consecutive levels and orders.
- Layout reads stored layer/order and must not rewrite them. Movement operations are pure model functions and preserve unrelated parts.
- `getDisplayName(person)` is the single helper for building a person's displayed name.
- Always include `version`. When the schema changes, add a migration function from the previous version.
- Version 2 supports one `data.profilePhoto`, up to three `data.birthPhotos`, up to three photos on a marriage edge, and shared memories with up to three photos. Paths are relative to the tree's Google Drive photo folder. Version 1 trees are upgraded on the first photo or memory edit; legacy fields that conflict with these reserved names must not be overwritten.
- Photos and memories are displayed only when the tree is opened from a Google Drive folder; local and direct Drive JSON imports retain them without displaying them. That folder contains at most one JSON tree file; an empty folder gets a new tree, while multiple JSON files produce an error. Users can upload photos directly into the folder without overwriting existing files.
- Deleting a person removes them from shared memories and removes memories with no remaining people; undo restores them. Photo references never delete Drive files.

Relationship helpers in `src/model/` define:
- Parents: people with a `child` edge pointing to the person.
- Children: people the person points to with a `child` edge.
- Partners: people connected by a `marriage` edge.
- Co-parents: people who share at least one child, whether or not they are partners.
- Siblings: people connected by a `sibling` edge or who share at least one parent, without duplicates.
- A person can have at most two parents. Model operations reject additions that would create a third parent. Imported trees may predate this rule; treat two or more existing parents as the limit when offering connections.

### Smart connections when adding relatives
Ask only when there is something to ask, and pre-select the likely answer. Keep question generation and applying answers in pure model functions; recompute defaults each time the form opens.
- Adding a partner asks independently whether each eligible child should also be the new partner's child; these options default checked.
- Adding a child asks about the other parent: no question for zero candidates, a checked checkbox for one, or an unselected choice list (including "No other parent") for multiple candidates.
- When adding a child, ask whether to add an explicit sibling edge to each existing child of the selected parent; these options default checked. People who share a parent are siblings regardless of whether an explicit sibling edge is stored.
- Adding a sibling asks about each existing parent and sibling; options default checked so users can make half-siblings by unchecking.
- Adding a parent asks about eligible siblings (checked by default) and, when there is one existing parent, whether to connect them as a couple. The couple option defaults checked only if that parent has no partners.
- A child already having two parents cannot receive another parent edge. Apply the primary relationship and all selected extra relationships atomically, in deterministic question order.
- The tree may contain multiple disconnected parts or be empty. A part is a connected component across all relationship types; layout keeps each part intact, orders parts by their earliest-created person, aligns their top rows, and leaves at least 96px between parts.

### Editing and destructive actions
- `updatePerson` and `deletePerson` are pure model operations. Editing changes trimmed names and saved optional person details while preserving unknown data; cleared detail fields are omitted. Deleting a person removes every incident edge and never changes links between other people.
- Confirm destructive actions with a clear summary of consequences, choose a safe default when possible, and offer a single-step Undo for deletion. Undo restores the exact tree and change status, and expires when the toast closes or another tree change occurs.

## 6. Core Features (v1 scope)

In scope:
1. **Import** a `.json` file (file picker and drag-and-drop on desktop). Validate with zod. On failure, show a clear, friendly error and keep the current tree untouched.
2. **Export** the current tree as a `.json` file. The default name is `family-tree-YYYY-MM-DD.json`; users can choose a name, and repeat exports overwrite the same file where the browser supports it.
3. **View** the nodes and relationship edges on a pannable, zoomable canvas with person cards and connector lines.
4. **Select** a person to open the detail view (full screen on phones, side panel on desktop).
5. **Add** a person (as parent, partner, child, or sibling of the selected person) and a standalone first person for an empty tree.
6. **Edit** a person's fields.
7. **Person details:** gender chosen from the first name with configurable exceptions, plus optional dates of birth and death.
8. **Delete** a person (with confirmation as described above).
9. **Undo/redo** for edits.
10. **Autosave** to browser storage so a refresh does not lose work, plus a "last exported" hint and a warning before leaving when the current tree has unexported changes.
11. **Start empty or load sample:** a "Try with sample data" action that loads fake data bundled with the app.
12. **PWA:** installable and works offline after the first load.
13. **Language switcher:** English and Polish, with automatic first-visit detection and a persistent manual choice (see section 7a).
14. **Wedding date:** an optional partial date on a marriage connection, editable from either partner's person details.
15. **Photos and memories:** folder-backed profile, birth, wedding, and custom-memory photos, including user-initiated uploads to Google Drive.

Out of scope for v1 (do not build unless asked): accounts, cloud sync, collaboration, GEDCOM import/export, printing/PDF, search across huge trees, languages other than English and Polish, dark mode.

## 7. Import/Export Requirements

- **Use universally supported APIs for the guaranteed fallback:** `<input type="file">`, `FileReader` or `file.text()`, `Blob`, `URL.createObjectURL`, `<a download>`. These work in Chrome, Safari (including iOS), Firefox, and Edge.
- The File System Access API is an optional export enhancement, selected only by feature detection; the download path remains the guaranteed fallback. Never require the API.
- Story 008 supersedes story 003's no-custom-filename scope and its exclusion of the File System Access API.
- Validation errors should say what is wrong in plain language (for example "This file is missing the 'nodes' section"), not dump raw zod output.
- Never silently overwrite the current tree on import. If the tree has unsaved or unexported changes, confirm first.
- Revoke object URLs after export to avoid leaks.
- Unknown extra fields in an imported file should be preserved where practical, and never crash the import.

## 7a. Languages (English and Polish)

- **Supported languages:** English (`en`) and Polish (`pl`). Adding a third language later should only require a new resource file, so keep all strings in resources and never in components.
- **Library:** `i18next` + `react-i18next`, with both resource files bundled into the app. Do not fetch translations over the network, because the app must work offline.
- **Detection:** on first visit, use `navigator.language`: Polish if it starts with `pl`, otherwise English. After the user picks a language manually, store the choice in `localStorage` and always prefer it.
- **Switcher:** a simple EN / PL toggle in the top bar (and visible on the empty state). Switching takes effect immediately without a reload.
- **Document language:** keep `<html lang>` in sync with the active language, and set the PWA manifest `lang` appropriately.
- **Plurals:** Polish has multiple plural forms (one, few, many, other). Use i18next plural keys (`_one`, `_few`, `_many`, `_other`) for any counted text, such as "3 children" or "5 people", and never concatenate strings by hand.
- **Interpolation, not concatenation:** use `t('deleteConfirm', { name })`, because Polish word order and inflection differ from English.
- **Neutral wording:** avoid gendered relationship terms in the UI where possible (use "parent" / "rodzic", "partner" / "partner", "child" / "dziecko"). Do not attempt grammatical declension of people's names.
- **Text expansion:** Polish text is often 20-30% longer than English. Layouts (buttons, person cards, panels) must wrap or grow rather than truncate, and must be checked in both languages at 360px width.
- **Characters:** all text, including names, must support Polish diacritics (ą ć ę ł ń ó ś ź ż). Import and export JSON as UTF-8, and never escape characters into `\uXXXX` on export. The bundled font must include the Latin Extended subset.
- **Formatting and sorting:** format dates and numbers with `Intl` using the active locale, and sort names with `localeCompare(…, locale)` so Polish letters sort correctly.
- **Data stays language-neutral:** the JSON file format contains no translated strings. Field names are English identifiers in every language, and the same file must open identically in either language.
- **Validation errors and confirmations** (import problems, delete warnings) are translated too. Translate the human-friendly message, not the raw zod output.
- **Sample data:** the fictional sample tree can use Polish-sounding fake names for both languages, but any notes or labels in it must not depend on a language.

## 8. UX and Responsive Requirements

- **Mobile-first.** Test layouts at 360px width and up to large desktop.
- All touch targets at least 44x44px.
- Pinch-to-zoom and drag-to-pan on touch; scroll/ctrl+wheel zoom and drag on desktop; zoom buttons as a fallback on both.
- Use `100dvh` for full-height layouts and respect safe-area insets.
- Hover-only effects must be wrapped in `@media (hover: hover)`.
- Keyboard accessible: focusable person cards, visible focus ring (from `DESIGN.md`), Escape closes panels.
- On mobile, never automatically focus or select an input when opening a popup, dialog, or window; focus the dialog or another non-input control instead so the on-screen keyboard stays closed.
- Basic accessibility: semantic HTML, labels on inputs, `aria-label` on icon-only buttons, sufficient contrast (the design palette already complies; do not lower it).
- Copy is warm, short, and plain. Avoid jargon.
- Empty state: friendly message with two actions ("Import a file" and "Start a new tree").

## 9. Project Structure

```
/
├─ AGENTS.md
├─ DESIGN.md
├─ README.md
├─ index.html
├─ vite.config.ts
├─ package.json
├─ .github/workflows/deploy.yml
├─ public/                  # icons, manifest assets (no user data)
└─ src/
   ├─ main.tsx
   ├─ App.tsx
   ├─ styles/               # tokens.css (variables from DESIGN.md), global.css
   ├─ model/                # node/edge types, zod schema, migrations, pure tree operations
   ├─ state/                # reducer, undo/redo, autosave
   ├─ i18n/                 # i18n setup, locales/en.json, locales/pl.json, language detection
   ├─ io/                   # import/export helpers, file validation
   ├─ layout/               # tree layout (isolated, swappable)
   ├─ components/           # PersonCard, TreeCanvas, DetailPanel, ZoomControls, ...
   └─ sample/               # fake sample data only
```

## Tree Layout

- The pure layout implementation lives in `src/layout/`; keep layout decisions out of React components. `computeLayout` is memoized by the tree and card width; selection changes only line styling.
- Build sibling groups from explicit sibling relationships and shared parents. Marriage does not make two people siblings or merge their sibling groups.
- Rows and left-to-right order come from each person's stored `metaData.layer` and `metaData.order`; layout never reorders or rewrites those values. Keep sibling and partner groups adjacent, and center children under their parents, only where that stored order allows.
- Keep each partner's sibling group distinct. If two sibling groups are joined by a marriage, show the couple line in the space between them when their stored order allows.
- Keep children of each exact parent set in their own block where stored order allows. Half-sibling groups from different couples remain separate.
- Use grouped child buses and one bracket per explicit sibling group without a shared-parent bus. Do not draw pairwise sibling lines for children already grouped by a parent bus.
- Draw orthogonal relationship lines that never pass through an unrelated card. Use separate horizontal lanes for overlapping routes; selected people's relationship lines use `--oak` and a thicker stroke, without moving the layout.
- Child buses sit in the gap directly above their row even when parent and child layers are not adjacent. Cross-layer marriage and sibling edges use orthogonal elbows.
- Keep spacing in `src/layout/config.ts`: partner gap 32px, sibling gap 24px, block gap at least 64px, row gap at least 96px, and lane spacing 8px. Increase row gaps when routes need more lanes.
- Geometric invariants: cards do not overlap; lines attach only at their related card edges; unrelated routes do not overlap or run parallel closer than 8px; every relationship is represented once; the same tree produces the same layout.

Person cards show a one-line years caption in the design-system caption style when birth or death years are known. The shared person form includes gender and optional partial-date groups. Gender exceptions are configured in `src/config/gender-names.json`, using the `maleNamesEndingInA` and `femaleNamesNotEndingInA` lists.
Marriage dates appear beside their connector in the active locale; layout reserves space for the label without changing person card dimensions.

Principles:
- Keep `model/` pure TypeScript with **no React imports**. All add/delete/edit logic lives here and is unit-tested.
- Components stay small and presentational; business rules do not live in components.

## 10. Repository Hygiene and Privacy Safeguards

- Add to `.gitignore`: `*.family.json`, `my-tree*.json`, `family-tree-*.json`, `exports/`, `.env*`, and any local test data folders. Real data files should never be committable by accident.
- Only fake data in `src/sample/` and in tests. Mark sample files clearly (for example a `"_note": "Fictional sample data"` field).
- Do not commit screenshots containing real names.
- No secrets exist in this project. If something looks like one, remove it.
- `README.md` must explain that data stays in the browser except when the user explicitly chooses Google Drive features, and recommend regular exports because browser storage can be cleared.

## 11. Testing Requirements

- Unit tests (Vitest) for `model/`: create tree, add first person, add each relative edge, name validation, duplicate/self/unknown-edge validation, cycle prevention, migrations.
- Import tests: valid file, missing fields, wrong types, wrong version, huge file, empty file, non-JSON file.
- Round-trip test: import → export → import produces an identical tree, including names with Polish diacritics.
- Translation tests: `en` and `pl` resources have exactly the same keys, no value is empty, and every plural key has all the forms each language needs (English: one/other; Polish: one/few/many/other).
- Language tests: detection from `navigator.language`, persistence of the manual choice, and `<html lang>` updating on switch.
- Component tests for the import/export flow and delete confirmation.
- Before finishing any task, run `npm run lint`, `npm test`, and `npm run build`. Do not leave the build broken.

## 12. Performance Targets

- Smooth pan/zoom with 500 people on a mid-range phone. If it struggles, render only visible nodes or simplify connectors before adding libraries.
- Initial JS bundle small (aim for under about 200 KB gzipped). Check bundle size when adding dependencies.
- No layout thrash: compute layout in a memoized pure function, not on every render.

## 13. Suggested Build Order

1. Scaffold Vite + React + TypeScript, ESLint/Prettier, Vitest, CSS tokens from `DESIGN.md`, and the i18n setup with EN/PL resources from day one (retrofitting translations later is painful).
2. Deploy an empty page to GitHub Pages via Actions (verifies base path early).
3. Implement `model/` (types, zod schema, operations, migrations) with tests.
4. Implement import/export and autosave.
5. Render the tree (layout + person cards + connectors) with sample data.
6. Add pan/zoom and selection.
7. Add detail panel and add/edit/delete flows with undo/redo.
8. Polish responsive behavior, accessibility, empty state.
9. Add PWA support and verify offline behavior on a real phone.
10. Write the README.

## 14. Definition of Done (per task)

- Meets the requirements above and matches `DESIGN.md`.
- Works at mobile and desktop widths, in both English and Polish.
- Every new user-facing string exists in both `en` and `pl` resources.
- Tests added or updated; lint, tests, and build pass.
- No real or sensitive data added anywhere in the repo.
- No unnecessary new dependencies.
- Change is small and focused, with a clear commit message.

## 15. When Unsure

- Choose the simpler option.
- Do not expand scope. If a feature is not listed in section 6, ask before building it.
- Never add network requests that send user data anywhere except the explicitly authorized Google Drive features.
