# Review Studio

轻量、零外部依赖、独立常驻运行的本地视频审片打标台（纯 Node.js）。  
专为 **AI 视频制作工作流** 设计：流畅看片、在任意时间点和画面位置画框/标点写修改意见、自动抓帧保存原图与红框标注图，并**一键复制结构化指令粘贴回任意 AI 对话**，让 AI 精准修片并回写解决状态。

## 核心特性

- **零依赖、极稳独立服务**：纯 Node.js Built-in HTTP 服务（默认 `http://127.0.0.1:4310`），附带 Windows [start-studio.bat](start-studio.bat) 一键独立常驻启动，不受 AI Agent 沙箱重启影响。
- **自动扫描项目 & 任意 MP4 支持**：自动按修改时间倒序扫描项目目录，优先发现 `out/*.mp4` 与 `renders/*.mp4`，也支持手动输入任意本地目录或单个 `.mp4` 文件路径；支持通过 `/?project=<项目名或路径>` 直达指定项目。
- **时间轴与字幕同步**：自动识别常见时间轴 JSON（`timeline_zh.json`、`timeline.json` 等 `segments/segs` 结构），在播放器下方实时高亮当前 `segID` 与字幕文本；无时间轴时同样可正常纯视频审片。
- **专业审片播放与画布打标**：
  - 快捷键：`Space` 播放/暂停、`←`/`→` 逐帧步进、`Shift+←`/`→` 步进 10 帧、`Esc` 清除选区。
  - 安全区叠加层：无 / `16:9` 安全区（`y=850` 图表上限 + `y=975` 字幕基线）/ `9:16` 竖屏安全区（`y<=1400`, `x<=920`）/ 三分线网格。
  - 画面标注：拖拽画红框、单击标点、或直接按当前帧全画幅打标，提交时自动抓帧保存 `<项目目录>/.review/shots/M001_clean.png` 与 `M001_annotated.png`。
- **一键复制给 AI & 状态自动同步**：
  - 顶部与侧边栏提供「一键复制给 AI（全部待处理）」与单条「复制此条」。
  - 数据持久化至 `<项目目录>/.review/markers.json`，网页端每 5 秒轻轮询（也可手动点“刷新状态”），AI 回写 `resolved` 与 `resolutionNote` 后自动同步显示。

## 快速开始

### 环境要求
- Node.js 18+（推荐 20+ / 24+，无需 `npm install`）

### 启动方式
- **Windows**：直接双击 `start-studio.bat`，自动后台常驻并打开 http://127.0.0.1:4310
- **命令行（Windows / macOS / Linux）**：
  ```bash
  # 可选：指定默认扫描的项目根目录和端口
  PORT=4310 PROJECTS_ROOT=/path/to/your/projects node server.js
  ```

## CLI 工具（供 AI 或终端使用）

```bash
# 查看标记列表（支持 --open / --resolved / --all）
node cli.js list <projectDir> --open

# 生成可粘贴给 AI 的修改指令
node cli.js prompt <projectDir>

# 修复完成后标记解决并填写说明
node cli.js resolve <projectDir> M001 "已上移40px并重新渲染"

# 重新打开或删除标记
node cli.js reopen <projectDir> M001
node cli.js delete <projectDir> M001
```

## 作为 AI Agent Skill 使用

仓库内置了 [skills/review-studio/SKILL.md](skills/review-studio/SKILL.md)。在支持 `skills.json` 的 Agent（如 Antigravity）中将 `skills/` 目录注册到 `~/.gemini/config/skills.json` 即可一句话唤起审片台并自动完成审片修片闭环：

```json
{
  "entries": [
    {
      "path": "/path/to/review-studio/skills"
    }
  ]
}
```

## License

MIT
