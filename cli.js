#!/usr/bin/env node
'use strict';

const { resolveProjectInput } = require('./lib/scanner');
const {
  readMarkersStore,
  updateMarker,
  deleteMarker,
  formatTimecode,
  formatLocationDesc,
  buildAiPrompt,
} = require('./lib/markers');

function printHelp() {
  console.log(`Review Studio CLI
用法:
  node cli.js list <projectDir> [--open|--resolved|--all]
  node cli.js resolve <projectDir> <markerId> [resolutionNote]
  node cli.js reopen <projectDir> <markerId>
  node cli.js prompt <projectDir> [markerId]
  node cli.js delete <projectDir> <markerId>
`);
}

function main() {
  const args = process.argv.slice(2);
  const cmd = (args[0] || '').toLowerCase();

  if (!cmd || cmd === '-h' || cmd === '--help' || cmd === 'help') {
    printHelp();
    process.exit(0);
  }

  const projectArg = args[1];
  if (!projectArg) {
    console.error('错误: 请提供项目目录路径');
    process.exit(1);
  }

  const { projectDir } = resolveProjectInput(projectArg);

  if (cmd === 'list') {
    const flag = args[2] || '--all';
    const store = readMarkersStore(projectDir);
    let list = store.markers;
    if (flag === '--open') list = list.filter((m) => m.status !== 'resolved');
    if (flag === '--resolved') list = list.filter((m) => m.status === 'resolved');

    if (list.length === 0) {
      console.log(`项目 ${projectDir} 下暂无匹配的审片标记。`);
      return;
    }

    for (const m of list) {
      const statusTag = m.status === 'resolved' ? 'RESOLVED' : 'OPEN    ';
      const seg = m.segmentId ? ` | ${m.segmentId}` : '';
      console.log(
        `[${m.id}] ${statusTag} | ${formatTimecode(m.timeSec)} (f${m.frame})${seg} | ${m.category} | ${formatLocationDesc(m)}`
      );
      if (m.comment) console.log(`    意见: ${m.comment}`);
      if (m.annotatedShot) console.log(`    标注图: ${m.annotatedShot}`);
      if (m.resolutionNote) console.log(`    修复说明: ${m.resolutionNote}`);
    }
    return;
  }

  if (cmd === 'resolve') {
    const id = args[2];
    const note = args.slice(3).join(' ').trim();
    if (!id) {
      console.error('错误: 请提供标记 ID，例如 M001');
      process.exit(1);
    }
    const res = updateMarker(projectDir, id, {
      status: 'resolved',
      resolutionNote: note,
    });
    console.log(`已标记 ${res.marker.id} 为 resolved${note ? ` (${note})` : ''}`);
    return;
  }

  if (cmd === 'reopen') {
    const id = args[2];
    if (!id) {
      console.error('错误: 请提供标记 ID，例如 M001');
      process.exit(1);
    }
    const res = updateMarker(projectDir, id, { status: 'open' });
    console.log(`已重新打开 ${res.marker.id}`);
    return;
  }

  if (cmd === 'prompt') {
    const id = args[2] || null;
    const store = readMarkersStore(projectDir);
    const prompt = buildAiPrompt(projectDir, store.markers, id);
    if (!prompt) {
      console.log('没有待处理的标记。');
      return;
    }
    console.log(prompt);
    return;
  }

  if (cmd === 'delete') {
    const id = args[2];
    if (!id) {
      console.error('错误: 请提供标记 ID，例如 M001');
      process.exit(1);
    }
    const res = deleteMarker(projectDir, id);
    console.log(`已删除标记 ${res.removed.id}`);
    return;
  }

  console.error(`未知命令: ${cmd}`);
  printHelp();
  process.exit(1);
}

try {
  main();
} catch (err) {
  console.error(`错误: ${err.message}`);
  process.exit(1);
}
