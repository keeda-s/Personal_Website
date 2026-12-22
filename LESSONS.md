# Lessons · keeda.xyz

Footguns only. **Rule + Tell**, one line each. Prune when you add; cap about 20. These starters each cost a running factory real usage or money (the kit's docs/sources/v2-reusable-vs-looksy-only/4-lessons.md and Looksy's LESSONS.md); delete any that stop applying.

Format: `### title (YYYY-MM-DD)`, then `- **Rule:** …` and `- **Tell:** …`.

## Factory

### One review, one verify pass, then back to the planner (2026-12-12)
- **Rule:** No PR gets a third review, from any author, threads included. Still blocked after the verify pass: close it and send it back to the planner.
- **Tell:** One PR collected 217 verdicts, 160 of them BLOCK.

### The planner runs daily, plus a cheap top-up (2026-11-27)
- **Rule:** Never start the planner on "PR merged". A top-up's quick check ends "No change" when the queue is full.
- **Tell:** About 70 top-model planner runs in one day, each reading about 75k tokens.

### Nits wait for the daily run (2026-11-30)
- **Rule:** At most 3 nits per review, onto one "Nits backlog" issue, cleared on the daily planner run only.
- **Tell:** Every 2-hourly top-up cleared 15 to 24 nits.

### The PR body is the record (2026-11-29)
- **Rule:** No per-PR lines in a shared status file. A status file holds only "Now".
- **Tell:** Every open PR conflicted with every merge, so each one re-ran CI and review.

### Read only what the issue touches (2026-11-30)
- **Rule:** Start from the index and read only the doc sections the issue needs.
- **Tell:** About 318 KB read at the start of each builder run.

### Point, don't paste (2026-11-28)
- **Rule:** Every task's prompt is a pointer to a role file on main. A setup check lists each task's model and prompt.
- **Tell:** Pasted prompts went stale; a filename typo in a pointer; a task with no model set.

### Labels come from one table (2026-11-30)
- **Rule:** Claims and signatures use your row's label in docs/factory/FLEET.md, never one you make up.
- **Tell:** The same model signed two ways and its claims got lost.

### Re-read verdicts for the exact head before merging (2026-12-09)
- **Rule:** Immediately before a merge, re-fetch the head SHA and every verdict for it. A pair needs both halves on that head.
- **Tell:** A PR merged before the outside verdict arrived, and that verdict was BLOCK.

### Automation trusts accounts, signatures and SHAs, not text (2026-12-09)
- **Rule:** An automated start checks the posting account, the reviewer's signature and the full head SHA. Set Actions cache write mode explicitly.
- **Tell:** Dispatch first trusted any author and any head.

### Verify, don't trust prose (2026-11-29)
- **Rule:** PR, merge and deploy claims come from the API or a live re-fetch. "Done" counts only with repo changes and green gates.
- **Tell:** "Verified live" on a setting that was never set; runs ended "completed" with no files.

### Subscriptions first, a manual switch before clever failover (2026-12-09)
- **Rule:** Reviewers and builders run on subscriptions; paid API only with the owner's yes. When one runs out, the owner flips one vendor line.
- **Tell:** An outside review over a paid API cost about US$0.85; heartbeat failover was blocked as scope creep and never shipped.

### Actions minutes go fast (2026-11-30)
- **Rule:** No workflow per label or comment event when a periodic check will do; skipped jobs bill nothing.
- **Tell:** A board sync on every label event used about 59% of billed minutes.

## Product

### Snapshot before you change live (2026-11-29)
- **Rule:** Snapshot the live state before changing it; check the deployed version and settings, not only the code.
- **Tell:** A redeploy pulled a newer platform version and ran its migrations; there was no rollback point.

### Real runtime and real types in tests (2026-11-29)
- **Rule:** Test through the real runtime and entry point; fixtures mirror live column types and HTTP behaviour.
- **Tell:** Green fixtures missed a SQL recursion and a CDN refusing a redirect mode.

### Limits across sessions need a locked row (2026-11-29)
- **Rule:** Count a shared limit on one locked row, never from a snapshot taken before the lock.
- **Tell:** Twelve concurrent sessions passed a limit of three.

### Model routing can drop an input (2026-11-29)
- **Rule:** If the product calls an LLM through a router, pin the provider for image or audio calls and log which provider answered.
- **Tell:** "I don't have an image": a fallback provider silently dropped the picture.
