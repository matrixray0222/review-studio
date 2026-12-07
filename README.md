# Review Studio

**English** | [中文](#中文说明)

A lightweight, zero-dependency, rock-solid **local video review & annotation studio** (pure Node.js) built for **AI video workflows** (Remotion, MotionHarness, FFmpeg pipelines, etc.).

Scrub frame-by-frame, draw a red bounding box or drop a pin directly on the video frame, auto-capture clean + annotated PNGs, and **copy a structured prompt in one click** to paste back into any AI coding agent (Claude Code, Cursor, Antigravity, Codex, etc.) so it fixes the exact frame and marks each item `resolved`.

![Review Studio UI Preview](docs/preview.png)

## Why Review Studio?

When iterating on AI-generated / code-rendered videos, describing visual tweaks in plain text (*"move the label slightly up around 0:18"*) is slow and imprecise. Review Studio closes the loop:

1. **Watch & Scrub** any local MP4 smoothly (HTTP Range streaming, frame-accurate stepping, optional timeline/subtitle sync, 16:9 & 9:16 safe-area guides).
2. **Draw & Annotate** directly on the video canvas (bounding box, point pin, or full-frame note). Submitting automatically saves `<project>/.review/shots/M001_clean.png` and `M001_annotated.png` along with exact pixel coordinates, frame number, timecode, and segment ID.
3. **One-Click Copy to AI**: Copies a concise, structured prompt pointing to `markers.json` and the annotated screenshots. Paste it into your video-making conversation — your AI reads the red-boxed screenshot, edits the code, re-renders, and marks the issue `resolved` with a `resolutionNote`.

## Features

- **Zero dependencies & crash-proof**: Pure Node.js built-ins only (`http`, `fs`, `path`). No build step, no `npm install`, no background Rust daemon.
- **Auto-scan projects + arbitrary MP4**: Scans your projects directory sorted by recent activity (prioritizing `out/*.mp4` and `renders/*.mp4`), or open any local folder / `.mp4` path directly. Supports `/?project=<nameOrPath>` deep links.
- **Timeline & subtitle sync**: Automatically detects common timeline JSON files (`timeline_zh.json`, `timeline.json`, `segments`/`segs` arrays) and highlights the active segment ID and subtitle below the player. Works seamlessly without a timeline too.
- **NLE-style controls**:
  - `Space`: Play / Pause
  - `←` / `→`: Step ±1 frame (auto-detects 30/60fps from timeline or manual selector)
  - `Shift + ←` / `→`: Step ±10 frames
  - `Esc`: Clear current selection box
  - Safe-area overlays: None / `16:9` (`y=850` chart limit + `y=975` subtitle baseline) / `9:16` vertical (`y<=1400`, `x<=920`) / Rule of thirds
- **Live status sync**: Persists to `<project>/.review/markers.json` with atomic writes and gentle 5-second polling so AI `resolved` updates and `resolutionNote` appear automatically.

## Quick Start

### Requirements
- Node.js 18+ (20+ / 24+ recommended, **no `npm install` needed**)

### Run
- **Windows**: Double-click `start-studio.bat` (launches detached in the background and opens http://127.0.0.1:4310; if already running, opens the browser without spawning duplicates).
- **CLI (macOS / Linux / Windows)**:
  ```bash
  # Optional: customize port and default projects root
  PORT=4310 PROJECTS_ROOT=/path/to/your/projects node server.js
  ```

> [!TIP]
> **Use an external browser (Chrome / Edge / Safari) for reviewing.** Avoid opening Review Studio inside an IDE's built-in browser pane (for example, Antigravity Desktop's built-in browser tab). Playing or closing audio/video tabs in Antigravity's built-in browser can trigger a client-side Electron exception popup (`TypeError: Cannot read properties of undefined (reading 'isDestroyed') at WcvBrowserRegistry.isTabEffectivelyAudible`). Copying `http://127.0.0.1:4310/?project=...` into Chrome or Edge avoids this completely.

## CLI (for AI Agents & Terminal)

```bash
# List markers (--open / --resolved / --all)
node cli.js list <projectDir> --open

# Print the ready-to-paste AI fix prompt
node cli.js prompt <projectDir>

# Mark a marker as resolved with a note
node cli.js resolve <projectDir> M001 "Moved title up 40px and re-rendered"

# Reopen or delete a marker
node cli.js reopen <projectDir> M001
node cli.js delete <projectDir> M001
```

## Use as an AI Agent Skill

This repo ships with [skills/review-studio/SKILL.md](skills/review-studio/SKILL.md). Register `skills/` in your agent's `skills.json` (e.g. `~/.gemini/config/skills.json`) to launch Review Studio and run the review-fix loop with a single sentence:

```json
{
  "entries": [
    {
      "path": "/path/to/review-studio/skills"
    }
  ]
}
```

---

<a id="中文说明"></a>

## 中文说明

**Review Studio** 是一个轻量、零外部依赖、独立常驻运行的**本地视频审片打标台**（纯 Node.js 实现），专为 **AI 视频制作工作流**（Remotion / MotionHarness / FFmpeg 等）打造。

流畅看片、在任意时间点和画面位置直接画红框/标点写修改意见、自动抓帧保存原图与标注图，然后**一键复制结构化指令粘贴回任意 AI 对话**，让 AI 看图精准修片并自动回写解决状态。

### 核心特性

- **零依赖、极稳独立服务**：纯 Node.js 内置模块实现（默认监听 `http://127.0.0.1:4310`），无需 `npm install`、无复杂编译；Windows 双击 [start-studio.bat](start-studio.bat) 即可脱离 AI Agent 沙箱独立常驻运行。
- **自动扫描项目 & 任意 MP4 支持**：自动按修改时间倒序扫描项目目录，优先识别 `out/*.mp4` 与 `renders/*.mp4`，也支持手动输入任意本地目录或单个 `.mp4` 路径；支持 `/?project=<项目名或路径>` URL 直达。
- **时间轴与字幕同步**：自动识别常见时间轴 JSON（`audio/zh/timeline_zh.json`、`mh/src/timeline.json` 等 `segments/segs` 结构），播放器下方实时高亮当前 `segID` 和字幕文本；没有时间轴时同样可正常纯视频审片。
- **专业审片播放与画布打标**：
  - 快捷键：`Space` 播放/暂停、`←`/`→` 逐帧步进、`Shift+←`/`→` 步进 10 帧、`Esc` 清除选区。
  - 安全区叠加层：无 / `16:9` 安全区（`y=850` 图表上限 + `y=975` 字幕基线）/ `9:16` 竖屏安全区（`y<=1400`, `x<=920`）/ 三分线网格。
  - 画面标注：拖拽画红框、单击标点、或全画幅按当前帧打标；提交时自动保存 `<项目目录>/.review/shots/M001_clean.png` 与 `M001_annotated.png`。
- **一键复制给 AI & 状态自动同步**：
  - 顶部与侧边栏提供「一键复制给 AI（全部待处理）」与单条「复制此条」。
  - 所有标记持久化到 `<项目目录>/.review/markers.json`，网页端每 5 秒轻轮询（也可手动“刷新状态”），AI 回写 `resolved` 和 `resolutionNote` 后自动同步显示。

### 快速启动

- **Windows**：双击 `start-studio.bat`，自动后台常驻并打开 http://127.0.0.1:4310
- **命令行（Windows / macOS / Linux）**：
  ```bash
  PORT=4310 PROJECTS_ROOT=/path/to/your/projects node server.js
  ```

> [!TIP]
> **避坑提示：请使用系统外部浏览器（Chrome / Edge 等）打开审片台，不要在 IDE 内置浏览器中直接播放视频。**
> 例如在 Antigravity 客户端的内置浏览器标签页里直接打开 Review Studio 播放带声音的视频、或关闭播放过视频的内置标签页时，可能会触发客户端自身的 Electron 弹窗报错（`TypeError: Cannot read properties of undefined (reading 'isDestroyed') at WcvBrowserRegistry.isTabEffectivelyAudible`）。将 `http://127.0.0.1:4310/?project=...` 复制到 Chrome / Edge 中打开，或直接双击 `start-studio.bat` 用系统浏览器打开即可彻底避开。

### CLI 命令

```bash
node cli.js list <projectDir> --open
node cli.js prompt <projectDir>
node cli.js resolve <projectDir> M001 "已上移40px并重新渲染"
node cli.js reopen <projectDir> M001
node cli.js delete <projectDir> M001
```

### 作为 AI Agent Skill 使用

仓库内置 [skills/review-studio/SKILL.md](skills/review-studio/SKILL.md)，将 `skills/` 目录注册到 `~/.gemini/config/skills.json` 后，在任意对话里说一句「打开审片台」即可自动常驻拉起，粘贴修改清单即可自动读图修片并回写状态。

## License

[MIT](LICENSE)
