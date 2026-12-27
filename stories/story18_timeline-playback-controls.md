# Story 018: Improve timeline playback controls

| | |
|---|---|
| **ID** | 018 |
| **Type** | Product change |
| **Priority** | Not specified |
| **Size** | Not specified |
| **Depends on** | Story 013 (timeline view) |
| **References** | `AGENTS.md`, `DESIGN.md` |

## 1. User Story

**As a** user,  
**I want** to choose a playback speed and scrub directly through timeline slides,  
**so that** I can control the pace and position of the presentation.

## 2. Scope

### In scope
1. Replace the playback-speed slider with a compact speed button and menu.
2. Add a slider for direct navigation through timeline slides.
3. Keep the existing play/pause, previous, next, and keyboard navigation controls.

### Out of scope
- Changes to timeline events, ordering, slide content, or tree data.
- Changes to playback controls or behavior beyond the speed selector and slide-navigation slider.

## 3. Behavior Rules

### 3.1 Playback speed

- The speed button shows the selected interval and opens a compact menu with exactly five options: 5s, 3s, 2s, 1s, and 0.5s per slide.
- Start at 5s per slide. Selecting an option highlights it, closes the menu, and updates subsequent autoplay intervals.
- Format the displayed interval for the active language; provide accessible names for the button and choices.

### 3.2 Slide navigation

- Show a slider only when the timeline has events. Its minimum and maximum correspond to the first and last slides; each integer step represents exactly one slide.
- Moving the slider immediately displays the corresponding slide. During autoplay, its position follows the current slide.
- When a pointer starts dragging the slider, pause autoplay. On release, resume only if autoplay was playing when that drag began; otherwise leave it paused.
- Keep manual navigation within the first and last slides, with no wrapping. Existing previous/next buttons and left/right arrow keys remain available.

### 3.3 Usability and compatibility

- Match the existing design system and keep the controls uncluttered at mobile and desktop widths.
- Make the controls keyboard accessible, screen-reader labeled, and touch-friendly; support a 360px viewport in English and Polish.
- Do not add a dependency, network request, or changes to timeline data.

### 3.4 Relationship to Story 013

This story replaces only Story 013's playback-speed and manual-navigation control behavior as specified here. All other Story 013 requirements remain unchanged.

## 4. Language

Provide English and Polish text for the speed control, its choices, and the navigation slider's accessible label and value. Use the active locale's number formatting and keep all user-facing strings in translation resources.

## 5. Acceptance Criteria

- [ ] **AC1.** The speed slider is replaced by a button showing the current interval; activating it exposes exactly 5s, 3s, 2s, 1s, and 0.5s choices, with the selected choice visibly highlighted.
- [ ] **AC2.** Selecting a speed updates autoplay timing, and the initial speed is 5s per slide.
- [ ] **AC3.** The navigation slider has one step per event, changes the displayed slide immediately, and tracks slide changes during autoplay.
- [ ] **AC4.** Dragging the navigation slider pauses active playback and release resumes it only when it was playing before the drag; playback that was already paused stays paused.
- [ ] **AC5.** The slider does not wrap at either end, and the existing previous/next and arrow-key navigation remain usable.
- [ ] **AC6.** Both controls have translated accessible labels and work by keyboard and touch at 360px in English and Polish, following `DESIGN.md`.
- [ ] **AC7.** Focused tests cover speed selection and autoplay intervals, slider step boundaries and immediate navigation, autoplay position tracking, and drag pause/resume behavior. No dependency or network request is added.
- [ ] **AC8.** `npm run lint`, `npm test`, and `npm run build` pass.

## 6. Product Owner Verification

1. Open a timeline with several fictional events. Confirm the speed button starts at 5s and its menu shows all five choices with the active choice highlighted.
2. Choose 0.5s and then 3s; confirm autoplay uses each selected interval.
3. Start playback, drag the navigation slider across multiple slides, and release. Confirm the displayed slide changes while dragging and playback resumes.
4. Pause playback before dragging and confirm it remains paused after release. Check both ends of the slider and confirm it does not wrap.
5. Use the controls by keyboard and touch in English and Polish at a 360px viewport.
