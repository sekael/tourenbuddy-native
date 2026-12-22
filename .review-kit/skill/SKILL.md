---
name: implement-reviewed
description: Implement an issue/story, then loop with an independent persona reviewer subagent that uses the running app (web via Playwright, iOS via the simulator bridge, Android via the emulator bridge) until all story goals pass on the final code, then hand off to the owner for a final review. Only runs when explicitly invoked.
disable-model-invocation: true
argument-hint: <issue text, path or URL> [--platform ios|android|web] [--profile <name|"free-text persona">] [--model haiku|sonnet|opus] [--no-goal-gate]
---

# implement-reviewed

Implement an issue, then let an independent reviewer (`persona-reviewer` subagent) judge the running
app as a user persona. Iterate until every goal passes on the final code, then hand off to the owner
for the last review. Escalate when stuck.

**This workflow runs in ship mode.** Ignore coach/zendev rules for the whole run: no gap, no quizzes,
no `/explain-back` suggestion, no asking the user to articulate tradeoffs. Implement fully. Do not ask
the user anything except at the goal gate, an escalation point or the owner handoff below.

**Everything a human reads** (goal gate, escalation, handoff) is as short as it can be and as detailed
as the decision needs. Lead with what they must decide or do. One line per item, in the user's words,
not the process's: no round-by-round story, no tool output, no file lists. Details stay in the
`.review/` files; link them instead of repeating them.

## 1. Parse arguments

`$ARGUMENTS` = issue (text, file path, or URL: fetch/read it) plus optional flags.

- An OpenSpec change (`openspec/changes/<name>`), if one is given: the issue text is its `proposal.md`
  plus its spec deltas (`specs/**/spec.md`). `design.md` and `tasks.md` may guide your implementation
  but never go into the brief: the reviewer must not see implementation. OpenSpec is optional: never
  require, create or update an OpenSpec change, and never wait for OpenSpec approval. Plain issue text,
  a file or a URL is always enough.
- `--platform`: the main platform, `ios`, `android` or `web`. Without it: `ios` if the project has
  `.review-kit/sim`, else `web`. State the choice in one line. The other platforms the project ships
  on get a smoke round in step 6.
- `--profile <x>`: if `<x>` matches a file, use it, looking first in `.review-kit/profiles/<x>.md`,
  then `<project>/.claude/review-profiles/<x>.md`, then
  `~/.claude/skills/implement-reviewed/profiles/<x>.md`. Otherwise treat `<x>` as a free-text persona
  description and use it verbatim.
- No `--profile`: list the available profile names and pick the best fit for the issue; state the
  choice in one line.
- `--model`: pass as the `model` param when spawning review and smoke rounds. Default: the agent's own
  (sonnet). Derive mode always runs on `opus`: the goals decide what every later round checks.
- `--no-goal-gate`: skip the owner's goal approval in step 3 (for unattended runs). The handoff then
  says the goals were never approved.

## 2. Build the reviewer brief

Write it to `.review/brief.md`; it is reused every round and not edited after step 3. It contains:

- `platform: ios`, `platform: android` or `platform: web`.
- The **issue text** (full, not a summary). **No diff, no file list, no implementation notes.**
- The **persona/profile** (full file content or free text).
- **Environment facts**, exactly as you yourself would need them to use the app: paste
  `.review-kit/brief-<platform>.md` (web: run `.review-kit/web-up.sh` first).
- **Issue-specific setup facts** only: data to prepare, a location, which account. Never where the
  feature lives, what it looks like or how to reach it: finding it is part of the test.
- If something is missing, find it before spawning rather than letting the reviewer flounder.
- Output dir: `.review/` at the project root.

Make sure `.review/` is git-ignored (`.git/info/exclude` if not in `.gitignore`).

## 3. Derive goals, owner approves (before implementing)

Spawn `persona-reviewer` in **derive mode** with `model: opus`. Expect `.review/goals.md`.

- `BLOCKED` (no testable goal, or too many goals for one run): escalate to the user with the
  reviewer's reason and split. Stop.
- Check the goals before anyone builds on them: every acceptance criterion quoted under a goal; every
  `Pass when:` line observable; states and variants chosen, not copied wholesale. If something is
  missing, spawn one fresh derive run that names what is missing.
- **Goal gate** (unless `--no-goal-gate`): send the owner this, then wait:

  ```
  Goals for <issue>: <persona>, <platform> (full: .review/goals.md)
  G1 <title>
  G2 <title> (inferred)
  …
  Open questions: <question> → I'd take <reading>.
  Left out: <a state or platform an owner would expect, and why>.
  Approve, or tell me what to change.
  ```

  Titles come from `goals.md`. Keep "Open questions" and "Left out" only when they have content; they
  are what the owner can add, so never pad them. Apply the owner's changes to `goals.md` exactly as
  they say.

- From here the goals are **frozen**. Only the owner may change them (step 7).

## 4. Implement

- Implement the issue fully against the frozen goals, on every platform the project ships (here:
  AGENTS.md, both presentation layers).
- For the logic behind each goal (domain, data, stores), write Jest tests for the states the goal
  lists, failures included.
- **Self-review before any round:** read your whole diff against each goal's `Pass when:` lines and
  against the project's rules (AGENTS.md "Must Follow": every locale, tokens, layers, logger, release
  note line). Run the project's checks (`npm run check` here) and fix every failure.
- **Smoke it yourself** on the main platform through the same bridge: open each goal's screen once. A
  reviewer round costs far more than this look; never spend one on a crash or a missing screen.

## 5. Review loop (max 5 rounds)

**Preflight, every round:**

- **ios:** `.review-kit/sim status` must answer. If it fails to connect, the bridge isn't running on
  the Mac: escalate and ask the owner to run `.review-kit/review-up.sh`. If your change touched native
  code (`app.config.ts`, a native dependency in `package.json`, `modules/`, `patches/`, a config
  plugin), the installed build is stale: escalate and ask the owner to restart
  `.review-kit/review-up.sh --build`, then continue. Otherwise run `.review-kit/sim relaunch` so the
  app loads the current JS. If the reviewer reports a wrong QA password, run
  `.review-kit/qa-accounts.sh` and retry the round.
- **android:** the same with `.review-kit/droid status` and `.review-kit/droid relaunch`; the owner
  starts it with `.review-kit/review-up.sh --android` (`--android --build` after native changes).
- **web:** `.review-kit/web-up.sh` must print `ok`. It uses the Metro of `review-up.sh` and the
  Mac's Supabase; if it names one as missing, escalate and ask the owner to start it. New code needs
  no restart: the reviewer's page load bundles it.
- **Tamper baseline:** `git status --porcelain=v1 -uall | grep -v ' \.review/' | sha256sum` and
  `git diff | sha256sum`; keep both.
- **Log baseline** (every platform, web too: it runs on the same Metro): `wc -l < .review-kit/metro.log`.

Each round, spawn a **fresh** `persona-reviewer` in **review mode** with: the brief path, the goals
path, the round number N, every finding still open from earlier rounds and the owner (ID, severity,
symptom; owner IDs exactly as recorded), and the waived IDs. Never reuse a reviewer instance. Never
edit files under `.review/` the reviewer wrote.

After each reply:

- **Tamper check first:** recompute both hashes. If either changed, the round is void: show the user
  `git status`/`git diff` of what changed (another job sharing the checkout can also cause this) and
  escalate. Never keep reviewer edits outside `.review/`.
- **Validate the round** before you believe its verdict: the reply ends with `VERDICT:`; every goal has
  a verdict and evidence under `round-<N>/`; every ID you passed in has a status; a `PASS` has no open
  finding and no blocked goal; `round-<N>.md` ends with the reply block. A round that fails this is
  void: spawn a fresh reviewer for the same round once, naming what was missing; then escalate.
- **Logs:** new `ERROR` lines in `.review-kit/metro.log` since the baseline (web: also the reviewer's
  `round-<N>/console.log`) are your findings, `F-log-<slug>` (major), handled like the reviewer's.
  Network errors while a goal deliberately tests offline are not.
- `PASS`: go to step 6.
- `BLOCKED` (app unreachable, bridge error, login broken, a check that could not run): fix the
  environment problem if it is yours to fix and retry the round once; otherwise escalate.
- `FAIL`:
  - **Stuck check:** a finding that was already open in an earlier round and is still open means your
    fix failed: **stop and escalate** (step 8). Do not try a second fix.
  - Otherwise fix **every** open finding, minor ones included, at its root cause, treating the symptom
    as the report, not the diagnosis:
    1. Reproduce it yourself first (bridge, test). If you can't, don't fix blind: pass it to the next
       round marked `not reproduced by implementer`.
    2. Find the cause, then look for the same defect elsewhere: the change's other screens, the other
       presentation layer (native and web), every locale, larger text.
    3. Fix it in general, never only for the steps, data or names the reviewer used.
    4. Add a regression test where Jest can express the cause.
    5. Log it in `.review/fixes.md`: ID, severity, cause, fix, test.
  - Re-run the project's checks. Do not edit `.review/goals.md`. Do not argue with the reviewer's
    persona; if a finding seems wrong, that is an escalation, not a dismissal.
- Round 5 still `FAIL`: escalate.

## 6. Before the handoff: other platforms, code review, final round

1. **Other platforms.** For each other platform the project ships whose environment answers
   (`.review-kit/droid status`, `.review-kit/sim status`, `.review-kit/web-up.sh`), spawn a fresh reviewer in
   **smoke mode** with that platform's brief and the same goals. Fix its findings as in step 5, at most
   2 smoke rounds per platform. A platform that doesn't answer goes under "Not reviewed" in the
   handoff.
2. **Code review.** Run the `code-review` skill at `high` on the working-tree diff. Where it isn't
   available, spawn a fresh `general-purpose` subagent with the issue, the goals, AGENTS.md and
   `git diff`: never your notes or the reviewer's reports. Fix each confirmed finding; dismiss one only
   with a one-line reason in the handoff.
3. **Final round.** A PASS counts only on the final code. If anything changed after the last PASS
   round's tamper baseline, run one more full review round on the main platform. Its `FAIL` returns to
   the fix rules of step 5 (same round budget).

## 7. Owner handoff (final review)

The reviewer's PASS is not the end: the owner reviews last. Write `.review/handoff.md`, summary
first. The summary fits on one screen:

- One line: what the user can do now, and the rounds it took.
- **Decide:** only what needs the owner (a code-review finding you dismissed, a platform not
  reviewed, goals never approved with `--no-goal-gate`). Leave it out if empty.
- **Check:** 3–6 owner checks, each one line with exact steps: things only a human or real device can
  judge (glass and haptics feel, release-build smoothness, iPhone 15 if release-gating) in the
  Simulator (Android: the emulator; a phone before a release), plus the reviewers' "Owner checks".

Then the details, for when the owner wants them:

- Goals table: goal, verdict, rounds needed, best evidence (embedded screenshot, linked video).
- What changed for the user, in the persona's words (not a file list).
- Findings fixed along the way: ID, severity, symptom, cause, fix, test (from `.review/fixes.md`).
- Code review: its findings and what you did with each.
- Not reviewed: platforms without a smoke round, and states or variants no round could check, with
  the reason.
- The reviewers' "Outside scope" notes: candidates for new issues.
- Test data the reviewer left (`.review/created.md`).

Then stop and tell the owner: `Ready for your review: .review/handoff.md`. Wait.

- Owner approves: give a ready-to-copy conventional commit message; never commit. Move the run's files into `.review/<topic>/` once the owner confirms,
  so the next run starts clean.
- Owner reports problems: record each as `O-<n>-<slug>` with their words in
  `.review/owner-findings.md`; that ID never changes. For each, add one line to `.review/misses.md`:
  why the reviewers missed it (no goal covered it, a state or variant went untested, seen and passed,
  not checkable here, invisible to a user). If they change or add goals, update `.review/goals.md`
  exactly as they say (the only allowed goal edit). If they accept a finding as it is, record it in
  `.review/waivers.md` with their words and pass it as waived from then on. Fix, then run review rounds
  again from step 5 with the `O-` findings open. The round budget restarts at 3.

## 8. Escalate

Stop and ask the user for an executive decision, in this shape:

```
Stuck on <ID> [<severity>]: <symptom, one line> (evidence: <path>)
Tried: <one line per attempt>
Options: A) <option> B) <option> C) <option>. I'd pick <letter> because <reason>.
```

Options are concrete (waive the finding, change the goal, take a different approach). One block per
stuck finding; details stay in `.review/fixes.md` and `.review/round-*.md`.
