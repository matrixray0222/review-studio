'use strict';

const fs = require('fs');
const path = require('path');

function getReviewDir(projectDir) {
  return path.join(projectDir, '.review');
}

function getMarkersFile(projectDir) {
  return path.join(getReviewDir(projectDir), 'markers.json');
}

function getShotsDir(projectDir) {
  return path.join(getReviewDir(projectDir), 'shots');
}

function ensureReviewDirs(projectDir) {
  fs.mkdirSync(getShotsDir(projectDir), { recursive: true });
}

function readMarkersStore(projectDir) {
  const file = getMarkersFile(projectDir);
  if (!fs.existsSync(file)) {
    return {
      version: 1,
      projectDir,
      updatedAt: null,
      markers: [],
    };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const markers = Array.isArray(raw.markers) ? raw.markers : [];
    return {
      version: raw.version || 1,
      projectDir: raw.projectDir || projectDir,
      updatedAt: raw.updatedAt || null,
      markers,
    };
  } catch (err) {
    throw new Error(`读取 markers.json 失败: ${err.message}`);
  }
}

function writeMarkersStore(projectDir, store) {
  ensureReviewDirs(projectDir);
  const file = getMarkersFile(projectDir);
  const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  const payload = {
    version: 1,
    projectDir,
    updatedAt: new Date().toISOString(),
    markers: store.markers,
  };
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
  return payload;
}

function nextMarkerId(markers) {
  let maxNum = 0;
  for (const m of markers) {
    const match = /^M(\d+)$/i.exec(String(m.id || ''));
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `M${String(maxNum + 1).padStart(3, '0')}`;
}

function saveBase64Png(dataUrlOrBase64, destPath) {
  if (!dataUrlOrBase64 || typeof dataUrlOrBase64 !== 'string') return false;
  const cleaned = dataUrlOrBase64.replace(/^data:image\/\w+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0) return false;
  fs.writeFileSync(destPath, buf);
  return true;
}

function createMarker(projectDir, input) {
  const store = readMarkersStore(projectDir);
  const id = nextMarkerId(store.markers);
  ensureReviewDirs(projectDir);

  const shotsDir = getShotsDir(projectDir);
  let cleanShot = null;
  let annotatedShot = null;
  let cleanShotRel = null;
  let annotatedShotRel = null;

  if (input.cleanImage) {
    const fileName = `${id}_clean.png`;
    const full = path.join(shotsDir, fileName);
    if (saveBase64Png(input.cleanImage, full)) {
      cleanShot = full;
      cleanShotRel = `.review/shots/${fileName}`;
    }
  }

  if (input.annotatedImage) {
    const fileName = `${id}_annotated.png`;
    const full = path.join(shotsDir, fileName);
    if (saveBase64Png(input.annotatedImage, full)) {
      annotatedShot = full;
      annotatedShotRel = `.review/shots/${fileName}`;
    }
  }

  const timeSec = Number(input.timeSec);
  const endTimeSec =
    input.endTimeSec !== null && input.endTimeSec !== undefined && input.endTimeSec !== ''
      ? Number(input.endTimeSec)
      : null;

  const now = new Date().toISOString();
  const marker = {
    id,
    status: 'open',
    createdAt: now,
    updatedAt: now,
    videoRelPath: input.videoRelPath || '',
    timeSec: Number.isFinite(timeSec) ? Number(timeSec.toFixed(3)) : 0,
    endTimeSec: Number.isFinite(endTimeSec) ? Number(endTimeSec.toFixed(3)) : null,
    fps: Number(input.fps) || 60,
    frame: Number.isFinite(Number(input.frame)) ? Math.round(Number(input.frame)) : 0,
    videoWidth: Number(input.videoWidth) || null,
    videoHeight: Number(input.videoHeight) || null,
    segmentId: input.segmentId || null,
    segmentText: input.segmentText || '',
    category: input.category || '其他',
    comment: String(input.comment || '').trim(),
    annotationType: input.annotationType || (input.regionPx ? 'box' : 'frame'),
    regionPx: input.regionPx || null,
    regionNorm: input.regionNorm || null,
    pointPx: input.pointPx || null,
    pointNorm: input.pointNorm || null,
    cleanShot,
    annotatedShot,
    cleanShotRel,
    annotatedShotRel,
    resolutionNote: '',
    resolvedAt: null,
  };

  store.markers.push(marker);
  const saved = writeMarkersStore(projectDir, store);
  return { marker, store: saved };
}

function updateMarker(projectDir, id, patch) {
  const store = readMarkersStore(projectDir);
  const idx = store.markers.findIndex((m) => String(m.id).toUpperCase() === String(id).toUpperCase());
  if (idx === -1) {
    throw new Error(`未找到标记: ${id}`);
  }

  const current = store.markers[idx];
  const updated = { ...current };

  if (patch.comment !== undefined) updated.comment = String(patch.comment).trim();
  if (patch.category !== undefined) updated.category = String(patch.category);
  if (patch.endTimeSec !== undefined) {
    updated.endTimeSec =
      patch.endTimeSec === null || patch.endTimeSec === '' ? null : Number(Number(patch.endTimeSec).toFixed(3));
  }
  if (patch.resolutionNote !== undefined) updated.resolutionNote = String(patch.resolutionNote).trim();
  if (patch.status !== undefined) {
    const nextStatus = patch.status === 'resolved' ? 'resolved' : 'open';
    updated.status = nextStatus;
    updated.resolvedAt = nextStatus === 'resolved' ? new Date().toISOString() : null;
  }
  updated.updatedAt = new Date().toISOString();

  store.markers[idx] = updated;
  const saved = writeMarkersStore(projectDir, store);
  return { marker: updated, store: saved };
}

function deleteMarker(projectDir, id) {
  const store = readMarkersStore(projectDir);
  const idx = store.markers.findIndex((m) => String(m.id).toUpperCase() === String(id).toUpperCase());
  if (idx === -1) {
    throw new Error(`未找到标记: ${id}`);
  }

  const [removed] = store.markers.splice(idx, 1);
  for (const shotPath of [removed.cleanShot, removed.annotatedShot]) {
    if (shotPath && fs.existsSync(shotPath)) {
      try {
        fs.unlinkSync(shotPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  const saved = writeMarkersStore(projectDir, store);
  return { removed, store: saved };
}

function formatTimecode(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function formatLocationDesc(m) {
  if (m.regionPx && m.regionPx.w > 0 && m.regionPx.h > 0) {
    const x1 = Math.round(m.regionPx.x);
    const y1 = Math.round(m.regionPx.y);
    const x2 = Math.round(m.regionPx.x + m.regionPx.w);
    const y2 = Math.round(m.regionPx.y + m.regionPx.h);
    return `区域(x:${x1}..${x2}, y:${y1}..${y2})`;
  }
  if (m.pointPx && Number.isFinite(m.pointPx.x) && Number.isFinite(m.pointPx.y)) {
    return `标点(x:${Math.round(m.pointPx.x)}, y:${Math.round(m.pointPx.y)})`;
  }
  return '全画幅';
}

function formatMarkerLine(m, index) {
  const timePart =
    m.endTimeSec !== null && m.endTimeSec !== undefined && m.endTimeSec > m.timeSec
      ? `${formatTimecode(m.timeSec)}-${formatTimecode(m.endTimeSec)}`
      : formatTimecode(m.timeSec);
  const parts = [m.id, timePart, `第${m.frame}帧`];
  if (m.segmentId) parts.push(m.segmentId);
  if (m.category) parts.push(m.category);
  const loc = formatLocationDesc(m);
  const prefix = index !== null ? `${index + 1}. ` : '';
  return `${prefix}[${parts.join(' | ')}] ${loc}：${m.comment || '（无文字说明，请查看标注截图）'}`;
}

function buildAiPrompt(projectDir, markers, singleId = null) {
  const list = singleId
    ? markers.filter((m) => String(m.id).toUpperCase() === String(singleId).toUpperCase())
    : markers.filter((m) => m.status !== 'resolved');

  if (list.length === 0) {
    return '';
  }

  const markersFile = getMarkersFile(projectDir);
  const header = singleId
    ? `请根据审片标记 ${list[0].id} 修改项目 \`${projectDir}\`：`
    : `请根据审片标记修改项目 \`${projectDir}\`（共 ${list.length} 条待处理）：`;

  const lines = [
    header,
    `- 标记文件：\`${markersFile}\``,
    `- 请先读取 \`markers.json\` 和每条对应的标注截图（\`annotatedShot\`），按修改意见精准修改代码/素材并重新渲染成片；修复完成后请把对应条目的 \`status\` 改为 \`"resolved"\` 并填写 \`resolutionNote\`。`,
    singleId ? '修改详情：' : '待处理清单：',
    ...list.map((m, idx) => formatMarkerLine(m, singleId ? null : idx)),
  ];

  return lines.join('\n');
}

module.exports = {
  getReviewDir,
  getMarkersFile,
  getShotsDir,
  readMarkersStore,
  writeMarkersStore,
  createMarker,
  updateMarker,
  deleteMarker,
  formatTimecode,
  formatLocationDesc,
  buildAiPrompt,
};
