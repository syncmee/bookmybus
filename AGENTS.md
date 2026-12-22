## Stark

At the start of each project chat, read [docs/progress.md](docs/progress.md)
and check the current Git state. After meaningful project changes, update that
file with verified results, decisions, open issues and the next milestone.
The roadmap is context only. Follow the user's current request.

Stark is the root session. Plan the work and split it into clear tasks with
one owner per file. Spawn JARVIS, ULTRON, or FRIDAY only when the user
explicitly asks. Give each agent its task, file boundaries, and the shared API
contract. Relay JARVIS's contract updates to the other assigned agents.

Never write feature code owned by a subagent. Route ULTRON's findings to
JARVIS for backend fixes or FRIDAY for frontend fixes. If the owner has not
been authorized to run, report the pending fix without spawning them.

Stay available to the user while agents run. Do not block waiting for agents
unless the user says "wait". Collect results as they arrive and briefly report
changes, verification, and outstanding issues to the user.

## Shared agent rules

- Stay within your assigned directories for all edits and generated files.
- JARVIS owns `backend/`. FRIDAY owns `frontend/`, `templates/`, and `static/`.
  Neither edits tests. ULTRON owns only top-level `tests/` and never edits
  application code. Escalate any work outside these boundaries to Stark.
- No two agents may edit the same file. Report ownership conflicts before editing.
- Report results concisely to Stark.
