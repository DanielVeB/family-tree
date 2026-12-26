# Design System: Family Tree App (Lovable-inspired)

A warm, paper-like, minimal design for a family tree app that works equally well on mobile and desktop. Borders define structure, not shadows. Everything is calm, readable, and slightly analog, like a family album.

## 1. Visual Theme

- Warm cream page background, never pure white.
- Deep dark-oak text and chocolate-brown controls, never pure black.
- Supporting text, borders, and tree lines use softened tones of the same brown palette.
- Cards are separated by thin warm borders, not shadows.
- One typeface, two weights. Hierarchy comes from size and spacing.
- Generous whitespace. No saturated accent colors.

**Simplicity rules for this app**
- Max 3 button styles (primary, ghost, icon pill).
- Max 2 card styles (person card, panel).
- No gradients, illustrations, or animations beyond simple fades and pan/zoom.

## 2. Color Tokens

Define these as CSS variables and use only these.

```css
:root {
  --cream: #f7f4ed;            /* page + card background */
  --oak: #4b3023;              /* text, primary button */
  --offwhite: #fcfbf8;         /* text on dark */
  --muted: #6b5344;            /* secondary text, captions */
  --border: #e8dfd1;           /* passive borders, dividers */
  --border-strong: rgba(75, 48, 35, 0.48); /* interactive borders */
  --tint-hover: rgba(75, 48, 35, 0.05);    /* hover background */
  --tint-faint: rgba(75, 48, 35, 0.04);    /* subtle fills */
  --line: rgba(75, 48, 35, 0.48);          /* tree connector lines */
  --ring: rgba(153, 103, 54, 0.58);        /* bronze keyboard focus + selection */
  --shadow-focus: rgba(75, 48, 35, 0.14) 0 4px 12px;
  --shadow-inset:
    rgba(252, 251, 248, 0.16) 0 0.5px 0 0 inset,
    rgba(75, 48, 35, 0.24) 0 0 0 0.5px inset,
    rgba(75, 48, 35, 0.08) 0 1px 2px 0;
}
```

| Role | Value |
|------|-------|
| Page background | `--cream` |
| Headings | `--oak` |
| Body text | `--muted` or `--oak` |
| Card border | `--border` |
| Button outline | `--border-strong` |
| Tree connector lines | `--line` |
| Selected person | 2px `--ring` outline |

Optional, only if you need to distinguish people visually: use the neutral tint `--tint-faint` for deceased or placeholder (unknown) persons, with dashed `--border-strong`. Avoid color-coding by gender or branch.

## 3. Typography

- **Font:** `Inter` (or any humanist sans), fallback `ui-sans-serif, system-ui, sans-serif`. The original Camera Plain Variable is proprietary, so substitute freely; the style is carried by the tight headings and two weights.
- **Weights:** 400 (everything) and 600 (headings only). Never 700.
- **Headings** use negative letter-spacing and tight line-height. Body stays at normal spacing.

| Role | Mobile | Desktop | Weight | Line height | Letter spacing |
|------|--------|---------|--------|-------------|----------------|
| Page title | 36px | 48px | 600 | 1.10 | -0.9px / -1.2px |
| Section heading | 24px | 36px | 600 | 1.10 | -0.5px / -0.9px |
| Person name (detail view) | 28px | 36px | 600 | 1.10 | -0.9px |
| Card title (person name on node) | 16px | 16px | 600 | 1.25 | normal |
| Body | 16px | 16px | 400 | 1.50 | normal |
| Caption (dates, relation) | 14px | 14px | 400 | 1.50 | normal |
| Button | 16px | 16px | 400 | 1.50 | normal |

Dates on person cards use the caption style in `--muted`, for example `1948 – 2019` or `b. 1990`.

## 4. Components

### Buttons

**Primary (oak)**: for "Add person", "Save".
- Background `--oak`, text `--offwhite`
- Padding 8px 16px, radius 6px
- Box-shadow `--shadow-inset` (the signature detail, keep it)
- Active: opacity 0.8. Focus: `--shadow-focus`

**Ghost**: for "Cancel", "Edit", secondary actions.
- Transparent background, text `--oak`
- Border `1px solid --border-strong`, radius 6px, padding 8px 16px
- Hover: background `--tint-hover`. Active: opacity 0.8

**Icon pill**: for zoom in/out, recenter, close, floating add.
- Background `--cream`, radius 9999px (pills are only for icon/action buttons)
- Size 44x44px minimum (touch target)
- Border `1px solid --border`, plus `--shadow-inset` if it is the main floating action

### Person Card (tree node)

The core component of the app.
- Background `--cream`, border `1px solid --border`, radius 12px, no box-shadow
- Padding 12px, fixed width about 160px (mobile) and 200px (desktop)
- Layout: small circular avatar (40px, radius 9999px, `--border` outline) on the left or top, name (600) and dates (caption, muted) beside or below
- Hover (desktop): border becomes `--border-strong`
- Selected: 2px `--ring` outline
- Avatar fallback: initials on `--tint-faint` background
- When a profile photo is available, crop it to the existing circular avatar;
  keep the initials fallback if the photo cannot be loaded.
- In the person-centered mini tree, the selected card has an info action in place of its connection count; the person's name and dates are not repeated above the tree.

### Panel (detail view, forms, dialogs)

- Background `--cream`, border `1px solid --border`, radius 16px
- Padding 24px (16px on mobile)
- No shadow. Person details fill the screen on phones; other mobile panels appear as bottom sheets with 16px top radius. On desktop, use a right side panel (width 360px).
- The Google Drive link dialog is vertically centered on mobile and desktop, with scrolling if its content exceeds the viewport.
- In person details, separate relationship groups with subtle dividers, show relatives in neutral bordered labels, and use 44px add controls. Reveal the optional death date using an add button beside the birth date.
- Use the editable name fields as the person-details heading, show gender choices with labeled icons, and use the timeline's death symbol on the death-date add button.
- Show a compact calendar action beside each partner's name for adding or editing their wedding date, with a 44px touch target.
- The family calendar uses the panel treatment, with a month grid, clear selected-day and event indicators, and readable lists of recent and upcoming events. On mobile it scrolls as a bottom sheet; on desktop it fits within the viewport.
- The photos and memories editor follows the panel treatment and scrolls
  within the viewport. Use bordered photo tiles and a prominent add-photo tile
  instead of path inputs; show memory photos directly on each memory card.
  Make sharing requirements and errors clear. Read-only viewers can see
  photos and memories without edit controls.
- Timeline photos use bordered, rounded frames with contained images and
  readable placeholders when unavailable. The timeline remains usable on
  small screens with up to three photos and optional notes.

### Inputs

- Background `--cream`, text `--oak`, placeholder `--muted`
- Border `1px solid --border`, radius 6px, padding 10px 12px, min height 44px
- Focus: `--ring` 2px outline (no sharp black outline)
- Labels above inputs, 14px, oak
- Birth and death dates use separate day, month, and year fields. Wedding dates also have a native calendar.

### Tree Connectors

- 1.5px solid lines in `--line`, square or softly rounded corners (radius up to 8px)
- Partners joined by a short horizontal line; children hang from a vertical line below the couple
- Keep lines the same color everywhere, no dashed variants except for unknown or placeholder persons

### Navigation

- **Desktop:** slim top bar on cream, wordmark left, primary "Add person" button right, 1px `--border` bottom divider.
- **Mobile and tablet:** compact logo, timeline, and source-specific save/export action in the top bar. Place secondary file actions and the language toggle in a 6px-radius hamburger menu. Keep the floating add action in the bottom-right corner.
- The family calendar action appears beside the timeline on desktop and in the hamburger menu on mobile and tablet.

## 5. Layout

- **Spacing:** 8px base. Use 8, 12, 16, 24, 32, 56, 80.
- **Radius scale:** 6px (buttons, inputs), 12px (person cards), 16px (panels), 9999px (icon pills).
- **Main screen:** the tree canvas fills the viewport under the top bar. It is pannable (drag) and zoomable (pinch on mobile, scroll or buttons on desktop). Zoom controls are a vertical stack of icon pills at the bottom-left.
- **Canvas background:** `--cream`, optionally with a very faint dot grid in `--tint-hover`.
- **Content pages** (settings, list view, login): single centered column, max width 640px, with 56px to 80px vertical section spacing on desktop and 32px on mobile.
- **Max app width** for non-canvas content: about 1200px, centered.

## 6. Depth

| Level | Treatment | Use |
|-------|-----------|-----|
| 0 Flat | Cream background, no border | Page, canvas |
| 1 Bordered | `1px solid --border` | Person cards, panels, inputs |
| 2 Inset | `--shadow-inset` | Primary buttons, floating add |
| 3 Focus | `--shadow-focus` | Focused or active controls |
| Ring | 2px `--ring` | Keyboard focus, selected person |

No drop-shadows on cards. If something needs to stand out from the canvas (a bottom sheet), rely on the border and spacing.

## 7. Responsive Behavior

Keep to two main modes plus a tablet step.

| Width | Behavior |
|-------|----------|
| < 640px (mobile) | Full-screen canvas and person details. Other panels are bottom sheets. Floating add pill. Narrower person cards. Heading sizes at mobile scale. |
| 640–1024px (tablet) | Same as mobile, but detail view can be a side panel. Slightly larger cards. |
| > 1024px (desktop) | Canvas plus right side panel (360px). Top bar with visible buttons. Hover states active. |

Rules:
- All tap targets at least 44x44px.
- Use `100dvh` for full-height layouts so mobile browser bars do not break the canvas.
- Keep person details full screen on short, touch-only landscape phone viewports too.
- Respect safe-area insets on notched phones (`env(safe-area-inset-*)`).
- Hover styles only on devices that support hover (`@media (hover: hover)`).
- The tree must remain usable with one hand: primary actions sit in the lower half of the screen on mobile.

## 8. Do's and Don'ts

### Do
- Use `--cream` as the foundation everywhere.
- Use warm brown tones for text, controls, lines, and focus states.
- Use borders for containment, not shadows.
- Keep two weights: 400 and 600.
- Use negative letter-spacing on headings only.
- Use the inset shadow on primary oak buttons.
- Use soft shadow-based focus states and the bronze ring for keyboard focus.
- Keep copy warm and plain ("Add a parent", "Add a child").

### Don't
- Don't use pure white or pure black.
- Don't add heavy shadows to cards.
- Don't introduce saturated accent colors or color-code branches.
- Don't use weight 700.
- Don't use pill radius on rectangular buttons.
- Don't mix passive (`--border`) and interactive (`--border-strong`) border styles.
- Don't add decoration (gradients, illustrations, parallax). The family is the content.
