import { KLINOVEC_SEGMENTS, PAREZOVKA_CR_TRACE } from './segments.js';

const STORAGE_RUNS = 'klinovec_ski_runs_v1';
const STORAGE_PRS = 'klinovec_ski_prs_v1';
const STORAGE_TOKEN = 'klinovec_strava_token_v1';
const STORAGE_THEME = 'klinovec_theme_v1';
const STORAGE_VOICE = 'klinovec_voice_v1';

// Stav aplikace
const state = {
  recording: false,
  paused: false,
  demoMode: false,
  demoTimer: null,
  watchId: null,
  wakeLock: null,
  voiceEnabled: localStorage.getItem(STORAGE_VOICE) !== 'off',
  clockTimer: null,
  startTimestamp: 0,
  elapsedMs: 0,
  lastTickMs: 0,

  points: [], // { t, lat, lng, alt, kmh, acc, distTotal }
  totalDistM: 0,
  totalDropM: 0,
  maxSpeedKmh: 0,
  liveSpeedKmh: 0,
  liveAltM: 1233,

  // Běžící pokusy v úsecích (může jich běžet více najednou, např. Pařezovka + Blue upper + Pařezovka 3)
  activeEfforts: new Map(), // segId -> { seg, startTime, startDist, startIdx, maxKmh, points }
  cooldowns: new Map(), // segId -> timestamp (aby se stejný úsek nespustil ihned znovu)
  sessionEfforts: [], // dokončené úseky v aktuální jízdě
  lastShownEffort: null,

  prs: loadPrs(),
  history: loadHistory(),
  segmentFilter: 'all',
  highlightedSegId: 11453807
};

// DOM reference
const $ = (id) => document.getElementById(id);
const els = {
  voiceBtn: $('voiceBtn'),
  themeBtn: $('themeBtn'),
  recState: $('recState'),
  gpsStatus: $('gpsStatus'),
  recTimer: $('recTimer'),
  startBtn: $('startBtn'),
  pauseBtn: $('pauseBtn'),
  stopBtn: $('stopBtn'),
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

  liveSpeed: $('liveSpeed'),
  maxSpeed: $('maxSpeed'),
  totalDist: $('totalDist'),
  liveAlt: $('liveAlt'),
  totalDrop: $('totalDrop'),

  instantResultCard: $('instantResultCard'),
  resSegName: $('resSegName'),
  resVerdict: $('resVerdict'),
  closeResultBtn: $('closeResultBtn'),
  resTime: $('resTime'),
  resCrDiff: $('resCrDiff'),
  resSpeeds: $('resSpeeds'),
  resPrDiff: $('resPrDiff'),
  resSplitsWrap: $('resSplitsWrap'),
  resSplitsTable: $('resSplitsTable'),
  resultCanvas: $('resultCanvas'),

  liveMapCanvas: $('liveMapCanvas'),
  pointsCount: $('pointsCount'),
  sessionEffortsCount: $('sessionEffortsCount'),
  sessionEffortsList: $('sessionEffortsList'),

  overviewMapCanvas: $('overviewMapCanvas'),
  segmentsList: $('segmentsList'),

  stravaTokenInput: $('stravaTokenInput'),
  saveTokenBtn: $('saveTokenBtn'),
  clearTokenBtn: $('clearTokenBtn'),
  tokenStatus: $('tokenStatus'),
  clearHistoryBtn: $('clearHistoryBtn'),
  historyList: $('historyList')
};

// Pomocné funkce pro formátování a výpočty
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

function fmtSec(sec, decimals = 1) {
  if (sec === null || sec === undefined || Number.isNaN(sec)) return 'bez času';
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  if (mins === 0) return `${rem.toFixed(decimals).replace('.', ',')} s`;
  const padded = rem < 10 ? `0${rem.toFixed(decimals)}` : rem.toFixed(decimals);
  return `${mins}:${padded.replace('.', ',')}`;
}

function fmtSecWhole(sec) {
  if (sec === null || sec === undefined) return 'bez PR';
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  if (mins === 0) return `${rem} s`;
  return `${mins}:${String(rem).padStart(2, '0')}`;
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
    return { ...base, ...saved };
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

function speak(text) {
  if (!state.voiceEnabled) return;
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.speakCzech === 'function') {
    try {
      window.AndroidSkiBridge.speakCzech(text);
      return;
    } catch {
      // Fallback na Web Speech API
    }
  }
  if (!('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'cs-CZ';
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  } catch {
    // Hlasová syntéza nemusí být dostupná
  }
}

async function acquireWakeLock() {
  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.setKeepScreenOn === 'function') {
    try { window.AndroidSkiBridge.setKeepScreenOn(true); } catch {}
  }
  if ('wakeLock' in navigator) {
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      // Ignorovat, pokud prohlížeč zamítne
    }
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

// Přepínání záložek a tématu
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('is-active'));
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-active'));
    btn.classList.add('is-active');
    const target = $(`tab-${btn.dataset.tab}`);
    if (target) target.classList.add('is-active');
    if (btn.dataset.tab === 'segments') {
      renderSegmentsList();
      requestAnimationFrame(drawOverviewMap);
    }
    if (btn.dataset.tab === 'history') {
      renderHistory();
    }
    if (btn.dataset.tab === 'ride') {
      requestAnimationFrame(() => {
        drawLiveMap();
        if (state.lastShownEffort) drawResultCanvas(state.lastShownEffort);
      });
    }
  });
});

function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME);
  if (saved === 'dark') {
    document.body.classList.add('dark');
    els.themeBtn.textContent = 'Světlý';
  }
}

els.themeBtn.addEventListener('click', () => {
  const isDark = document.body.classList.toggle('dark');
  localStorage.setItem(STORAGE_THEME, isDark ? 'dark' : 'light');
  els.themeBtn.textContent = isDark ? 'Světlý' : 'Tmavý';
  drawLiveMap();
  drawOverviewMap();
  if (state.lastShownEffort) drawResultCanvas(state.lastShownEffort);
});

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

els.voiceBtn.addEventListener('click', () => {
  state.voiceEnabled = !state.voiceEnabled;
  localStorage.setItem(STORAGE_VOICE, state.voiceEnabled ? 'on' : 'off');
  if (!state.voiceEnabled) {
    stopSpeakingNow();
  }
  updateVoiceBtnUI();
});

els.closeResultBtn.addEventListener('click', () => {
  els.instantResultCard.hidden = true;
});

// Spuštění reálného GPS záznamu
function startRecording(isDemo = false) {
  stopDemoLoop();
  state.recording = true;
  state.paused = false;
  state.demoMode = isDemo;
  state.startTimestamp = Date.now();
  state.elapsedMs = 0;
  state.lastTickMs = Date.now();
  state.points = [];
  state.totalDistM = 0;
  state.totalDropM = 0;
  state.maxSpeedKmh = 0;
  state.liveSpeedKmh = 0;
  state.activeEfforts.clear();
  state.cooldowns.clear();
  state.sessionEfforts = [];
  state.lastShownEffort = null;

  els.instantResultCard.hidden = true;
  els.activeSegmentBanner.hidden = true;
  els.startBtn.hidden = true;
  els.pauseBtn.hidden = false;
  els.stopBtn.hidden = false;
  els.pauseBtn.textContent = 'Pauza';
  els.recState.textContent = isDemo ? 'Běží demo simulace' : 'Záznam aktivní (GPS)';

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

  if (!isDemo) {
    if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.startNativeGps === 'function') {
      els.gpsStatus.textContent = 'Android GPS: čekám na signál ze satelitů...';
      try {
        window.AndroidSkiBridge.startNativeGps();
      } catch (e) {
        els.gpsStatus.textContent = `Chyba Android GPS: ${e.message}`;
      }
      return;
    }
    if (!('geolocation' in navigator)) {
      els.gpsStatus.textContent = 'GPS není v tomto prohlížeči podporováno (použij Demo).';
      return;
    }
    els.gpsStatus.textContent = 'GPS: zaměřuji polohu na Klínovci...';
    state.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (state.paused || !state.recording) return;
        const { latitude, longitude, altitude, speed, accuracy } = pos.coords;
        els.gpsStatus.textContent = `GPS: přesnost ±${Math.round(accuracy)} m`;
        if (accuracy > 45 && state.points.length > 0) return; // filtr hrubého skoku GPS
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
        els.gpsStatus.textContent = `Chyba GPS: ${err.message}. Pro mobil je potřeba HTTPS nebo localhost.`;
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
  releaseWakeLock();

  const durationSec = Math.max(1, Math.round(state.elapsedMs / 1000));
  if (state.points.length >= 2) {
    const run = {
      id: `run_${Date.now()}`,
      createdAt: new Date(state.startTimestamp).toISOString(),
      title: state.demoMode ? 'Klínovec (Demo jízda)' : 'Klínovec alpské lyžování',
      isDemo: state.demoMode,
      durationSec,
      distanceM: Math.round(state.totalDistM),
      dropM: Math.round(state.totalDropM),
      maxSpeedKmh: +state.maxSpeedKmh.toFixed(1),
      efforts: state.sessionEfforts.map((e) => ({
        segId: e.segId,
        segName: e.segName,
        timeSec: e.timeSec,
        avgKmh: e.avgKmh,
        maxKmh: e.maxKmh,
        crDiffSec: e.crDiffSec
      })),
      // Uložíme kompaktní GPS body pro pozdější GPX export do Stravy
      points: state.points.map((p) => [p.t, +p.lat.toFixed(6), +p.lng.toFixed(6), +p.alt.toFixed(1)])
    };
    state.history.unshift(run);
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
  els.recState.textContent = state.points.length >= 2 ? 'Jízda uložena (připraveno pro export do Stravy)' : 'Záznam ukončen';
  els.gpsStatus.textContent = 'GPS: neaktivní';
  renderHistory();
}

// Zpracování každého GPS bodu a detekce všech 9 klínoveckých bran
function ingestPoint(raw) {
  const prev = state.points[state.points.length - 1];
  let stepDist = 0;
  let kmh = raw.kmh;

  if (prev) {
    stepDist = haversineM(prev.lat, prev.lng, raw.lat, raw.lng);
    const dtSec = Math.max(0.1, (raw.t - prev.t) / 1000);
    if (kmh === null || kmh === undefined) {
      kmh = (stepDist / dtSec) * 3.6;
    }
    // Ochrana proti extrémnímu GPS skoku
    if (kmh > 145) return;
    state.totalDistM += stepDist;
    if (prev.alt > raw.alt) {
      state.totalDropM += prev.alt - raw.alt;
    }
  } else {
    kmh = kmh || 0;
  }

  const pt = {
    t: raw.t,
    lat: raw.lat,
    lng: raw.lng,
    alt: raw.alt,
    kmh: Math.max(0, kmh),
    acc: raw.acc || 5,
    distTotal: state.totalDistM
  };
  state.points.push(pt);
  state.liveSpeedKmh = pt.kmh;
  state.liveAltM = pt.alt;
  if (pt.kmh > state.maxSpeedKmh) state.maxSpeedKmh = pt.kmh;

  processSegmentGates(pt, state.points.length - 1);
  updateRideStatsUI();
  updateActiveSegmentBanner();
  drawLiveMap();
}

function processSegmentGates(pt, ptIdx) {
  const now = pt.t;

  for (const seg of KLINOVEC_SEGMENTS) {
    const active = state.activeEfforts.get(seg.id);

    if (!active) {
      const coolUntil = state.cooldowns.get(seg.id) || 0;
      if (now < coolUntil) continue;
      const dStart = haversineM(pt.lat, pt.lng, seg.start[0], seg.start[1]);
      if (dStart <= seg.gateRadiusM) {
        state.activeEfforts.set(seg.id, {
          seg,
          startTime: pt.t,
          startDist: pt.distTotal,
          startIdx: ptIdx,
          maxKmh: pt.kmh,
          points: [pt]
        });
      }
    } else {
      active.points.push(pt);
      if (pt.kmh > active.maxKmh) active.maxKmh = pt.kmh;

      const elapsedSec = (pt.t - active.startTime) / 1000;
      const coveredDist = pt.distTotal - active.startDist;
      const dEnd = haversineM(pt.lat, pt.lng, seg.end[0], seg.end[1]);

      // Zrušit pokus pokud uživatel jel jinam nebo vypršel časový limit (15 min)
      if (elapsedSec > 900 || coveredDist > seg.distanceM * 1.9) {
        state.activeEfforts.delete(seg.id);
        continue;
      }

      // Průjezd cílovou bránou po ujetí alespoň 60 % délky segmentu
      if (dEnd <= seg.gateRadiusM + 10 && coveredDist >= seg.distanceM * 0.6) {
        finishSegmentEffort(active, pt);
        state.activeEfforts.delete(seg.id);
        state.cooldowns.set(seg.id, now + 35000);
      }
    }
  }
}

function finishSegmentEffort(active, endPt) {
  const seg = active.seg;
  const timeSec = Math.max(1, (endPt.t - active.startTime) / 1000);
  const actualDist = Math.max(50, endPt.distTotal - active.startDist);
  const avgKmh = (actualDist / timeSec) * 3.6;
  const maxKmh = Math.max(active.maxKmh, avgKmh);
  const crDiffSec = +(timeSec - seg.crSec).toFixed(1);

  const prevPr = state.prs[seg.id] ?? null;
  let isNewPr = false;
  let prDiffSec = null;
  if (prevPr === null || timeSec < prevPr) {
    prDiffSec = prevPr !== null ? +(timeSec - prevPr).toFixed(1) : null;
    state.prs[seg.id] = +timeSec.toFixed(1);
    savePrs();
    isNewPr = true;
  } else {
    prDiffSec = +(timeSec - prevPr).toFixed(1);
  }

  // Výpočet mezičasů pro segmenty s definovanými CR mezičasy (Pařezovka)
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
      const myCumSec = +((matchPt.t - active.startTime) / 1000).toFixed(1);
      const diff = +(myCumSec - sp.crSec).toFixed(1);
      return {
        label: sp.label,
        mySec: myCumSec,
        crSec: sp.crSec,
        diff
      };
    });
  }

  const effort = {
    id: `eff_${Date.now()}_${seg.id}`,
    segId: seg.id,
    segName: seg.name,
    piste: seg.piste,
    timeSec: +timeSec.toFixed(1),
    avgKmh: +avgKmh.toFixed(1),
    maxKmh: +maxKmh.toFixed(1),
    crSec: seg.crSec,
    crDiffSec,
    top10Sec: seg.top10Sec,
    prevPr,
    isNewPr,
    prDiffSec,
    actualDistM: Math.round(actualDist),
    splits,
    points: active.points.map((p) => [p.lat, p.lng, p.kmh, p.alt])
  };

  state.sessionEfforts.unshift(effort);
  state.lastShownEffort = effort;
  showInstantResult(effort);
  renderSessionEfforts();
  renderSegmentsList();

  // Hlasové ohlášení ihned po projetí cíle
  const spokenName = seg.name.replace('[Klínovec]', '').trim();
  if (crDiffSec <= 0) {
    speak(`${spokenName} dokončena. Čas ${Math.round(timeSec)} sekund. Nový rekord, o ${Math.abs(crDiffSec).toFixed(1)} sekundy rychlejší než první místo!`);
  } else if (timeSec <= seg.top10Sec) {
    speak(`${spokenName}. Čas ${Math.round(timeSec)} sekund. Top deset, ztráta na rekord ${crDiffSec.toFixed(1)} sekundy.`);
  } else {
    speak(`${spokenName}. Čas ${Math.round(timeSec)} sekund, průměr ${Math.round(avgKmh)} kilometrů v hodině.`);
  }
}

function showInstantResult(effort) {
  els.instantResultCard.hidden = false;
  els.instantResultCard.classList.toggle('is-slower', effort.crDiffSec > 0);
  els.resSegName.textContent = `${effort.segName} (${effort.piste})`;

  if (effort.crDiffSec <= 0) {
    els.resVerdict.textContent = `Překonaný rekord CR o ${fmtNum(Math.abs(effort.crDiffSec))} s! Nezapomeň při nahrání na Stravu nastavit viditelnost Všichni.`;
    els.resVerdict.className = 'verdict-text is-fast';
  } else if (effort.timeSec <= effort.top10Sec) {
    els.resVerdict.textContent = `Čas v TOP 10. Na 1. místo (CR) chybí ${fmtNum(effort.crDiffSec)} s.`;
    els.resVerdict.className = 'verdict-text is-close';
  } else {
    els.resVerdict.textContent = `Dojeto. Na CR (${fmtSecWhole(effort.crSec)}) chybí ${fmtNum(effort.crDiffSec)} s, na TOP 10 (${fmtSecWhole(effort.top10Sec)}) chybí ${fmtNum(effort.timeSec - effort.top10Sec)} s.`;
    els.resVerdict.className = 'verdict-text';
  }

  els.resTime.textContent = fmtSec(effort.timeSec, 1);
  els.resCrDiff.textContent = `${effort.crDiffSec <= 0 ? '' : '+'}${fmtNum(effort.crDiffSec)} s`;
  els.resCrDiff.className = `mono big ${effort.crDiffSec <= 0 ? 'is-fast' : 'is-close'}`;
  els.resSpeeds.textContent = `${fmtNum(effort.avgKmh)} / ${fmtNum(effort.maxKmh)} km/h`;

  if (effort.isNewPr) {
    els.resPrDiff.textContent = effort.prDiffSec !== null ? `Nový PR (${fmtNum(effort.prDiffSec)} s)` : 'První uložený PR';
    els.resPrDiff.className = 'mono is-fast';
  } else {
    els.resPrDiff.textContent = `PR ${fmtSec(effort.prevPr, 1)} (+${fmtNum(effort.prDiffSec)} s)`;
    els.resPrDiff.className = 'mono';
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
  els.maxSpeed.textContent = `${fmtNum(state.maxSpeedKmh, 1)} km/h`;
  els.totalDist.textContent = `${fmtNum(state.totalDistM / 1000, 2)} km`;
  els.liveAlt.textContent = `${Math.round(state.liveAltM)} m`;
  els.totalDrop.textContent = `${Math.round(state.totalDropM)} m`;
  els.pointsCount.textContent = `${state.points.length} GPS bodů`;
}

function updateActiveSegmentBanner() {
  if (state.activeEfforts.size === 0) {
    els.activeSegmentBanner.hidden = true;
    return;
  }
  // Vybereme nejdelší z aktuálně probíhajících segmentů jako hlavní (např. celou Pařezovku před dílčím úsekem)
  const list = Array.from(state.activeEfforts.values()).sort((a, b) => b.seg.distanceM - a.seg.distanceM);
  const main = list[0];
  const lastPt = main.points[main.points.length - 1];
  const elapsedSec = Math.max(0.1, ((state.demoMode ? lastPt.t : Date.now()) - main.startTime) / 1000);
  const covered = Math.max(0, lastPt.distTotal - main.startDist);
  const pct = Math.min(100, (covered / main.seg.distanceM) * 100);
  const remain = Math.max(0, Math.round(main.seg.distanceM - covered));
  const avgKmh = (covered / elapsedSec) * 3.6;

  // Odhadovaný rozdíl oproti CR tempu
  const expectedCrTimeAtCovered = (Math.min(covered, main.seg.distanceM) / main.seg.distanceM) * main.seg.crSec;
  const estDelta = elapsedSec - expectedCrTimeAtCovered;

  els.activeSegmentBanner.hidden = false;
  els.activeSegName.textContent = main.seg.name;
  els.activeSegSub.textContent =
    list.length > 1 ? `Současně měřeno ${list.length} překrývajících se úseků` : `${main.seg.piste} · ${main.seg.distanceM} m`;
  els.activeSegClock.textContent = fmtSec(elapsedSec, 1);
  els.activeSegBar.style.width = `${pct.toFixed(1)}%`;
  els.activeSegRemain.textContent = `${remain} m`;
  els.activeSegAvg.textContent = `${fmtNum(avgKmh, 1)} km/h`;
  els.activeSegTarget.textContent = `${fmtSecWhole(main.seg.crSec)} (${fmtNum(main.seg.crSpeedKmh, 1)} km/h)`;
  els.activeSegDelta.textContent = `${estDelta <= 0 ? '' : '+'}${fmtNum(estDelta, 1)} s`;
  els.activeSegDelta.className = `mono ${estDelta <= 0 ? 'is-fast' : 'is-close'}`;
}

function renderSessionEfforts() {
  els.sessionEffortsCount.textContent = String(state.sessionEfforts.length);
  if (state.sessionEfforts.length === 0) {
    els.sessionEffortsList.innerHTML =
      '<p class="empty-note">Zatím nebyl projet žádný úsek. Spusť GPS záznam na svahu nebo vyzkoušej Demo jízdu nahoře.</p>';
    return;
  }
  els.sessionEffortsList.innerHTML = state.sessionEfforts
    .map(
      (e, idx) => `
    <div class="effort-item" data-effort-idx="${idx}">
      <div class="effort-meta">
        <strong>${e.segName}</strong>
        <span class="muted">${e.piste} · průměr ${fmtNum(e.avgKmh)} km/h · max ${fmtNum(e.maxKmh)} km/h</span>
      </div>
      <div class="effort-stats">
        <strong class="mono">${fmtSec(e.timeSec, 1)}</strong>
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
// DEMO SIMULÁTOR (pro okamžité testování doma)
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
    // Vygenerujeme plynulou trasu přes všech 4 segmentů Pařezovky (začíná o 45 m výš u Blue upper part)
    const prePts = [
      [50.396382, 12.969111, 1235.5],
      [50.39656, 12.96925, 1234.4]
    ];
    const trace = [...prePts, ...PAREZOVKA_CR_TRACE.map((p) => [p[4], p[5], p[2]])];
    let curT = baseTime;

    for (let i = 0; i < trace.length - 1; i++) {
      const a = trace[i];
      const b = trace[i + 1];
      const d = haversineM(a[0], a[1], b[0], b[1]);
      // Rychlost v úseku: u CR verze letmý start 52 km/h a max 95 km/h; u PR verze pomalejší s oblouky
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
        // Přidáme realistické drobné carvingové obloučky do stran
        const sway = (fast ? 0.00003 : 0.00011) * Math.sin((i * steps + k) * 0.7);
        const lat = a[0] + (b[0] - a[0]) * u;
        const lng = a[1] + (b[1] - a[1]) * u + sway;
        const alt = a[2] + (b[2] - a[2]) * u;
        const stepM = d / steps;
        const dtMs = (stepM / (segKmh / 3.6)) * 1000;
        out.push({ t: Math.round(curT), lat, lng, alt, kmh: segKmh, acc: 4 });
        curT += dtMs;
      }
    }
    const last = trace[trace.length - 1];
    out.push({ t: Math.round(curT), lat: last[0], lng: last[1], alt: last[2], kmh: fast ? 80 : 60, acc: 4 });
    return out;
  }

  // Dámská nebo Turistická z jejich reálné trasy
  const segId = scenario === 'damska' ? 9118294 : 38477815;
  const seg = KLINOVEC_SEGMENTS.find((s) => s.id === segId);
  const targetKmh = scenario === 'damska' ? 71 : 63;
  let curT = baseTime;
  for (let i = 0; i < seg.path.length - 1; i++) {
    const a = seg.path[i];
    const b = seg.path[i + 1];
    const d = haversineM(a[0], a[1], b[0], b[1]);
    const steps = Math.max(4, Math.round(d / 20));
    for (let k = 0; k < steps; k++) {
      const u = k / steps;
      const kmh = targetKmh * (0.85 + 0.25 * Math.sin(((i + u) / seg.path.length) * Math.PI));
      out.push({
        t: Math.round(curT),
        lat: a[0] + (b[0] - a[0]) * u,
        lng: a[1] + (b[1] - a[1]) * u,
        alt: a[2] + (b[2] - a[2]) * u,
        kmh,
        acc: 4
      });
      curT += ((d / steps) / (kmh / 3.6)) * 1000;
    }
  }
  const end = seg.path[seg.path.length - 1];
  out.push({ t: Math.round(curT), lat: end[0], lng: end[1], alt: end[2], kmh: targetKmh * 0.9, acc: 4 });
  return out;
}

function runDemoScenario(scenario) {
  startRecording(true);
  const demoPts = buildDemoPoints(scenario);
  els.gpsStatus.textContent = 'Demo režim (zrychlené přehrávání skutečných GPS bran)';
  let idx = 0;
  state.demoTimer = setInterval(() => {
    if (state.paused || !state.recording) return;
    if (idx >= demoPts.length) {
      stopDemoLoop();
      clearInterval(state.clockTimer);
      els.recState.textContent = 'Demo jízda dokončena. Klikni na Ukončit a uložit pro export do Stravy.';
      return;
    }
    ingestPoint(demoPts[idx]);
    idx++;
  }, 140);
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

function downloadRunGpx(run) {
  const xml = buildGpxXml(run);
  const d = new Date(run.createdAt);
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
  const filename = `Klinovec_${stamp}.gpx`;

  if (window.AndroidSkiBridge && typeof window.AndroidSkiBridge.saveAndShareGpx === 'function') {
    try {
      window.AndroidSkiBridge.saveAndShareGpx(filename, xml);
      return;
    } catch (err) {
      alert(`Chyba při ukládání GPX v Androidu: ${err.message}`);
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
    const xml = buildGpxXml(run);
    const form = new FormData();
    form.append('file', new Blob([xml], { type: 'application/gpx+xml' }), `${run.id}.gpx`);
    form.append('data_type', 'gpx');
    form.append('sport_type', 'AlpineSki');
    form.append('name', run.title);
    const res = await fetch('https://www.strava.com/api/v3/uploads', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || `HTTP ${res.status}`);
    }
    btnEl.textContent = 'Odesláno na Stravu';
    alert(`Jízda byla odeslána ke zpracování na Stravu (Upload ID: ${data.id}).`);
  } catch (err) {
    btnEl.textContent = orig;
    btnEl.disabled = false;
    alert(`Přímé nahrání přes API selhalo (${err.message}). Použij tlačítko Stáhnout GPX a nahraj soubor na strava.com/upload/select.`);
  }
}

// ==========================================
// VYKRESLOVÁNÍ MAP NA CANVAS
// ==========================================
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
    text: dark ? '#F2F4F8' : '#181A1F',
    muted: dark ? '#9AA2B1' : '#5C616B',
    grid: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
    red: '#C92A2A',
    blue: dark ? '#60A5FA' : '#1D4ED8',
    green: dark ? '#4ADE80' : '#15803D',
    orange: '#EA580C'
  };
}

function makeProjector(allLatLng, w, h, pad = 26) {
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lat, lng] of allLatLng) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const avgLat = (minLat + maxLat) / 2;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);
  const spanX = Math.max(0.001, (maxLng - minLng) * cosLat);
  const spanY = Math.max(0.001, maxLat - minLat);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const cx = (minLng + maxLng) / 2;
  const cy = (minLat + maxLat) / 2;
  return (lat, lng) => [
    w / 2 + (lng - cx) * cosLat * scale,
    h / 2 - (lat - cy) * scale
  ];
}

function drawOverviewMap() {
  if (!els.overviewMapCanvas.offsetParent) return;
  const { ctx, w, h } = setupCanvas(els.overviewMapCanvas);
  const C = getColors();
  ctx.clearRect(0, 0, w, h);

  const allPts = KLINOVEC_SEGMENTS.flatMap((s) => s.path.map((p) => [p[0], p[1]]));
  const proj = makeProjector(allPts, w, h, 28);

  for (const seg of KLINOVEC_SEGMENTS) {
    const isHl = seg.id === state.highlightedSegId;
    ctx.save();
    ctx.beginPath();
    seg.path.forEach((p, i) => {
      const [x, y] = proj(p[0], p[1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = seg.difficulty === 'red' ? C.red : C.blue;
    ctx.globalAlpha = seg.status === 'closed' ? 0.35 : isHl ? 1 : 0.65;
    ctx.lineWidth = isHl ? 4 : 2.2;
    if (seg.status === 'closed') ctx.setLineDash([5, 4]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Popisky 3 hlavních sjezdovek
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillStyle = C.text;
  const labels = [
    { txt: 'Pařezovka (3)', pt: [50.402, 12.9756] },
    { txt: 'Dámská (2)', pt: [50.399, 12.979] },
    { txt: 'Turistická (10)', pt: [50.4025, 12.9685] }
  ];
  for (const lb of labels) {
    const [x, y] = proj(lb.pt[0], lb.pt[1]);
    ctx.fillText(lb.txt, Math.min(w - 95, Math.max(8, x - 20)), Math.max(16, y - 8));
  }
}

function drawLiveMap() {
  if (!els.liveMapCanvas.offsetParent) return;
  const { ctx, w, h } = setupCanvas(els.liveMapCanvas);
  const C = getColors();
  ctx.clearRect(0, 0, w, h);

  const allPts = KLINOVEC_SEGMENTS.flatMap((s) => s.path.map((p) => [p[0], p[1]]));
  state.points.forEach((p) => allPts.push([p.lat, p.lng]));
  const proj = makeProjector(allPts, w, h, 24);

  // Podklad všech 9 úseků
  for (const seg of KLINOVEC_SEGMENTS) {
    const active = state.activeEfforts.has(seg.id);
    ctx.save();
    ctx.beginPath();
    seg.path.forEach((p, i) => {
      const [x, y] = proj(p[0], p[1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = active ? C.blue : seg.difficulty === 'red' ? C.red : C.muted;
    ctx.globalAlpha = active ? 0.9 : 0.28;
    ctx.lineWidth = active ? 3.5 : 2;
    ctx.stroke();

    // Startovní brána
    const [sx, sy] = proj(seg.start[0], seg.start[1]);
    ctx.beginPath();
    ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = C.green;
    ctx.globalAlpha = 0.7;
    ctx.fill();
    ctx.restore();
  }

  // Aktuální projetá stopa uživatele
  if (state.points.length > 1) {
    ctx.save();
    ctx.beginPath();
    state.points.forEach((p, i) => {
      const [x, y] = proj(p.lat, p.lng);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    const cur = state.points[state.points.length - 1];
    const [cx, cy] = proj(cur.lat, cur.lng);
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fillStyle = C.orange;
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function drawResultCanvas(effort) {
  if (!els.resultCanvas.offsetParent || !effort.points || effort.points.length < 2) return;
  const { ctx, w, h } = setupCanvas(els.resultCanvas);
  const C = getColors();
  ctx.clearRect(0, 0, w, h);

  // Vlevo (42 %): stopa úseku, vpravo (58 %): profil rychlosti km/h
  const splitX = Math.round(w * 0.42);
  ctx.strokeStyle = C.grid;
  ctx.beginPath();
  ctx.moveTo(splitX, 10);
  ctx.lineTo(splitX, h - 10);
  ctx.stroke();

  // Mini mapa stopy
  const ptsLatLng = effort.points.map((p) => [p[0], p[1]]);
  const isParez = effort.segId === 11453807 || effort.segId === 38477795;
  if (isParez) PAREZOVKA_CR_TRACE.forEach((p) => ptsLatLng.push([p[4], p[5]]));
  const proj = makeProjector(ptsLatLng, splitX, h, 20);

  if (isParez) {
    ctx.save();
    ctx.beginPath();
    PAREZOVKA_CR_TRACE.forEach((p, i) => {
      const [x, y] = proj(p[4], p[5]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = C.orange;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  effort.points.forEach((p, i) => {
    const [x, y] = proj(p[0], p[1]);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = C.blue;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // Graf rychlosti vpravo
  const padL = splitX + 34;
  const padR = 14;
  const padT = 18;
  const padB = 24;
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
// RENDER SEZNAMU ÚSEKŮ A HISTORIE
// ==========================================
function renderSegmentsList() {
  const filtered = KLINOVEC_SEGMENTS.filter((s) => {
    if (state.segmentFilter === 'open') return s.status === 'open';
    if (state.segmentFilter === 'closed') return s.status === 'closed';
    return true;
  });

  els.segmentsList.innerHTML = filtered
    .map((s) => {
      const myPr = state.prs[s.id] ?? null;
      const gap = myPr !== null ? +(myPr - s.crSec).toFixed(1) : null;
      return `
      <article class="seg-row ${s.status === 'closed' ? 'is-closed' : ''}" data-seg-id="${s.id}">
        <div class="seg-row-top">
          <div class="seg-name-wrap">
            <span class="piste-tag ${s.difficulty === 'red' ? 'piste-red' : 'piste-blue'}">${s.piste}</span>
            <strong>${s.name}</strong>
            ${s.status === 'closed' ? '<span class="closed-tag">Zatím zavřeno</span>' : ''}
          </div>
          <span class="mono muted">${fmtNum(s.distanceM / 1000, 2)} km · -${s.dropM} m (${fmtNum(s.gradePct, 1)} %)</span>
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
            <strong class="mono">${myPr !== null ? fmtSec(myPr, 1) : 'Zatím bez čisté jízdy'}</strong>
          </div>
          <div class="seg-stat">
            <span>Ztráta na CR</span>
            <strong class="mono ${gap !== null && gap <= 0 ? 'is-fast' : ''}">${gap === null ? 'čeká na jízdu' : `${gap <= 0 ? '' : '+'}${fmtNum(gap, 1)} s`}</strong>
          </div>
        </div>

        <p class="seg-tip">${s.tip}</p>

        <div class="seg-actions">
          <a href="https://www.strava.com/segments/${s.id}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-small link-btn">
            Otevřít na Stravě
          </a>
          <button type="button" class="btn-ghost btn-small highlight-seg-btn" data-id="${s.id}">
            Zvýraznit na mapě
          </button>
        </div>
      </article>`;
    })
    .join('');

  els.segmentsList.querySelectorAll('.highlight-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.highlightedSegId = Number(btn.dataset.id);
      drawOverviewMap();
      els.overviewMapCanvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });
}

function renderHistory() {
  const token = localStorage.getItem(STORAGE_TOKEN);
  els.tokenStatus.textContent = token ? 'Token je uložen lokálně v prohlížeči.' : 'Token není nastaven (použij stažení GPX).';

  if (state.history.length === 0) {
    els.historyList.innerHTML =
      '<p class="empty-note">Zatím tu není žádná uložená jízda. Spusť záznam nebo Demo jízdu a pak klikni na Ukončit a uložit.</p>';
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
      const effortsBadges = run.efforts.length
        ? run.efforts.map((e) => `${e.segName}: ${fmtSec(e.timeSec, 1)}`).join(' | ')
        : 'Bez projetého úseku';
      return `
      <article class="history-card">
        <div class="history-top">
          <div>
            <strong>${run.title}</strong>
            <div class="muted">${dt}</div>
          </div>
          <span class="mono muted">${run.points.length} bodů</span>
        </div>
        <div class="history-metrics">
          <div><span class="muted">Doba</span><div class="mono"><strong>${fmtClockHms(run.durationSec * 1000)}</strong></div></div>
          <div><span class="muted">Vzdálenost</span><div class="mono"><strong>${fmtNum(run.distanceM / 1000, 2)} km</strong></div></div>
          <div><span class="muted">Klesání</span><div class="mono"><strong>${run.dropM} m</strong></div></div>
          <div><span class="muted">Max rychlost</span><div class="mono"><strong>${fmtNum(run.maxSpeedKmh, 1)} km/h</strong></div></div>
        </div>
        <div class="muted">${effortsBadges}</div>
        <div class="history-actions">
          <button type="button" class="btn-secondary btn-small dl-gpx-btn" data-id="${run.id}">Stáhnout GPX pro Stravu</button>
          <button type="button" class="btn-secondary btn-small api-upload-btn" data-id="${run.id}">Odeslat přes Strava API</button>
          <button type="button" class="btn-ghost btn-small del-run-btn" data-id="${run.id}">Smazat</button>
        </div>
      </article>`;
    })
    .join('');

  els.historyList.querySelectorAll('.dl-gpx-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const run = state.history.find((r) => r.id === btn.dataset.id);
      if (run) downloadRunGpx(run);
    });
  });

  els.historyList.querySelectorAll('.api-upload-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const run = state.history.find((r) => r.id === btn.dataset.id);
      if (run) uploadRunToStravaApi(run, btn);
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

// Callbacky pro nativní Android GPS (přímý přístup k GPS čipu v APK)
window.onNativeGpsPoint = (lat, lng, alt, speedMs, accuracy, timestamp) => {
  if (state.paused || !state.recording || state.demoMode) return;
  els.gpsStatus.textContent = `Android GPS: přesnost ±${Math.round(accuracy)} m`;
  if (accuracy > 45 && state.points.length > 0) return;
  ingestPoint({
    t: timestamp || Date.now(),
    lat,
    lng,
    alt: typeof alt === 'number' && !Number.isNaN(alt) ? alt : state.liveAltM,
    kmh: typeof speedMs === 'number' && speedMs >= 0 ? speedMs * 3.6 : null,
    acc: accuracy
  });
};

window.onNativeGpsStatus = (msg) => {
  els.gpsStatus.textContent = msg;
};

// Registrace offline Service Workeru (PWA - jen mimo Android WebView)
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !window.AndroidSkiBridge) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// Start
initTheme();
updateVoiceBtnUI();
renderSegmentsList();
renderHistory();
window.addEventListener('resize', () => {
  drawLiveMap();
  drawOverviewMap();
  if (state.lastShownEffort) drawResultCanvas(state.lastShownEffort);
});
requestAnimationFrame(drawLiveMap);
