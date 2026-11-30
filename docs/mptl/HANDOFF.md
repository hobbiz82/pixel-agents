# mptl fork — handoff

> **Tóm tắt cho anh:** đây là bản fork pixel-agents chạy trên Mac mini (dịch vụ `com.mptl.pixel-agents`, cổng 3300). File này để giao cho ChatGPT/Codex làm tiếp: fork đã làm gì, chạy kiểm thế nào, luật an toàn, và việc đồ họa đang mở (mục 5).

Branch history: `mptl` was fast-forwarded into `main` on 2026-11-02; work on a feature branch off `main` and open a PR.

## 1. What this fork adds (on top of upstream v1.5.0)

| Area                                   | Files                                                                                                                              | What                                                                                                                                                                                                                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every live session gets a character    | `server/src/sessionMeta.ts`, `server/src/fileWatcher.ts` (`adoptLiveSessions`)                                                     | Reads `~/.claude/sessions/<pid>.json` + `ps` every 15 s; a running Claude session is shown however long it has been idle.                                                                                                                                                      |
| Codex sessions                         | `server/src/codexSessions.ts`, `server/src/providers/hook/codex/`                                                                  | Rollouts in `~/.codex/sessions` written in the last 24 h become characters; Guardian/sub-agent threads are hidden.                                                                                                                                                             |
| Labels                                 | `webview-ui/src/office/sessionMetaLabels.ts`, `sessionRows.ts`                                                                     | Session name, Claude/Codex tag, idle time ("Rảnh N giờ", amber at ≥ 24 h), RAM.                                                                                                                                                                                                |
| Card bar + "Phiên" table               | `webview-ui/src/components/AgentCardBar.tsx`, `SessionsModal.tsx`                                                                  | Names beside mug shots; one table of all sessions sorted waiting → running → idle.                                                                                                                                                                                             |
| 6-room office                          | `webview-ui/public/assets/default-layout-2.json`, `scripts/mptl-build-office-layout.ts`                                            | 3×2 copies of the original room; rooms named after project folders.                                                                                                                                                                                                            |
| Archive / restore                      | `server/src/sessionArchive.ts`, `clientMessageHandler.ts`, `webview-ui/src/office/sessionArchive.ts`, `ArchiveConfirmModal.tsx`    | See §3.                                                                                                                                                                                                                                                                        |
| Quota · approvals · notifications (Đ3) | `server/src/quota.ts`, `server/src/assist.ts`, `hooks/claude-statusline.ts`, `QuotaPanel.tsx`, `PermissionCards.tsx`               | Codex limits from rollout `token_count`; Claude limits via our status line writer; Claude prompts answered from the page; macOS notification on a wait. See §3.                                                                                                                |
| Session RAM panel                      | `server/src/sessionInspect.ts`, `webview-ui/src/office/sessionResources.ts`, `SessionResourcesPanel.tsx`, `useSessionResources.ts` | Selecting a Claude character (or its Phiên row) opens its RAM split by kind (engine, Supabase / Chrome DevTools / GitNexus / other MCP, Playwright, dev server, node), every child with pid, RAM and run time (> 2 h, dev server > 24 h = marked), and Dừng per child. See §3. |
| Version + commit badge                 | `esbuild.js` (`readGitSha`), `server/src/buildInfo.ts`, `webview-ui/src/components/VersionBadge.tsx`, `versionLabel.ts`            | The build is stamped with its commit (`+dirty` when tracked files were uncommitted) and build time. `/api/health` returns `version`, `sha`, `buildTime`; the bottom toolbar shows `v1.5.0 · <sha>` after Settings (next to Phiên in a view-only office), build time on hover.  |

UI text is Vietnamese (the user is addressed as "anh"). Keep that.

## 2. Checks before every commit

```bash
npm run check-types
(cd webview-ui && npx tsc -b)
npm run lint            # 0 errors; 1 old warning in App.tsx is known
npm run format:check
(cd webview-ui && npx vitest run)
(cd server && npx vitest run)
npm run test:package-contract
```

- `core/src/messages.ts` is **generated** from `core/asyncapi.yaml` (`npm run asyncapi:generate`, also run by `npm pack`). Never edit it by hand: add messages to the yaml and regenerate.
- Write the failing test first; never weaken a test to make it pass.

## 3. Safety rules (do not relax)

- Archive is the only feature that acts on the machine. Claude: `SIGTERM` to the session's own pid only after re-reading its session record (same `sessionId`, idle, start time equal to `ps -o lstart` **in UTC**, binary is `claude`). Never `SIGKILL`, never a process group. Codex: `codex archive|unarchive <id>` via `execFile` (no shell).
- Refuse while a session is `busy` or `waiting` (the owner confirmed: keep this lock). Every action goes through a confirm dialog; bulk archive takes at most 20 sessions (`BULK_MAX`) and skips busy/waiting ones with a reason.
- Child processes (`server/src/sessionInspect.ts`): the confirm lists processes the session started; ticked = stop with the session. The server re-checks each `{pid, start}` with `verifyStopTargets` (same start time, in the session tree or orphaned with ppid 1, not run by launchd, not `claude`, not the session itself), `SIGTERM`s them before `claude`, max 40. MCP servers are only counted; they exit with the session. Never send process args to the page.
- Dừng in the RAM panel (`stopSessionProcess`): one child per click, always after the in-panel confirm, nothing stopped automatically. Fresh `ps`, then `verifyStopTargets`; refused when the process or a parent up to the session is an MCP server (archive the session to free those), when it is an engine (kind, not only name: an engine under "Application Support" has the first word "Application"), or run by launchd. `SIGTERM` only. Process kinds are derived on the server; only the kind reaches the page.
- Delete (`server/src/sessionTrash.ts`): only archived sessions, only after typing the session count. Moves files with `/usr/bin/trash` (Finder "Put Back" works): Claude transcript + its side folder + `~/.claude/file-history/<id>`; Codex rollouts in `~/.codex/archived_sessions`. UUID ids only, exact paths, no symlinks, refused if the session is live again. Max 50 per request. No permanent delete anywhere.
- Approve from the page (`server/src/assist.ts`): **off by default**. The Claude hook asks `POST /api/hooks/claude/permission`; the hub holds the prompt only while approve-from-page is on AND a tokened page reports `pageVisibility: true`, else answers `{decision:null}` at once (Claude then shows its own prompt). A hold lasts ≤ 30 s (`HOLD_SECONDS_MAX` 50, hook timeout 60), max 20 held, released when the last visible tokened page goes. Held prompts carry tool input, so they go to tokened clients only. Codex hooks stay passive (their consent text promises it).
- Claude status line writer: installed only on the user's click, only when `~/.claude/settings.json` has no `statusLine`; uninstall removes only ours. It writes `~/.pixel-agents/claude-quota.json` (0600).
- A client without the server token is read-only: every message except `webviewReady` is refused in `handleClientMessage`. New message types are privileged by default; keep it that way.
- Never print or commit the page token, `~/.config/local-ai/*.env`, or process command lines.
- Windows (Q26): there is no `SIGTERM`; `process.kill(pid, 'SIGTERM')` ends the process at once (measured 30/11: no handler ran, exit code 1). Every check above still runs first, and it still targets one pid at a time, never a tree. The start-time check compares the record's `procStart` (a FILETIME on Windows) with `Get-Process … StartTime.ToFileTimeUtc()` (`server/src/winProcesses.ts`).

## 4. Assets today

- 16 px tiles (`TILE_SIZE` in `webview-ui/src/constants.ts`), top-down, drawn on a canvas by `webview-ui/src/office/engine/renderer.ts`.
- Furniture: one folder per item with `manifest.json` (format in `docs/external-assets.md`). External packs load via Settings → Add Asset Directory.
- Characters: 112×96 PNG sheets (7 columns × 16 px, 3 rows × 32 px) in `webview-ui/public/assets/characters/`.
- Licences: only CC0 or self-made art goes into this public repo. Paid packs (Donarg, LimeZu) stay outside the repo and load as an external directory.

## 5. Open work: nicer graphics (owner has not chosen yet)

The owner likes an isometric, softly lit "Agent Office" look (reference image: https://i.redd.it/z8dkyb86tgvh1.png): a rendered room per floor, cute character figures with name pills, a Day / Night switch, and a room list beside the scene. It is painted / 3D-rendered art, not pixel art, so it cannot be reached by swapping tiles in the current renderer.

| #                      | Approach                                                                                                                                                                                                                                                                                                                                                                                        | Size    |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| P1 (recommended first) | New **scene mode**: per room one background image (isometric, Day + Night versions) plus a JSON of seat anchor points; each agent is a static figure image placed on a free anchor, with its name pill and status dot. Moving between rooms = fade, no walking. Images can be made with an image model (transparent PNG figures, same prompt style). Keep the pixel office as the default mode. | Medium  |
| P2                     | Isometric tile engine: iso floor/wall tiles, iso furniture sprites, depth sorting, 4-direction walking sheets, iso layout editor.                                                                                                                                                                                                                                                               | Large   |
| P3                     | Real 3D (three.js, GLB models, camera, lights).                                                                                                                                                                                                                                                                                                                                                 | Largest |

For P1 the asset contract to agree first: background size per room, anchor JSON format (`{id, x, y, facing}` in background pixels), figure size and pivot (feet point), where the files live (outside the repo unless CC0/self-made), and how a room maps to a project folder (reuse the 6-room folder mapping).

## 6. Run on the Mac mini

`bash /Users/seb/local-ai-system/mac-node/pixel-agents/install.sh` packs the fork (`npm pack`, which runs the checks and the build) and restarts the launchd service. The installed sha is in `$(npm root -g)/pixel-agents/.mptl-sha`. Check UI changes read-only: open the page, never confirm an archive on real sessions.

## 7. Run on the Surface (Windows, Q25)

- Checkout: `C:\Claude Code\Pixel Agents`. Build with `npm ci` then `npm run compile`; the server runs `dist\cli.js` from this checkout, so a rebuild takes effect when the server restarts.
- Auto-start (Q27): `scripts\windows\install-autostart.ps1` registers the Task Scheduler task `PixelAgents` (current user, at logon and every 5 minutes, no admin; a running instance makes the extra starts no-ops). It runs `run-hidden.ps1`, which starts the server hidden on port 3300 and again 10 s after it stops, and only watches when a server already answers `/api/health` (01/12: closing PowerShell windows ended the runner while its server kept running).
- Claude quota (Q31): read from `api.anthropic.com/api/oauth/usage` with the token `claude` → `/login` leaves in `~/.claude/.credentials.json` (lasts about 8 hours, measured 01/12: 479 min left right after login); app sessions never call the status line. Log: `~/.pixel-agents/server-windows.log`. Undo: `uninstall-autostart.ps1`.
- `server/src/winProcesses.ts` renders Win32_Process / `netstat -ano` / services.exe as the `ps` / `lsof` / `launchctl` text the Mac parsers read, so live sessions, the RAM panel, Dừng and Tắt phiên use the same code and checks.
- Not on Windows yet: orphans of a session (a process's folder cannot be read), Delete to the Trash (`/usr/bin/trash`), Reveal in Finder, the macOS notification, memory pressure and swap.
- Server tests on Windows: `server/vitest.windowsHome.ts` makes `os.homedir()` follow `HOME`. Without it, tests wrote into the real `~/.pixel-agents` (measured 01/12). About 24 tests still fail on Windows because they assume Mac paths or commands (sessionTrash, sessionFootprint, mockClaudeRunner, cli, …); they failed before this work too.
