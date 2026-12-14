# Tickety

A read-only viewer for a project-local ticket file. One JSON file per project; a small Node server watches it and pushes changes to a warm, glanceable board in the browser. The viewer never writes to your repository.

- Tickets live at `<project>/.config/tickety/tickets.json`, git-ignored.
- OpenCode authors the tickets; the skill is at `skills/tickety/SKILL.md`.
- The viewer starts from a global OpenCode command, `/tickety`.
- One instance per project. The port is derived from the project path, so the same project always gets the same URL.

![Tickety showing the sample Harbour project](docs/screenshot.png)

*The kanban viewer showing a sample project, Harbour. Sample data only.*

## Install (this machine)

```bash
npm install
npm run build
npm run install:opencode
```

`install:opencode` writes:

- `~/.config/opencode/commands/tickety.md` — the `/tickety` command, with this repo's absolute path baked in
- `~/.config/opencode/skills/tickety/` — the ticketing skill

Re-run it if the repository moves.

### Project only

To keep the skill and command inside one project instead of the global config:

```bash
npm run install:opencode -- --project "C:\path\to\your-project"
```

That writes `<project>/.opencode/commands/tickety.md` and `<project>/.opencode/skills/tickety/`, and adds `.config/tickety/` to the project's `.gitignore`. Project definitions take precedence over global ones. Re-run it after pulling changes to the skill or the viewer.

## Use

In any OpenCode project, run:

```text
/tickety
```

The server starts detached, prints the URL and opens the browser. Running it again reuses the same instance. The footer has a **stop viewer** control; `POST /api/shutdown` is loopback-only and same-origin.

The viewer is a read-only kanban:

- **Todo · Doing · Blocked · Done** in status order, with **Dropped** shown only when it has tickets and **Needs attention** for unknown statuses.
- Cards expand in place for the full notes, file chips and timestamps.
- Search and a **High+** priority filter apply across every column.
- The columns scroll independently on desktop; the board scrolls sideways when there are more than four.
- States: missing file, unreadable JSON (last readable board stays, dimmed), empty board, and a warning when the ticket file is not git-ignored.

## Dev

```bash
npm run dev          # API on 4780, Vite on 5180 (proxies /api and /ws)
npm run dev:mockups  # direction mockups on 5199
npm test
npm run typecheck
```

The frontend is built into `dist/web`; the server reads it from there.

## Layout

```text
src/
  launch.ts            # /tickety entry: reuse, spawn detached, open browser
  server/
    main.ts            # foreground server entry
    create.ts          # listen, WebSocket server, lifecycle
    app.ts             # HTTP API, static files, security headers
    store.ts           # read, tolerant validation, watch, snapshots
  shared/
    types.ts           # snapshot/ticket types shared with the web app
    parse.ts           # tolerant tickets.json parsing
    paths.ts           # project root and ticket file resolution
    port.ts            # deterministic port range
  web/                 # React viewer
skills/tickety/        # SKILL.md + example file
opencode/commands/     # command template
scripts/
  install-opencode.mjs # installs the command and skill globally
mockups/               # direction specimens (not shipped); the live UI is the kanban
```

## Ticket format

See `skills/tickety/SKILL.md` for the full contract. In short:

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
      "details": "Retries use per-event backoff.",
      "tags": ["billing"],
      "files": ["src/billing/queue.ts"],
      "createdAt": "2026-12-08T09:00:00.000Z",
      "updatedAt": "2026-12-10T09:10:00.000Z"
    }
  ]
}
```

Statuses: `todo`, `doing`, `blocked`, `done`, `dropped`. Priorities: `low`, `normal`, `high`, `urgent`. Unknown values are shown under needs attention instead of breaking the board.

## Notes

- Binds to `127.0.0.1` only; Host and Origin are checked; no CORS.
- No npm package and no CLI surface. The web app is served from `dist/web`.
- Watching is `fs.watch` plus a 2-second poll, so drop-ins, atomic renames and network drives all refresh.
