# Plan: close the 75 smaller critique findings

Date: 2026-12-27. Board: [Vergo402/paratech-struts#576](https://github.com/Vergo402/paratech-struts/issues/576) (parent) with 11 session issues, #577 to #587. Source: `.impeccable/critique/2026-12-27T02-48-32Z__src-app.md`.

The issues hold the findings, the fixes, the file lists and the rules. This file holds the order and the routing only.

## The picture

- 87 findings: 11 major (built), 1 smaller closed (A1-24), 75 open.
- 11 sessions in 4 waves. Up to 3 sessions run at the same time.
- Per wave, Alex does two things: accept the mockups, then check the iPad.

## Waves

| Wave | Session | Issue | Findings | Alex rules on |
|---|---|---|---|---|
| 1, on scene | 1. Quick Find and Add Shore Point entry | #577 | 7 | A1-10: Quick Find result into a new shore point (ADR-031) |
| 1 | 2. Operations dialogs and closed operations | #578 | 5 | A1-12: same strut for the other two posts |
| 1 | 3. Hazard log and the IC checklist | #579 | 6 | A2-16: larger option only (ADR-019) |
| 2 | 4. Operations board: header, filters, floating controls | #580 | 6 | none |
| 2 | 6. Command tab and command transfer | #582 | 9 | none |
| 2 | 8. Sign in, departments and first run | #584 | 7 | A3-13: start the intro, or correct the manual |
| 3 | 5. Operations board: cards and lanes | #581 | 8 | A1-14: quieter hazard badge (safety cue) |
| 3 | 7. Org chart and My role | #583 | 6 | none |
| 3 | 9. Inventory, users and audit log | #585 | 8 | none |
| 4 | 10. Settings and Help | #586 | 7 | none |
| 4, last | 11. Contrast, sizes and app frame | #587 | 6 | none |

Wave 1 holds the five findings that can mislead a crew on scene: A1-5, A1-6, A1-9, A1-22 with C-2, and A2-9.

Session 5 follows session 4 because both change `OperationsBoard.tsx`. Session 7 follows session 6 because both change `command.css`. Session 11 runs alone because it touches every style file.

## Steps in each wave

1. The sessions reproduce their findings and draw one mockup sheet each.
2. **[Alex]** Accept or change each sheet, and give the rulings on it.
3. The sessions build, test and open one PR each into `v4-redesign`.
4. The lead session reviews each diff, merges the branches in a local test copy, and runs all gates on the result.
5. **[Alex]** Say yes to each merge, in the lead session only. The PRs merge one at a time, and the lead reviews each one on top of the current branch.
6. **[Alex]** Check the iPad.
7. The lead session ticks the findings and closes the issues. Then the next wave starts.

## Delegation

| Piece | Agent | Model | Effort | Why |
|---|---|---|---|---|
| Sessions 1 and 2, build | fullstack-engineer | opus | high | Load entry, strut length text and equipment deploy are safety-adjacent |
| Session 3, build | fullstack-engineer | opus | high | A new logged event reaches sync, rules and older builds |
| Sessions 4, 5, 7, build | fullstack-engineer | sonnet | medium | Layout and wiring with clear targets |
| Session 6, build | fullstack-engineer | opus | high | Command transfer is a two-device flow |
| Session 8, build | fullstack-engineer | sonnet | medium | Forms and wording. The join timeout in #521 goes to opus, high |
| Session 9, build | fullstack-engineer | sonnet | medium | Inventory guard and log text |
| Session 10, build | fullstack-engineer | sonnet | medium | Routes and list styles |
| Session 11, build | fullstack-engineer | haiku | low | Token and size sweep |
| Screen driving and pictures | qa-driver | sonnet | medium | Proof on phone, tablet, laptop, Dark and Sunlight |
| Mockups, rulings, diff review, gates, merge | not delegated | main loop | | Architecture, fidelity and acceptance stay with the lead |

## Shared test servers

- One set of database and sign-in emulators (`npm run emulators`) serves all sessions.
- Each session starts its own app copy: `npx vite --mode emulators --port 5201`, `5202` or `5203`.
- Checked 2026-12-28: wave 1 ran three full sessions at once on 5201, 5202 and 5203.
- A new worktree needs `npm ci`. Address suggestions also need `.env.local`, which git does not copy.

## After the last wave

- Update both manuals at the next MINOR release for every change that a user can see.
- Run the critique again on the changed screens, and compare it with 21/40.
