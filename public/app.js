(() => {
  'use strict';

  const state = {
    projects: [],
    projectDir: null,
    projectInfo: null,
    videoRelPath: null,
    timeline: null,
    markers: [],
    markersUpdatedAt: null,
    fps: 60,
    safeArea: 'none',
    filter: 'all',
    selectedMarkerId: null,
    editingMarkerId: null,
    selectedCategory: '布局/叠字',
    // Draft annotation on canvas (in video native pixel coords + normalized)
    draft: null, // { type: 'box'|'point', regionPx, regionNorm, pointPx, pointNorm }
    isDrawing: false,
    drawStart: null, // { cx, cy } in canvas display coords
    drawCurrent: null,
    lightboxMarker: null,
    lightboxMode: 'annotated',
  };

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const el = {
    healthDot: $('healthDot'),
    projectSelect: $('projectSelect'),
    openCustomPathBtn: $('openCustomPathBtn'),
    videoSelect: $('videoSelect'),
    timelineSelectWrap: $('timelineSelectWrap'),
    timelineSelect: $('timelineSelect'),
    reloadProjectBtn: $('reloadProjectBtn'),
    copyAllAiBtn: $('copyAllAiBtn'),
    copyAllAiLabel: $('copyAllAiLabel'),
    copyAllAiBtnBottom: $('copyAllAiBtnBottom'),

    stageViewport: $('stageViewport'),
    stageMediaBox: $('stageMediaBox'),
    video: $('videoPlayer'),
    canvas: $('overlayCanvas'),
    stageEmpty: $('stageEmpty'),
    coordHud: $('coordHud'),

    prevSegBtn: $('prevSegBtn'),
    nextSegBtn: $('nextSegBtn'),
    currentSegBadge: $('currentSegBadge'),
    currentShotBadge: $('currentShotBadge'),
    currentSubText: $('currentSubText'),
    currentSegTime: $('currentSegTime'),

    scrubberWrap: $('scrubberWrap'),
    scrubberTrack: $('scrubberTrack'),
    scrubberSegments: $('scrubberSegments'),
    scrubberProgress: $('scrubberProgress'),
    scrubberPins: $('scrubberPins'),
    scrubberThumb: $('scrubberThumb'),
    scrubberTip: $('scrubberTip'),

    playPauseBtn: $('playPauseBtn'),
    stepBack10Btn: $('stepBack10Btn'),
    stepBack1Btn: $('stepBack1Btn'),
    stepFwd1Btn: $('stepFwd1Btn'),
    stepFwd10Btn: $('stepFwd10Btn'),
    timecodeNow: $('timecodeNow'),
    timecodeTotal: $('timecodeTotal'),
    frameCounter: $('frameCounter'),
    fpsSelect: $('fpsSelect'),
    speedSelect: $('speedSelect'),
    safeAreaSelect: $('safeAreaSelect'),
    muteBtn: $('muteBtn'),
    volumeSlider: $('volumeSlider'),

    composerTitle: $('composerTitle'),
    clearDraftBtn: $('clearDraftBtn'),
    cancelEditBtn: $('cancelEditBtn'),
    draftTimeChip: $('draftTimeChip'),
    draftRegionChip: $('draftRegionChip'),
    endTimeInput: $('endTimeInput'),
    setEndTimeBtn: $('setEndTimeBtn'),
    clearEndTimeBtn: $('clearEndTimeBtn'),
    categoryPills: $('categoryPills'),
    commentInput: $('commentInput'),
    submitMarkerBtn: $('submitMarkerBtn'),

    filterTabs: $('filterTabs'),
    countAll: $('countAll'),
    countOpen: $('countOpen'),
    countResolved: $('countResolved'),
    refreshMarkersBtn: $('refreshMarkersBtn'),
    markersList: $('markersList'),

    customPathModal: $('customPathModal'),
    customPathInput: $('customPathInput'),
    closeCustomPathBtn: $('closeCustomPathBtn'),
    cancelCustomPathBtn: $('cancelCustomPathBtn'),
    confirmCustomPathBtn: $('confirmCustomPathBtn'),

    lightboxModal: $('lightboxModal'),
    lightboxTitle: $('lightboxTitle'),
    lightboxAnnotatedBtn: $('lightboxAnnotatedBtn'),
    lightboxCleanBtn: $('lightboxCleanBtn'),
    closeLightboxBtn: $('closeLightboxBtn'),
    lightboxImg: $('lightboxImg'),

    toast: $('toast'),
  };

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2400);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `请求失败 (${res.status})`);
    }
    return data;
  }

  function formatTimecode(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = s - mins * 60;
    return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
  }

  function getCurrentFrame() {
    return Math.round((el.video.currentTime || 0) * state.fps);
  }

  function nextMarkerIdPreview() {
    let maxNum = 0;
    for (const m of state.markers) {
      const match = /^M(\d+)$/i.exec(String(m.id || ''));
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return `M${String(maxNum + 1).padStart(3, '0')}`;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // fallback below
      }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  // ==================== Project & Video Loading ====================

  async function loadProjectsList(selectPathAfter = null) {
    try {
      const data = await api('/api/projects');
      state.projects = data.projects || [];
      el.healthDot.classList.remove('offline');
      renderProjectSelect();

      const urlProject = new URLSearchParams(window.location.search).get('project');
      let resolvedUrlTarget = null;
      if (urlProject) {
        const byName = state.projects.find(
          (p) => p.name.toLowerCase() === urlProject.trim().toLowerCase()
        );
        resolvedUrlTarget = byName ? byName.path : urlProject.trim();
      }

      const target =
        selectPathAfter ||
        resolvedUrlTarget ||
        state.projectDir ||
        localStorage.getItem('reviewStudio.lastProject') ||
        (state.projects[0] ? state.projects[0].path : null);

      if (target) {
        await openProject(target);
      }
    } catch (err) {
      el.healthDot.classList.add('offline');
      showToast(`扫描项目失败: ${err.message}`);
    }
  }

  function renderProjectSelect() {
    el.projectSelect.innerHTML = '';
    if (state.projects.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '（未发现项目，请点击“任意路径…”）';
      el.projectSelect.appendChild(opt);
      return;
    }

    let hasCurrent = false;
    for (const p of state.projects) {
      const opt = document.createElement('option');
      opt.value = p.path;
      const badge = p.markerCounts && p.markerCounts.open > 0 ? ` [${p.markerCounts.open}待处理]` : '';
      opt.textContent = `${p.name}${badge}`;
      if (state.projectDir && p.path.toLowerCase() === state.projectDir.toLowerCase()) {
        opt.selected = true;
        hasCurrent = true;
      }
      el.projectSelect.appendChild(opt);
    }

    if (state.projectDir && !hasCurrent) {
      const opt = document.createElement('option');
      opt.value = state.projectDir;
      opt.textContent = `[自定义] ${state.projectInfo ? state.projectInfo.name : state.projectDir}`;
      opt.selected = true;
      el.projectSelect.prepend(opt);
    }
  }

  async function openProject(inputPath) {
    try {
      const info = await api(`/api/project?path=${encodeURIComponent(inputPath)}`);
      state.projectInfo = info;
      state.projectDir = info.projectDir;
      state.timeline = info.activeTimeline || null;
      state.markers = (info.markersStore && info.markersStore.markers) || [];
      state.markersUpdatedAt = info.markersStore ? info.markersStore.updatedAt : null;
      state.selectedMarkerId = null;
      state.editingMarkerId = null;
      clearDraft();
      localStorage.setItem('reviewStudio.lastProject', info.projectDir);

      renderProjectSelect();
      renderVideoSelect();
      renderTimelineSelect();

      if (state.timeline && state.timeline.fps) {
        setFps(state.timeline.fps);
      }

      if (info.preferredVideoRel) {
        loadVideo(info.preferredVideoRel);
      } else {
        el.video.removeAttribute('src');
        el.video.style.display = 'none';
        el.canvas.style.display = 'none';
        el.stageEmpty.style.display = 'block';
        el.stageEmpty.querySelector('.stage-empty-title').textContent = '该项目目录下未找到 MP4 视频';
      }

      renderMarkers();
      renderScrubberSegments();
      renderScrubberPins();
      updateSubtitleBar();
      updateComposerMeta();
    } catch (err) {
      showToast(`打开项目失败: ${err.message}`);
    }
  }

  function renderVideoSelect() {
    el.videoSelect.innerHTML = '';
    const videos = (state.projectInfo && state.projectInfo.videos) || [];
    if (videos.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '（无视频）';
      el.videoSelect.appendChild(opt);
      return;
    }
    for (const v of videos) {
      const opt = document.createElement('option');
      opt.value = v.relPath;
      const mb = (v.size / (1024 * 1024)).toFixed(1);
      opt.textContent = `${v.relPath} (${mb}MB)`;
      if (v.relPath === state.projectInfo.preferredVideoRel) opt.selected = true;
      el.videoSelect.appendChild(opt);
    }
  }

  function renderTimelineSelect() {
    const tls = (state.projectInfo && state.projectInfo.timelines) || [];
    if (tls.length <= 1) {
      el.timelineSelectWrap.style.display = 'none';
      return;
    }
    el.timelineSelectWrap.style.display = 'flex';
    el.timelineSelect.innerHTML = '';
    for (const t of tls) {
      const opt = document.createElement('option');
      opt.value = t.relPath;
      opt.textContent = `${t.relPath} (${t.segmentCount}段)`;
      if (state.timeline && t.relPath === state.timeline.relPath) opt.selected = true;
      el.timelineSelect.appendChild(opt);
    }
  }

  function loadVideo(relPath) {
    state.videoRelPath = relPath;
    el.videoSelect.value = relPath;
    const url = `/api/video?project=${encodeURIComponent(state.projectDir)}&rel=${encodeURIComponent(relPath)}&_t=${Date.now()}`;
    el.stageEmpty.style.display = 'none';
    el.video.style.display = 'block';
    el.canvas.style.display = 'block';
    el.video.src = url;
    el.video.playbackRate = Number(el.speedSelect.value) || 1;
    el.video.load();
  }

  function setFps(fps) {
    const valid = [24, 25, 30, 60];
    const rounded = Math.round(Number(fps) || 60);
    state.fps = rounded;
    if (!valid.includes(rounded)) {
      const opt = document.createElement('option');
      opt.value = String(rounded);
      opt.textContent = String(rounded);
      el.fpsSelect.appendChild(opt);
    }
    el.fpsSelect.value = String(rounded);
  }

  // ==================== Stage Layout & Canvas Overlay ====================

  function layoutMediaBox() {
    const vw = el.video.videoWidth;
    const vh = el.video.videoHeight;
    if (!vw || !vh) return;

    const boxW = el.stageMediaBox.clientWidth;
    const boxH = el.stageMediaBox.clientHeight;
    if (!boxW || !boxH) return;

    const videoAspect = vw / vh;
    const boxAspect = boxW / boxH;

    let renderW, renderH;
    if (boxAspect > videoAspect) {
      renderH = boxH;
      renderW = Math.round(renderH * videoAspect);
    } else {
      renderW = boxW;
      renderH = Math.round(renderW / videoAspect);
    }

    const left = Math.round((boxW - renderW) / 2);
    const top = Math.round((boxH - renderH) / 2);

    el.video.style.width = `${renderW}px`;
    el.video.style.height = `${renderH}px`;
    el.video.style.left = `${left}px`;
    el.video.style.top = `${top}px`;

    el.canvas.style.width = `${renderW}px`;
    el.canvas.style.height = `${renderH}px`;
    el.canvas.style.left = `${left}px`;
    el.canvas.style.top = `${top}px`;

    const dpr = window.devicePixelRatio || 1;
    el.canvas.width = Math.max(1, Math.round(renderW * dpr));
    el.canvas.height = Math.max(1, Math.round(renderH * dpr));

    renderOverlay();
  }

  function drawSafeArea(ctx, w, h, vw, vh) {
    if (state.safeArea === 'none') return;
    ctx.save();

    if (state.safeArea === '16x9') {
      // Chart upper limit y=850 (of 1080), subtitle baseline y=975 (of 1080)
      const y850 = (850 / 1080) * h;
      const y975 = (975 / 1080) * h;

      // Subtle 5% margin
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);

      // y=850 line
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(0, y850);
      ctx.lineTo(w, y850);
      ctx.stroke();

      // y=975 line
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.beginPath();
      ctx.moveTo(0, y975);
      ctx.lineTo(w, y975);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = '12px ui-monospace, Consolas, monospace';
      ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
      ctx.fillText('图表安全上限 y=850', 10, y850 - 5);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
      ctx.fillText('字幕基线 y=975', 10, y975 - 5);
    } else if (state.safeArea === '9x16') {
      // y <= 1400 (of 1920), x <= 920 (of 1080)
      const y1400 = (1400 / 1920) * h;
      const x920 = (920 / 1080) * w;

      // Danger zones
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.fillRect(0, y1400, w, h - y1400);
      ctx.fillRect(x920, 0, w - x920, y1400);

      ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(0, y1400);
      ctx.lineTo(w, y1400);
      ctx.moveTo(x920, 0);
      ctx.lineTo(x920, h);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = '12px ui-monospace, Consolas, monospace';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('三端字幕安全区 y<=1400', 8, y1400 - 6);
      ctx.save();
      ctx.translate(x920 - 6, 14);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'right';
      ctx.fillText('右侧避让 x<=920', 0, 0);
      ctx.restore();
    } else if (state.safeArea === 'thirds') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo((w * i) / 3, 0);
        ctx.lineTo((w * i) / 3, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, (h * i) / 3);
        ctx.lineTo(w, (h * i) / 3);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawAnnotationShape(ctx, w, h, ann, label, color = '#ef4444', isDashed = false) {
    ctx.save();
    if (ann.regionNorm && ann.regionNorm.w > 0 && ann.regionNorm.h > 0) {
      const rx = ann.regionNorm.x * w;
      const ry = ann.regionNorm.y * h;
      const rw = ann.regionNorm.w * w;
      const rh = ann.regionNorm.h * h;

      ctx.fillStyle = color === '#22c55e' ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.14)';
      ctx.fillRect(rx, ry, rw, rh);

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      if (isDashed) ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);

      if (label) {
        drawLabelTag(ctx, rx, Math.max(22, ry - 6), label, color);
      }
    } else if (ann.pointNorm) {
      const px = ann.pointNorm.x * w;
      const py = ann.pointNorm.y * h;

      ctx.strokeStyle = color;
      ctx.fillStyle = color === '#22c55e' ? 'rgba(34, 197, 94, 0.25)' : 'rgba(239, 68, 68, 0.25)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fill();

      // Crosshair lines
      ctx.beginPath();
      ctx.moveTo(px - 22, py);
      ctx.lineTo(px - 8, py);
      ctx.moveTo(px + 8, py);
      ctx.lineTo(px + 22, py);
      ctx.moveTo(px, py - 22);
      ctx.lineTo(px, py - 8);
      ctx.moveTo(px, py + 8);
      ctx.lineTo(px, py + 22);
      ctx.stroke();

      if (label) {
        drawLabelTag(ctx, px + 18, Math.max(22, py - 10), label, color);
      }
    }
    ctx.restore();
  }

  function drawLabelTag(ctx, x, y, text, bgColor) {
    ctx.save();
    ctx.font = 'bold 12px ui-monospace, Consolas, monospace';
    const padX = 6;
    const tw = ctx.measureText(text).width + padX * 2;
    const th = 20;
    const drawX = Math.max(2, x);
    const drawY = Math.max(th + 2, y);

    ctx.fillStyle = bgColor;
    ctx.fillRect(drawX, drawY - th, tw, th);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, drawX + padX, drawY - 5);
    ctx.restore();
  }

  function renderOverlay() {
    const ctx = el.canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = el.canvas.width / dpr;
    const h = el.canvas.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const vw = el.video.videoWidth || 1920;
    const vh = el.video.videoHeight || 1080;

    drawSafeArea(ctx, w, h, vw, vh);

    // Draw selected marker if near current time (or always when selected)
    if (state.selectedMarkerId) {
      const m = state.markers.find((x) => x.id === state.selectedMarkerId);
      if (m) {
        const color = m.status === 'resolved' ? '#22c55e' : '#ef4444';
        drawAnnotationShape(ctx, w, h, m, m.id, color, false);
      }
    }

    // Draw in-progress drag box
    if (state.isDrawing && state.drawStart && state.drawCurrent) {
      const x1 = Math.min(state.drawStart.cx, state.drawCurrent.cx);
      const y1 = Math.min(state.drawStart.cy, state.drawCurrent.cy);
      const rw = Math.abs(state.drawCurrent.cx - state.drawStart.cx);
      const rh = Math.abs(state.drawCurrent.cy - state.drawStart.cy);

      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.fillRect(x1, y1, rw, rh);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x1, y1, rw, rh);
      ctx.setLineDash([]);
    } else if (state.draft) {
      drawAnnotationShape(ctx, w, h, state.draft, nextMarkerIdPreview(), '#ef4444', true);
    }

    ctx.restore();
  }

  // ==================== Canvas Pointer Events ====================

  function getCanvasCoords(e) {
    const rect = el.canvas.getBoundingClientRect();
    const cx = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const cy = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    return { cx, cy, cw: rect.width, ch: rect.height };
  }

  el.canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !el.video.videoWidth) return;
    el.canvas.setPointerCapture(e.pointerId);
    if (!el.video.paused) el.video.pause();

    state.selectedMarkerId = null;
    state.isDrawing = true;
    const pt = getCanvasCoords(e);
    state.drawStart = pt;
    state.drawCurrent = pt;
    renderOverlay();
  });

  el.canvas.addEventListener('pointermove', (e) => {
    if (!state.isDrawing) return;
    const pt = getCanvasCoords(e);
    state.drawCurrent = pt;

    const vw = el.video.videoWidth;
    const vh = el.video.videoHeight;
    const x1 = Math.round((Math.min(state.drawStart.cx, pt.cx) / pt.cw) * vw);
    const y1 = Math.round((Math.min(state.drawStart.cy, pt.cy) / pt.ch) * vh);
    const x2 = Math.round((Math.max(state.drawStart.cx, pt.cx) / pt.cw) * vw);
    const y2 = Math.round((Math.max(state.drawStart.cy, pt.cy) / pt.ch) * vh);

    el.coordHud.style.display = 'block';
    el.coordHud.textContent = `框选 x:${x1}..${x2}, y:${y1}..${y2} (${x2 - x1}×${y2 - y1})`;
    renderOverlay();
  });

  el.canvas.addEventListener('pointerup', (e) => {
    if (!state.isDrawing) return;
    state.isDrawing = false;
    el.coordHud.style.display = 'none';

    const pt = getCanvasCoords(e);
    const dx = Math.abs(pt.cx - state.drawStart.cx);
    const dy = Math.abs(pt.cy - state.drawStart.cy);
    const vw = el.video.videoWidth;
    const vh = el.video.videoHeight;

    if (dx > 6 || dy > 6) {
      const rx = Math.min(state.drawStart.cx, pt.cx) / pt.cw;
      const ry = Math.min(state.drawStart.cy, pt.cy) / pt.ch;
      const rw = Math.abs(pt.cx - state.drawStart.cx) / pt.cw;
      const rh = Math.abs(pt.cy - state.drawStart.cy) / pt.ch;
      state.draft = {
        type: 'box',
        regionNorm: {
          x: Number(rx.toFixed(4)),
          y: Number(ry.toFixed(4)),
          w: Number(rw.toFixed(4)),
          h: Number(rh.toFixed(4)),
        },
        regionPx: {
          x: Math.round(rx * vw),
          y: Math.round(ry * vh),
          w: Math.round(rw * vw),
          h: Math.round(rh * vh),
        },
        pointNorm: null,
        pointPx: null,
      };
    } else {
      const nx = pt.cx / pt.cw;
      const ny = pt.cy / pt.ch;
      state.draft = {
        type: 'point',
        regionNorm: null,
        regionPx: null,
        pointNorm: {
          x: Number(nx.toFixed(4)),
          y: Number(ny.toFixed(4)),
        },
        pointPx: {
          x: Math.round(nx * vw),
          y: Math.round(ny * vh),
        },
      };
    }

    state.drawStart = null;
    state.drawCurrent = null;
    updateComposerMeta();
    renderOverlay();
    el.commentInput.focus();
  });

  function clearDraft() {
    state.draft = null;
    el.clearDraftBtn.style.display = 'none';
    updateComposerMeta();
    renderOverlay();
  }

  // ==================== Screenshot Capture ====================

  function captureShots(markerIdLabel) {
    const vw = el.video.videoWidth;
    const vh = el.video.videoHeight;
    if (!vw || !vh) return { cleanImage: null, annotatedImage: null };

    // Keep native resolution up to 1920px wide for crisp AI inspection
    const scale = vw > 1920 ? 1920 / vw : 1;
    const cw = Math.round(vw * scale);
    const ch = Math.round(vh * scale);

    const off = document.createElement('canvas');
    off.width = cw;
    off.height = ch;
    const ctx = off.getContext('2d');
    ctx.drawImage(el.video, 0, 0, cw, ch);
    const cleanImage = off.toDataURL('image/png');

    // Draw bold annotation onto copy
    if (state.draft && state.draft.regionNorm) {
      const { x, y, w, h } = state.draft.regionNorm;
      const rx = x * cw;
      const ry = y * ch;
      const rw = w * cw;
      const rh = h * ch;

      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.fillRect(rx, ry, rw, rh);

      ctx.strokeStyle = '#ff2b2b';
      ctx.lineWidth = Math.max(4, Math.round(cw / 320));
      ctx.strokeRect(rx, ry, rw, rh);

      drawShotBadge(ctx, rx, Math.max(42, ry - 8), markerIdLabel, cw);
    } else if (state.draft && state.draft.pointNorm) {
      const px = state.draft.pointNorm.x * cw;
      const py = state.draft.pointNorm.y * ch;
      const r = Math.max(20, Math.round(cw / 70));

      ctx.strokeStyle = '#ff2b2b';
      ctx.fillStyle = 'rgba(255, 43, 43, 0.25)';
      ctx.lineWidth = Math.max(4, Math.round(cw / 320));
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ff2b2b';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(6, r / 3.5), 0, Math.PI * 2);
      ctx.fill();

      // Arrow pointing to target
      const ax = px + r * 2.4;
      const ay = py - r * 2.0;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(px + r * 0.9, py - r * 0.7);
      ctx.stroke();

      drawShotBadge(ctx, Math.min(cw - 120, px + r + 10), Math.max(42, py - r - 6), markerIdLabel, cw);
    } else {
      // Full-frame marker badge in top-left
      drawShotBadge(ctx, 24, 62, `${markerIdLabel} · FULL FRAME`, cw);
    }

    const annotatedImage = off.toDataURL('image/png');
    return { cleanImage, annotatedImage };
  }

  function drawShotBadge(ctx, x, y, text, cw) {
    const fontSize = Math.max(20, Math.round(cw / 64));
    ctx.save();
    ctx.font = `bold ${fontSize}px ui-monospace, Consolas, sans-serif`;
    const padX = Math.round(fontSize * 0.5);
    const tw = ctx.measureText(text).width + padX * 2;
    const th = Math.round(fontSize * 1.55);
    const drawX = Math.max(8, Math.min(cw - tw - 8, x));
    const drawY = Math.max(th + 8, y);

    ctx.fillStyle = '#ef4444';
    ctx.fillRect(drawX, drawY - th, tw, th);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(drawX, drawY - th, tw, th);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, drawX + padX, drawY - Math.round(fontSize * 0.32));
    ctx.restore();
  }

  // ==================== Timeline & Subtitle Sync ====================

  function findSegmentAt(t) {
    if (!state.timeline || !state.timeline.segments) return null;
    const segs = state.timeline.segments;
    for (let i = 0; i < segs.length; i++) {
      if (t >= segs[i].start && t <= segs[i].end) return { seg: segs[i], index: i };
    }
    // Nearest previous segment if in a short pause
    for (let i = segs.length - 1; i >= 0; i--) {
      if (t >= segs[i].start && t - segs[i].end < 0.8) return { seg: segs[i], index: i };
    }
    return null;
  }

  function updateSubtitleBar() {
    const t = el.video.currentTime || 0;
    const match = findSegmentAt(t);
    if (!state.timeline || !state.timeline.segments || state.timeline.segments.length === 0) {
      el.currentSegBadge.textContent = '--';
      el.currentShotBadge.style.display = 'none';
      el.currentSubText.textContent = '未检测到时间轴字幕（仍可正常审片打标）';
      el.currentSegTime.textContent = '';
      return;
    }

    if (match) {
      const { seg } = match;
      el.currentSegBadge.textContent = seg.id;
      if (seg.shot) {
        el.currentShotBadge.style.display = 'inline-block';
        el.currentShotBadge.textContent = seg.shot;
      } else {
        el.currentShotBadge.style.display = 'none';
      }
      el.currentSubText.textContent = seg.text || '（无字幕文本）';
      el.currentSegTime.textContent = `${formatTimecode(seg.start)} - ${formatTimecode(seg.end)}`;
    } else {
      el.currentSegBadge.textContent = '间歇';
      el.currentShotBadge.style.display = 'none';
      el.currentSubText.textContent = '（当前处于段落间隙）';
      el.currentSegTime.textContent = '';
    }
  }

  function jumpSegment(delta) {
    if (!state.timeline || !state.timeline.segments || state.timeline.segments.length === 0) return;
    const segs = state.timeline.segments;
    const t = el.video.currentTime || 0;
    let idx = segs.findIndex((s) => t >= s.start && t <= s.end);
    if (idx === -1) {
      idx = segs.findIndex((s) => s.start > t);
      if (idx === -1) idx = segs.length - 1;
      else if (delta < 0) idx = Math.max(0, idx - 1);
    } else {
      idx = Math.max(0, Math.min(segs.length - 1, idx + delta));
    }
    el.video.currentTime = segs[idx].start + 0.01;
    updatePlaybackUi();
  }

  function renderScrubberSegments() {
    el.scrubberSegments.innerHTML = '';
    const dur = el.video.duration || (state.timeline && state.timeline.totalDurationSec) || 0;
    if (!dur || !state.timeline || !state.timeline.segments) return;
    for (const seg of state.timeline.segments) {
      const pct = (seg.start / dur) * 100;
      if (pct <= 0 || pct >= 100) continue;
      const tick = document.createElement('div');
      tick.className = 'scrubber-seg-tick';
      tick.style.left = `${pct}%`;
      el.scrubberSegments.appendChild(tick);
    }
  }

  function renderScrubberPins() {
    el.scrubberPins.innerHTML = '';
    const dur = el.video.duration || (state.timeline && state.timeline.totalDurationSec) || 0;
    if (!dur) return;

    for (const m of state.markers) {
      const pct = Math.max(0, Math.min(100, (m.timeSec / dur) * 100));
      const pin = document.createElement('div');
      pin.className = `scrubber-pin ${m.status === 'resolved' ? 'resolved' : ''} ${
        state.selectedMarkerId === m.id ? 'active' : ''
      }`;
      pin.style.left = `${pct}%`;
      pin.title = `${m.id} [${formatTimecode(m.timeSec)}] ${m.comment || m.category}`;
      pin.innerHTML = '<div class="scrubber-pin-head"></div><div class="scrubber-pin-stem"></div>';
      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        selectAndJumpMarker(m.id);
      });
      el.scrubberPins.appendChild(pin);
    }
  }

  // ==================== Playback & Scrubber ====================

  function updatePlaybackUi() {
    const t = el.video.currentTime || 0;
    const dur = el.video.duration || 0;
    el.timecodeNow.textContent = formatTimecode(t);
    el.timecodeTotal.textContent = formatTimecode(dur);
    el.frameCounter.textContent = `第 ${getCurrentFrame()} 帧`;

    const pct = dur > 0 ? Math.max(0, Math.min(100, (t / dur) * 100)) : 0;
    el.scrubberProgress.style.width = `${pct}%`;
    el.scrubberThumb.style.left = `${pct}%`;

    el.playPauseBtn.textContent = el.video.paused ? '▶' : '⏸';
    updateSubtitleBar();
    updateComposerMeta();
  }

  function stepFrames(deltaFrames) {
    if (!el.video.duration) return;
    if (!el.video.paused) el.video.pause();
    const dt = deltaFrames / state.fps;
    el.video.currentTime = Math.max(0, Math.min(el.video.duration, el.video.currentTime + dt));
    updatePlaybackUi();
  }

  function togglePlay() {
    if (!el.video.src) return;
    if (el.video.paused) {
      el.video.play().catch(() => {});
    } else {
      el.video.pause();
    }
  }

  let isScrubbing = false;
  function seekFromPointer(e) {
    const rect = el.scrubberTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (el.video.duration) {
      el.video.currentTime = ratio * el.video.duration;
      updatePlaybackUi();
    }
  }

  el.scrubberWrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.scrubber-pin')) return;
    isScrubbing = true;
    el.scrubberWrap.setPointerCapture(e.pointerId);
    seekFromPointer(e);
  });

  el.scrubberWrap.addEventListener('pointermove', (e) => {
    const rect = el.scrubberTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (el.video.duration) {
      const hoverT = ratio * el.video.duration;
      const segMatch = findSegmentAt(hoverT);
      el.scrubberTip.style.display = 'block';
      el.scrubberTip.style.left = `${ratio * 100}%`;
      el.scrubberTip.textContent = segMatch
        ? `${formatTimecode(hoverT)} · ${segMatch.seg.id}`
        : formatTimecode(hoverT);
    }
    if (isScrubbing) seekFromPointer(e);
  });

  el.scrubberWrap.addEventListener('pointerup', () => {
    isScrubbing = false;
  });

  el.scrubberWrap.addEventListener('pointerleave', () => {
    el.scrubberTip.style.display = 'none';
  });

  // ==================== Composer & Markers CRUD ====================

  function updateComposerMeta() {
    const t = el.video.currentTime || 0;
    const frame = getCurrentFrame();
    const match = findSegmentAt(t);
    const segPart = match ? ` · ${match.seg.id}` : '';
    el.draftTimeChip.textContent = `${formatTimecode(t)} · 第${frame}帧${segPart}`;

    if (state.draft && state.draft.regionPx) {
      const r = state.draft.regionPx;
      el.draftRegionChip.textContent = `框选区域 x:${r.x}..${r.x + r.w}, y:${r.y}..${r.y + r.h} (${r.w}×${r.h})`;
      el.draftRegionChip.classList.add('has-region');
      el.clearDraftBtn.style.display = 'inline-flex';
    } else if (state.draft && state.draft.pointPx) {
      const p = state.draft.pointPx;
      el.draftRegionChip.textContent = `画面标点 (x:${p.x}, y:${p.y})`;
      el.draftRegionChip.classList.add('has-region');
      el.clearDraftBtn.style.display = 'inline-flex';
    } else {
      el.draftRegionChip.textContent = '全画幅（可在视频上拖拽画框或单击标点）';
      el.draftRegionChip.classList.remove('has-region');
      el.clearDraftBtn.style.display = 'none';
    }
  }

  function selectCategory(cat) {
    state.selectedCategory = cat;
    el.categoryPills.querySelectorAll('.cat-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cat === cat);
    });
  }

  function startEditMarker(marker) {
    state.editingMarkerId = marker.id;
    el.composerTitle.textContent = `编辑标记 ${marker.id}`;
    el.cancelEditBtn.style.display = 'inline-flex';
    el.submitMarkerBtn.textContent = '更新标记';
    el.commentInput.value = marker.comment || '';
    el.endTimeInput.value = marker.endTimeSec !== null && marker.endTimeSec !== undefined ? marker.endTimeSec : '';
    selectCategory(marker.category || '其他');
    el.commentInput.focus();
  }

  function cancelEditMarker() {
    state.editingMarkerId = null;
    el.composerTitle.textContent = '新增审片标记';
    el.cancelEditBtn.style.display = 'none';
    el.submitMarkerBtn.textContent = '保存标记';
    el.commentInput.value = '';
    el.endTimeInput.value = '';
  }

  async function submitMarker() {
    if (!state.projectDir) {
      showToast('请先选择项目');
      return;
    }

    const comment = el.commentInput.value.trim();
    const endTimeRaw = el.endTimeInput.value.trim();
    const endTimeSec = endTimeRaw !== '' ? Number(endTimeRaw) : null;

    if (state.editingMarkerId) {
      try {
        el.submitMarkerBtn.disabled = true;
        const res = await api(`/api/markers/${encodeURIComponent(state.editingMarkerId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectDir: state.projectDir,
            category: state.selectedCategory,
            comment,
            endTimeSec,
          }),
        });
        state.markers = res.store.markers;
        state.markersUpdatedAt = res.store.updatedAt;
        cancelEditMarker();
        renderMarkers();
        renderScrubberPins();
        showToast(`已更新标记 ${res.marker.id}`);
      } catch (err) {
        showToast(`更新失败: ${err.message}`);
      } finally {
        el.submitMarkerBtn.disabled = false;
      }
      return;
    }

    if (!comment && !state.draft) {
      showToast('请先输入修改意见或在画面上画框/标点');
      el.commentInput.focus();
      return;
    }

    try {
      el.submitMarkerBtn.disabled = true;
      if (!el.video.paused) el.video.pause();

      const previewId = nextMarkerIdPreview();
      const shots = captureShots(previewId);
      const t = el.video.currentTime || 0;
      const segMatch = findSegmentAt(t);

      const payload = {
        projectDir: state.projectDir,
        videoRelPath: state.videoRelPath || '',
        timeSec: t,
        endTimeSec,
        fps: state.fps,
        frame: getCurrentFrame(),
        videoWidth: el.video.videoWidth || null,
        videoHeight: el.video.videoHeight || null,
        segmentId: segMatch ? segMatch.seg.id : null,
        segmentText: segMatch ? segMatch.seg.text : '',
        category: state.selectedCategory,
        comment,
        annotationType: state.draft ? state.draft.type : 'frame',
        regionPx: state.draft ? state.draft.regionPx : null,
        regionNorm: state.draft ? state.draft.regionNorm : null,
        pointPx: state.draft ? state.draft.pointPx : null,
        pointNorm: state.draft ? state.draft.pointNorm : null,
        cleanImage: shots.cleanImage,
        annotatedImage: shots.annotatedImage,
      };

      const res = await api('/api/markers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      state.markers = res.store.markers;
      state.markersUpdatedAt = res.store.updatedAt;
      state.selectedMarkerId = res.marker.id;
      el.commentInput.value = '';
      el.endTimeInput.value = '';
      clearDraft();
      renderMarkers();
      renderScrubberPins();
      renderOverlay();
      showToast(`已保存 ${res.marker.id} 并自动抓帧存图`);
    } catch (err) {
      showToast(`保存失败: ${err.message}`);
    } finally {
      el.submitMarkerBtn.disabled = false;
    }
  }

  async function toggleMarkerStatus(marker) {
    const nextStatus = marker.status === 'resolved' ? 'open' : 'resolved';
    try {
      const res = await api(`/api/markers/${encodeURIComponent(marker.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectDir: state.projectDir,
          status: nextStatus,
        }),
      });
      state.markers = res.store.markers;
      state.markersUpdatedAt = res.store.updatedAt;
      renderMarkers();
      renderScrubberPins();
      renderOverlay();
      showToast(`${marker.id} 已切换为${nextStatus === 'resolved' ? '已解决' : '待处理'}`);
    } catch (err) {
      showToast(`更新状态失败: ${err.message}`);
    }
  }

  async function removeMarker(marker) {
    if (!confirm(`确定删除标记 ${marker.id} 及其截图吗？`)) return;
    try {
      const res = await api(
        `/api/markers/${encodeURIComponent(marker.id)}?project=${encodeURIComponent(state.projectDir)}`,
        { method: 'DELETE' }
      );
      state.markers = res.store.markers;
      state.markersUpdatedAt = res.store.updatedAt;
      if (state.selectedMarkerId === marker.id) state.selectedMarkerId = null;
      if (state.editingMarkerId === marker.id) cancelEditMarker();
      renderMarkers();
      renderScrubberPins();
      renderOverlay();
      showToast(`已删除 ${marker.id}`);
    } catch (err) {
      showToast(`删除失败: ${err.message}`);
    }
  }

  function selectAndJumpMarker(id) {
    const m = state.markers.find((x) => x.id === id);
    if (!m) return;
    state.selectedMarkerId = id;
    if (el.video.duration) {
      el.video.pause();
      el.video.currentTime = Math.max(0, Math.min(el.video.duration, m.timeSec));
    }
    renderMarkers();
    renderScrubberPins();
    renderOverlay();
  }

  function formatLocationShort(m) {
    if (m.regionPx && m.regionPx.w > 0) {
      const r = m.regionPx;
      return `区域(x:${r.x}..${r.x + r.w}, y:${r.y}..${r.y + r.h})`;
    }
    if (m.pointPx) {
      return `标点(x:${m.pointPx.x}, y:${m.pointPx.y})`;
    }
    return '全画幅';
  }

  function renderMarkers() {
    const all = state.markers;
    const openCount = all.filter((m) => m.status !== 'resolved').length;
    const resolvedCount = all.length - openCount;

    el.countAll.textContent = String(all.length);
    el.countOpen.textContent = String(openCount);
    el.countResolved.textContent = String(resolvedCount);

    const label = `一键复制给 AI（${openCount} 条待处理）`;
    el.copyAllAiLabel.textContent = label;
    el.copyAllAiBtnBottom.textContent = label;
    el.copyAllAiBtn.disabled = openCount === 0;
    el.copyAllAiBtnBottom.disabled = openCount === 0;

    const filtered = all.filter((m) => {
      if (state.filter === 'open') return m.status !== 'resolved';
      if (state.filter === 'resolved') return m.status === 'resolved';
      return true;
    });

    if (filtered.length === 0) {
      el.markersList.innerHTML =
        '<div class="markers-empty">当前筛选下暂无标记。暂停到问题帧，画框或直接输入意见即可创建。</div>';
      return;
    }

    el.markersList.innerHTML = '';
    for (const m of filtered) {
      const card = document.createElement('div');
      card.className = `marker-card ${m.status === 'resolved' ? 'resolved' : ''} ${
        state.selectedMarkerId === m.id ? 'selected' : ''
      }`;

      const timeStr =
        m.endTimeSec !== null && m.endTimeSec !== undefined && m.endTimeSec > m.timeSec
          ? `${formatTimecode(m.timeSec)}-${formatTimecode(m.endTimeSec)}`
          : formatTimecode(m.timeSec);

      const shotFile = m.annotatedShotRel ? m.annotatedShotRel.split('/').pop() : null;
      const thumbUrl = shotFile
        ? `/api/shot?project=${encodeURIComponent(state.projectDir)}&file=${encodeURIComponent(shotFile)}`
        : '';

      card.innerHTML = `
        <div class="marker-card-top">
          <div class="marker-badges">
            <span class="id-badge">${escapeHtml(m.id)}</span>
            <span class="time-badge">${escapeHtml(timeStr)}</span>
            <span class="dim mono" style="font-size:11px;">f${m.frame}</span>
            ${m.segmentId ? `<span class="seg-badge" style="padding:1px 5px;font-size:10.5px;">${escapeHtml(m.segmentId)}</span>` : ''}
            <span class="cat-badge">${escapeHtml(m.category || '其他')}</span>
          </div>
          <button class="status-pill ${m.status === 'resolved' ? 'resolved' : 'open'}" data-action="toggle">
            ${m.status === 'resolved' ? '✓ 已解决' : '待处理'}
          </button>
        </div>
        <div class="marker-card-body">
          ${thumbUrl ? `<img class="marker-thumb" src="${thumbUrl}" alt="${escapeHtml(m.id)}" data-action="lightbox" />` : ''}
          <div class="marker-content">
            <div class="marker-region">${escapeHtml(formatLocationShort(m))}</div>
            <div class="marker-comment">${escapeHtml(m.comment || '（无文字说明）')}</div>
          </div>
        </div>
        ${
          m.resolutionNote
            ? `<div class="resolution-box">AI 修复说明：${escapeHtml(m.resolutionNote)}</div>`
            : ''
        }
        <div class="marker-actions">
          <button class="btn btn-ghost btn-xs" data-action="copy">复制此条</button>
          <button class="btn btn-ghost btn-xs" data-action="edit">编辑</button>
          <button class="btn btn-ghost btn-xs" data-action="delete">删除</button>
        </div>
      `;

      card.addEventListener('click', (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (actionEl) {
          e.stopPropagation();
          const action = actionEl.dataset.action;
          if (action === 'toggle') toggleMarkerStatus(m);
          else if (action === 'copy') copyAiPrompt(m.id);
          else if (action === 'edit') {
            selectAndJumpMarker(m.id);
            startEditMarker(m);
          } else if (action === 'delete') removeMarker(m);
          else if (action === 'lightbox') openLightbox(m);
          return;
        }
        selectAndJumpMarker(m.id);
      });

      el.markersList.appendChild(card);
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function copyAiPrompt(singleId = null) {
    if (!state.projectDir) return;
    try {
      const qs = new URLSearchParams({ project: state.projectDir });
      if (singleId) qs.set('id', singleId);
      const data = await api(`/api/prompt?${qs.toString()}`);
      if (!data.prompt) {
        showToast('没有可复制的待处理标记');
        return;
      }
      const ok = await copyToClipboard(data.prompt);
      if (ok) {
        showToast(singleId ? `已复制 ${singleId} 的 AI 修改指令` : '已复制全部待处理 AI 修改指令，可直接粘贴给 AI');
      } else {
        showToast('剪贴板写入失败，请手动复制');
      }
    } catch (err) {
      showToast(`生成指令失败: ${err.message}`);
    }
  }

  async function pollMarkers(silent = true) {
    if (!state.projectDir) return;
    try {
      const store = await api(`/api/markers?project=${encodeURIComponent(state.projectDir)}`);
      el.healthDot.classList.remove('offline');
      if (store.updatedAt !== state.markersUpdatedAt || store.markers.length !== state.markers.length) {
        state.markers = store.markers || [];
        state.markersUpdatedAt = store.updatedAt;
        renderMarkers();
        renderScrubberPins();
        renderOverlay();
        if (!silent) showToast('已同步最新标记状态');
      } else if (!silent) {
        showToast('标记状态已是最新');
      }
    } catch {
      el.healthDot.classList.add('offline');
    }
  }

  // ==================== Modals ====================

  function openLightbox(marker) {
    state.lightboxMarker = marker;
    state.lightboxMode = 'annotated';
    updateLightboxView();
    el.lightboxModal.style.display = 'flex';
  }

  function updateLightboxView() {
    const m = state.lightboxMarker;
    if (!m) return;
    const isAnn = state.lightboxMode === 'annotated';
    const rel = isAnn ? m.annotatedShotRel || m.cleanShotRel : m.cleanShotRel || m.annotatedShotRel;
    const file = rel ? rel.split('/').pop() : '';
    el.lightboxTitle.textContent = `${m.id} · ${isAnn ? '标注图' : '原图'} (${formatTimecode(m.timeSec)})`;
    el.lightboxAnnotatedBtn.className = `btn btn-xs ${isAnn ? 'btn-primary' : 'btn-ghost'}`;
    el.lightboxCleanBtn.className = `btn btn-xs ${!isAnn ? 'btn-primary' : 'btn-ghost'}`;
    el.lightboxImg.src = `/api/shot?project=${encodeURIComponent(state.projectDir)}&file=${encodeURIComponent(file)}`;
  }

  // ==================== Event Bindings ====================

  el.projectSelect.addEventListener('change', () => {
    if (el.projectSelect.value) openProject(el.projectSelect.value);
  });

  el.videoSelect.addEventListener('change', () => {
    if (el.videoSelect.value) loadVideo(el.videoSelect.value);
  });

  el.timelineSelect.addEventListener('change', async () => {
    if (!state.projectDir || !el.timelineSelect.value) return;
    try {
      const data = await api(
        `/api/timeline?project=${encodeURIComponent(state.projectDir)}&rel=${encodeURIComponent(el.timelineSelect.value)}`
      );
      state.timeline = data.timeline;
      if (state.timeline && state.timeline.fps) setFps(state.timeline.fps);
      renderScrubberSegments();
      updateSubtitleBar();
    } catch (err) {
      showToast(`切换时间轴失败: ${err.message}`);
    }
  });

  el.reloadProjectBtn.addEventListener('click', () => {
    if (state.projectDir) openProject(state.projectDir);
    else loadProjectsList();
  });

  el.copyAllAiBtn.addEventListener('click', () => copyAiPrompt(null));
  el.copyAllAiBtnBottom.addEventListener('click', () => copyAiPrompt(null));

  el.openCustomPathBtn.addEventListener('click', () => {
    el.customPathInput.value = state.projectDir || '';
    el.customPathModal.style.display = 'flex';
    setTimeout(() => el.customPathInput.focus(), 40);
  });

  const closeCustomModal = () => (el.customPathModal.style.display = 'none');
  el.closeCustomPathBtn.addEventListener('click', closeCustomModal);
  el.cancelCustomPathBtn.addEventListener('click', closeCustomModal);
  el.confirmCustomPathBtn.addEventListener('click', async () => {
    const val = el.customPathInput.value.trim();
    if (!val) return;
    closeCustomModal();
    await openProject(val);
  });
  el.customPathInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.confirmCustomPathBtn.click();
    if (e.key === 'Escape') closeCustomModal();
  });

  el.closeLightboxBtn.addEventListener('click', () => (el.lightboxModal.style.display = 'none'));
  el.lightboxModal.addEventListener('click', (e) => {
    if (e.target === el.lightboxModal) el.lightboxModal.style.display = 'none';
  });
  el.lightboxAnnotatedBtn.addEventListener('click', () => {
    state.lightboxMode = 'annotated';
    updateLightboxView();
  });
  el.lightboxCleanBtn.addEventListener('click', () => {
    state.lightboxMode = 'clean';
    updateLightboxView();
  });

  el.video.addEventListener('loadedmetadata', () => {
    layoutMediaBox();
    renderScrubberSegments();
    renderScrubberPins();
    updatePlaybackUi();
  });
  el.video.addEventListener('timeupdate', updatePlaybackUi);
  el.video.addEventListener('play', updatePlaybackUi);
  el.video.addEventListener('pause', updatePlaybackUi);
  el.video.addEventListener('seeked', () => {
    updatePlaybackUi();
    renderOverlay();
  });

  el.playPauseBtn.addEventListener('click', togglePlay);
  el.stepBack10Btn.addEventListener('click', () => stepFrames(-10));
  el.stepBack1Btn.addEventListener('click', () => stepFrames(-1));
  el.stepFwd1Btn.addEventListener('click', () => stepFrames(1));
  el.stepFwd10Btn.addEventListener('click', () => stepFrames(10));
  el.prevSegBtn.addEventListener('click', () => jumpSegment(-1));
  el.nextSegBtn.addEventListener('click', () => jumpSegment(1));

  el.fpsSelect.addEventListener('change', () => {
    state.fps = Number(el.fpsSelect.value) || 60;
    updatePlaybackUi();
  });

  el.speedSelect.addEventListener('change', () => {
    el.video.playbackRate = Number(el.speedSelect.value) || 1;
  });

  el.safeAreaSelect.addEventListener('change', () => {
    state.safeArea = el.safeAreaSelect.value;
    renderOverlay();
  });

  el.volumeSlider.addEventListener('input', () => {
    el.video.volume = Number(el.volumeSlider.value);
    el.video.muted = el.video.volume === 0;
    el.muteBtn.textContent = el.video.muted ? '🔇' : '🔊';
  });

  el.muteBtn.addEventListener('click', () => {
    el.video.muted = !el.video.muted;
    el.muteBtn.textContent = el.video.muted ? '🔇' : '🔊';
  });

  el.clearDraftBtn.addEventListener('click', clearDraft);
  el.cancelEditBtn.addEventListener('click', cancelEditMarker);

  el.setEndTimeBtn.addEventListener('click', () => {
    el.endTimeInput.value = (el.video.currentTime || 0).toFixed(2);
  });
  el.clearEndTimeBtn.addEventListener('click', () => {
    el.endTimeInput.value = '';
  });

  el.categoryPills.addEventListener('click', (e) => {
    const pill = e.target.closest('.cat-pill');
    if (pill) selectCategory(pill.dataset.cat);
  });

  el.submitMarkerBtn.addEventListener('click', submitMarker);
  el.commentInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitMarker();
    }
  });

  el.filterTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.filter-tab');
    if (!tab) return;
    state.filter = tab.dataset.filter;
    el.filterTabs.querySelectorAll('.filter-tab').forEach((b) => {
      b.classList.toggle('active', b === tab);
    });
    renderMarkers();
  });

  el.refreshMarkersBtn.addEventListener('click', () => pollMarkers(false));

  // Global keyboard shortcuts (disabled when typing in input/textarea/select)
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepFrames(e.shiftKey ? -10 : -1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepFrames(e.shiftKey ? 10 : 1);
    } else if (e.key === 'Escape') {
      if (el.lightboxModal.style.display !== 'none') {
        el.lightboxModal.style.display = 'none';
      } else if (state.draft) {
        clearDraft();
      }
    }
  });

  const ro = new ResizeObserver(() => layoutMediaBox());
  ro.observe(el.stageMediaBox);

  // Start background gentle polling (every 5s)
  setInterval(() => pollMarkers(true), 5000);

  // Boot
  loadProjectsList();
})();
