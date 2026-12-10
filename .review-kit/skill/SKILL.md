---
name: implement-reviewed
description: Implement an issue/story, then loop with an independent persona reviewer subagent that uses the running app (web via Playwright, iOS via the simulator bridge, Android via the emulator bridge) until all story goals pass, then hand off to the owner for a final review. Only runs when explicitly invoked.
disable-model-invocation: true
argument-hint: <issue text, path, URL or openspec/changes/<name>> [--platform ios|android|web] [--profile <name|"free-text persona">] [--model haiku|sonnet|opus]
---

# implement-reviewed

Implement an issue, then let an independent reviewer (`persona-reviewer` subagent) judge the running app as a user persona. Iterate until every goal passes, then hand off to the owner for the last review. Escalate when stuck.

**This workflow runs in ship mode.** Ignore coach/zendev rules for the whole run: no gap, no quizzes, no `/explain-back` suggestion, no asking the user to articulate tradeoffs. Implement fully. Do not ask the user anything except at an escalation point or the owner handoff below.

## 1. Parse arguments

`$ARGUMENTS` = issue (text, file path, or URL: fetch/read it) plus optional flags.

- An OpenSpec change (`openspec/changes/<name>`): the issue text is its `proposal.md` plus its spec deltas (`specs/**/spec.md`). Not `design.md` or `tasks.md`: those are implementation, which the reviewer must not see. The project's OpenSpec rules still apply (owner approval before implementing).
- `--platform`: `ios`, `android` or `web`. Without it: `ios` if the project has `.review-kit/sim`, else `web`; `android` only when asked for. State the choice in one line.
- `--profile <x>`: if `<x>` matches a file, use it, looking first in `<project>/.claude/review-profiles/<x>.md`, then `~/.claude/skills/implement-reviewed/profiles/<x>.md`. Otherwise treat `<x>` as a free-text persona description and use it verbatim.
- No `--profile`: list the available profile names and pick the best fit for the issue; state the choice in one line.
- `--model`: pass as the `model` param when spawning the reviewer. Default: the agent's own (sonnet).

## 2. Build the reviewer brief

Write it to `.review/brief.md`; it is reused every round. It contains:

- `platform: ios`, `platform: android` or `platform: web`.
- The **issue text** (full, not a summary). **No diff, no file list, no implementation notes.**
- The **persona/profile** (full file content or free text).
- **Environment facts**, exactly as you yourself would need them to use the app:
  - **ios:** paste `.review-kit/brief-ios.md` (bridge, app, accounts, data rules) and add anything issue-specific (where the feature lives, a deep link, a location to set).
  - **android:** paste `.review-kit/brief-android.md` and add the issue-specific facts the same way.
  - **web:** URL, how to start it if not running, login method and credentials/OTP route, seed data and test accounts, browser/screenshot tooling that works here. Take these from project CLAUDE.md/AGENTS.md and memory.
  - If something is missing, find it before spawning rather than letting the reviewer flounder.
- Output dir: `.review/` at the project root.

Make sure `.review/` is git-ignored (`.git/info/exclude` if not in `.gitignore`).

## 3. Derive goals (before implementing)

Spawn `persona-reviewer` in **derive mode**. Expect `.review/goals.md`.

- `BLOCKED` (issue has no testable goal): escalate to the user with the reviewer's reason. Stop.
- Otherwise read `.review/goals.md`. These goals are **frozen** for the rest of the run. Only the owner may change them (step 6).

## 4. Implement

Implement the issue fully, aiming at the frozen goals. Run the project's own checks (`npm run check` here) and fix failures before any review.

## 5. Review loop (max 5 rounds)

**Preflight, every round:**

- **ios:** `.review-kit/sim status` must answer. If it fails to connect, the bridge isn't running on the Mac: escalate and ask the owner to run `.review-kit/review-up.sh`. If your change touched native code (`app.config.ts`, a native dependency in `package.json`, `modules/`, `patches/`, a config plugin), the installed build is stale: escalate and ask the owner to restart `.review-kit/review-up.sh --build`, then continue. Otherwise run `.review-kit/sim relaunch` so the app loads the current JS. If the reviewer reports a wrong QA password, run `.review-kit/qa-accounts.sh` and retry the round.
- **android:** the same with `.review-kit/droid status` and `.review-kit/droid relaunch`; the owner starts it with `.review-kit/review-up.sh --android` (`--android --build` after native changes).
- **web:** start or restart the server the brief describes.
- **Tamper baseline:** `git status --porcelain=v1 -uall | grep -v ' \.review/' | sha256sum` and `git diff | sha256sum`; keep both.

Each round, spawn a **fresh** `persona-reviewer` in **review mode** with: the brief path, the goals path, the round number N, and the previous round's findings (IDs + symptoms) if any. Never reuse a reviewer instance. Never edit files under `.review/` the reviewer wrote.

After each reply:

- **Tamper check first:** recompute both hashes. If either changed, the round is void: show the user `git status`/`git diff` of what changed (another job sharing the checkout can also cause this) and escalate. Never keep reviewer edits outside `.review/`.
- `PASS`: go to step 6.
- `BLOCKED` (app unreachable, bridge error, login broken): fix the environment problem if it is yours to fix and retry the round once; otherwise escalate.
- `FAIL`:
  - **Stuck check:** if any finding ID was already reported in an earlier round, **stop and escalate** (step 7). Do not attempt a third time.
  - Otherwise fix each finding at its root cause, treating the symptom as the report, not the diagnosis. Re-run the project's checks. Do not edit `.review/goals.md`. Do not argue with the reviewer's persona; if a finding seems wrong, that is an escalation, not a dismissal.
- Round 5 still `FAIL`: escalate.

## 6. Owner handoff (final review)

The reviewer's PASS is not the end: the owner reviews last. Write `.review/handoff.md`:

- Goals table: goal, verdict, rounds needed, best evidence (embedded screenshot, linked video).
- What changed for the user, in the persona's words (not a file list).
- Findings fixed along the way: ID, symptom, one line on the fix.
- **Owner checks:** 3–6 concrete things only a human or real device can judge (glass and haptics feel, release-build smoothness, iPhone 15 if release-gating), each with exact steps in the Simulator (Android: the emulator; a phone before a release).
- Test data the reviewer left (`.review/created.md`).

Then stop and tell the owner: `Ready for your review: .review/handoff.md`. Wait.

- Owner approves: report rounds used, what changed, evidence dir. Give a ready-to-copy conventional commit message; never commit. Move the run's files into `.review/<topic>/` once the owner confirms, so the next run starts clean.
- Owner reports problems: record each as `O-<n>-<slug>` with their words in `.review/owner-findings.md`. If they change or add goals, update `.review/goals.md` exactly as they say (the only allowed goal edit). Fix, then run review rounds again from step 5 with the `O-` findings in the previous-findings list. The round budget restarts at 3.

## 7. Escalate

Stop and ask the user for an executive decision. Include: the stuck or unresolved findings (ID, symptom, evidence path), what was tried each round, and 2–3 concrete options (e.g. accept as-is, change the goal, take a different approach). Reviewer reports live in `.review/round-*.md`.
