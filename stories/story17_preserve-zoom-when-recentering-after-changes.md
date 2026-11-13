# Story 017: Keep zoom while recentering after move and add actions

| | |
|---|---|
| **ID** | 017 |
| **Type** | Change story |
| **Priority** | Not specified |
| **Size** | Not specified |
| **Depends on** | Story 005 (smart relative connections), Story 009b (move one person), Story 014 (orientation switching) |
| **References** | `AGENTS.md`, `DESIGN.md` |

## 1. User Story

**As a** user,  
**I want** the current zoom level to stay unchanged when I move a person or add a connection, while the view recenters to the relevant person,  
**so that** I can keep my local context instead of losing focus after each edit.

## 2. Scope

### In scope
1. Move actions triggered from person controls (for example, move up/down/left/right) keep the current zoom.
2. After a move action completes, the canvas centers on the moved person without changing zoom.
3. After adding a new connected person (parent, child, sibling, or partner), the canvas keeps zoom and centers on the newly added person.
4. Behavior is consistent on mobile and desktop, and in horizontal and vertical tree orientations.

### Out of scope
- Changes to tree layout rules, stored `metaData.layer/order`, or relationship semantics.
- Changes to add/move validation rules, Undo behavior, autosave rules, or import/export format.
- New camera controls, new animation settings, or custom user preferences for recentering.

## 3. Behavior Rules

### 3.1 Preserve zoom, update center

- Keep the current zoom factor exactly as-is across these actions:
  - person move actions from the existing controls,
  - adding a new relative connection that creates a new person.
- Do not reset to default zoom and do not jump to a full-tree fit after these actions.
- Recenter only the pan position so the target person is in view:
  - moved person for move actions,
  - newly added person for add-relative actions.

### 3.2 Target and continuity

- The recenter target is deterministic and follows the action result:
  - move action target: the same person that was moved,
  - add-relative target: the new person created by the action.
- Keep existing selection behavior unchanged. If the app already selects the target person after the action, selection remains; if not, this story does not introduce new selection rules.
- If an action is rejected or results in no data change, do not force a new recenter.

### 3.3 Accessibility and responsive behavior

- Recenter behavior must remain usable at 360px width and on desktop without clipping key controls.
- Keyboard-triggered move actions and pointer/touch-triggered actions follow the same zoom-preserving recenter behavior.
- Follow existing design-system styles and interaction patterns from `DESIGN.md` (no new visual components required).

## 4. Language

No new user-facing strings are required unless an existing message must be clarified. If any text changes are introduced during implementation, provide matching English and Polish translations.

## 5. Acceptance Criteria

- [ ] **AC1.** When the user is zoomed in and moves a person using existing move controls, the zoom level after the move is unchanged.
- [ ] **AC2.** After such a move, the canvas recenters to the moved person using pan only (no zoom reset, no full-tree fit).
- [ ] **AC3.** When the user is zoomed in and adds a parent, child, sibling, or partner, the zoom level after save is unchanged.
- [ ] **AC4.** After adding a relative, the canvas recenters to the newly created person using pan only.
- [ ] **AC5.** If a move/add action is canceled, invalid, or a no-op, camera state is not forcibly reset or recentered.
- [ ] **AC6.** The same behavior works on mobile and desktop, and in both horizontal and vertical tree orientations.
- [ ] **AC7.** Existing selection, Undo/redo, autosave, and export-dirty behavior remain unchanged.
- [ ] **AC8.** Tests cover move and add flows for preserved zoom and correct recenter targets; `npm run lint`, `npm test`, and `npm run build` pass.

## 6. Product Owner Verification

1. Open a fictional sample tree, zoom into one branch, and pan away from the center.
2. Move a visible person using the existing move controls. Confirm zoom is identical before and after, and the moved person is centered.
3. While still zoomed in, add each relative type (parent, child, sibling, partner) from a selected person. Confirm each save keeps zoom and centers the newly added person.
4. Repeat on a narrow mobile viewport and on desktop. Confirm behavior is consistent in both orientations.
5. Trigger a no-op or blocked move and cancel an add flow. Confirm the camera does not reset.
