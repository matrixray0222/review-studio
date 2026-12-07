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
- **macOS / Linux**:
  ```bash
  bash start-studio.sh
  ```
- **CLI (any OS)**:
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

## Works with Most AI Coding Agents

Review Studio uses plain local files (`.review/markers.json` + PNG screenshots) and a zero-dependency CLI (`cli.js`), so it works with **Claude Code, Cursor, OpenAI Codex CLI, Antigravity, Gemini CLI, Windsurf, OpenCode, Amp**, and any agent that can read images and run shell commands.

### Option A: One-command Skill Installer (Recommended)
Run the zero-dependency installer to auto-detect all installed AI agents on your machine and link [skills/review-studio/SKILL.md](skills/review-studio/SKILL.md):

```bash
# Auto-detect installed agents (Claude Code, Cursor, Codex, Gemini CLI, Windsurf, Antigravity, ~/.agents)
node install-skill.mjs

# Or install for specific targets / all targets
node install-skill.mjs --targets=claude,cursor,codex,agents
node install-skill.mjs --all
```

Or via the universal `skills` CLI:
```bash
npx skills add matrixray0222/review-studio
```

| Agent | Skill Location | Supported by `install-skill.mjs` |
| --- | --- | --- |
| **Claude Code** | `~/.claude/skills/review-studio` | `--targets=claude` |
| **Cursor** | `~/.cursor/skills/review-studio` | `--targets=cursor` |
| **OpenAI Codex CLI** | `~/.codex/skills/review-studio` | `--targets=codex` |
| **Antigravity** | `~/.gemini/config/skills.json` | `--targets=antigravity` |
| **Gemini CLI** | `~/.gemini/skills/review-studio` | `--targets=gemini` |
| **Windsurf** | `~/.codeium/windsurf/skills/review-studio` | `--targets=windsurf` |
| **Universal (`~/.agents`)** | `~/.agents/skills/review-studio` (OpenCode, Amp, Codex, Antigravity) | `--targets=agents` |

### Option B: Zero-Config Prompt Paste (Any Agent)
Even without installing the skill, clicking **Copy to AI** in Review Studio copies a self-contained prompt with the exact `markers.json` path, annotated screenshot paths, and `node cli.js resolve` command — paste it into any AI agent chat and it works immediately.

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
- **macOS / Linux**：`bash start-studio.sh`
- **命令行（全平台）**：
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

### 适配主流 AI Agents（Claude Code / Cursor / Codex / Antigravity / Gemini CLI / Windsurf / OpenCode 等）

Review Studio 基于纯本地文件（`.review/markers.json` + 标注 PNG）和零依赖 `cli.js`，**不绑定任何特定平台**，支持两种接入方式：

1. **一键安装 Skill（推荐，自动识别本机已装的 Agent）**：
   ```bash
   # 自动检测本机已安装的 Agent 目录并建立软链接/目录联接
   node install-skill.mjs

   # 或按需指定目标 / 全量安装
   node install-skill.mjs --targets=claude,cursor,codex,agents
   node install-skill.mjs --all
   ```
   也支持使用通用 Skills CLI 安装：
   ```bash
   npx skills add matrixray0222/review-studio
   ```
   自动支持：`Claude Code`（`~/.claude/skills`）、`Cursor`（`~/.cursor/skills`）、`Codex`（`~/.codex/skills`）、`Antigravity`（`~/.gemini/config/skills.json`）、`Gemini CLI`（`~/.gemini/skills`）、`Windsurf`（`~/.codeium/windsurf/skills`）以及通用 `~/.agents/skills`。安装后在任意 Agent 中说一句「打开审片台」即可自动常驻拉起。
2. **零配置直接粘贴（任何 Agent 通用）**：不装 Skill 也能用——在审片台点「一键复制给 AI」，把包含标注截图路径和 `cli.js resolve` 命令的提示词粘贴进任意 AI 对话框即可。

## License

[MIT](LICENSE)
