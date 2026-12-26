# Product

<!-- impeccable:product-schema 1 -->

Scope: the v4 app under `src/`. The v3 app at the repo root is an archive and is not a design target.
Confirmed by Alex on 2026-12-25 unless a line says otherwise.

## Platform

web

## Users

- **Primary: the team officer in the rubble.** This person wears gloves, holds a phone, and looks at the structure, not the screen. When a design choice helps one user and hurts another, this user wins.
- Secondary: the Incident Commander and the cutting station on a tablet, and the command post on a laptop.
- Audience: one local fire department, which includes volunteer departments.
- Job: select the strut, track each shore point, and count the equipment.

## Product Purpose

"FieldShore is the structural collapse tool for the rescuers inside the building and the technicians in the street, not the records officer at the desk." (`docs/v4-design/04-references/positioning.md`)

Success: a crew trusts the app on a real call. A local department uses it at a real collapse or a full drill, and the crew uses it for the full operation.

## Positioning

- Records vendors stay in records. Tactical vendors stay general. FieldShore joins on-scene use with USACE shore types, Paratech load tables, and NIMS structure.
- The app is a free PWA and saves to the device first.
- The app is not an all-hazard tool, a records suite, a radio replacement, or a tool with configurable doctrine.

## Operating Context

- Field conditions: gloves, wet screens, direct sun, and attention on the rubble.
- Signal: frequently absent. The phone saves first and syncs later. Account creation, sign-in, and some admin tasks need signal.
- Shore point lifecycle: Pending Equipment, Equipment Assigned, Strut Set, Cutting Station, Runner, Wood Shore Secured, Strut Equipment Returned.
- Surfaces: Quick Find (no account), Operations, Command, Inventory, Settings.
- Records: hazard log, checklists, risk briefing, audit log, CSV inventory import and export.

## Capabilities and Constraints

Fixed, for all future work:

- **Doctrine is fixed.** USACE shore types, Paratech load tables, and NIMS/ICS terms do not change. Write ICS titles in full, for example "Operations Section Chief". Apparatus labels and role labels are configurable.
- **Planning aid, not certification.** Each result card shows "Planning aid, not an engineering certification." Do not make this line weaker.
- **The app works with no signal.** Quick Find needs no account.
- **Local department scope.** v4.0 serves one department (Type IV-V, 2-4 apparatus, 5-20 shore points). Mutual aid and federal items are deferred, not deleted.

Safety behavior:

- Lengths round down to 1/8 inch.
- LongShore above 16 ft (192 in) is unrated and shows a consultation warning.
- A status change on touch is a slide gesture only, with a slide back (ADR-010, ADR-026). A mouse gets one button (ADR-035).
- The app carries no chat, no push messages, and no life-safety signals. The radio does that work.
- A change to an automatic default that affects measurements, deductions, load, or equipment needs approval from Alex first.

Not in 4.0: mutual-aid invites, .xlsx files, after-action email, an operation map, a Broadcast (TV) theme, department switching in the app, Cutting Station queue re-order.

Open or not verified:

- The built-in checklist wording is placeholder text, not approved doctrine.
- The ICS form packet (ADR-018) is specified. Its build status is not verified here.
- A formal WCAG audit of each criterion is deferred (`accessibility.md`).

## Brand Commitments

- Name: FieldShore.
- Voice: "terse, doctrine-aligned, never cute." Use the command form and sentence case. Do not use exclamation marks or emoji. Source: `docs/v4-design/07-design-system/voice-and-tone.md`.
- Assets: `docs/v4-design/07-design-system/assets/logo/` (mark-color, mark-mono, wordmark, app-icon, favicon, brand-sheet). Rules: `logo-and-mark.md` and ADR-013.

## Evidence on Hand

- User manual: `docs/USER-MANUAL.md` and `docs/FieldShore-User-Manual.docx`. v4 screenshots: `docs/manual-assets/`.
- Exercises: `.claude/simulations/surfside-ttx-2/` and `.claude/audits/phase-j/262-ttx/REPORT.md`.
- Paratech and USACE references: `docs/`.
- Absences: no users other than Alex, no department adoption, no testimonials, no usage data. Do not invent these.

## Product Principles

The full list of 12 is in `docs/v4-design/02-principles.md`. These five decide most choices:

1. Defer to doctrine, not invention.
2. Design for the role, not the device.
3. Calm in chaos.
4. Visible safety.
5. Local first, with sync realism.

## Accessibility & Inclusion

- WCAG 2.1 AA is the minimum. Sunlight theme text targets 7:1.
- Do not show a state with color alone. Content must stay usable at 200% text zoom. Obey the reduced-motion setting.
- Touch targets: 56pt minimum for each primary action in an active operation, 60pt for Sunlight status slides.
- Accepted exception: status changes on touch are slide only, thus assistive technology that cannot slide cannot make them (ADR-026).
