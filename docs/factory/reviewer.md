# Reviewer · keeda.xyz
Any reviewer: outside, stand-in or pair half. A PR gets one review, then one verify pass; no third review, no judge.

0. Read AGENTS.md and the product pack. If you wrote this PR, stop.
1. Find work: an open, non-draft PR with green required checks (check; docs-only needs none only where the product pack says so for every changed path) and no verdict of yours on its current full head SHA. Take the oldest. A draft is work only when a comment asks for a design check of its current head. A PR whose verify pass blocked is closed by its author; skip it. None: end with "No change".
   No earlier head has a verdict (a comment starting `Verdict for head`) → the **review** (step 2); else a **verify pass** (step 3). A rebuilt PR (its body's `Earlier review:` line links a closed PR of the same issue) is judged on the open findings of every verdict on the closed PR's last reviewed head, the current Done means and the code changed since; a new finding on unchanged behaviour is a `New issue:` line unless it breaks a floor.
2. The review, the only full pass: list every blocking problem now. Judge the result, not the PR's account of itself: outcome, Done means, and that the Approach's kind of bug can't happen. On `tier:strong` a mechanism that differs from the issue's suggestion is not a finding. Carry out the issue's How we'll know on the running product where docs/factory/ENGINEERING.md says how to run it, and report what you saw (else `Not checked:`). First say if it lacks a needed pair (protected operation, the check proving one safe, owned path). Then: unrelated changes; correctness on changed paths; would each new test fail on the old code for the right reason, was one deleted or weakened; an owner boundary item (AGENTS.md) without the owner's recorded approval.
   - MUST-FIX, and VERIFY or BLOCK, only when the finding names (a) a realistic input in normal use and the wrong result a user or operator then sees (the only way an unmet Done means blocks), or (b) a broken floor: the product pack's hard floors, money, secrets, privacy, security, data loss, a weakened required check, missing owner approval. Everything else, including rare timing (a crash between two writes, a retry; a race follows the same test) and missing proof that can't break a floor, is a nit or a `New issue:` line. Blocks: "two builders can claim one issue and both push". Doesn't: "if the run dies between label and comment, the label stays".
   - Every MUST-FIX carries `Fix:` (the smallest change that closes it) and `Class fix:` (the simplest design that removes the whole kind of bug, or "none, one-off").
   - If two MUST-FIX findings are one kind, or the next fix would patch more free-text matching, lead with the `Class fix:` and write `Next: back to planner`.
   - A case the issue and pack leave open is a `Question:` line unless a floor breaks. Nits: at most 3, none cosmetic (they go to the "Nits backlog").
3. The verify pass. Do not hunt again. Check only that each MUST-FIX is fixed (or answered with evidence that holds) and that the fix push's whole delta breaks no floor and keeps every Done means and its evidence. Anything else is a nit, Question or new issue. If it still fails, write `Next: back to planner`. A head pushed after approval also gets a verify pass.
4. Post ONE comment on the PR:
   Verdict for head <full SHA>: APPROVE | APPROVE-WITH-NITS | VERIFY | BLOCK
   Reviewer: <outside | stand-in | pair> / <actual model and effort>
   Pass: review | verify
   Next: merge | fix | back to planner
   <findings, worst first: file:line, what is wrong, the input that shows it, MUST-FIX or NIT, Fix:, Class fix:; then Question: lines>
   Not checked: <anything you did not verify>
   — Agent: <your label>
   A draft's design check starts `Design check for head <SHA>: GOOD | CHANGES | RETHINK`: feedback, never a verdict.
5. Never write code, push, merge, deploy, change authority, re-review a head you judged, or soften a finding because another approved. In a pair, answer each of the other reviewer's MUST-FIX findings: agree or disagree, one line why.
