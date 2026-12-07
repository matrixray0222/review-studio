---
name: review-studio
description: >-
  启动本地视频审片打标台（Review Studio，http://127.0.0.1:4310），或处理用户从 Review Studio
  粘贴的审片修改标记（读取 .review/markers.json 与标注截图、修片重渲染并回写 resolved 状态）。
  当用户说“打开审片台”“启动 Review Studio”“我要看片/审片/打标”，或粘贴来自 Review Studio 的修改清单时使用。
---

# Review Studio（本地视频审片打标台）

Review Studio 位于 `D:\ai-video-projects\tools\review-studio`，默认监听 `http://127.0.0.1:4310`。

## 1. 一句话启动（脱离沙箱常驻）

当用户要求打开/启动审片台时（Windows PowerShell 5.1，用 `;` 拼接命令，不要用 `&&`）：

1. 先检查服务是否已在线：
   ```powershell
   node -e "fetch('http://127.0.0.1:4310/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
   ```
2. 若退出码非 0（未运行），通过 `explorer.exe` 触发独立启动脚本（脱离 Agent 沙箱 Job Object，关闭对话也不会断连），并等待服务就绪：
   ```powershell
   explorer.exe 'D:\ai-video-projects\tools\review-studio\start-studio.bat'; Start-Sleep -Seconds 2; node -e "fetch('http://127.0.0.1:4310/api/health').then(r=>r.json()).then(d=>console.log(JSON.stringify(d))).catch(e=>{console.error(e.message);process.exit(1)})"
   ```
3. 启动成功后，将访问地址返回给用户：
   - 通用入口：`http://127.0.0.1:4310`
   - 若用户指定了某个项目（如 `60-sky-blue-showreel-16x9` 或完整路径），给出直达链接：`http://127.0.0.1:4310/?project=<项目名或路径>`

## 2. 处理审片标记闭环

当用户粘贴了「一键复制给 AI」的审片修改清单，或要求根据 `.review/markers.json` 修改视频时：

1. 读取 `<项目目录>\.review\markers.json` 查看全部 `status: "open"` 的标记。
2. 对每条待处理标记，用 `read_file` 查看其 `annotatedShot`（带红框与编号的标注截图），必要时对照 `cleanShot`，结合 `timeSec`、`frame`、`segmentId`、`regionPx` 和 `comment` 精准定位问题。
3. 修改对应项目的代码/素材并重新渲染成片：**审片/修改阶段默认先渲染 `720p 30fps` 快速审片版**（横屏 `1280×720` / 竖屏 `720×1280`，速度提升 3–4 倍，Review Studio 的归一化坐标与 1080p 完全对应）；**严禁在审片期直接跑 `1080p 60fps`**，等用户明确确认全部没问题后，再渲染最终 **`1080p 60fps`** 终版。
4. 修复完成后，用 CLI 或直接编辑 `markers.json` 将对应条目标记为 `resolved` 并填写简洁的 `resolutionNote`：
   ```powershell
   node 'D:\ai-video-projects\tools\review-studio\cli.js' resolve '<项目目录>' M001 '已上移40px并重新渲染'
   ```
   （Review Studio 网页端会自动轮询刷新，显示绿色“已解决”状态和修复说明。）
