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

  const annotations = Array.isArray(input.annotations) ? input.annotations : [];
  const firstAnn = annotations[0] || null;
  const effectiveRegionPx = input.regionPx || (firstAnn && firstAnn.regionPx) || null;
  const effectiveRegionNorm = input.regionNorm || (firstAnn && firstAnn.regionNorm) || null;
  const effectivePointPx = input.pointPx || (firstAnn && firstAnn.pointPx) || null;
  const effectivePointNorm = input.pointNorm || (firstAnn && firstAnn.pointNorm) || null;
  const annotationType =
    input.annotationType ||
    (annotations.length > 1
      ? 'multi'
      : effectiveRegionPx
        ? 'box'
        : effectivePointPx
          ? 'point'
          : 'frame');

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
    annotationType,
    annotations,
    regionPx: effectiveRegionPx,
    regionNorm: effectiveRegionNorm,
    pointPx: effectivePointPx,
    pointNorm: effectivePointNorm,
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
  if (patch.status === 'resolved') {
    const { removed, store } = deleteMarker(projectDir, id);
    const resolvedMarker = {
      ...removed,
      status: 'resolved',
      resolutionNote:
        patch.resolutionNote !== undefined ? String(patch.resolutionNote).trim() : removed.resolutionNote || '',
      resolvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return { marker: resolvedMarker, deleted: true, store };
  }

  const store = readMarkersStore(projectDir);
  const idx = store.markers.findIndex((m) => String(m.id).toUpperCase() === String(id).toUpperCase());
  if (idx === -1) {
    throw new Error(`未找到标记: ${id}`);
  }

  const current = store.markers[idx];
  const updated = { ...current };

  if (patch.comment !== undefined) updated.comment = String(patch.comment).trim();
  if (Array.isArray(patch.annotations)) updated.annotations = patch.annotations;
  if (patch.category !== undefined) updated.category = String(patch.category);
  if (patch.endTimeSec !== undefined) {
    updated.endTimeSec =
      patch.endTimeSec === null || patch.endTimeSec === '' ? null : Number(Number(patch.endTimeSec).toFixed(3));
  }
  if (patch.resolutionNote !== undefined) updated.resolutionNote = String(patch.resolutionNote).trim();
  if (patch.status !== undefined) {
    updated.status = 'open';
    updated.resolvedAt = null;
  }
  updated.updatedAt = new Date().toISOString();

  store.markers[idx] = updated;
  const saved = writeMarkersStore(projectDir, store);
  return { marker: updated, deleted: false, store: saved };
}

function pruneResolvedMarkers(projectDir) {
  const store = readMarkersStore(projectDir);
  const resolved = store.markers.filter((m) => m && m.status === 'resolved');
  if (resolved.length === 0) {
    return { prunedCount: 0, store };
  }
  for (const m of resolved) {
    for (const shotPath of [m.cleanShot, m.annotatedShot]) {
      if (shotPath && fs.existsSync(shotPath)) {
        try {
          fs.unlinkSync(shotPath);
        } catch {
          // Ignore cleanup failure
        }
      }
    }
  }
  store.markers = store.markers.filter((m) => !m || m.status !== 'resolved');
  const saved = writeMarkersStore(projectDir, store);
  return { prunedCount: resolved.length, store: saved };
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

const CATEGORY_ZH_TO_EN = {
  '布局/叠字': 'Layout / Overlap',
  '动画/节奏': 'Motion / Pacing',
  '画面重做': 'Visual Redo',
  '字幕/文案': 'Subtitle / Copy',
  '音频/BGM': 'Audio / BGM',
  '配色/字体': 'Color / Font',
  '其他': 'Other',
};

function translateCategory(cat, lang) {
  if (!cat) return lang === 'en' ? 'Other' : '其他';
  if (lang === 'en') return CATEGORY_ZH_TO_EN[cat] || cat;
  return cat;
}

function formatSingleShapeDesc(shape, lang = 'zh', includeNote = true) {
  let base;
  if (shape.regionPx && shape.regionPx.w > 0 && shape.regionPx.h > 0) {
    const x1 = Math.round(shape.regionPx.x);
    const y1 = Math.round(shape.regionPx.y);
    const x2 = Math.round(shape.regionPx.x + shape.regionPx.w);
    const y2 = Math.round(shape.regionPx.y + shape.regionPx.h);
    base =
      lang === 'en'
        ? `Region(x:${x1}..${x2}, y:${y1}..${y2})`
        : `区域(x:${x1}..${x2}, y:${y1}..${y2})`;
  } else if (shape.pointPx && Number.isFinite(shape.pointPx.x) && Number.isFinite(shape.pointPx.y)) {
    base =
      lang === 'en'
        ? `Point(x:${Math.round(shape.pointPx.x)}, y:${Math.round(shape.pointPx.y)})`
        : `标点(x:${Math.round(shape.pointPx.x)}, y:${Math.round(shape.pointPx.y)})`;
  } else {
    base = lang === 'en' ? 'Full frame' : '全画幅';
  }
  const note = includeNote && shape.note ? String(shape.note).trim() : '';
  if (note) {
    return lang === 'en' ? `${base} "${note}"` : `${base}「${note}」`;
  }
  return base;
}

function formatLocationDesc(m, lang = 'zh') {
  if (Array.isArray(m.annotations) && m.annotations.length > 1) {
    const items = m.annotations.map((ann, idx) => `#${idx + 1} ${formatSingleShapeDesc(ann, lang, true)}`);
    return lang === 'en'
      ? `${m.annotations.length} annotations (${items.join('; ')})`
      : `多处标注(共${m.annotations.length}处: ${items.join('; ')})`;
  }
  if (Array.isArray(m.annotations) && m.annotations.length === 1) {
    return formatSingleShapeDesc(m.annotations[0], lang, true);
  }
  return formatSingleShapeDesc(m, lang, true);
}

function formatMarkerLine(m, index, lang = 'zh') {
  const timePart =
    m.endTimeSec !== null && m.endTimeSec !== undefined && m.endTimeSec > m.timeSec
      ? `${formatTimecode(m.timeSec)}-${formatTimecode(m.endTimeSec)}`
      : formatTimecode(m.timeSec);
  const framePart = lang === 'en' ? `frame ${m.frame}` : `第${m.frame}帧`;
  const parts = [m.id, timePart, framePart];
  if (m.segmentId) parts.push(m.segmentId);
  if (m.category) parts.push(translateCategory(m.category, lang));
  const loc = formatLocationDesc(m, lang);
  const prefix = index !== null ? `${index + 1}. ` : '';
  const hasInlineNotes = Array.isArray(m.annotations) && m.annotations.some((a) => a && a.note && String(a.note).trim());
  const comment = String(m.comment || '').trim();
  if (!comment && hasInlineNotes) {
    return `${prefix}[${parts.join(' | ')}] ${loc}`;
  }
  const sep = lang === 'en' ? ': ' : '：';
  const fallbackComment =
    lang === 'en' ? '(no text note, please inspect annotated screenshot)' : '（无文字说明，请查看标注截图）';
  return `${prefix}[${parts.join(' | ')}] ${loc}${sep}${comment || fallbackComment}`;
}

function buildAiPrompt(projectDir, markers, singleId = null, lang = 'zh') {
  const list = singleId
    ? markers.filter((m) => String(m.id).toUpperCase() === String(singleId).toUpperCase())
    : markers.filter((m) => m.status !== 'resolved');

  if (list.length === 0) {
    return '';
  }

  const markersFile = getMarkersFile(projectDir);

  if (lang === 'en') {
    const header = singleId
      ? `Please revise project \`${projectDir}\` for review marker ${list[0].id}:`
      : `Please revise project \`${projectDir}\` based on the review markers (${list.length} open):`;
    return [
      header,
      `- Markers file: \`${markersFile}\``,
      `- First read \`markers.json\` and each marker's annotated screenshot (\`annotatedShot\`), apply the requested changes to code/assets and re-render; once fixed, mark each item \`"resolved"\` (or run \`cli.js resolve\`) — Review Studio automatically deletes resolved markers and their screenshots.`,
      singleId ? 'Details:' : 'Open items:',
      ...list.map((m, idx) => formatMarkerLine(m, singleId ? null : idx, 'en')),
    ].join('\n');
  }

  const header = singleId
    ? `请根据审片标记 ${list[0].id} 修改项目 \`${projectDir}\`：`
    : `请根据审片标记修改项目 \`${projectDir}\`（共 ${list.length} 条待处理）：`;

  const lines = [
    header,
    `- 标记文件：\`${markersFile}\``,
    `- 请先读取 \`markers.json\` 和每条对应的标注截图（\`annotatedShot\`），按修改意见精准修改代码/素材并重新渲染成片；修复完成后请运行 \`cli.js resolve\` 或把对应条目的 \`status\` 改为 \`"resolved"\`（审片台会自动删除已解决的标记及其截图）。`,
    singleId ? '修改详情：' : '待处理清单：',
    ...list.map((m, idx) => formatMarkerLine(m, singleId ? null : idx, 'zh')),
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
  pruneResolvedMarkers,
  formatTimecode,
  formatLocationDesc,
  buildAiPrompt,
};
