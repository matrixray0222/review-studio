'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const {
  DEFAULT_PROJECTS_ROOT,
  listProjects,
  inspectProject,
  scanTimelines,
  resolveProjectInput,
} = require('./lib/scanner');
const {
  readMarkersStore,
  createMarker,
  updateMarker,
  deleteMarker,
  pruneResolvedMarkers,
  buildAiPrompt,
} = require('./lib/markers');

const PUBLIC_DIR = path.join(__dirname, 'public');

function parsePort() {
  const arg = process.argv.find((a) => a.startsWith('--port='));
  if (arg) {
    const p = parseInt(arg.split('=')[1], 10);
    if (Number.isFinite(p) && p > 0) return p;
  }
  const envPort = parseInt(process.env.PORT || '', 10);
  if (Number.isFinite(envPort) && envPort > 0) return envPort;
  return 4310;
}

const PORT = parsePort();
const HOST = process.env.HOST || '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 40 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(new Error(`JSON 解析失败: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

function isPathInside(parentDir, targetPath) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function serveVideoStream(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: '视频文件不存在' });
      return;
    }
  } catch {
    sendJson(res, 404, { error: '视频文件不存在' });
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }

    let start = match[1] ? parseInt(match[1], 10) : 0;
    let end = match[2] ? parseInt(match[2], 10) : fileSize - 1;

    if (!match[1] && match[2]) {
      const suffix = parseInt(match[2], 10);
      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    }

    if (start >= fileSize || end >= fileSize || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      res.end();
      return;
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });

    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  }
}

function serveStaticFile(res, filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404);
    res.end('Not Found');
  }
}

async function handleApi(req, res, parsedUrl) {
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      name: 'review-studio',
      pid: process.pid,
      port: PORT,
      projectsRoot: DEFAULT_PROJECTS_ROOT,
      uptimeSec: Math.round(process.uptime()),
    });
  }

  if (pathname === '/api/projects' && method === 'GET') {
    const root = parsedUrl.searchParams.get('root') || DEFAULT_PROJECTS_ROOT;
    const projects = listProjects(root);
    return sendJson(res, 200, { projectsRoot: root, projects });
  }

  if (pathname === '/api/project' && method === 'GET') {
    const projectPath = parsedUrl.searchParams.get('path');
    const info = inspectProject(projectPath);
    const { store } = pruneResolvedMarkers(info.projectDir);
    return sendJson(res, 200, { ...info, markersStore: store });
  }

  if (pathname === '/api/timeline' && method === 'GET') {
    const projectPath = parsedUrl.searchParams.get('project');
    const rel = parsedUrl.searchParams.get('rel');
    const { projectDir } = resolveProjectInput(projectPath);
    const timelines = scanTimelines(projectDir);
    const matched = rel ? timelines.find((t) => t.relPath === rel) : timelines[0];
    return sendJson(res, 200, { timeline: matched || null });
  }

  if (pathname === '/api/video' && method === 'GET') {
    const projectPath = parsedUrl.searchParams.get('project');
    const rel = parsedUrl.searchParams.get('rel');
    if (!projectPath || !rel) {
      return sendJson(res, 400, { error: '缺少 project 或 rel 参数' });
    }
    const { projectDir } = resolveProjectInput(projectPath);
    const full = path.resolve(projectDir, rel);
    if (!isPathInside(projectDir, full)) {
      return sendJson(res, 403, { error: '非法路径' });
    }
    return serveVideoStream(req, res, full);
  }

  if (pathname === '/api/shot' && method === 'GET') {
    const projectPath = parsedUrl.searchParams.get('project');
    const file = parsedUrl.searchParams.get('file');
    if (!projectPath || !file) {
      return sendJson(res, 400, { error: '缺少参数' });
    }
    const { projectDir } = resolveProjectInput(projectPath);
    const safeName = path.basename(file);
    const full = path.join(projectDir, '.review', 'shots', safeName);
    return serveStaticFile(res, full);
  }

  if (pathname === '/api/markers' && method === 'GET') {
    const projectPath = parsedUrl.searchParams.get('project');
    const { projectDir } = resolveProjectInput(projectPath);
    const { store } = pruneResolvedMarkers(projectDir);
    return sendJson(res, 200, store);
  }

  if (pathname === '/api/markers' && method === 'POST') {
    const body = await readJsonBody(req);
    const { projectDir } = resolveProjectInput(body.projectDir || body.project);
    const result = createMarker(projectDir, body);
    return sendJson(res, 201, result);
  }

  const markerIdMatch = /^\/api\/markers\/([^/]+)$/.exec(pathname);
  if (markerIdMatch && method === 'PATCH') {
    const id = decodeURIComponent(markerIdMatch[1]);
    const body = await readJsonBody(req);
    const { projectDir } = resolveProjectInput(body.projectDir || body.project);
    const result = updateMarker(projectDir, id, body);
    return sendJson(res, 200, result);
  }

  if (markerIdMatch && method === 'DELETE') {
    const id = decodeURIComponent(markerIdMatch[1]);
    const projectPath = parsedUrl.searchParams.get('project');
    const { projectDir } = resolveProjectInput(projectPath);
    const result = deleteMarker(projectDir, id);
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/prompt' && method === 'GET') {
    const projectPath = parsedUrl.searchParams.get('project');
    const id = parsedUrl.searchParams.get('id') || null;
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'zh';
    const { projectDir } = resolveProjectInput(projectPath);
    const store = readMarkersStore(projectDir);
    const prompt = buildAiPrompt(projectDir, store.markers, id, lang);
    return sendJson(res, 200, { prompt });
  }

  return sendJson(res, 404, { error: 'API 路由不存在' });
}

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);

    if (parsedUrl.pathname.startsWith('/api/')) {
      await handleApi(req, res, parsedUrl);
      return;
    }

    let reqPath = parsedUrl.pathname === '/' ? '/index.html' : parsedUrl.pathname;
    reqPath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
    const full = path.join(PUBLIC_DIR, reqPath);
    if (!isPathInside(PUBLIC_DIR, full)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    serveStaticFile(res, full);
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || '服务器内部错误' });
    } else {
      res.end();
    }
  }
});

process.on('uncaughtException', (err) => {
  console.error('[Review Studio] uncaughtException:', err);
});

process.on('unhandledRejection', (err) => {
  console.error('[Review Studio] unhandledRejection:', err);
});

server.listen(PORT, HOST, () => {
  console.log(`[Review Studio] running at http://${HOST}:${PORT}`);
  console.log(`[Review Studio] projects root: ${DEFAULT_PROJECTS_ROOT}`);
});
