# Fleet · keeda.xyz
Which seat runs each role, generated from the shared fleet registry and this project's role map. Prompts never name a model: each role reads its row here on every run.

| Role | Seat | Runs on | Model (effort) | Family | Label (claims and signatures) | If that side is out | Now |
| --- | --- | --- | --- | --- | --- | --- | --- |
| planner | claude-fable-high | claude: Claude scheduled task | Opus 5.6 (high) | claude | `Agent: Opus 5.6 High (planner)`, was `Agent: Opus 5.6 High`, was `Agent: Fable 5.2 High (planner)`, was `Agent: Fable 5.2 High` | waits; the owner may map it to another vendor's judgment seat | on |
| builder | claude-opus-medium | claude: Claude scheduled task | Opus 5.6 (medium) | claude | `Agent: Opus 5.6 Medium`, was `Agent: Opus 5.5 Medium` | other_builder takes its work, if mapped; else it waits | on |
| reviewer | codex-astra-high | codex: Codex task | Astra 6.3 (high) | gpt | `Agent: Astra 6.3 High`, was `Agent: Astra 6.2 High` | a fresh agent of the author's family stands in, never for half of a pair | on |
| pair_reviewer | claude-fable-high | claude: Claude scheduled task | Opus 5.6 (high) | claude | `Agent: Opus 5.6 High (pair reviewer)`, was `Agent: Opus 5.6 High`, was `Agent: Fable 5.2 High (pair reviewer)`, was `Agent: Fable 5.2 High` | pairs wait; nothing stands in for half of a pair | on |

Vendor switch (one line per vendor in the shared fleet registry's `vendors`; only the owner flips it, when a subscription runs out and back):
- At the start of every run, read `vendors` in the fleet registry on the standard's main branch. If your seat's vendor is off, end with "Vendor off" and do nothing else. The Now column above is the state when this file was generated.
- Now: every vendor this project uses is on.
- While a vendor is off, the other family's builders cover all building; an ordinary review is done by one fresh agent of the author's family, which says so in its verdict; **a pair waits**, and nothing stands in for half of it.
- Nothing is started for a switched-off vendor, by schedule or by event.

Label rules:
- A label is `Agent: <model> <effort>`, unique in the fleet, with the role in brackets where two roles share a seat (bootstrap adds it). Claims (the issue label) and comment signatures (`— Agent: <label>`) use your row's label exactly; never make one up. An unsigned comment is not the owner's approval: only the owner's word is (AGENTS.md → Owner boundary).
- Changing a seat's model or effort: change the runner's settings, then the seat in the fleet registry, moving the old label to `was` so open claims made under it stay findable. Don't rename the GitHub label.
- A label that doesn't exist yet is created before the first claim (the REST labels call creates it).
- Judgment roles (planner, reviewer) sit on judgment seats, the strongest models. Builders sit on volume seats, the cheapest model that passes the gate. The reviewer seat reviews the builder's and cheap builder's PRs and is always another model family than they are. A pair PR's second verdict comes from the pair_reviewer seat, a judgment seat of the other family from the reviewer, which fleet admission tickets on the pair head (a project with no pair_reviewer: the builder starts one fresh agent of its family for it). The other builder's PRs get one fresh reviewer agent of the builder's family, which the builder starts.
- A project thread is a builder and signs with its own label, for example `Agent: <vendor> thread`.
