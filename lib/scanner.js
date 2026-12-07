'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULT_PROJECTS_ROOT =
  process.env.PROJECTS_ROOT || path.resolve(__dirname, '..', '..', '..', 'projects');
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.mh', '.review', '.tmp', '__pycache__', 'stills', 'assets']);

function safeStat(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function safeReaddir(p) {
  try {
    return fs.readdirSync(p, { withFileTypes: true });
  } catch {
    return [];
  }
}

function countOpenMarkers(projectDir) {
  const markersFile = path.join(projectDir, '.review', 'markers.json');
  try {
    if (!fs.existsSync(markersFile)) return { total: 0, open: 0, resolved: 0 };
    const raw = JSON.parse(fs.readFileSync(markersFile, 'utf8'));
    const list = Array.isArray(raw.markers) ? raw.markers : [];
    const open = list.filter((m) => m.status !== 'resolved').length;
    return { total: list.length, open, resolved: list.length - open };
  } catch {
    return { total: 0, open: 0, resolved: 0 };
  }
}

function getProjectActivityTime(projectDir) {
  let latest = 0;
  const rootStat = safeStat(projectDir);
  if (rootStat) latest = Math.max(latest, rootStat.mtimeMs);

  for (const sub of ['out', 'renders', '.review']) {
    const subPath = path.join(projectDir, sub);
    const st = safeStat(subPath);
    if (st && st.isDirectory()) {
      latest = Math.max(latest, st.mtimeMs);
      for (const entry of safeReaddir(subPath)) {
        const est = safeStat(path.join(subPath, entry.name));
        if (est) latest = Math.max(latest, est.mtimeMs);
      }
    }
  }
  return latest;
}

function listProjects(projectsRoot = DEFAULT_PROJECTS_ROOT) {
  const rootStat = safeStat(projectsRoot);
  if (!rootStat || !rootStat.isDirectory()) {
    return [];
  }

  const entries = safeReaddir(projectsRoot);
  const projects = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    const fullPath = path.join(projectsRoot, entry.name);
    const mtimeMs = getProjectActivityTime(fullPath);
    const counts = countOpenMarkers(fullPath);
    projects.push({
      name: entry.name,
      path: fullPath,
      mtimeMs,
      markerCounts: counts,
    });
  }

  projects.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return projects;
}

function scoreVideo(relPath, sizeBytes) {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  const base = path.basename(norm);
  let priority = 50;

  if (norm.startsWith('out/')) {
    priority = 100;
  } else if (norm.startsWith('renders/')) {
    priority = 95;
  } else if (!norm.includes('/')) {
    priority = 80;
  } else if (norm.includes('_archive/') || norm.includes('archive/')) {
    priority = 15;
  } else if (norm.startsWith('segments/') || norm.includes('/segments/')) {
    priority = 10;
  }

  if (base.includes('noaudio') || base.includes('no_audio') || base.includes('temp') || base.includes('raw')) {
    priority -= 25;
  }
  if (sizeBytes < 100 * 1024) {
    priority -= 10;
  }
  return priority;
}

function scanVideos(projectDir) {
  const results = [];

  function walk(dir, depth) {
    if (depth > 3) return;
    for (const entry of safeReaddir(dir)) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!VIDEO_EXTS.has(ext)) continue;
        const st = safeStat(full);
        if (!st) continue;
        const relPath = path.relative(projectDir, full).replace(/\\/g, '/');
        results.push({
          relPath,
          fullPath: full,
          name: entry.name,
          size: st.size,
          mtimeMs: st.mtimeMs,
          priority: scoreVideo(relPath, st.size),
        });
      }
    }
  }

  walk(projectDir, 0);

  results.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.mtimeMs - a.mtimeMs;
  });

  return results;
}

function normalizeTimeline(raw, relPath, fullPath) {
  if (!raw || typeof raw !== 'object') return null;

  const rawList = Array.isArray(raw.segments)
    ? raw.segments
    : Array.isArray(raw.segs)
      ? raw.segs
      : Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.subtitles)
          ? raw.subtitles
          : Array.isArray(raw)
            ? raw
            : null;

  if (!rawList) return null;

  const segments = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const start = Number(
      item.start ?? item.startSec ?? item.start_sec ?? item.t0 ?? item.begin ?? item.from
    );
    let end = Number(
      item.end ?? item.endSec ?? item.end_sec ?? item.t1 ?? item.to
    );
    const dur = Number(item.duration ?? item.dur ?? item.duration_sec);
    if (!Number.isFinite(start)) continue;
    if (!Number.isFinite(end)) {
      end = Number.isFinite(dur) ? start + dur : start + 2;
    }

    const id = String(
      item.id ?? item.segId ?? item.seg_id ?? item.name ?? `seg${String(i + 1).padStart(2, '0')}`
    );
    const zh = typeof item.zh === 'string' ? item.zh : '';
    const en = typeof item.en === 'string' ? item.en : '';
    const text =
      (typeof item.text === 'string' && item.text) ||
      zh ||
      en ||
      (typeof item.subtitle === 'string' && item.subtitle) ||
      (typeof item.caption === 'string' && item.caption) ||
      '';

    segments.push({
      id,
      shot: item.shot || item.shotId || item.scene || '',
      start,
      end,
      text,
      zh,
      en,
    });
  }

  segments.sort((a, b) => a.start - b.start);

  const fps = Number(raw.fps || raw.frameRate || raw.frame_rate) || null;
  const width = Number(raw.width) || null;
  const height = Number(raw.height) || null;
  const totalDurationSec =
    Number(raw.total_duration_sec || raw.totalDurationSec || raw.duration) ||
    (segments.length ? segments[segments.length - 1].end : null);

  let shots = [];
  if (raw.shots && typeof raw.shots === 'object') {
    if (Array.isArray(raw.shots)) {
      shots = raw.shots
        .filter((s) => s && Number.isFinite(Number(s.start)))
        .map((s, idx) => ({
          id: String(s.id || `S${idx + 1}`),
          start: Number(s.start),
          end: Number(s.end ?? s.start),
        }));
    } else {
      shots = Object.entries(raw.shots)
        .filter(([, v]) => v && Number.isFinite(Number(v.start)))
        .map(([k, v]) => ({
          id: String(v.id || k),
          start: Number(v.start),
          end: Number(v.end ?? v.start),
        }));
    }
    shots.sort((a, b) => a.start - b.start);
  }

  return {
    relPath,
    fullPath,
    fps,
    width,
    height,
    totalDurationSec,
    shots,
    segments,
  };
}

function scanTimelines(projectDir) {
  const candidates = [
    'audio/zh/timeline_zh.json',
    'audio/timeline_zh.json',
    'audio/timeline_motion_zh.json',
    'audio/timeline.json',
    'mh/src/timeline.json',
    'src/timeline.json',
    'timeline.json',
    'audio/en/timeline_en.json',
    'audio/timeline_motion_en.json',
    'audio/timeline_en.json',
    'web/timeline.json',
  ];

  const found = [];
  const seen = new Set();

  for (const rel of candidates) {
    const full = path.join(projectDir, rel);
    const normKey = full.toLowerCase();
    if (seen.has(normKey)) continue;
    const st = safeStat(full);
    if (!st || !st.isFile()) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(full, 'utf8'));
      const parsed = normalizeTimeline(raw, rel, full);
      if (parsed && parsed.segments.length > 0) {
        seen.add(normKey);
        found.push(parsed);
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  return found;
}

function resolveProjectInput(inputPath) {
  if (!inputPath || typeof inputPath !== 'string') {
    throw new Error('缺少项目路径');
  }
  const cleaned = inputPath.trim().replace(/^["']|["']$/g, '');
  const resolved = path.resolve(cleaned);
  const st = safeStat(resolved);
  if (!st) {
    throw new Error(`路径不存在: ${resolved}`);
  }

  if (st.isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    if (!VIDEO_EXTS.has(ext)) {
      throw new Error(`不支持的文件类型: ${ext}`);
    }
    const projectDir = path.dirname(resolved);
    return {
      projectDir,
      preferredVideoRel: path.basename(resolved),
      isDirectFile: true,
    };
  }

  return {
    projectDir: resolved,
    preferredVideoRel: null,
    isDirectFile: false,
  };
}

function inspectProject(inputPath) {
  const { projectDir, preferredVideoRel, isDirectFile } = resolveProjectInput(inputPath);
  const videos = scanVideos(projectDir);
  const timelines = scanTimelines(projectDir);

  if (preferredVideoRel && !videos.some((v) => v.relPath === preferredVideoRel)) {
    const full = path.join(projectDir, preferredVideoRel);
    const st = safeStat(full);
    if (st) {
      videos.unshift({
        relPath: preferredVideoRel,
        fullPath: full,
        name: path.basename(full),
        size: st.size,
        mtimeMs: st.mtimeMs,
        priority: 200,
      });
    }
  }

  return {
    name: path.basename(projectDir),
    projectDir,
    isDirectFile,
    preferredVideoRel: preferredVideoRel || (videos[0] ? videos[0].relPath : null),
    videos,
    timelines: timelines.map((t) => ({
      relPath: t.relPath,
      fps: t.fps,
      width: t.width,
      height: t.height,
      totalDurationSec: t.totalDurationSec,
      segmentCount: t.segments.length,
    })),
    activeTimeline: timelines[0] || null,
  };
}

module.exports = {
  DEFAULT_PROJECTS_ROOT,
  listProjects,
  inspectProject,
  scanVideos,
  scanTimelines,
  resolveProjectInput,
};
