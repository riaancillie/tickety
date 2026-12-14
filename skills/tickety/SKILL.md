---
name: Tickety
description: Track project tasks in .config/tickety/tickets.json. Use when the user asks for a task, a change spans more than one step, or you need durable state across sessions.
---

# Tickety

Tickety is a project-local task list: one JSON file holds every ticket, and a read-only viewer renders it. **You own the file. The viewer never writes to it.**

## File location

`<project>/.config/tickety/tickets.json`

- The project root is the nearest ancestor containing `.git`, otherwise the nearest containing `package.json`.
- Create the directory and file when you open the first ticket.
- Add `.config/tickety/` to the project's `.gitignore` (create the file if needed). Never commit tickets.
- One ticket file per project. Do not move or rename it.

## When to use a ticket

Open or update one when:

- the user asks for a task or a fix;
- the work spans more than one step or more than one session;
- a decision needs to be remembered later.

Do not ticket trivial one-line answers or pure conversation.

## File format

```json
{
  "version": 1,
  "updatedAt": "2026-12-10T09:12:44.000Z",
  "tickets": [
    {
      "id": "T-14",
      "title": "Ship the billing webhook retry queue",
      "status": "doing",
      "priority": "high",
      "details": "Retries use per-event backoff and a dead-letter queue after 8 attempts.\n\n2026-12-10 — Chose a 30s base delay after checking provider limits.",
      "tags": ["billing", "api"],
      "files": ["src/billing/queue.ts"],
      "createdAt": "2026-12-08T09:00:00.000Z",
      "updatedAt": "2026-12-10T09:10:00.000Z"
    }
  ]
}
```

Required per ticket: `id`, `title`, `status`, `createdAt`, `updatedAt`.
Optional: `priority` (default `normal`), `details`, `tags`, `files`.

- `status`: `todo` · `doing` · `blocked` · `done` · `dropped`
- `priority`: `low` · `normal` · `high` · `urgent`
- `title`: one line, outcome-shaped ("Ship the retry queue", not "billing stuff").
- `details`: plain text. Append decisions as dated lines: `2026-12-10 — Chose X because Y.`
- `tags`: lowercase, short.
- `files`: repo-relative paths, for orientation only.
- Extra fields are allowed and preserved; the viewer ignores them.

### Status meanings

| Status | Means |
| --- | --- |
| `todo` | Agreed, not started. |
| `doing` | Actively being worked. Keep this current — the viewer leads with it. |
| `blocked` | Cannot proceed. Put the reason and what unblocks it in `details`. |
| `done` | Finished **and verified**. Add what was verified to `details`. |
| `dropped` | Deliberately abandoned. Say why in `details`. |

## Rules

1. **IDs** are `T-<n>`. Allocate `n = highest existing n + 1`. Never reuse or renumber. Gaps are fine.
2. **Timestamps** are ISO 8601 UTC. On every write, bump the ticket's `updatedAt` and the top-level `updatedAt`.
3. **Never delete** a ticket. Use `status: "dropped"`.
4. Change only the tickets you mean to change. Preserve everything else byte-for-byte where practical.
5. One ticket is one outcome. Split work that has two independently finishable halves.
6. Do not invent extra statuses or priorities; the viewer treats unknown values as needing attention.

## How to write

1. Read the whole file.
2. Apply one change.
3. Write to a temp file in the same directory, then rename it over `tickets.json`:
   - same volume → atomic replace;
   - avoids a half-written file being picked up by the viewer.
4. Validate before you finish:

   ```bash
   node -e "JSON.parse(require('fs').readFileSync('.config/tickety/tickets.json','utf8'))"
   ```

5. If another agent may be writing at the same time, re-read immediately before writing. Keep writes small.

Never leave the file as invalid JSON. The viewer tolerates a lot, but a parse error hides the board until it is fixed.

## Workflow

1. **Open**: status `todo`, details with the expected outcome.
2. **Start**: set `doing` before the first edit.
3. **Block**: set `blocked`, write the reason and the unblock condition in `details`.
4. **Finish**: only after the verification you would have done anyway. Set `done` and note what was checked.
5. **Abandon**: set `dropped` with a one-line reason.

Status changes are part of the work, not paperwork. Update the file when the state changes, not only at the end.

## Viewer

The human runs `/tickety` to open the read-only viewer. It starts detached, one instance per project, at a deterministic port. Do not start a second one.

- Missing file → the viewer waits and shows the path.
- Malformed JSON → the viewer shows the parse error and keeps the last readable board.
- Not git-ignored → the viewer warns; fix `.gitignore`.
- Edits show up automatically over a live connection.

## Example: opening a ticket

Add this to `tickets` (replacing `T-14` with the next id) and bump both `updatedAt` fields:

```json
{
  "id": "T-15",
  "title": "Add an empty state to the deployments table",
  "status": "todo",
  "priority": "normal",
  "details": "Show a call to action when the project has no deployments yet.",
  "tags": ["ui"],
  "files": ["src/web/DeploymentsTable.tsx"],
  "createdAt": "2026-12-10T10:00:00.000Z",
  "updatedAt": "2026-12-10T10:00:00.000Z"
}
```
