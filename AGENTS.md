<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Response Readability

- Keep responses concise and easy to scan.
- Use short paragraphs (2–4 lines maximum).
- Prefer bullet points over dense paragraphs.
- Use descriptive headings for long responses.
- Bold important findings, decisions, warnings, and outcomes.
- Separate completed work, remaining work, and blockers.
- Avoid dumping long logs unless explicitly requested.
- Summarize command outputs and include only relevant errors.
- When reporting implementation progress, use:
  1. What changed
  2. Important implementation decisions
  3. Tests executed and their actual results
  4. Remaining issues or blockers
- Never sacrifice technical accuracy for brevity.
- Do not repeat information already established in the conversation.
