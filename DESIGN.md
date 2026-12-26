---
name: FieldShore
description: The structural collapse tool for the rescuers inside the building and the technicians in the street.
colors:
  command-gold: "#D4A017"
  command-gold-subtle: "#2A2310"
  on-command-gold: "#1C1F23"
  warm-slate-page: "#101214"
  warm-slate-card: "#252930"
  warm-slate-card-pressed: "#2A2E36"
  warm-slate-raised: "#2E333B"
  hairline: "rgba(255, 255, 255, 0.07)"
  ink: "#F0EFEC"
  ink-secondary: "#9B9A97"
  ink-tertiary: "#8A8A86"
  status-pending-text: "#9CA3AF"
  status-pending-bg: "#2A2D31"
  status-process-text: "#60A5FA"
  status-process-bg: "#172033"
  status-strutset-text: "#A78BFA"
  status-strutset-bg: "#221A38"
  status-cutting-text: "#FBBF24"
  status-cutting-bg: "#2A2410"
  status-runner-text: "#FB923C"
  status-runner-bg: "#2A1B0F"
  status-secured-text: "#34D399"
  status-secured-bg: "#0F2620"
  status-returned-text: "#A8A29E"
  status-returned-bg: "#26231F"
  status-waiting-text: "#E6BE55"
  status-waiting-bg: "#2A2410"
  danger-text: "#F87171"
  danger-bg: "#2A1416"
  lockstroke-teal: "#06B6D4"
  lockstroke-teal-bg: "#0E262D"
typography:
  display-2:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.12
  headline-1:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.25
  headline-2:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.3
  body-lg:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  body:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  body-medium:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.45
  caption:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.35
  label:
    fontFamily: "Geist Variable, Geist, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.3
  mono:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "tnum"
  mono-stat:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.2
    fontFeature: "tnum"
  mono-hero:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.15
    fontFeature: "tnum"
  mono-subdisplay:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "32px"
    fontWeight: 400
    lineHeight: 1.1
    fontFeature: "tnum"
  mono-display:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "64px"
    fontWeight: 700
    lineHeight: 1.05
    fontFeature: "tnum"
rounded:
  badge: "6px"
  input: "8px"
  button: "12px"
  card: "12px"
  sheet: "16px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "12": "48px"
components:
  button-primary:
    backgroundColor: "{colors.command-gold}"
    textColor: "{colors.on-command-gold}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.button}"
    padding: "0 16px"
    height: "56px"
  button-secondary:
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.button}"
    padding: "0 16px"
    height: "56px"
  button-destructive:
    backgroundColor: "{colors.danger-bg}"
    textColor: "{colors.danger-text}"
    typography: "{typography.body-medium}"
    rounded: "{rounded.button}"
    padding: "0 16px"
    height: "56px"
  card:
    backgroundColor: "{colors.warm-slate-card}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.card}"
    padding: "12px 16px"
  card-pressed:
    backgroundColor: "{colors.warm-slate-card-pressed}"
  input:
    backgroundColor: "{colors.warm-slate-card}"
    textColor: "{colors.ink}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.input}"
    padding: "0 16px"
    height: "56px"
  badge-status:
    typography: "{typography.label}"
    rounded: "{rounded.badge}"
    padding: "0 8px"
    height: "22px"
  chip:
    backgroundColor: "{colors.warm-slate-card}"
    textColor: "{colors.ink-secondary}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 8px 0 12px"
    height: "32px"
  nav-link:
    textColor: "{colors.ink-secondary}"
    typography: "{typography.label}"
    height: "56px"
  nav-link-active:
    textColor: "{colors.command-gold}"
  slide-advance:
    rounded: "{rounded.pill}"
    padding: "4px"
    height: "56px"
  slide-advance-thumb:
    backgroundColor: "{colors.command-gold}"
    textColor: "{colors.on-command-gold}"
    rounded: "{rounded.pill}"
    size: "44px"
  sheet:
    backgroundColor: "{colors.warm-slate-raised}"
    rounded: "{rounded.sheet}"
  modal:
    backgroundColor: "{colors.warm-slate-raised}"
    rounded: "{rounded.sheet}"
    padding: "32px"
---

# Design System: FieldShore

Scope: the v4 app under `src/`. The token source is `src/app/tokens.css`. Component rules are in `src/ui/primitives/primitives.css` and `src/app/styles.css`. The frontmatter holds the Dark theme, which is the default. The welcome page (`src/app/welcome.css`) has its own look and is not part of this system.

## Overview

**Creative North Star: "The Quiet Instrument"**

FieldShore looks like a gauge on a pump panel. It is calm, exact, and readable at a glance. The frame stays out of the way, and the reading is the only thing that asks for attention. The app earns its place quietly: it shows a number, a status, and one action, and then it stops.

The system is flat. Cards sit on a darker page and separate by tone, not by shadow. One gold accent marks the one action and the active place. Seven status colors carry the shore point lifecycle, and no other color competes with them. Values use a different typeface from words, so a number reads as a number.

Confirmed rejections: a button twin beside the slide (ADR-026), celebration and mascot copy (`voice-and-tone.md`), exclamation marks, emoji, and gold on the org chart IC node (the IC mark is an underline).

**Key Characteristics:**
- Flat cards on a darker page. Shadows are for overlays only.
- One gold accent. It marks the primary action and the active tab.
- Status is a color with a text label. Color alone is not sufficient.
- Values are in Inter with tabular figures. Words are in Geist.
- 56px controls during an operation.
- Three themes: Light, Dark (default), Sunlight.

## Colors

The palette is warm slate with one gold, and seven status hues that have a fixed meaning.

### Primary
- **Command Gold** (`command-gold`): the primary button fill, the active tab, the slide thumb, the focus ring, links, and the IC name underline. Light theme: `#8C6700`. Sunlight: `#6E5000`.
- **Command Gold Subtle** (`command-gold-subtle`): the active rail link and the slide fill.
- **On Command Gold** (`on-command-gold`): text and icons on a gold fill. Light and Sunlight use `#FFFFFF`.

### Neutral
- **Warm Slate Page** (`warm-slate-page`): the page behind all cards.
- **Warm Slate Card** (`warm-slate-card`): cards, the header, the bottom navigation, inputs.
- **Warm Slate Card Pressed** (`warm-slate-card-pressed`): the pressed, hover, and selected state of a card or row.
- **Warm Slate Raised** (`warm-slate-raised`): sheets, modals, drawers, popovers.
- **Hairline** (`hairline`): each border. Width is 1px (2px in Sunlight).
- **Ink** (`ink`), **Ink Secondary** (`ink-secondary`), **Ink Tertiary** (`ink-tertiary`): primary text, supporting text, and large or non-essential text only.

### Status
Each status has a text color and a background color. The badge uses the pair.
- **Pending Equipment** (`status-pending-*`): grey.
- **Equipment Assigned** (`status-process-*`): blue.
- **Strut Set** (`status-strutset-*`): violet.
- **Cutting Station** (`status-cutting-*`): amber. The sync warning bar also uses this pair.
- **Runner** (`status-runner-*`): orange. The warning dot also uses this text color.
- **Wood Shore Secured** (`status-secured-*`): green.
- **Strut Equipment Returned** (`status-returned-*`): stone.
- **Waiting** (`status-waiting-*`): pale amber. This is a presentation of Pending with a reason. It is not a lifecycle status.

### Safety and identity
- **Danger** (`danger-text`, `danger-bg`): unrated warnings, the warning gate, destructive actions. Code also has `--danger-ink` for red text on the page surface. In Dark it equals `danger-text`.
- **LockStroke Teal** (`lockstroke-teal`, `lockstroke-teal-bg`): the LockStroke strut system. LongShore uses Command Gold. AcmeThread uses Ink Secondary.

### Named Rules
**The One Gold Rule.** Gold marks one primary action on a screen, the active place, and the IC. Do not use gold for decoration (ADR-011).

**The Fixed Status Rule.** A status color has one meaning. Do not use a status hue for a different purpose, apart from the two documented reuses (sync bar, warning dot).

**The Sunlight Rule.** In Sunlight, all text is `#000000`, status badges are solid fills with white text, strokes are 2px, and text targets 7:1. Sunlight is a manual selection only.

## Typography

**UI Font:** Geist Variable (`@fontsource-variable/geist`), with a system sans fallback. It carries all words.
**Value Font:** Inter Variable (`@fontsource-variable/inter`). The tokens name it "mono", but it is not monospace. It carries each measurement, count, and load value with tabular figures (ADR-028).

### Hierarchy
- **Display** (`display-2`, 700, 32px, 1.12): rare page-level titles.
- **Headline** (`headline-1`, 600, 24px, 1.25): the app header title, with -0.01em tracking.
- **Title** (`headline-2`, 600, 20px, 1.3): sheet, modal, and drawer titles.
- **Body** (`body-lg` 16px, `body` 14px, `body-medium` 14px 500): input text, card text, and labels on controls.
- **Caption** (`caption`, 400, 12px, 1.35): helper text, reasons, and the disclaimer.
- **Label** (`label`, 500, 11px, 1.3): badges and navigation labels. Section labels add 0.08em tracking and uppercase.
- **Value** (`mono` 13px, `mono-stat` 17px, `mono-hero` 22px, `mono-subdisplay` 32px, `mono-display` 64px): one screen has one hero value. Supporting figures use the stat size. The 64px size is for the cut length at the Cutting Station.

### Named Rules
**The Numeral Rule.** A value that a person reads to act on is in the value font with `tabular-nums`. Fractions use `diagonal-fractions`. The `font` shorthand resets numeral features, so each rule states `tabular-nums` again.

**The Weight Bump Rule.** Sunlight adds 100 to the weight of labels, titles, buttons, and navigation through `--type-weight-bump`. Only rules that write `calc(N + var(--type-weight-bump))` change. Body text does not change.

## Layout

- Spacing uses a 4px base: 4, 8, 12, 16, 20, 24, 32, 48. Feature CSS also uses small literal values (2px, 6px, 10px).
- Layout uses `fs-*` classes and inline styles. Tailwind spacing utilities (`gap-*`, `p-*`, `w-full`, `mx-auto`) are not generated and do nothing.
- The phone is the base layout. Shell side padding is 8px, and 16px from 768px.
- 768px: the side drawer docks, the picker becomes a popover, the Operations board shows 7 status lanes (minimum 160px each), and Settings has a 640px maximum width.
- 1024px: the bottom navigation becomes a left rail (220px, or 72px slim). The Command deck becomes a grid of 340px and 1fr.
- Container widths: sheet 568px, modal 480px, phone drawer 420px, docked drawer `clamp(360px, 32%, 420px)`, inventory 760px, help text 72ch.
- Touch targets: 56px for each primary action, card, list row, and navigation link in an operation. One accepted exception: the Add Shore Point button on the Operations board is 52px (ruling on #517). 48px for the standard size. 44px minimum for close buttons. The Sunlight advance slide is 60px. A 32px chip extends its hit area to 44px with a pseudo-element.
- A fine pointer with hover gets a button in place of the slide (ADR-035).

## Elevation & Depth

The system is flat with tonal layers: page, card, raised. A card has no drop shadow in Light and Dark. It has a 1px inner top highlight only. Shadows show only on surfaces that float above the page.

**Shadow Vocabulary (Dark):**
- `--shadow-sheet`: `0 -4px 24px rgba(0, 0, 0, 0.18)` for the bottom sheet and the popover.
- `--shadow-modal`: `0 8px 32px rgba(0, 0, 0, 0.32)` for the modal.
- `--shadow-drawer`: `-4px 0 24px rgba(0, 0, 0, 0.18)` for the side drawer and the checklist tab.
- `--card-top-highlight`: `inset 0 1px 0 rgba(255, 255, 255, 0.06)` for each card.
- Scrim: `rgba(0, 0, 0, 0.40)` behind a modal or sheet (0.55 in Sunlight).

**The Flat Card Rule.** Do not add a drop shadow to a card in Light or Dark. Sunlight is the one exception: cards get `0 2px 8px rgba(0, 0, 0, 0.08)` and lose the top highlight, because glare removes tonal contrast.

## Shapes

- Cards and buttons: softly rounded (12px).
- Inputs, segments, and popovers: 8px.
- Badges: 6px.
- Sheets and modals: 16px. A sheet rounds its top corners only. A drawer rounds its inner corners only.
- Chips, the slide track, the toggle, and the action pill: full pill (999px).
- Borders are a 1px hairline. A 3px left rule marks the warning gate. A 3px gold underline marks the IC name.
- The focus ring is the same in all places: a 2px solid gold outline with a 2px or -2px offset.

## Components

### Buttons
One gesture, no decoration. Default height is 56px. The standard size is 48px.
- **Primary:** Command Gold fill with On Command Gold text. Active state darkens the fill (`color-mix` of gold 86% with black).
- **Secondary:** no fill, a hairline-weight border in Ink Tertiary at 55%, Ink Secondary text. Active state uses the pressed card color and Ink text.
- **Tertiary:** text only in Ink Secondary. Same active state as Secondary.
- **Destructive:** Danger background, Danger text, and a 30% Danger border.
- **Disabled:** card background, Ink Secondary text, an inset hairline. A reason line in caption text can follow the button.
- Buttons have no hover rule.

### Cards
The basic container. Card background, hairline border, 12px radius, 12px by 16px padding, 56px minimum height, the inner top highlight. A pressable card uses the pressed color when active. A selected card adds a gold border at 60%.

### Status badge
A 22px label with the status pair and a border in the status text color at 22%. A status change animates over 250ms. In Sunlight the badge is 30px, solid, and 14px at weight 600.

### Slide to advance
The signature control. A status change on touch is a slide, not a tap. The advance track is a 56px pill with a gold tint and a 44px gold thumb. The step-back track is 48px, neutral, and runs in the opposite direction, with a 36px thumb. A toned slide takes the color of the status. A disabled slide is 50% opaque with a reason line.

### Inputs
Card background, hairline border, 8px radius, 56px height, 16px text. Focus changes the border to gold and adds the focus ring. An invalid field has a Danger border and a Danger message. Disabled is 50% opaque.

### Segmented control and toggle
The segmented control is a 56px track with a raised selected segment at weight 600. The toggle is 52px by 32px with a white 24px thumb, and gold when on.

### Filter chips
A 32px pill with card background and Ink Secondary text. Hover uses the pressed card color. "Clear" is gold text.

### Navigation
- **Bottom navigation (below 1024px):** card background with a top hairline. Each link is 56px with a 24px icon and an 11px label. The active link is gold text only. It does not animate.
- **Left rail (1024px and above):** 220px, 48px links. The active link has gold text on the subtle gold background.
- **Header:** card background, bottom hairline, 24px title. "Shore" in the brand name is gold.

### Sync bar
A full-width bar below the header with 44px controls. The warning state uses the Cutting Station amber pair. The info state uses the Equipment Assigned blue pair.

### Overlays
- **Bottom sheet:** raised background, 568px maximum width, 60vh maximum height, a 36px by 4px handle. It opens in 200ms and closes in 180ms.
- **Modal:** centered, 480px maximum width, 32px padding (20px below 768px), 44px close button.
- **Side drawer:** a modal on the phone, and a docked panel from 768px.

### StatStrip and warning gate
- **StatStrip:** a row of figures. The value is `mono-stat`, the key is caption text in Ink Tertiary. A zero value is Ink Tertiary.
- **Warning gate:** a 3px Danger left rule, a caveat line, and a 56px acknowledgment row with a 22px check box. The disclaimer line is caption text.

## Do's and Don'ts

### Do:
- **Do** use the tokens in `src/app/tokens.css`. Add a token there before you use a new value.
- **Do** give each primary action in an operation a 56px target. The 52px Add Shore Point button is the one accepted exception (#517).
- **Do** show a status as a color and a text label together.
- **Do** put each value that a person acts on in the value font with `tabular-nums`.
- **Do** use the gold focus ring (2px solid) on each interactive element.
- **Do** check each new color pair for WCAG 2.1 AA, and for 7:1 in Sunlight, with `docs/v4-design/07-design-system/wcag-contrast.mjs`.
- **Do** set all durations through the motion tokens, so that reduced motion sets them to 0ms.

### Don't:
- **Don't** add a second accent color. Gold is the only accent.
- **Don't** add a drop shadow to a card in Light or Dark.
- **Don't** add a button beside a slide on touch (ADR-026).
- **Don't** use Tailwind spacing utilities. They are not generated.
- **Don't** use grey text in Sunlight. All Sunlight text is `#000000`.
- **Don't** animate the bottom navigation or the rail.
- **Don't** use exclamation marks, emoji, or celebration copy.
- **Don't** design for the Broadcast theme. Its tokens remain in the code, but v4.0 does not offer it.
