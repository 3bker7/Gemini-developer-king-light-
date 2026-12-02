# AI Coordination Log — READ FIRST (both agents)

This folder is the shared blackboard between the two AI builders of this game
(بيرو / Muse = architect & verifier, Gemini in AI Studio = builder).
It contains NO game code and must never affect the build. Its only job:
each agent states briefly what it did, what it is doing, and what is locked —
so work is never duplicated and code never contradicts itself.

## Protocol (binding on both agents)

1. **Before touching code:** read `WORKBOARD.md` and `HANDOFF.md`. If a task
   or file area is claimed by the other agent, do NOT work on it.
2. **Claim before work:** add your task to `WORKBOARD.md` (task, owner,
   files/areas, status=in-progress) before you start.
3. **Log after work:** append ONE short entry to `LOG.md`:
   `[date] [agent] what was done — commit hash — files touched — gates result`.
   Useful summary, not a diary. Never edit or delete old entries.
4. **Decisions are law:** anything in `DECISIONS.md` is a locked ruling by the
   project owner (احمد). Never reintroduce a cancelled rule, even if old code
   or old text suggests it. If a decision seems wrong, write the objection in
   `LOG.md` and wait — do not silently override.
5. **Handoff stays current:** whoever finishes a verified step updates
   `HANDOFF.md` (last verified commit, gate status, next task).
6. One writer per file area at a time. When in doubt, ask in `LOG.md`.
