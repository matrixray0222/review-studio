---
name: review-studio
description: >-
  Launch the local video review & annotation studio (Review Studio, http://127.0.0.1:4310)
  or process video review markers pasted from Review Studio (read .review/markers.json and
  annotated screenshots, fix video code/assets, re-render, and mark markers resolved).
  Use when the user asks to open Review Studio, review/annotate a video ("打开审片台",
  "启动 Review Studio", "我要看片/审片/打标"), or pastes a Review Studio fix checklist.
---

# Review Studio — Cross-Agent Video Review Workflow

Review Studio is a zero-dependency local Node.js web studio (`http://127.0.0.1:4310`, customizable via `PORT`) for frame-accurate video review, visual bounding-box/pin annotation, and AI fix-loop sync.

## 0. Locate the Review Studio Directory (`<STUDIO_DIR>`)

Resolve `<STUDIO_DIR>` in this order:
1. Environment variable `REVIEW_STUDIO_DIR`, if set.
2. A `.review-studio-root` file next to this `SKILL.md` (created automatically by `install-skill.mjs --copy`), if present.
3. The repository root two levels above this skill file's **real path** (`realpath(<this SKILL.md>)/../..`) — check that `server.js` and `cli.js` exist there.
4. If this skill was copied without the repo, ask the user for their local `review-studio` path or clone `https://github.com/matrixray0222/review-studio.git`.

## 1. Launch Detached (Survives Agent Session Exit)

Always check whether Review Studio is already running before spawning a new process.

### Check health (all platforms)
```bash
node -e "fetch('http://127.0.0.1:4310/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
```

### Start if not running
- **Windows (PowerShell — use `;`, not `&&`)**:
  Launch `start-studio.bat` via `explorer.exe` so the server escapes the agent sandbox Job Object and stays alive across conversations:
  ```powershell
  explorer.exe '<STUDIO_DIR>\start-studio.bat'; Start-Sleep -Seconds 2; node -e "fetch('http://127.0.0.1:4310/api/health').then(r=>r.json()).then(d=>console.log(JSON.stringify(d))).catch(e=>{console.error(e.message);process.exit(1)})"
  ```
- **macOS / Linux**:
  ```bash
  bash "<STUDIO_DIR>/start-studio.sh"
  ```
  (Or manually: `nohup node "<STUDIO_DIR>/server.js" </dev/null >/tmp/review-studio.log 2>&1 &`)

### Share the URL
Return the link to the user and recommend opening it in an **external browser (Chrome / Edge / Safari)** rather than an IDE's built-in browser pane:
- Default entry: `http://127.0.0.1:4310`
- Direct project deep link: `http://127.0.0.1:4310/?project=<projectNameOrAbsolutePath>`

## 2. Process Review Markers (Fix Loop)

When the user pastes a prompt copied from Review Studio or asks to fix markers in `.review/markers.json`:

1. **Read markers**: Read `<projectDir>/.review/markers.json` (or run `node "<STUDIO_DIR>/cli.js" list "<projectDir>" --open`) to inspect all `status: "open"` items.
2. **Inspect annotated screenshots**: For each open marker, inspect its `annotatedShot` image (with numbered red boxes/pins) using your image-reading tool, comparing with `cleanShot` if needed. Pay attention to:
   - `timeSec`, `endTimeSec`, `frame`, `fps`, `segmentId`
   - `annotations[]` (per-box/pin `regionPx`, normalized `region`, and individual `note`)
   - `comment`
3. **Fix and re-render (Two-Stage Render Rule)**:
   - Edit only the relevant code/assets for the reported issues.
   - **During review iterations, render a fast `720p 30fps` preview first** (`1280×720` for 16:9 or `720×1280` for 9:16 — 3–4× faster, and Review Studio's normalized coordinates map 1:1 to 1080p).
   - **Do NOT render final `1080p 60fps` during intermediate review rounds.** Only render the final `1080p 60fps` master after the user explicitly confirms all review items look good.
4. **Mark resolved (auto-deletes marker & screenshots)**: After fixing and re-rendering, resolve each fixed marker via CLI (or set `"status": "resolved"` in `markers.json`):
   ```bash
   node "<STUDIO_DIR>/cli.js" resolve "<projectDir>" M001 "Moved label up 40px and re-rendered 720p30 preview"
   ```
   Review Studio automatically deletes resolved markers and cleans up their `_clean.png` / `_annotated.png` screenshots (both via `cli.js resolve` and on its 5-second poll when `markers.json` is edited directly).
