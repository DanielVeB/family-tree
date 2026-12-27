# Story 019: Show timeline photos as a seamless collage

| | |
|---|---|
| **ID** | 019 |
| **Type** | Product change |
| **Priority** | Not specified |
| **Size** | Not specified |
| **Depends on** | Story 013 (timeline view) |
| **References** | `AGENTS.md`, `DESIGN.md` |

## 1. User Story

**As a** user,  
**I want** event photos to form a seamless collage in the timeline,  
**so that** I can see each event's photos together without distracting gaps or frames.

## 2. Scope

### In scope
1. A fixed 2:1, full-width collage for one to three timeline photos.
2. Orientation-specific layouts and image sizing based on actual photo dimensions.
3. Keep the existing photo order whenever the layout allows.

### Out of scope
- Changes to photo selection, storage, upload, Drive authorization, or non-timeline photo galleries.
- Changes to timeline events, data, or photo limits.

## 3. Behavior Rules

### 3.1 Collage frame and image treatment

- Hide the photo section when there are no photos.
- Keep the collage full available width at a 2:1 width-to-height ratio on mobile and desktop.
- Use no gaps, borders, or backgrounds between tiles. Clip the complete collage to rounded outer corners only.
- Fill image tiles with `object-fit: cover`, never stretch, and center the crop with a slight top bias.
- Treat square photos as portrait. When a single photo is portrait or square, show the full image centered over a blurred, cover-cropped copy that fills the tile.
- Determine orientation and column widths from each loaded image's real dimensions. Keep the frame ratio while image dimensions load.

### 3.2 Layouts

- One photo: fill the frame, using the portrait treatment above when needed.
- Two photos of any orientation: place them side by side, with column widths proportional to their aspect ratios.
- Three portraits: use three columns.
- Three landscapes: place the first photo large on the left and stack the second and third on the right.
- Two landscapes and one portrait: place the portrait full-height on one side and stack the landscapes on the other.
- Two portraits and one landscape: use three columns, with the landscape wider.
- Preserve the original sequence when the selected layout permits; keep the two stacked photos in their original relative order.

### 3.3 Existing behavior

- Keep current Drive authorization, loading, retry, unavailable-photo feedback, and translated image alternative text.
- Do not add a dependency, network request, or user-facing control.
- This story intentionally replaces only `DESIGN.md`'s bordered, rounded, contained-image treatment for timeline photos. Keep `DESIGN.md` unchanged and retain its existing photo treatment everywhere else.

## 4. Language

No new user-facing text is needed. Retain the existing English and Polish alternative text and photo-loading messages.

## 5. Acceptance Criteria

- [ ] **AC1.** No timeline photo section is rendered for zero photos; one, two, or three photos render in a full-width 2:1 frame at mobile and desktop sizes.
- [ ] **AC2.** The collage has no tile gaps, borders, or tile backgrounds, and only its outer corners are rounded.
- [ ] **AC3.** A single portrait or square photo is fully visible and centered over a blurred copy that fills the frame; a single landscape fills the frame without stretching.
- [ ] **AC4.** Two photos appear side by side with widths proportional to their real aspect ratios.
- [ ] **AC5.** Three portraits appear in three columns; three landscapes use one large left tile and two right-side stacked tiles.
- [ ] **AC6.** Two landscapes plus a portrait use one full-height portrait tile beside the two stacked landscapes; two portraits plus a landscape use three columns with the landscape wider. Square photos count as portraits.
- [ ] **AC7.** Images use cover crops with a slight top bias, and photo order is preserved where the layout permits.
- [ ] **AC8.** Existing Drive loading, authorization, retries, failure feedback, and translated image alternative text remain unchanged; non-timeline photo galleries retain their existing presentation.
- [ ] **AC9.** Focused tests cover all photo counts, orientation combinations, square classification, dimension-based widths, and portrait single-photo treatment. No dependency or network request is added.
- [ ] **AC10.** `npm run lint`, `npm test`, and `npm run build` pass.

## 6. Product Owner Verification

1. Open fictional timeline events with one portrait, one landscape, and one square photo separately. Confirm the frame stays 2:1 and portrait/square photos show the complete image over a blurred fill.
2. Open events with two photos in portrait/landscape and landscape/landscape combinations. Confirm side-by-side tiles use widths reflecting their dimensions.
3. Open events with three portraits, three landscapes, two landscapes plus a portrait, and two portraits plus a landscape. Confirm each specified layout and image order.
4. Repeat at a 360px viewport and desktop width. Confirm only the collage's outside corners are rounded and other photo galleries remain unchanged.
