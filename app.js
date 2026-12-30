import {
  KLINOVEC_SEGMENTS,
  KLINOVEC_LIFTS,
  KLINOVEC_LANDMARKS,
  PAREZOVKA_CR_TRACE
} from './segments.js';

const STORAGE_RUNS = 'klinovec_ski_runs_v1';
const STORAGE_PRS = 'klinovec_ski_prs_v1';
const STORAGE_TOKEN = 'klinovec_strava_token_v1';
const STORAGE_THEME = 'klinovec_theme_v1';
const STORAGE_VOICE = 'klinovec_voice_v1';
const STORAGE_DRAFT = 'klinovec_ski_draft_v1';

const state = {
  recording: false,
  paused: false,
  demoMode: false,
  demoTimer: null,
  watchId: null,
  wakeLock: null,
  voiceEnabled: localStorage.getItem(STORAGE_VOICE) !== 'off',
  clockTimer: null,
  draftTimer: null,
  startTimestamp: 0,
  elapsedMs: 0,
  lastTickMs: 0,

  points: [], // { t, lat, lng, alt, kmh, acc, distTotal, heading, gPeak, gLat, yawDegS, vibRms, turnsCum, imuState }
  altWindow: [],
  totalDistM: 0,
  totalDropM: 0,
  maxSpeedKmh: 0,
  liveSpeedKmh: 0,
  liveAltM: 1233,
  liveG: 1.0,
  maxSessionG: 1.0,
  liveTurns: 0,
  liveVibRms: 0,
  sensorSummary: 'IMU připraveno',
  motionState: 'idle', // 'idle' | 'skiing' | 'lift'
  runCount: 0,
  currentDescentDropM: 0,
  inDescent: false,

  activeEfforts: new Map(), // segId -> { seg, startTime, startDist, maxKmh, halfAnnounced, points }
  cooldowns: new Map(),
  sessionEfforts: [],
  lastShownEffort: null,
  recentBatchIds: [],

  targetSegId: 11453807,
  highlightedSegId: 11453807,
  segmentFilter: 'all',

  // Interaktivní stav velké mapy
  mapZoom: 15.1,
  mapCenterLat: 50.4012,
  mapCenterLng: 12.9742,
  mapFollow: true,
  mapUseTiles: true, // true = OSM + OpenSnowMap, false = čistý offline režim

  prs: loadPrs(),
  history: loadHistory()
};

const $ = (id) => document.getElementById(id);
const els = {
  headerStatus: $('headerStatus'),
  voiceBtn: $('voiceBtn'),
  themeBtn: $('themeBtn'),

  recoveryBanner: $('recoveryBanner'),
  recoveryMeta: $('recoveryMeta'),
  restoreRunBtn: $('restoreRunBtn'),
  discardRunBtn: $('discardRunBtn'),

  targetSegSelect: $('targetSegSelect'),
  recTimer: $('recTimer'),
  gaugeFill: $('gaugeFill'),
  gaugeCrArc: $('gaugeCrArc'),
  gaugeCrTick: $('gaugeCrTick'),
  liveSpeed: $('liveSpeed'),
  motionBadge: $('motionBadge'),
  gateProximity: $('gateProximity'),
  maxSpeed: $('maxSpeed'),
  runsDrop: $('runsDrop'),
  totalDist: $('totalDist'),
  liveAlt: $('liveAlt'),
  liveGTurns: $('liveGTurns'),
  liveImuBadge: $('liveImuBadge'),

  startBtn: $('startBtn'),
  pauseBtn: $('pauseBtn'),
  stopBtn: $('stopBtn'),
  recState: $('recState'),
  gpsStatus: $('gpsStatus'),
  demoSelect: $('demoSelect'),
  demoBtn: $('demoBtn'),

  activeSegmentBanner: $('activeSegmentBanner'),
  activeSegName: $('activeSegName'),
  activeSegSub: $('activeSegSub'),
  activeSegClock: $('activeSegClock'),
  activeSegBar: $('activeSegBar'),
  activeSegRemain: $('activeSegRemain'),
  activeSegAvg: $('activeSegAvg'),
  activeSegTarget: $('activeSegTarget'),
  activeSegDelta: $('activeSegDelta'),

  instantResultCard: $('instantResultCard'),
  resSegName: $('resSegName'),
  resVerdict: $('resVerdict'),
  resSiblingsBar: $('resSiblingsBar'),
  closeResultBtn: $('closeResultBtn'),
  resTime: $('resTime'),
  resCrDiff: $('resCrDiff'),
  resSpeeds: $('resSpeeds'),
  resPrDiff: $('resPrDiff'),
  resImu: $('resImu'),
  resVib: $('resVib'),
  resSplitsWrap: $('resSplitsWrap'),
  resSplitsTable: $('resSplitsTable'),
  resultCanvas: $('resultCanvas'),

  openFullMapBtn: $('openFullMapBtn'),
  pointsCount: $('pointsCount'),
  miniMapCanvas: $('miniMapCanvas'),
  sessionEffortsCount: $('sessionEffortsCount'),
  sessionEffortsList: $('sessionEffortsList'),

  mapModeDesc: $('mapModeDesc'),
  mapTileToggle: $('mapTileToggle'),
  mapFollowBtn: $('mapFollowBtn'),
  mapZoomInBtn: $('mapZoomInBtn'),
  mapZoomOutBtn: $('mapZoomOutBtn'),
  mapFitBtn: $('mapFitBtn'),
  fullMapCanvas: $('fullMapCanvas'),
  mapSegmentStrip: $('mapSegmentStrip'),

  segmentsList: $('segmentsList'),
  stravaTokenInput: $('stravaTokenInput'),
  saveTokenBtn: $('saveTokenBtn'),
  clearTokenBtn: $('clearTokenBtn'),
  tokenStatus: $('tokenStatus'),
  clearHistoryBtn: $('clearHistoryBtn'),
  historyList: $('historyList')
};

// ==========================================
// POMOCNÉ FUNKCE & GEOMETRIE
// ==========================================
function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingRad(lat1, lon1, lat2, lon2) {
  const cosLat = Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  const dx = (lon2 - lon1) * cosLat;
  const dy = lat2 - lat1;
  return Math.atan2(dx, dy);
}

function angleDiffDeg(aRad, bRad) {
  let d = ((aRad - bRad) * 180) / Math.PI;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return Math.abs(d);
}

function describeVib(vib) {
  if (!vib || vib < 0.3) return 'Bez IMU dat';
  if (vib < 1.8) return `Hladká (${fmtNum(vib, 1)} m/s²)`;
  if (vib < 3.4) return `Rychlý carving (${fmtNum(vib, 1)} m/s²)`;
  return `Tvrdá / led (${fmtNum(vib, 1)} m/s²)`;
}

// Přesná vzdálenost bodu (brány) k úsečce [prevPt -> curPt] v metrech + interpolovaný čas průjezdu
function closestGateApproach(prevPt, curPt, gateLat, gateLng) {
  if (!prevPt) {
    return { distM: haversineM(curPt.lat, curPt.lng, gateLat, gateLng), t: curPt.t };
  }
  const cosLat = Math.cos((gateLat * Math.PI) / 180);
  const ax = (prevPt.lng - gateLng) * 111320 * cosLat;
  const ay = (prevPt.lat - gateLat) * 111320;
  const bx = (curPt.lng - gateLng) * 111320 * cosLat;
  const by = (curPt.lat - gateLat) * 111320;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const frac = len2 < 1e-6 ? 1 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  const cx = ax + dx * frac;
  const cy = ay + dy * frac;
  return {
    distM: Math.hypot(cx, cy),
    t: prevPt.t + (curPt.t - prevPt.t) * frac
  };
}

function speedToColor(kmh) {
  if (kmh >= 78) return '#DC2626';
  if (kmh >= 50) return '#EA580C';
  return '#2563EB';
}

function fmtSec(sec, dec = 1) {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return 'bez času';
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  if (mins === 0) return `${rem.toFixed(dec).replace('.', ',')} s`;
  const padded = rem < 10 ? `0${rem.toFixed(dec)}` : rem.toFixed(dec);
  return `${mins}:${padded.replace('.', ',')}`;
}

function fmtSecWhole(sec) {
  if (sec === null || sec === undefined) return 'bez PR';
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return mins === 0 ? `${rem} s` : `${mins}:${String(rem).padStart(2, '0')}`;
}

function fmtClockHms(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtNum(val, dec = 1) {
  return Number(val).toFixed(dec).replace('.', ',');
}

function loadPrs() {
  const base = {};
  for (const s of KLINOVEC_SEGMENTS) {
    if (s.initialPrSec !== null) base[s.id] = s.initialPrSec;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_PRS) || '{}');
    const merged = { ...base };
    for (const [k, v] of Object.entries(saved)) {
      if (typeof v === 'number' && (merged[k] === undefined || v < merged[k])) {
        merged[k] = v;
      }
    }
    return merged;
  } catch {
    return base;
  }
}

function savePrs() {
  localStorage.setItem(STORAGE_PRS, JSON.stringify(state.prs));
}

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_RUNS) || '[]');
  } catch {
    return [];
  }
}

function saveHistory() {
  localStorage.setItem(STORAGE_RUNS, JSON.stringify(state.history.slice(0, 30)));
}

// ==========================================
// HLASOVÉ HLÁŠENÍ & WAKE LOCK
// ==========================================
function speak(text) {
  if (!state.voiceEnabled) return;
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.speakCzech === 'function') {
    try {
      window.AndroidSkiBridge.speakCzech(text);
      return;
    } catch {}
  }
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'cs-CZ';
    u.rate = 1.06;
    window.speechSynthesis.speak(u);
  } catch {}
}

function stopSpeakingNow() {
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.stopSpeaking === 'function') {
    try { window.AndroidSkiBridge.stopSpeaking(); } catch {}
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch {}
  }
}

function updateVoiceBtnUI() {
  els.voiceBtn.setAttribute('aria-pressed', String(state.voiceEnabled));
  els.voiceBtn.textContent = state.voiceEnabled ? 'Zvuk: zap' : 'Zvuk: vyp';
  els.voiceBtn.classList.toggle('is-muted', !state.voiceEnabled);
}

async function acquireWakeLock() {
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.setKeepScreenOn === 'function') {
    try { window.AndroidSkiBridge.setKeepScreenOn(true); } catch {}
  }
  if ('wakeLock' in navigator) {
    try { state.wakeLock = await navigator.wakeLock.request('screen'); } catch {}
  }
}

function releaseWakeLock() {
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.setKeepScreenOn === 'function') {
    try { window.AndroidSkiBridge.setKeepScreenOn(false); } catch {}
  }
  if (state.wakeLock) {
    state.wakeLock.release().catch(() => {});
    state.wakeLock = null;
  }
}

// ==========================================
// NAVIGACE, TÉMA & ZÁLOHA ROZJETÉ JÍZDY
// ==========================================
function switchTab(tabName) {
  document.querySelectorAll('.tab, .bnav-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('is-active', v.id === `tab-${tabName}`);
  });
  if (tabName === 'map') {
    requestAnimationFrame(() => drawMapCanvas(els.fullMapCanvas, true));
  } else if (tabName === 'ride') {
    requestAnimationFrame(() => {
      drawMapCanvas(els.miniMapCanvas, false);
      if (state.lastShownEffort) drawResultCanvas(state.lastShownEffort);
    });
  } else if (tabName === 'segments') {
    renderSegmentsList();
  } else if (tabName === 'history') {
    renderHistory();
  }
}

document.querySelectorAll('.tab, .bnav-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

els.openFullMapBtn.addEventListener('click', () => switchTab('map'));

function initTheme() {
  if (localStorage.getItem(STORAGE_THEME) === 'dark') {
    document.body.classList.add('dark');
    els.themeBtn.textContent = 'Světlý';
  }
}

els.themeBtn.addEventListener('click', () => {
  const isDark = document.body.classList.toggle('dark');
  localStorage.setItem(STORAGE_THEME, isDark ? 'dark' : 'light');
  els.themeBtn.textContent = isDark ? 'Světlý' : 'Tmavý';
  redrawAllCanvases();
});

els.voiceBtn.addEventListener('click', () => {
  state.voiceEnabled = !state.voiceEnabled;
  localStorage.setItem(STORAGE_VOICE, state.voiceEnabled ? 'on' : 'off');
  if (!state.voiceEnabled) stopSpeakingNow();
  updateVoiceBtnUI();
});

els.closeResultBtn.addEventListener('click', () => {
  els.instantResultCard.hidden = true;
});

function saveDraftBackup() {
  if (!state.recording || state.demoMode || state.points.length < 3) return;
  try {
    const draft = buildRunObject('Klínovec (obnovená jízda)');
    localStorage.setItem(STORAGE_DRAFT, JSON.stringify(draft));
  } catch {}
}

function checkDraftRecovery() {
  try {
    const raw = localStorage.getItem(STORAGE_DRAFT);
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (!draft || !draft.points || draft.points.length < 3) {
      localStorage.removeItem(STORAGE_DRAFT);
      return;
    }
    els.recoveryBanner.hidden = false;
    els.recoveryMeta.textContent = `${fmtNum(draft.distanceM / 1000, 2)} km · max ${fmtNum(draft.maxSpeedKmh, 1)} km/h · ${draft.points.length} GPS bodů`;
    els.restoreRunBtn.onclick = () => {
      state.history.unshift(draft);
      saveHistory();
      localStorage.removeItem(STORAGE_DRAFT);
      els.recoveryBanner.hidden = true;
      renderHistory();
      switchTab('history');
    };
    els.discardRunBtn.onclick = () => {
      localStorage.removeItem(STORAGE_DRAFT);
      els.recoveryBanner.hidden = true;
    };
  } catch {}
}

// ==========================================
// OBLOUKOVÝ RYCHLOMĚR (0–110 km/h)
// ==========================================
const GAUGE_ARC_LEN = Math.PI * 102; // poloměr 102 px

function updateGauge(kmh) {
  const maxGauge = 110;
  const clamped = Math.max(0, Math.min(maxGauge, kmh));
  const frac = clamped / maxGauge;
  const targetSeg = KLINOVEC_SEGMENTS.find((s) => s.id === state.targetSegId) || KLINOVEC_SEGMENTS[0];
  const crFrac = Math.min(1, targetSeg.crSpeedKmh / maxGauge);

  els.gaugeFill.style.strokeDasharray = `${GAUGE_ARC_LEN}`;
  els.gaugeFill.style.strokeDashoffset = `${GAUGE_ARC_LEN * (1 - frac)}`;
  els.gaugeFill.style.stroke = kmh >= targetSeg.crSpeedKmh ? '#15803D' : speedToColor(kmh);

  // Zelený úsek nad CR rychlostí
  const crZoneLen = GAUGE_ARC_LEN * (1 - crFrac);
  els.gaugeCrArc.style.strokeDasharray = `${crZoneLen} ${GAUGE_ARC_LEN}`;
  els.gaugeCrArc.style.strokeDashoffset = `${-(GAUGE_ARC_LEN * crFrac)}`;

  // Ryska pro CR rychlost na oblouku
  const angle = Math.PI * (1 - crFrac); // PI = vlevo (0 km/h), 0 = vpravo (110 km/h)
  const x1 = 130 + Math.cos(angle) * 92;
  const y1 = 128 - Math.sin(angle) * 92;
  const x2 = 130 + Math.cos(angle) * 112;
  const y2 = 128 - Math.sin(angle) * 112;
  els.gaugeCrTick.setAttribute('x1', x1.toFixed(1));
  els.gaugeCrTick.setAttribute('y1', y1.toFixed(1));
  els.gaugeCrTick.setAttribute('x2', x2.toFixed(1));
  els.gaugeCrTick.setAttribute('y2', y2.toFixed(1));
}

// ==========================================
// ZÁZNAM JÍZDY & GPS
// ==========================================
function buildRunObject(customTitle) {
  const durationSec = Math.max(1, Math.round(state.elapsedMs / 1000));
  return {
    id: `run_${Date.now()}`,
    createdAt: new Date(state.startTimestamp).toISOString(),
    title: customTitle || (state.demoMode ? 'Klínovec (Demo jízda)' : 'Klínovec alpské lyžování'),
    isDemo: state.demoMode,
    durationSec,
    distanceM: Math.round(state.totalDistM),
    dropM: Math.round(state.totalDropM),
    runCount: state.runCount,
    maxSpeedKmh: +state.maxSpeedKmh.toFixed(1),
    maxG: +state.maxSessionG.toFixed(2),
    turns: state.liveTurns,
    sensors: state.sensorSummary,
    efforts: state.sessionEfforts.map((e) => ({
      segId: e.segId,
      segName: e.segName,
      timeSec: e.timeSec,
      avgKmh: e.avgKmh,
      maxKmh: e.maxKmh,
      crDiffSec: e.crDiffSec,
      maxG: e.maxG || 1.0,
      turns: e.turns || 0,
      avgVib: e.avgVib || 0
    })),
    points: state.points.map((p) => [
      p.t,
      +p.lat.toFixed(6),
      +p.lng.toFixed(6),
      +p.alt.toFixed(1),
      +(p.gPeak || 1.0).toFixed(2),
      +(p.gLat || 0).toFixed(2),
      +(p.yawDegS || 0).toFixed(1),
      +(p.vibRms || 0).toFixed(2),
      p.turnsCum || 0,
      p.imuState || 'idle'
    ])
  };
}

function startRecording(isDemo = false) {
  stopDemoLoop();
  state.recording = true;
  state.paused = false;
  state.demoMode = isDemo;
  state.startTimestamp = Date.now();
  state.elapsedMs = 0;
  state.lastTickMs = Date.now();
  state.points = [];
  state.altWindow = [];
  state.totalDistM = 0;
  state.totalDropM = 0;
  state.maxSpeedKmh = 0;
  state.liveSpeedKmh = 0;
  state.liveG = 1.0;
  state.maxSessionG = 1.0;
  state.liveTurns = 0;
  state.liveVibRms = 0;
  state.motionState = 'idle';
  state.runCount = 0;
  state.currentDescentDropM = 0;
  state.inDescent = false;
  state.activeEfforts.clear();
  state.cooldowns.clear();
  state.sessionEfforts = [];
  state.lastShownEffort = null;
  state.recentBatchIds = [];

  els.instantResultCard.hidden = true;
  els.activeSegmentBanner.hidden = true;
  els.startBtn.hidden = true;
  els.pauseBtn.hidden = false;
  els.stopBtn.hidden = false;
  els.pauseBtn.textContent = 'Pauza';
  els.recState.textContent = isDemo ? 'Běží demo simulace' : 'Záznam aktivní (GPS)';
  els.headerStatus.textContent = isDemo ? 'Demo simulace běží' : 'Záznam GPS aktivní';

  updateRideStatsUI();
  renderSessionEfforts();
  acquireWakeLock();

  clearInterval(state.clockTimer);
  state.clockTimer = setInterval(() => {
    if (!state.paused && state.recording) {
      const now = Date.now();
      state.elapsedMs += now - state.lastTickMs;
      state.lastTickMs = now;
      els.recTimer.textContent = fmtClockHms(state.elapsedMs);
      updateActiveSegmentBanner();
    }
  }, 200);

  clearInterval(state.draftTimer);
  state.draftTimer = setInterval(saveDraftBackup, 10000);

  if (!isDemo) {
    if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.startNativeGps === 'function') {
      els.gpsStatus.textContent = 'Android GPS: hledám satelity...';
      try {
        window.AndroidSkiBridge.startNativeGps();
      } catch (e) {
        els.gpsStatus.textContent = `Chyba Android GPS: ${e.message}`;
      }
      return;
    }
    if (!('geolocation' in navigator)) {
      els.gpsStatus.textContent = 'GPS není podporováno (použij Demo).';
      return;
    }
    els.gpsStatus.textContent = 'GPS: zaměřuji polohu...';
    state.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (state.paused || !state.recording) return;
        const { latitude, longitude, altitude, speed, accuracy } = pos.coords;
        els.gpsStatus.textContent = `GPS ±${Math.round(accuracy)} m`;
        if (accuracy > 45 && state.points.length > 0) return;
        ingestPoint({
          t: pos.timestamp || Date.now(),
          lat: latitude,
          lng: longitude,
          alt: altitude !== null && altitude !== undefined ? altitude : state.liveAltM,
          kmh: speed !== null && speed !== undefined && speed >= 0 ? speed * 3.6 : null,
          acc: accuracy
        });
      },
      (err) => {
        els.gpsStatus.textContent = `Chyba GPS: ${err.message}`;
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  }
}

function togglePause() {
  if (!state.recording) return;
  state.paused = !state.paused;
  state.lastTickMs = Date.now();
  els.pauseBtn.textContent = state.paused ? 'Pokračovat' : 'Pauza';
  els.recState.textContent = state.paused ? 'Pozastaveno' : state.demoMode ? 'Běží demo simulace' : 'Záznam aktivní (GPS)';
}

function stopAndSaveRecording() {
  if (!state.recording) return;
  stopDemoLoop();
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.stopNativeGps === 'function') {
    try { window.AndroidSkiBridge.stopNativeGps(); } catch {}
  }
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  clearInterval(state.clockTimer);
  clearInterval(state.draftTimer);
  releaseWakeLock();
  localStorage.removeItem(STORAGE_DRAFT);

  if (state.points.length >= 2) {
    state.history.unshift(buildRunObject());
    saveHistory();
  }

  state.recording = false;
  state.paused = false;
  state.demoMode = false;
  state.activeEfforts.clear();

  els.activeSegmentBanner.hidden = true;
  els.startBtn.hidden = false;
  els.pauseBtn.hidden = true;
  els.stopBtn.hidden = true;
  els.recState.textContent = state.points.length >= 2 ? 'Jízda uložena (připraveno pro Stravu)' : 'Záznam ukončen';
  els.gpsStatus.textContent = 'GPS + IMU: neaktivní';
  els.headerStatus.textContent = 'GPS + IMU připraveno · 11 sjezdových úseků';
  renderHistory();
}

function ingestPoint(raw, silentBatch = false) {
  const prev = state.points[state.points.length - 1];
  let stepDist = 0;
  let kmh = raw.kmh;
  let heading = prev ? prev.heading : null;
  let hasValidHeading = false;

  if (prev) {
    stepDist = haversineM(prev.lat, prev.lng, raw.lat, raw.lng);
    const dtSec = Math.max(0.1, (raw.t - prev.t) / 1000);
    if (kmh === null || kmh === undefined) {
      kmh = (stepDist / dtSec) * 3.6;
    }
    if (kmh > 145) return;
    if (stepDist > 1.2) {
      heading = bearingRad(prev.lat, prev.lng, raw.lat, raw.lng);
      hasValidHeading = true;
    }
    state.totalDistM += stepDist;

    const dAlt = raw.alt - prev.alt;
    if (dAlt < 0) {
      state.totalDropM += -dAlt;
      state.currentDescentDropM += -dAlt;
    }
  } else {
    kmh = kmh || 0;
  }

  // Klouzavé 8s okno nadmořské výšky pro spolehlivou detekci lanovky (i bez barometru)
  if (typeof raw.alt === 'number' && !Number.isNaN(raw.alt)) {
    state.altWindow.push([raw.t, raw.alt]);
    while (state.altWindow.length > 2 && raw.t - state.altWindow[0][0] > 8000) {
      state.altWindow.shift();
    }
  }
  let vVertMs = 0;
  if (state.altWindow.length >= 2) {
    const dtWin = (state.altWindow[state.altWindow.length - 1][0] - state.altWindow[0][0]) / 1000;
    if (dtWin >= 2.0) {
      vVertMs = (state.altWindow[state.altWindow.length - 1][1] - state.altWindow[0][1]) / dtWin;
    }
  }

  const gPeak = typeof raw.gPeak === 'number' ? raw.gPeak : 1.0;
  const gLat = typeof raw.gLat === 'number' ? raw.gLat : 0.0;
  const yawDegS = typeof raw.yawDegS === 'number' ? raw.yawDegS : 0.0;
  const vibRms = typeof raw.vibRms === 'number' ? raw.vibRms : 0.0;
  const turnsCum = typeof raw.turnsCum === 'number' ? raw.turnsCum : state.liveTurns;

  // Fúze IMU stavu + GPS sklonu pro detekci Lanovka vs. Sjezd vs. Klid
  let imuState = raw.imuState || null;
  if (!imuState) {
    if (vVertMs > 0.35 && kmh >= 4 && kmh <= 24.5) imuState = 'lift';
    else if (kmh >= 14 && vVertMs <= 0.3) imuState = 'ski';
    else imuState = 'idle';
  }
  // Dodatečná pojistka z 8s GPS stoupání (kdyby IMU ještě nebylo kalibrováno)
  if (vVertMs > 0.45 && kmh < 24.5 && vibRms < 1.5) imuState = 'lift';

  if (imuState === 'ski') {
    state.motionState = 'skiing';
    if (!state.inDescent && state.currentDescentDropM > 25) {
      state.inDescent = true;
      state.runCount++;
    }
  } else if (imuState === 'lift') {
    state.motionState = 'lift';
    state.inDescent = false;
    state.currentDescentDropM = 0;
  } else {
    state.motionState = 'idle';
  }

  const pt = {
    t: raw.t,
    lat: raw.lat,
    lng: raw.lng,
    alt: raw.alt,
    kmh: Math.max(0, kmh),
    acc: raw.acc || 5,
    distTotal: state.totalDistM,
    heading: heading ?? 0,
    hasValidHeading,
    vVertMs,
    gPeak,
    gLat,
    yawDegS,
    vibRms,
    turnsCum,
    imuState
  };
  state.points.push(pt);
  state.liveSpeedKmh = pt.kmh;
  state.liveAltM = pt.alt;
  state.liveG = gPeak;
  if (gPeak > state.maxSessionG) state.maxSessionG = gPeak;
  state.liveTurns = turnsCum;
  state.liveVibRms = vibRms;
  if (pt.kmh > state.maxSpeedKmh) state.maxSpeedKmh = pt.kmh;

  if (state.mapFollow) {
    state.mapCenterLat = pt.lat;
    state.mapCenterLng = pt.lng;
  }

  processSegmentGates(prev, pt, silentBatch);
  if (!silentBatch) {
    updateRideStatsUI();
    updateActiveSegmentBanner();
    redrawAllCanvases();
  }
}

function processSegmentGates(prevPt, pt, silentBatch = false) {
  const now = pt.t;
  const isLift = pt.imuState === 'lift' || (pt.vVertMs > 0.35 && pt.kmh < 24.5);

  for (const seg of KLINOVEC_SEGMENTS) {
    const active = state.activeEfforts.get(seg.id);
    const startRadius = Math.max(44, seg.gateRadiusM + 6);
    const endRadius = Math.max(55, seg.gateRadiusM + 15);
    const segHdg = bearingRad(seg.start[0], seg.start[1], seg.path[1][0], seg.path[1][1]);
    const hdgOk = pt.hasValidHeading ? angleDiffDeg(pt.heading, segHdg) <= 75 : pt.kmh > 18;
    const movingDownhill = !isLift && pt.kmh >= 8.5 && hdgOk;
    const startApp = closestGateApproach(prevPt, pt, seg.start[0], seg.start[1]);

    if (!active) {
      const coolUntil = state.cooldowns.get(seg.id) || 0;
      if (now < coolUntil) continue;
      // Lift-lock + směrová kontrola: brána nesmí sepnout při jízdě nahoru na lanovce!
      if (startApp.distM <= startRadius && movingDownhill) {
        const midPt = seg.path[Math.floor(seg.path.length / 2)];
        state.activeEfforts.set(seg.id, {
          seg,
          startTime: startApp.t,
          startDist: pt.distTotal,
          bestStartDist: startApp.distM,
          startTurns: pt.turnsCum || 0,
          maxKmh: pt.kmh,
          maxG: pt.gPeak || 1.0,
          maxLatG: pt.gLat || 0.0,
          vibSum: pt.vibRms || 0,
          vibCount: pt.vibRms > 0 ? 1 : 0,
          midPt,
          midPassed: seg.distanceM < 500,
          bestEndDist: Infinity,
          bestEndTime: 0,
          inEndZone: false,
          halfAnnounced: false,
          points: [pt]
        });
        if (!silentBatch && seg.id === state.targetSegId) {
          speak(`Start ${seg.shortName}`);
        }
      }
    } else {
      active.points.push(pt);
      if (pt.kmh > active.maxKmh) active.maxKmh = pt.kmh;
      if ((pt.gPeak || 1.0) > active.maxG) active.maxG = pt.gPeak || 1.0;
      if ((pt.gLat || 0.0) > active.maxLatG) active.maxLatG = pt.gLat || 0.0;
      if (pt.vibRms > 0) {
        active.vibSum += pt.vibRms;
        active.vibCount += 1;
      }

      const coveredDist = pt.distTotal - active.startDist;

      // Přesnější přichycení startovní čáry, pokud lyžař projíždí blíže středu brány v prvních 70 m
      if (coveredDist < 70 && startApp.distM < active.bestStartDist && movingDownhill) {
        active.startTime = startApp.t;
        active.startDist = pt.distTotal;
        active.startTurns = pt.turnsCum || 0;
        active.bestStartDist = startApp.distM;
      }

      // Kontrola průjezdu středem sjezdovky (odliší Pařezovku od Přemostěné, které sdílí lanovku!)
      if (!active.midPassed && active.midPt) {
        const dMid = haversineM(pt.lat, pt.lng, active.midPt[0], active.midPt[1]);
        if (dMid <= 170) active.midPassed = true;
      }

      const elapsedSec = (pt.t - active.startTime) / 1000;
      const endApp = closestGateApproach(prevPt, pt, seg.end[0], seg.end[1]);

      if (!silentBatch && !active.halfAnnounced && seg.id === state.targetSegId && coveredDist >= seg.distanceM * 0.5) {
        active.halfAnnounced = true;
        const targetHalf = seg.crSplits ? seg.crSplits[2].crSec : seg.crSec * 0.5;
        const delta = elapsedSec - targetHalf;
        if (delta <= 0) {
          speak(`Půlka, náskok ${Math.abs(delta).toFixed(1)} sekundy.`);
        } else {
          speak(`Půlka, ztráta ${delta.toFixed(1)} sekundy.`);
        }
      }

      if (elapsedSec > 900 || coveredDist > seg.distanceM * 2.1 || (isLift && coveredDist < 180)) {
        state.activeEfforts.delete(seg.id);
        continue;
      }

      // Přesné protnutí cílové čáry (čeká na nejbližší průjezd bránou místo brzkého uříznutí o 4 s)
      if (active.midPassed && coveredDist >= seg.distanceM * 0.60) {
        if (endApp.distM <= endRadius) {
          active.inEndZone = true;
          if (endApp.distM < active.bestEndDist) {
            active.bestEndDist = endApp.distM;
            active.bestEndTime = endApp.t;
          }
          if (endApp.distM <= 14 || endApp.distM > active.bestEndDist + 3.0) {
            finishSegmentEffort(active, pt, active.bestEndTime || endApp.t, silentBatch);
            state.activeEfforts.delete(seg.id);
            state.cooldowns.set(seg.id, now + 35000);
          }
        } else if (active.inEndZone) {
          finishSegmentEffort(active, pt, active.bestEndTime || endApp.t, silentBatch);
          state.activeEfforts.delete(seg.id);
          state.cooldowns.set(seg.id, now + 35000);
        }
      }
    }
  }
}

function finishSegmentEffort(active, endPt, exactEndTime, silentBatch = false) {
  const seg = active.seg;
  const timeSec = Math.max(1, (exactEndTime - active.startTime) / 1000);
  const actualDist = Math.max(50, endPt.distTotal - active.startDist);
  const avgKmh = (actualDist / timeSec) * 3.6;
  const maxKmh = Math.max(active.maxKmh, avgKmh);
  const crDiffSec = +(timeSec - seg.crSec).toFixed(1);

  const prevPr = state.prs[seg.id] ?? null;
  let isNewPr = false;
  let prDiffSec = null;
  if (prevPr === null || timeSec < prevPr) {
    prDiffSec = prevPr !== null ? +(timeSec - prevPr).toFixed(1) : null;
    // Demo simulace nikdy nepřepisuje tvoje skutečné uložené PR!
    if (!state.demoMode) {
      state.prs[seg.id] = +timeSec.toFixed(1);
      savePrs();
    }
    isNewPr = true;
  } else {
    prDiffSec = +(timeSec - prevPr).toFixed(1);
  }

  let splits = null;
  if (seg.crSplits) {
    splits = seg.crSplits.map((sp) => {
      const targetD = active.startDist + sp.distM;
      let matchPt = active.points[active.points.length - 1];
      for (const p of active.points) {
        if (p.distTotal >= targetD) {
          matchPt = p;
          break;
        }
      }
      const myCumSec = +Math.max(0.5, (matchPt.t - active.startTime) / 1000).toFixed(1);
      return {
        label: sp.label,
        mySec: myCumSec,
        crSec: sp.crSec,
        diff: +(myCumSec - sp.crSec).toFixed(1)
      };
    });
  }

  const turnsInSeg = Math.max(0, (endPt.turnsCum || 0) - (active.startTurns || 0));
  const avgVib = active.vibCount > 0 ? +(active.vibSum / active.vibCount).toFixed(2) : 0;

  const effort = {
    id: `eff_${Date.now()}_${seg.id}`,
    finishedAt: endPt.t,
    segId: seg.id,
    segName: seg.name,
    shortName: seg.shortName,
    piste: seg.piste,
    distanceM: seg.distanceM,
    timeSec: +timeSec.toFixed(1),
    avgKmh: +avgKmh.toFixed(1),
    maxKmh: +maxKmh.toFixed(1),
    maxG: +(active.maxG || 1.0).toFixed(2),
    maxLatG: +(active.maxLatG || 0).toFixed(2),
    turns: turnsInSeg,
    avgVib,
    crSec: seg.crSec,
    crDiffSec,
    top10Sec: seg.top10Sec,
    prevPr,
    isNewPr,
    prDiffSec,
    actualDistM: Math.round(actualDist),
    splits,
    points: active.points.map((p) => [p.lat, p.lng, p.kmh, p.alt, p.gPeak || 1.0])
  };

  state.sessionEfforts.unshift(effort);
  // Seskupit segmenty dokončené během posledních 25 s do jedné jízdy
  state.recentBatchIds = state.sessionEfforts
    .filter((e) => Math.abs(e.finishedAt - effort.finishedAt) < 45000)
    .sort((a, b) => b.distanceM - a.distanceM)
    .map((e) => e.id);

  // Vždy preferovat zobrazení nejdelšího celého segmentu (např. Pařezovka 1,29 km před krátkým Red lower part)
  const mainEffort = state.sessionEfforts.find((e) => e.id === state.recentBatchIds[0]) || effort;
  state.lastShownEffort = mainEffort;
  showInstantResult(mainEffort);
  renderSessionEfforts();
  renderSegmentsList();

  if (!silentBatch && (effort.id === mainEffort.id || state.recentBatchIds.length === 1)) {
    if (crDiffSec <= 0) {
      speak(`${seg.shortName} v cíli! Čas ${Math.round(timeSec)} sekund. Nový rekord, rychlejší o ${Math.abs(crDiffSec).toFixed(1)} sekundy!`);
    } else if (timeSec <= seg.top10Sec) {
      speak(`${seg.shortName}. Čas ${Math.round(timeSec)} sekund, TOP 10. Na rekord chybí ${crDiffSec.toFixed(1)} sekundy.`);
    } else {
      speak(`${seg.shortName}. Čas ${Math.round(timeSec)} sekund, průměr ${Math.round(avgKmh)} kilometrů v hodině.`);
    }
  }
}

function showInstantResult(effort) {
  els.instantResultCard.hidden = false;
  els.instantResultCard.classList.toggle('is-slower', effort.crDiffSec > 0);
  els.resSegName.textContent = `${effort.segName} (${effort.piste})`;

  if (effort.crDiffSec <= 0) {
    els.resVerdict.textContent = `Překonaný rekord CR o ${fmtNum(Math.abs(effort.crDiffSec))} s!`;
    els.resVerdict.className = 'verdict-text is-fast';
  } else if (effort.timeSec <= effort.top10Sec) {
    els.resVerdict.textContent = `Čas v TOP 10. Na 1. místo (CR) chybí ${fmtNum(effort.crDiffSec)} s.`;
    els.resVerdict.className = 'verdict-text is-close';
  } else {
    els.resVerdict.textContent = `Dojeto. Na CR (${fmtSecWhole(effort.crSec)}) chybí ${fmtNum(effort.crDiffSec)} s.`;
    els.resVerdict.className = 'verdict-text';
  }

  // Přepínač překrývajících se segmentů ze stejné jízdy
  const siblings = state.recentBatchIds
    .map((id) => state.sessionEfforts.find((e) => e.id === id))
    .filter(Boolean);
  if (siblings.length > 1) {
    els.resSiblingsBar.hidden = false;
    els.resSiblingsBar.innerHTML = siblings
      .map(
        (s) =>
          `<button type="button" class="sibling-btn ${s.id === effort.id ? 'is-active' : ''}" data-sib-id="${s.id}">${s.shortName} · ${fmtSec(s.timeSec, 1)}</button>`
      )
      .join('');
    els.resSiblingsBar.querySelectorAll('.sibling-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const picked = state.sessionEfforts.find((e) => e.id === btn.dataset.sibId);
        if (picked) {
          state.lastShownEffort = picked;
          showInstantResult(picked);
        }
      });
    });
  } else {
    els.resSiblingsBar.hidden = true;
  }

  els.resTime.textContent = fmtSec(effort.timeSec, 1);
  els.resCrDiff.textContent = `${effort.crDiffSec <= 0 ? '' : '+'}${fmtNum(effort.crDiffSec)} s`;
  els.resCrDiff.className = `mono big ${effort.crDiffSec <= 0 ? 'is-fast' : 'is-close'}`;
  els.resSpeeds.textContent = `${fmtNum(effort.avgKmh)} / ${fmtNum(effort.maxKmh)} km/h`;

  if (effort.isNewPr) {
    els.resPrDiff.textContent = effort.prDiffSec !== null ? `Nový PR (${fmtNum(effort.prDiffSec)} s)` : 'Nový PR';
    els.resPrDiff.className = 'mono is-fast';
  } else {
    els.resPrDiff.textContent = `PR ${fmtSec(effort.prevPr, 1)} (+${fmtNum(effort.prDiffSec)} s)`;
    els.resPrDiff.className = 'mono';
  }

  if (els.resImu) {
    els.resImu.textContent = `${fmtNum(effort.maxG || 1.0, 2)} G · ${effort.turns || 0} obl.`;
  }
  if (els.resVib) {
    els.resVib.textContent = describeVib(effort.avgVib || 0);
  }

  if (effort.splits) {
    els.resSplitsWrap.hidden = false;
    els.resSplitsTable.innerHTML = effort.splits
      .map(
        (sp) => `
      <div class="split-row">
        <span>${sp.label}</span>
        <strong class="mono">${fmtSec(sp.mySec, 1)}</strong>
        <span class="mono muted">CR ${fmtSecWhole(sp.crSec)}</span>
        <strong class="mono ${sp.diff <= 0 ? 'is-fast' : 'is-close'}">${sp.diff <= 0 ? '' : '+'}${fmtNum(sp.diff)} s</strong>
      </div>`
      )
      .join('');
  } else {
    els.resSplitsWrap.hidden = true;
  }

  requestAnimationFrame(() => drawResultCanvas(effort));
}

function updateRideStatsUI() {
  els.liveSpeed.textContent = fmtNum(state.liveSpeedKmh, 1);
  updateGauge(state.liveSpeedKmh);
  els.maxSpeed.textContent = `${fmtNum(state.maxSpeedKmh, 1)} km/h`;
  els.runsDrop.textContent = `${state.runCount}x · ${Math.round(state.totalDropM)} m`;
  els.totalDist.textContent = `${fmtNum(state.totalDistM / 1000, 2)} km`;
  els.liveAlt.textContent = `${Math.round(state.liveAltM)} m`;
  if (els.liveGTurns) {
    els.liveGTurns.textContent = `${fmtNum(state.liveG, 1)} G · ${state.liveTurns} obl.`;
  }
  if (els.liveImuBadge) {
    els.liveImuBadge.textContent = state.sensorSummary;
  }
  els.pointsCount.textContent = `${state.points.length} bodů`;

  const motionMap = {
    idle: ['Klid', 'motion-label'],
    skiing: ['Sjezd', 'motion-label is-skiing'],
    lift: ['Lanovka', 'motion-label is-lift']
  };
  const [mText, mCls] = motionMap[state.motionState] || motionMap.idle;
  els.motionBadge.textContent = mText;
  els.motionBadge.className = mCls;

  // Vzdálenost ke startu vybraného cílového segmentu
  const targetSeg = KLINOVEC_SEGMENTS.find((s) => s.id === state.targetSegId);
  const lastPt = state.points[state.points.length - 1];
  if (targetSeg && lastPt) {
    if (state.activeEfforts.has(targetSeg.id)) {
      els.gateProximity.textContent = `Jedeš v měřeném úseku ${targetSeg.shortName}!`;
      els.gateProximity.className = 'proximity-line is-ready';
    } else {
      const dStart = Math.round(haversineM(lastPt.lat, lastPt.lng, targetSeg.start[0], targetSeg.start[1]));
      if (dStart < 100) {
        els.gateProximity.textContent = `U startu ${targetSeg.shortName} (${dStart} m) — rozjeď se naplno!`;
        els.gateProximity.className = 'proximity-line is-ready';
      } else {
        els.gateProximity.textContent = `Start ${targetSeg.shortName}: ${dStart > 999 ? fmtNum(dStart / 1000, 2) + ' km' : dStart + ' m'} · CR ${fmtSecWhole(targetSeg.crSec)}`;
        els.gateProximity.className = 'proximity-line';
      }
    }
  } else if (targetSeg) {
    els.gateProximity.textContent = `Cíl: ${targetSeg.shortName} · CR ${fmtSecWhole(targetSeg.crSec)} (${fmtNum(targetSeg.crSpeedKmh, 1)} km/h)`;
    els.gateProximity.className = 'proximity-line';
  }
}

function updateActiveSegmentBanner() {
  if (state.activeEfforts.size === 0) {
    els.activeSegmentBanner.hidden = true;
    return;
  }
  const list = Array.from(state.activeEfforts.values()).sort((a, b) => b.seg.distanceM - a.seg.distanceM);
  const main = list.find((x) => x.seg.id === state.targetSegId) || list[0];
  const lastPt = main.points[main.points.length - 1];
  const elapsedSec = Math.max(0.1, ((state.demoMode ? lastPt.t : Date.now()) - main.startTime) / 1000);
  const covered = Math.max(0, lastPt.distTotal - main.startDist);
  const pct = Math.min(100, (covered / main.seg.distanceM) * 100);
  const remain = Math.max(0, Math.round(main.seg.distanceM - covered));
  const avgKmh = (covered / elapsedSec) * 3.6;
  const expectedCr = (Math.min(covered, main.seg.distanceM) / main.seg.distanceM) * main.seg.crSec;
  const estDelta = elapsedSec - expectedCr;

  els.activeSegmentBanner.hidden = false;
  els.activeSegName.textContent = main.seg.name;
  els.activeSegSub.textContent =
    list.length > 1 ? `Současně měřeno ${list.length} úseků` : `${main.seg.piste} · ${main.seg.distanceM} m`;
  els.activeSegClock.textContent = fmtSec(elapsedSec, 1);
  els.activeSegBar.style.width = `${pct.toFixed(1)}%`;
  els.activeSegRemain.textContent = `${remain} m`;
  els.activeSegAvg.textContent = `${fmtNum(avgKmh, 1)} km/h`;
  els.activeSegTarget.textContent = fmtSecWhole(main.seg.crSec);
  els.activeSegDelta.textContent = `${estDelta <= 0 ? '' : '+'}${fmtNum(estDelta, 1)} s`;
  els.activeSegDelta.className = `mono ${estDelta <= 0 ? 'is-fast' : 'is-close'}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function renderSessionEfforts() {
  const n = state.sessionEfforts.length;
  els.sessionEffortsCount.textContent = n === 1 ? '1 úsek' : `${n} úseků`;
  if (n === 0) {
    els.sessionEffortsList.innerHTML =
      '<p class="empty-note">Jakmile projedeš kterýkoli z 9 úseků Klínovce, tady hned uvidíš přesný čas, rychlost a rozdíl k CR.</p>';
    return;
  }
  els.sessionEffortsList.innerHTML = state.sessionEfforts
    .map(
      (e, idx) => `
    <div class="effort-item" data-effort-idx="${idx}">
      <div class="effort-meta">
        <strong>${escapeHtml(e.segName)}</strong>
        <span class="muted">${escapeHtml(e.piste)} · prům. ${fmtNum(e.avgKmh)} · max ${fmtNum(e.maxKmh)} km/h · ${fmtNum(e.maxG || 1.0, 1)} G · ${Number(e.turns) || 0} obl.</span>
      </div>
      <div class="effort-stats">
        <strong class="mono effort-time-big">${fmtSec(e.timeSec, 1)}</strong>
        <span class="mono ${e.crDiffSec <= 0 ? 'is-fast' : 'is-close'}">${e.crDiffSec <= 0 ? '' : '+'}${fmtNum(e.crDiffSec)} s CR</span>
      </div>
    </div>`
    )
    .join('');

  els.sessionEffortsList.querySelectorAll('.effort-item').forEach((row) => {
    row.addEventListener('click', () => {
      const eff = state.sessionEfforts[Number(row.dataset.effortIdx)];
      if (eff) {
        state.lastShownEffort = eff;
        showInstantResult(eff);
        els.instantResultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });
}

// ==========================================
// DEMO SIMULÁTOR
// ==========================================
function stopDemoLoop() {
  if (state.demoTimer) {
    clearInterval(state.demoTimer);
    state.demoTimer = null;
  }
}

function buildDemoPoints(scenario) {
  const baseTime = Date.now();
  const out = [];

  if (scenario === 'parezovka-cr' || scenario === 'parezovka-pr') {
    const fast = scenario === 'parezovka-cr';
    const prePts = [
      [50.396382, 12.969111, 1235.5],
      [50.39656, 12.96925, 1234.4]
    ];
    const trace = [...prePts, ...PAREZOVKA_CR_TRACE.map((p) => [p[4], p[5], p[2]])];
    let curT = baseTime;

    for (let i = 0; i < trace.length - 1; i++) {
      const a = trace[i], b = trace[i + 1];
      const d = haversineM(a[0], a[1], b[0], b[1]);
      const progress = i / (trace.length - 1);
      let segKmh;
      if (fast) {
        segKmh = progress < 0.22 ? 52 + progress * 78 : progress < 0.65 ? 77 + Math.sin(progress * 4) * 14 : 81;
      } else {
        segKmh = progress < 0.22 ? 35 + progress * 65 : progress < 0.65 ? 54 + Math.sin(progress * 5) * 10 : 62;
      }
      const steps = Math.max(2, Math.round(d / 16));
      for (let k = 0; k < steps; k++) {
        const u = k / steps;
        const sway = (fast ? 0.00003 : 0.00011) * Math.sin((i * steps + k) * 0.7);
        const lat = a[0] + (b[0] - a[0]) * u;
        const lng = a[1] + (b[1] - a[1]) * u + sway;
        const alt = a[2] + (b[2] - a[2]) * u;
        const wave = Math.abs(Math.sin((i * steps + k) * 0.35));
        const gPeak = +(1.05 + wave * (fast ? 0.85 : 1.15)).toFixed(2);
        const gLat = +(wave * (fast ? 0.7 : 0.95)).toFixed(2);
        const turnsCum = Math.floor((i * steps + k) / (fast ? 9 : 6));
        out.push({
          t: Math.round(curT),
          lat,
          lng,
          alt,
          kmh: segKmh,
          acc: 4,
          gPeak,
          gLat,
          yawDegS: +(wave * 55).toFixed(1),
          vibRms: +(1.9 + wave * 1.6).toFixed(2),
          turnsCum,
          imuState: 'ski'
        });
        curT += ((d / steps) / (segKmh / 3.6)) * 1000;
      }
    }
    const last = trace[trace.length - 1];
    out.push({ t: Math.round(curT), lat: last[0], lng: last[1], alt: last[2], kmh: fast ? 80 : 60, acc: 4, gPeak: 1.2, gLat: 0.3, yawDegS: 12, vibRms: 2.1, turnsCum: out[out.length - 1]?.turnsCum || 8, imuState: 'ski' });
    return out;
  }

  const segId = scenario === 'damska' ? 9118294 : scenario === 'premostena' ? 38556431 : 38477815;
  const seg = KLINOVEC_SEGMENTS.find((s) => s.id === segId);
  const targetKmh = scenario === 'damska' ? 71 : scenario === 'premostena' ? 56 : 63;
  let curT = baseTime;
  for (let i = 0; i < seg.path.length - 1; i++) {
    const a = seg.path[i], b = seg.path[i + 1];
    const d = haversineM(a[0], a[1], b[0], b[1]);
    const steps = Math.max(4, Math.round(d / 20));
    for (let k = 0; k < steps; k++) {
      const u = k / steps;
      const kmh = targetKmh * (0.85 + 0.25 * Math.sin(((i + u) / seg.path.length) * Math.PI));
      const wave = Math.abs(Math.sin((i * steps + k) * 0.4));
      out.push({
        t: Math.round(curT),
        lat: a[0] + (b[0] - a[0]) * u,
        lng: a[1] + (b[1] - a[1]) * u,
        alt: a[2] + (b[2] - a[2]) * u,
        kmh,
        acc: 4,
        gPeak: +(1.1 + wave * 0.9).toFixed(2),
        gLat: +(wave * 0.75).toFixed(2),
        yawDegS: +(wave * 48).toFixed(1),
        vibRms: +(1.8 + wave * 1.4).toFixed(2),
        turnsCum: Math.floor((i * steps + k) / 7),
        imuState: 'ski'
      });
      curT += ((d / steps) / (kmh / 3.6)) * 1000;
    }
  }
  const end = seg.path[seg.path.length - 1];
  out.push({ t: Math.round(curT), lat: end[0], lng: end[1], alt: end[2], kmh: targetKmh * 0.9, acc: 4, gPeak: 1.2, gLat: 0.3, yawDegS: 10, vibRms: 1.9, turnsCum: out[out.length - 1]?.turnsCum || 10, imuState: 'ski' });
  return out;
}

function runDemoScenario(scenario) {
  if (scenario.startsWith('parezovka')) state.targetSegId = 11453807;
  else if (scenario === 'premostena') state.targetSegId = 38556431;
  else if (scenario === 'damska') state.targetSegId = 9118294;
  else state.targetSegId = 38477815;
  els.targetSegSelect.value = String(state.targetSegId);

  startRecording(true);
  const demoPts = buildDemoPoints(scenario);
  els.gpsStatus.textContent = 'Demo režim (zrychlené přehrávání bran)';
  let idx = 0;
  state.demoTimer = setInterval(() => {
    if (state.paused || !state.recording) return;
    if (idx >= demoPts.length) {
      stopDemoLoop();
      clearInterval(state.clockTimer);
      els.recState.textContent = 'Demo dokončeno. Klikni na Ukončit a uložit pro export do Stravy.';
      return;
    }
    ingestPoint(demoPts[idx]);
    idx++;
  }, 130);
}

// ==========================================
// SKUTEČNÝ ZIMNÍ MAPOVÝ ENGINE (OSM + OpenSnowMap + OFFLINE TOPO)
// ==========================================
const tileCache = new Map();

function latLngToTileXY(lat, lng, z) {
  const n = 2 ** z;
  const x = ((lng + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return [x, y];
}

function tileXYToLatLng(x, y, z) {
  const n = 2 ** z;
  const lng = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  return [(latRad * 180) / Math.PI, lng];
}

function getTileImage(url) {
  let entry = tileCache.get(url);
  if (entry) return entry;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  entry = { img, loaded: false, failed: false };
  img.onload = () => {
    entry.loaded = true;
    redrawAllCanvases();
  };
  img.onerror = () => {
    entry.failed = true;
  };
  img.src = url;
  tileCache.set(url, entry);
  return entry;
}

function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(10, Math.round(rect.width));
  const h = Math.max(10, Math.round(rect.height));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function getColors() {
  const dark = document.body.classList.contains('dark');
  return {
    dark,
    bg: dark ? '#11141C' : '#EFF2F6',
    contour: dark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.16)',
    text: dark ? '#F2F4F8' : '#16181D',
    muted: dark ? '#98A1B2' : '#585D68',
    grid: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
    red: '#C92A2A',
    blue: dark ? '#60A5FA' : '#1D4ED8',
    green: dark ? '#4ADE80' : '#15803D',
    orange: '#EA580C',
    lift: dark ? '#94A3B8' : '#475569'
  };
}

function drawMapCanvas(canvas, isFull) {
  if (!canvas || !canvas.offsetParent) return;
  const { ctx, w, h } = setupCanvas(canvas);
  const C = getColors();

  // Zoom & střed mapy
  let zoom = isFull ? state.mapZoom : 14.6;
  let cLat = state.mapCenterLat;
  let cLng = state.mapCenterLng;
  if (!isFull) {
    const last = state.points[state.points.length - 1];
    if (last) {
      cLat = last.lat;
      cLng = last.lng;
      zoom = 15.2;
    } else {
      const tSeg = KLINOVEC_SEGMENTS.find((s) => s.id === state.targetSegId) || KLINOVEC_SEGMENTS[0];
      cLat = (tSeg.start[0] + tSeg.end[0]) / 2;
      cLng = (tSeg.start[1] + tSeg.end[1]) / 2;
      zoom = 14.4;
    }
  }

  const tileZ = Math.max(12, Math.min(17, Math.round(zoom)));
  const scaleFactor = 2 ** (zoom - tileZ);
  const tilePx = 256 * scaleFactor;
  const [cxTile, cyTile] = latLngToTileXY(cLat, cLng, tileZ);

  const proj = (lat, lng) => {
    const [tx, ty] = latLngToTileXY(lat, lng, tileZ);
    return [w / 2 + (tx - cxTile) * tilePx, h / 2 + (ty - cyTile) * tilePx];
  };

  // 1. Offline topografické pozadí (viditelné vždy i bez internetu)
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);

  // Vrstevnice kolem vrcholu Klínovec (1 244 m)
  const [peakX, peakY] = proj(50.3962, 12.9685);
  ctx.save();
  ctx.strokeStyle = C.contour;
  ctx.lineWidth = 1;
  for (let r = 1; r <= 9; r++) {
    ctx.beginPath();
    ctx.ellipse(peakX, peakY, r * 48 * scaleFactor, r * 36 * scaleFactor, -0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Reálné zimní mapové dlaždice (OpenStreetMap + OpenSnowMap pistes)
  if (state.mapUseTiles) {
    const minTX = Math.floor(cxTile - w / (2 * tilePx)) - 1;
    const maxTX = Math.ceil(cxTile + w / (2 * tilePx)) + 1;
    const minTY = Math.floor(cyTile - h / (2 * tilePx)) - 1;
    const maxTY = Math.ceil(cyTile + h / (2 * tilePx)) + 1;

    ctx.save();
    if (C.dark) ctx.filter = 'brightness(0.78) contrast(1.06)';
    for (let tx = minTX; tx <= maxTX; tx++) {
      for (let ty = minTY; ty <= maxTY; ty++) {
        const dx = w / 2 + (tx - cxTile) * tilePx;
        const dy = h / 2 + (ty - cyTile) * tilePx;
        const base = getTileImage(`https://tile.openstreetmap.org/${tileZ}/${tx}/${ty}.png`);
        if (base.loaded) {
          ctx.drawImage(base.img, dx, dy, tilePx + 0.5, tilePx + 0.5);
        }
        const snow = getTileImage(`https://tiles.opensnowmap.org/pistes/${tileZ}/${tx}/${ty}.png`);
        if (snow.loaded) {
          ctx.drawImage(snow.img, dx, dy, tilePx + 0.5, tilePx + 0.5);
        }
      }
    }
    ctx.restore();
  }

  // 3. Lanovky Klínovce (čárkovaná linka s příčníky)
  for (const lift of KLINOVEC_LIFTS) {
    const [x1, y1] = proj(lift.start[0], lift.start[1]);
    const [x2, y2] = proj(lift.end[0], lift.end[1]);
    ctx.save();
    ctx.strokeStyle = C.lift;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Stanice
    [
      [x1, y1],
      [x2, y2]
    ].forEach(([sx, sy]) => {
      ctx.fillStyle = C.lift;
      ctx.fillRect(sx - 3, sy - 3, 6, 6);
    });
    if (isFull && zoom >= 14.5) {
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillStyle = C.text;
      ctx.strokeStyle = C.dark ? 'rgba(13,15,20,0.85)' : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      ctx.strokeText(lift.name, mx + 6, my);
      ctx.fillText(lift.name, mx + 6, my);
    }
    ctx.restore();
  }

  // 4. Všech 9 sjezdových segmentů jako výrazné koridory sjezdovek
  for (const seg of KLINOVEC_SEGMENTS) {
    const isActive = state.activeEfforts.has(seg.id);
    const isSelected = seg.id === (isFull ? state.highlightedSegId : state.targetSegId);

    ctx.save();
    ctx.beginPath();
    seg.path.forEach((p, i) => {
      const [x, y] = proj(p[0], p[1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });

    // Bílý podklad pod čarou pro čitelnost přes mapové dlaždice
    ctx.strokeStyle = C.dark ? 'rgba(13,15,20,0.75)' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = isActive || isSelected ? 7.5 : 4.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = isActive ? '#10B981' : seg.difficulty === 'red' ? C.red : C.blue;
    ctx.globalAlpha = seg.status === 'closed' && !isSelected ? 0.45 : isActive || isSelected ? 1 : 0.72;
    ctx.lineWidth = isActive || isSelected ? 4.2 : 2.4;
    if (seg.status === 'closed') ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();

    // Startovní a cílová brána vybraného / aktivního segmentu
    if (isSelected || isActive) {
      const [sx, sy] = proj(seg.start[0], seg.start[1]);
      const [ex, ey] = proj(seg.end[0], seg.end[1]);
      drawGateBadge(ctx, sx, sy, 'START', '#15803D', C);
      drawGateBadge(ctx, ex, ey, 'CÍL', '#16181D', C);
    }
  }

  // 5. Referenční CR stopa na Pařezovce (pokud je vybraná)
  const activeSelId = isFull ? state.highlightedSegId : state.targetSegId;
  if (activeSelId === 11453807 || activeSelId === 38477795) {
    ctx.save();
    ctx.beginPath();
    PAREZOVKA_CR_TRACE.forEach((p, i) => {
      const [x, y] = proj(p[4], p[5]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Rychlostně obarvená živá stopa uživatele (heat-line)
  if (state.points.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < state.points.length; i++) {
      const a = state.points[i - 1];
      const b = state.points[i];
      const [x1, y1] = proj(a.lat, a.lng);
      const [x2, y2] = proj(b.lat, b.lng);
      ctx.strokeStyle = speedToColor(b.kmh);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Aktuální pozice lyžaře se směrovou šipkou
    const cur = state.points[state.points.length - 1];
    const [cx, cy] = proj(cur.lat, cur.lng);
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(201,42,42,0.22)';
    ctx.fill();

    ctx.rotate(cur.heading);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fillStyle = '#C92A2A';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // 7. Orientační popisky (vrchol Klínovec 1 244 m)
  if (isFull) {
    ctx.save();
    ctx.font = '700 11px system-ui, sans-serif';
    for (const lm of KLINOVEC_LANDMARKS) {
      const [x, y] = proj(lm.lat, lm.lng);
      if (x > 10 && x < w - 80 && y > 16 && y < h - 24) {
        ctx.strokeStyle = C.dark ? 'rgba(13,15,20,0.9)' : 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 3;
        ctx.fillStyle = C.text;
        ctx.strokeText(lm.name, x + 6, y + 4);
        ctx.fillText(lm.name, x + 6, y + 4);
      }
    }
    ctx.restore();
  }
}

function drawGateBadge(ctx, x, y, label, color, C) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = '700 10px system-ui, sans-serif';
  const tw = ctx.measureText(label).width;
  const bx = x + 8;
  const by = y - 9;
  ctx.fillStyle = color;
  ctx.fillRect(bx, by, tw + 8, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(label, bx + 4, by + 11.5);
  ctx.restore();
}

function redrawAllCanvases() {
  drawMapCanvas(els.miniMapCanvas, false);
  drawMapCanvas(els.fullMapCanvas, true);
  if (state.lastShownEffort) drawResultCanvas(state.lastShownEffort);
}

// Dotykové a myší ovládání velké mapy (pan & wheel zoom)
function initMapInteractions() {
  let dragging = false;
  let lastX = 0, lastY = 0;

  const onDown = (e) => {
    dragging = true;
    state.mapFollow = false;
    els.mapFollowBtn.classList.remove('is-toggled');
    lastX = e.clientX;
    lastY = e.clientY;
    els.fullMapCanvas.setPointerCapture(e.pointerId);
  };

  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const tileZ = Math.max(12, Math.min(17, Math.round(state.mapZoom)));
    const tilePx = 256 * 2 ** (state.mapZoom - tileZ);
    const [cx, cy] = latLngToTileXY(state.mapCenterLat, state.mapCenterLng, tileZ);
    const [nLat, nLng] = tileXYToLatLng(cx - dx / tilePx, cy - dy / tilePx, tileZ);
    state.mapCenterLat = nLat;
    state.mapCenterLng = nLng;
    drawMapCanvas(els.fullMapCanvas, true);
  };

  const onUp = () => { dragging = false; };

  els.fullMapCanvas.addEventListener('pointerdown', onDown);
  els.fullMapCanvas.addEventListener('pointermove', onMove);
  els.fullMapCanvas.addEventListener('pointerup', onUp);
  els.fullMapCanvas.addEventListener('pointercancel', onUp);

  els.fullMapCanvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      state.mapZoom = Math.max(13, Math.min(17, state.mapZoom + (e.deltaY < 0 ? 0.35 : -0.35)));
      drawMapCanvas(els.fullMapCanvas, true);
    },
    { passive: false }
  );

  els.mapZoomInBtn.addEventListener('click', () => {
    state.mapZoom = Math.min(17, state.mapZoom + 0.6);
    drawMapCanvas(els.fullMapCanvas, true);
  });

  els.mapZoomOutBtn.addEventListener('click', () => {
    state.mapZoom = Math.max(13, state.mapZoom - 0.6);
    drawMapCanvas(els.fullMapCanvas, true);
  });

  els.mapFitBtn.addEventListener('click', () => {
    state.mapFollow = false;
    els.mapFollowBtn.classList.remove('is-toggled');
    state.mapCenterLat = 50.4012;
    state.mapCenterLng = 12.9742;
    state.mapZoom = 14.3;
    drawMapCanvas(els.fullMapCanvas, true);
  });

  els.mapFollowBtn.addEventListener('click', () => {
    state.mapFollow = !state.mapFollow;
    els.mapFollowBtn.classList.toggle('is-toggled', state.mapFollow);
    const last = state.points[state.points.length - 1];
    if (state.mapFollow && last) {
      state.mapCenterLat = last.lat;
      state.mapCenterLng = last.lng;
      state.mapZoom = 15.5;
    }
    drawMapCanvas(els.fullMapCanvas, true);
  });

  els.mapTileToggle.addEventListener('click', () => {
    state.mapUseTiles = !state.mapUseTiles;
    els.mapTileToggle.textContent = state.mapUseTiles ? 'Podklad: Zimní' : 'Podklad: Offline';
    els.mapModeDesc.textContent = state.mapUseTiles
      ? 'Reálné podklady OSM + vrstva sjezdovek (s offline zálohou)'
      : 'Čistý offline režim bez dat (vrstevnice, lanovky a brány)';
    redrawAllCanvases();
  });
}

// ==========================================
// GRAF & MAPA NA OKAMŽITÉ VÝSLEDKOVÉ KARTĚ
// ==========================================
function drawResultCanvas(effort) {
  if (!els.resultCanvas.offsetParent || !effort.points || effort.points.length < 2) return;
  const { ctx, w, h } = setupCanvas(els.resultCanvas);
  const C = getColors();
  ctx.clearRect(0, 0, w, h);

  const splitX = Math.round(w * 0.42);
  ctx.strokeStyle = C.grid;
  ctx.beginPath();
  ctx.moveTo(splitX, 10);
  ctx.lineTo(splitX, h - 10);
  ctx.stroke();

  // Vlevo: detail barevné stopy s oblouky vs. CR
  const ptsLatLng = effort.points.map((p) => [p[0], p[1]]);
  const isParez = effort.segId === 11453807 || effort.segId === 38477795;
  if (isParez) PAREZOVKA_CR_TRACE.forEach((p) => ptsLatLng.push([p[4], p[5]]));

  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lat, lng] of ptsLatLng) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = Math.max(0.0005, (maxLng - minLng) * cosLat);
  const spanY = Math.max(0.0005, maxLat - minLat);
  const pad = 18;
  const scale = Math.min((splitX - pad * 2) / spanX, (h - pad * 2) / spanY);
  const cx = (minLng + maxLng) / 2;
  const cy = (minLat + maxLat) / 2;
  const proj = (lat, lng) => [splitX / 2 + (lng - cx) * cosLat * scale, h / 2 - (lat - cy) * scale];

  if (isParez) {
    ctx.save();
    ctx.beginPath();
    PAREZOVKA_CR_TRACE.forEach((p, i) => {
      const [x, y] = proj(p[4], p[5]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = C.orange;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 1; i < effort.points.length; i++) {
    const a = effort.points[i - 1];
    const b = effort.points[i];
    const [x1, y1] = proj(a[0], a[1]);
    const [x2, y2] = proj(b[0], b[1]);
    ctx.strokeStyle = speedToColor(b[2]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();

  // Vpravo: rychlostní profil
  const padL = splitX + 32;
  const padR = 12;
  const padT = 16;
  const padB = 22;
  const gw = w - padL - padR;
  const gh = h - padT - padB;
  const maxSpd = Math.max(100, effort.maxKmh + 8);
  const yOf = (v) => padT + ((maxSpd - v) / maxSpd) * gh;

  ctx.font = '11px ui-monospace, monospace';
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'right';
  [90, 60, 30].forEach((v) => {
    const y = yOf(v);
    ctx.strokeStyle = C.grid;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(`${v}`, padL - 5, y + 4);
  });

  if (isParez) {
    ctx.save();
    ctx.beginPath();
    PAREZOVKA_CR_TRACE.forEach((p, i) => {
      const x = padL + (i / (PAREZOVKA_CR_TRACE.length - 1)) * gw;
      const y = yOf(p[3]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  effort.points.forEach((p, i) => {
    const x = padL + (i / Math.max(1, effort.points.length - 1)) * gw;
    const y = yOf(p[2]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = C.blue;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue;
  ctx.fillText(gw < 190 ? 'Ty (km/h)' : 'Tvoje rychlost (km/h)', padL, h - 6);
  if (isParez) {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.orange;
    ctx.fillText(gw < 190 ? 'CR' : 'CR 1:00', w - padR, h - 6);
  }
}

// ==========================================
// EXPORT DO STRAVY (GPX 1.1 + volitelné API v3)
// ==========================================
function buildGpxXml(run) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const trkpts = run.points
    .map(
      ([t, lat, lng, ele]) =>
        `      <trkpt lat="${lat}" lon="${lng}"><ele>${ele}</ele><time>${new Date(t).toISOString()}</time></trkpt>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="Klinovec Ski Tracker" version="1.1"
  xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${esc(run.title)}</name>
    <time>${run.createdAt}</time>
  </metadata>
  <trk>
    <name>${esc(run.title)}</name>
    <type>AlpineSki</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

function downloadRunTelemetryJson(run) {
  const jsonStr = JSON.stringify(run, null, 2);
  const d = new Date(run.createdAt);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
  const filename = `Klinovec_IMU_${stamp}.json`;

  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.saveAndShareGpx === 'function') {
    try {
      window.AndroidSkiBridge.saveAndShareGpx(filename, jsonStr);
      return;
    } catch (err) {
      alert(`Chyba ukládání JSON: ${err.message}`);
      return;
    }
  }

  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadRunGpx(run, openStrava = false) {
  const xml = buildGpxXml(run);
  const d = new Date(run.createdAt);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
  const filename = `Klinovec_${stamp}.gpx`;

  if (openStrava && window.AndroidSkiBridge && typeof window.AndroidSkiBridge.saveGpxAndOpenStrava === 'function') {
    try {
      window.AndroidSkiBridge.saveGpxAndOpenStrava(filename, xml);
      return;
    } catch (err) {
      alert(`Chyba ukládání GPX: ${err.message}`);
      return;
    }
  }

  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.saveAndShareGpx === 'function') {
    try {
      window.AndroidSkiBridge.saveAndShareGpx(filename, xml);
      return;
    } catch (err) {
      alert(`Chyba ukládání GPX: ${err.message}`);
      return;
    }
  }

  const blob = new Blob([xml], { type: 'application/gpx+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  if (openStrava) {
    window.open('https://www.strava.com/upload/select', '_blank', 'noopener,noreferrer');
  }
}

async function uploadRunToStravaApi(run, btnEl) {
  const token = localStorage.getItem(STORAGE_TOKEN);
  if (!token) {
    alert('Nejprve vlož svůj Strava OAuth Access Token v sekci výše, nebo použij tlačítko Stáhnout GPX.');
    return;
  }
  const orig = btnEl.textContent;
  btnEl.textContent = 'Odesílám...';
  btnEl.disabled = true;
  try {
    const form = new FormData();
    form.append('file', new Blob([buildGpxXml(run)], { type: 'application/gpx+xml' }), `${run.id}.gpx`);
    form.append('data_type', 'gpx');
    form.append('sport_type', 'AlpineSki');
    form.append('name', run.title);
    const res = await fetch('https://www.strava.com/api/v3/uploads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
    btnEl.textContent = 'Odesláno na Stravu';
    alert(`Jízda byla odeslána ke zpracování na Stravu (Upload ID: ${data.id}).`);
  } catch (err) {
    btnEl.textContent = orig;
    btnEl.disabled = false;
    alert(`Nahrání přes API selhalo (${err.message}). Použij tlačítko Stáhnout GPX.`);
  }
}

// ==========================================
// SEZNAMY & RENDERING
// ==========================================
function initTargetPicker() {
  els.targetSegSelect.innerHTML = KLINOVEC_SEGMENTS.map(
    (s) => `<option value="${s.id}">${s.shortName} (CR ${fmtSecWhole(s.crSec)})</option>`
  ).join('');
  els.targetSegSelect.value = String(state.targetSegId);
  els.targetSegSelect.addEventListener('change', () => {
    state.targetSegId = Number(els.targetSegSelect.value);
    state.highlightedSegId = state.targetSegId;
    updateRideStatsUI();
    renderMapSegmentStrip();
    redrawAllCanvases();
  });
}

function renderMapSegmentStrip() {
  els.mapSegmentStrip.innerHTML = KLINOVEC_SEGMENTS.map(
    (s) =>
      `<button type="button" class="map-seg-btn ${s.id === state.highlightedSegId ? 'is-active' : ''}" data-mid="${s.id}">${s.shortName} · ${fmtSecWhole(s.crSec)}</button>`
  ).join('');

  els.mapSegmentStrip.querySelectorAll('.map-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const seg = KLINOVEC_SEGMENTS.find((s) => s.id === Number(btn.dataset.mid));
      if (!seg) return;
      state.highlightedSegId = seg.id;
      state.mapFollow = false;
      els.mapFollowBtn.classList.remove('is-toggled');
      state.mapCenterLat = (seg.start[0] + seg.end[0]) / 2;
      state.mapCenterLng = (seg.start[1] + seg.end[1]) / 2;
      state.mapZoom = seg.distanceM < 600 ? 15.8 : 14.9;
      renderMapSegmentStrip();
      drawMapCanvas(els.fullMapCanvas, true);
    });
  });
}

function renderSegmentsList() {
  const filtered = KLINOVEC_SEGMENTS.filter((s) => {
    if (state.segmentFilter === 'red') return s.difficulty === 'red';
    if (state.segmentFilter === 'blue') return s.difficulty === 'blue';
    return true;
  });

  els.segmentsList.innerHTML = filtered
    .map((s) => {
      const myPr = state.prs[s.id] ?? null;
      const gap = myPr !== null ? +(myPr - s.crSec).toFixed(1) : null;
      return `
      <article class="seg-row ${s.status === 'closed' ? 'is-closed' : ''}">
        <div class="seg-row-top">
          <div class="seg-name-wrap">
            <span class="piste-tag ${s.difficulty === 'red' ? 'piste-red' : 'piste-blue'}">${s.piste}</span>
            <strong>${s.name}</strong>
            ${s.status === 'closed' ? '<span class="closed-tag">Zatím zavřeno</span>' : ''}
          </div>
          <span class="mono seg-pr-pill">${myPr !== null ? `Tvůj čas: ${fmtSec(myPr, 1)}` : 'Zatím bez času'}</span>
        </div>

        <div class="seg-stats-grid">
          <div class="seg-stat">
            <span>Rekord CR (1. místo)</span>
            <strong class="mono">${fmtSecWhole(s.crSec)} (${fmtNum(s.crSpeedKmh, 1)} km/h)</strong>
          </div>
          <div class="seg-stat">
            <span>TOP 10</span>
            <strong class="mono">${fmtSecWhole(s.top10Sec)} (${fmtNum(s.top10SpeedKmh, 1)} km/h)</strong>
          </div>
          <div class="seg-stat">
            <span>Tvůj osobní rekord</span>
            <strong class="mono">${myPr !== null ? fmtSec(myPr, 1) : 'Bez čisté jízdy'}</strong>
          </div>
          <div class="seg-stat">
            <span>Ztráta na CR</span>
            <strong class="mono ${gap !== null && gap <= 0 ? 'is-fast' : ''}">${gap === null ? 'čeká na jízdu' : `${gap <= 0 ? '' : '+'}${fmtNum(gap, 1)} s`}</strong>
          </div>
        </div>

        <p class="seg-tip">${s.tip}</p>

        <div class="seg-actions">
          <button type="button" class="btn-secondary btn-small set-target-btn" data-id="${s.id}">Nastavit jako cíl</button>
          <button type="button" class="btn-secondary btn-small show-on-map-btn" data-id="${s.id}">Ukázat na mapě</button>
          <a href="https://www.strava.com/segments/${s.id}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-small link-btn">Strava</a>
        </div>
      </article>`;
    })
    .join('');

  els.segmentsList.querySelectorAll('.set-target-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.targetSegId = Number(btn.dataset.id);
      state.highlightedSegId = state.targetSegId;
      els.targetSegSelect.value = String(state.targetSegId);
      updateRideStatsUI();
      switchTab('ride');
    });
  });

  els.segmentsList.querySelectorAll('.show-on-map-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const seg = KLINOVEC_SEGMENTS.find((s) => s.id === Number(btn.dataset.id));
      if (!seg) return;
      state.highlightedSegId = seg.id;
      state.mapFollow = false;
      els.mapFollowBtn.classList.remove('is-toggled');
      state.mapCenterLat = (seg.start[0] + seg.end[0]) / 2;
      state.mapCenterLng = (seg.start[1] + seg.end[1]) / 2;
      state.mapZoom = seg.distanceM < 600 ? 15.8 : 15.0;
      renderMapSegmentStrip();
      switchTab('map');
    });
  });
}

function renderHistory() {
  const token = localStorage.getItem(STORAGE_TOKEN);
  els.tokenStatus.textContent = token ? 'Token je uložen lokálně.' : 'Token není nastaven (použij stažení GPX).';

  if (state.history.length === 0) {
    els.historyList.innerHTML =
      '<p class="empty-note">Zatím tu není žádná uložená jízda. Spusť GPS záznam nebo Demo a klikni na Ukončit a uložit.</p>';
    return;
  }

  els.historyList.innerHTML = state.history
    .map((run) => {
      const dt = new Date(run.createdAt).toLocaleString('cs-CZ', {
        day: 'numeric',
        month: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      const effortsHtml = run.efforts.length
        ? `<div class="history-efforts-table">${run.efforts
            .map(
              (e) => `
          <div class="he-row">
            <div>
              <strong>${escapeHtml(e.segName)}</strong>
              <div class="muted">prům. ${fmtNum(e.avgKmh, 1)} · max ${fmtNum(e.maxKmh, 1)} km/h${e.maxG ? ` · ${fmtNum(e.maxG, 1)} G · ${Number(e.turns) || 0} obl.` : ''}</div>
            </div>
            <div class="he-right">
              <strong class="mono effort-time-big">${fmtSec(e.timeSec, 1)}</strong>
              <span class="mono ${e.crDiffSec <= 0 ? 'is-fast' : 'is-close'}">${e.crDiffSec <= 0 ? '' : '+'}${fmtNum(e.crDiffSec, 1)} s</span>
            </div>
          </div>`
            )
            .join('')}</div>`
        : '<div class="muted">Bez projetého úseku (pravděpodobně mimo brány Klínovce)</div>';
      return `
      <article class="history-card">
        <div class="history-top">
          <div>
            <strong>${escapeHtml(run.title)}</strong>
            <div class="muted">${escapeHtml(dt)}${run.maxG ? ` · Max ${fmtNum(run.maxG, 1)} G · ${Number(run.turns) || 0} oblouků` : ''}</div>
          </div>
          <span class="mono muted">${run.points.length} bodů</span>
        </div>
        <div class="history-metrics">
          <div><span class="muted">Doba</span><div class="mono"><strong>${fmtClockHms(run.durationSec * 1000)}</strong></div></div>
          <div><span class="muted">Vzdálenost</span><div class="mono"><strong>${fmtNum(run.distanceM / 1000, 2)} km</strong></div></div>
          <div><span class="muted">Sjezdy / Klesání</span><div class="mono"><strong>${Number(run.runCount) || 1}x · ${Number(run.dropM) || 0} m</strong></div></div>
          <div><span class="muted">Max rychlost</span><div class="mono"><strong>${fmtNum(run.maxSpeedKmh, 1)} km/h</strong></div></div>
        </div>
        ${effortsHtml}
        <div class="history-actions">
          <button type="button" class="btn-primary btn-small strava-gpx-btn" data-id="${escapeHtml(run.id)}">Uložit GPX + Otevřít Stravu</button>
          <button type="button" class="btn-secondary btn-small dl-gpx-btn" data-id="${escapeHtml(run.id)}">Sdílet GPX</button>
          <button type="button" class="btn-secondary btn-small dl-json-btn" data-id="${escapeHtml(run.id)}">IMU JSON</button>
          <button type="button" class="btn-ghost btn-small del-run-btn" data-id="${escapeHtml(run.id)}">Smazat</button>
        </div>
      </article>`;
    })
    .join('');

  els.historyList.querySelectorAll('.strava-gpx-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const run = state.history.find((r) => r.id === btn.dataset.id);
      if (run) downloadRunGpx(run, true);
    });
  });

  els.historyList.querySelectorAll('.dl-gpx-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const run = state.history.find((r) => r.id === btn.dataset.id);
      if (run) downloadRunGpx(run, false);
    });
  });

  els.historyList.querySelectorAll('.dl-json-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const run = state.history.find((r) => r.id === btn.dataset.id);
      if (run) downloadRunTelemetryJson(run);
    });
  });

  els.historyList.querySelectorAll('.del-run-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.history = state.history.filter((r) => r.id !== btn.dataset.id);
      saveHistory();
      renderHistory();
    });
  });
}

// Události
els.startBtn.addEventListener('click', () => startRecording(false));
els.pauseBtn.addEventListener('click', togglePause);
els.stopBtn.addEventListener('click', stopAndSaveRecording);
els.demoBtn.addEventListener('click', () => runDemoScenario(els.demoSelect.value));

document.querySelectorAll('.filter-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    state.segmentFilter = btn.dataset.filter;
    renderSegmentsList();
  });
});

els.saveTokenBtn.addEventListener('click', () => {
  const val = els.stravaTokenInput.value.trim();
  if (!val) return;
  localStorage.setItem(STORAGE_TOKEN, val);
  els.stravaTokenInput.value = '';
  renderHistory();
});

els.clearTokenBtn.addEventListener('click', () => {
  localStorage.removeItem(STORAGE_TOKEN);
  renderHistory();
});

els.clearHistoryBtn.addEventListener('click', () => {
  if (state.history.length === 0) return;
  if (confirm('Opravdu vymazat všechny uložené jízdy?')) {
    state.history = [];
    saveHistory();
    renderHistory();
  }
});

// Callbacky nativní Android GPS + IMU služby (APK - funguje i se zhasnutým displejem v kapse!)
window.onNativeSensorsReady = (summary) => {
  if (summary) {
    state.sensorSummary = summary;
    if (els.liveImuBadge) els.liveImuBadge.textContent = summary;
  }
};

window.onNativeGpsPoint = (lat, lng, alt, speedMs, accuracy, timestamp, gPeak, gLat, yawDegS, vibRms, turnsCum, imuState) => {
  if (state.paused || !state.recording || state.demoMode) return;
  els.gpsStatus.textContent = `GPS ±${Math.round(accuracy)} m · IMU aktivní`;
  if (accuracy > 80 && state.points.length > 0) return;
  ingestPoint({
    t: timestamp || Date.now(),
    lat,
    lng,
    alt: typeof alt === 'number' && !Number.isNaN(alt) ? alt : state.liveAltM,
    kmh: typeof speedMs === 'number' && speedMs >= 0 ? speedMs * 3.6 : null,
    acc: accuracy,
    gPeak: typeof gPeak === 'number' ? gPeak : 1.0,
    gLat: typeof gLat === 'number' ? gLat : 0.0,
    yawDegS: typeof yawDegS === 'number' ? yawDegS : 0.0,
    vibRms: typeof vibRms === 'number' ? vibRms : 0.0,
    turnsCum: typeof turnsCum === 'number' ? turnsCum : state.liveTurns,
    imuState: typeof imuState === 'string' ? imuState : null
  });
};

// Dávková synchronizace bodů nasbíraných na pozadí v kapse po odemknutí telefonu
window.onNativeSyncBatch = (samples, sessionStartMs) => {
  if (!Array.isArray(samples) || samples.length === 0) return;
  if (!state.recording) {
    state.recording = true;
    state.paused = false;
    state.demoMode = false;
    state.startTimestamp = sessionStartMs || Date.now();
    state.elapsedMs = Date.now() - state.startTimestamp;
    state.lastTickMs = Date.now();
    els.startBtn.hidden = true;
    els.pauseBtn.hidden = false;
    els.stopBtn.hidden = false;
    els.recState.textContent = 'Záznam aktivní (GPS + IMU v kapse)';
    els.headerStatus.textContent = 'Záznam GPS + IMU na pozadí aktivní';
  }
  const lastRecordedT = state.points.length ? state.points[state.points.length - 1].t : 0;
  for (const s of samples) {
    const [t, lat, lng, alt, speedMs, acc, gPeak, gLat, yawDegS, vibRms, turnsCum, imuState] = s;
    if (t <= lastRecordedT) continue;
    ingestPoint(
      {
        t,
        lat,
        lng,
        alt: typeof alt === 'number' && !Number.isNaN(alt) ? alt : state.liveAltM,
        kmh: typeof speedMs === 'number' && speedMs >= 0 ? speedMs * 3.6 : null,
        acc,
        gPeak: typeof gPeak === 'number' ? gPeak : 1.0,
        gLat: typeof gLat === 'number' ? gLat : 0.0,
        yawDegS: typeof yawDegS === 'number' ? yawDegS : 0.0,
        vibRms: typeof vibRms === 'number' ? vibRms : 0.0,
        turnsCum: typeof turnsCum === 'number' ? turnsCum : state.liveTurns,
        imuState: typeof imuState === 'string' ? imuState : null
      },
      true
    );
  }
  state.elapsedMs = Math.max(state.elapsedMs, Date.now() - state.startTimestamp);
  els.recTimer.textContent = fmtClockHms(state.elapsedMs);
  updateRideStatsUI();
  updateActiveSegmentBanner();
  renderSessionEfforts();
  redrawAllCanvases();
};

if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.getSensorSummary === 'function') {
  try {
    state.sensorSummary = window.AndroidSkiBridge.getSensorSummary() || state.sensorSummary;
  } catch {}
}

window.onNativeGpsStatus = (msg) => {
  els.gpsStatus.textContent = msg;
};

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.AndroidSkiBridge) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Inicializace
initTheme();
updateVoiceBtnUI();
initTargetPicker();
initMapInteractions();
checkDraftRecovery();
renderMapSegmentStrip();
renderSegmentsList();
renderHistory();
updateRideStatsUI();
window.addEventListener('resize', redrawAllCanvases);
requestAnimationFrame(redrawAllCanvases);
