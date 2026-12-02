/*!
 * DK날씨정보 — app.js
 * 부산 낚시 포인트 날씨·바다·물때 대시보드 (API 키 없음)
 */
(function () {
  'use strict';

  const C = window.DKCore;

  /* ------------------------------------------------------------------ *
   * 포인트 정의
   *  lat/lon      : 지도 마커(해변) 좌표
   *  sea          : 해상 예보 좌표(바람·파고·수온·해류)
   *  seaBearing   : 바다 정면 방위각(바다가 보이는 쪽, 0=북)
   *  tide         : 조위 지점 보정(진폭 배율, 시각 오프셋 분)
   * ------------------------------------------------------------------ */
  const POINTS = [
    { id: 'mipo', name: '미포', full: '미포 (해운대)', lat: 35.1575, lon: 129.1740,
      sea: [35.1480, 129.2230], seaBearing: 95, tide: { ampScale: 0.86, offsetMin: 10 },
      note: '해운대 해수욕장 동쪽 끝, 외해로 열린 동향' },
    { id: 'cheongsapo', name: '청사포', full: '청사포', lat: 35.1585, lon: 129.1910,
      sea: [35.1400, 129.2450], seaBearing: 105, tide: { ampScale: 0.86, offsetMin: 12 },
      note: '동해 남부 갯바위, 남동~동향 바다' },
    { id: 'songjeong', name: '송정', full: '송정', lat: 35.1780, lon: 129.1990,
      sea: [35.1560, 129.2650], seaBearing: 110, tide: { ampScale: 0.83, offsetMin: 14 },
      note: '송정 해수욕장, 남동향 너울 유입' },
    { id: 'gijang', name: '대변항', full: '기장 대변항', lat: 35.2300, lon: 129.2280,
      sea: [35.2050, 129.2850], seaBearing: 120, tide: { ampScale: 0.80, offsetMin: 18 },
      note: '기장 대변항 방파제, 동남향 외해' },
    { id: 'dongbaek', name: '동백섬', full: '동백섬 · 남천', lat: 35.1535, lon: 129.1520,
      sea: [35.1150, 129.1450], seaBearing: 175, tide: { ampScale: 0.87, offsetMin: 12 },
      note: '동백섬 남단, 남향 바다' },
    { id: 'taejongdae', name: '태종대', full: '태종대 · 영도', lat: 35.0520, lon: 129.0870,
      sea: [35.0100, 129.0700], seaBearing: 185, tide: { ampScale: 0.95, offsetMin: 5 },
      note: '영도 남단 절벽, 남향 외해' },
    { id: 'dadaepo', name: '다대포', full: '다대포', lat: 35.0430, lon: 128.9660,
      sea: [35.0050, 128.9200], seaBearing: 210, tide: { ampScale: 1.10, offsetMin: -8 },
      note: '낙동강 하구, 남서향 넓은 갯벌' }
  ];

  const WEATHER_TEXT = {
    0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림', 45: '안개', 48: '안개',
    51: '약한 이슬비', 53: '이슬비', 55: '짙은 이슬비', 56: '어는 이슬비', 57: '어는 이슬비',
    61: '약한 비', 63: '비', 65: '강한 비', 66: '어는 비', 67: '어는 비',
    71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '싸락눈',
    80: '소나기', 81: '소나기', 82: '강한 소나기', 85: '눈 소나기', 86: '눈 소나기',
    95: '뇌우', 96: '뇌우·우박', 99: '뇌우·우박'
  };

  const state = {
    forecast: null,      // 정규화된 예보
    marine: null,
    sel: 0,
    hour: 0,             // 슬라이더 0~47
    baseIdx: 0,
    layers: { wind: true, current: true, rain: false },
    sheetOpen: false,
    updatedAt: null,
    loading: false,
    error: null
  };

  let map = null;
  let markers = [];
  let canvas = null;
  let ctx = null;
  let rainLayer = null;
  let rainTimer = null;
  let myMarker = null;
  let toastTimer = null;

  /* ------------------------------------------------------------------ *
   * 시간 유틸
   * ------------------------------------------------------------------ */
  const parseTime = (v) => {
    if (v instanceof Date) return v;
    if (typeof v === 'number') return new Date(v);
    const s = String(v);
    if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) return new Date(s);
    return new Date(s + ':00+09:00');
  };

  function fmtDateTime(d) {
    if (!(d instanceof Date) || isNaN(d.getTime())) return '--';
    const p = C.kstParts(d);
    return `${p.m}/${p.d}(${['일','월','화','수','목','금','토'][p.wd]}) ${p.h}시`;
  }

  function fmtShort(d) {
    if (!(d instanceof Date) || isNaN(d.getTime())) return '--';
    const p = C.kstParts(d);
    return `${p.m}/${p.d} ${C.pad2(p.h)}시`;
  }

  function fmtNum(v, digits) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    return Number(v).toFixed(digits === undefined ? 1 : digits);
  }

  /* ------------------------------------------------------------------ *
   * 데이터 로드
   * ------------------------------------------------------------------ */
  function apiUrls() {
    const lat = POINTS.map((p) => p.sea[0]).join(',');
    const lon = POINTS.map((p) => p.sea[1]).join(',');
    const hourly = 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
    const marineHourly = 'wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,ocean_current_velocity,ocean_current_direction,sea_surface_temperature';
    return {
      forecast: `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
        + `&hourly=${hourly}&daily=sunrise,sunset&wind_speed_unit=ms&timezone=Asia%2FSeoul&forecast_days=7`,
      marine: `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}`
        + `&hourly=${marineHourly}&timezone=Asia%2FSeoul&forecast_days=7`
    };
  }

  async function getJSON(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  function normalizeForecast(raw) {
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.map((r, i) => {
      const h = r.hourly || {};
      return {
        time: (h.time || []).map(parseTime),
        temp: h.temperature_2m || [],
        feels: h.apparent_temperature || [],
        rainProb: h.precipitation_probability || [],
        rain: h.precipitation || [],
        code: h.weather_code || [],
        press: h.pressure_msl || [],
        wind: h.wind_speed_10m || [],
        windDir: h.wind_direction_10m || [],
        gust: h.wind_gusts_10m || [],
        sunrise: (r.daily && r.daily.sunrise ? r.daily.sunrise.map(parseTime) : []),
        sunset: (r.daily && r.daily.sunset ? r.daily.sunset.map(parseTime) : []),
        grid: [r.latitude, r.longitude]
      };
    });
  }

  function normalizeMarine(raw) {
    const arr = Array.isArray(raw) ? raw : [raw];
    return arr.map((r) => {
      const h = r.hourly || {};
      return {
        time: (h.time || []).map(parseTime),
        wave: h.wave_height || [],
        waveDir: h.wave_direction || [],
        wavePeriod: h.wave_period || [],
        swell: h.swell_wave_height || [],
        swellDir: h.swell_wave_direction || [],
        swellPeriod: h.swell_wave_period || [],
        cur: (h.ocean_current_velocity || []).map((v) => (v === null || v === undefined ? null : v / 3.6)),
        curDir: h.ocean_current_direction || [],
        sst: h.sea_surface_temperature || [],
        grid: [r.latitude, r.longitude]
      };
    });
  }

  const CACHE_KEY = 'dk-weather-cache-v4';

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        t: Date.now(),
        forecast: state.forecast,
        marine: state.marine
      }));
    } catch (e) { /* 저장 실패는 무시 */ }
  }

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !d.forecast || !d.marine) return false;
      if (Date.now() - d.t > 1000 * 60 * 60 * 3) return false;
      state.forecast = d.forecast.map((f) => ({ ...f, time: f.time.map(parseTime) }));
      state.marine = d.marine.map((m) => ({ ...m, time: m.time.map(parseTime) }));
      state.updatedAt = new Date(d.t);
      return true;
    } catch (e) { return false; }
  }

  async function load(force) {
    if (state.loading) return;
    state.loading = true;
    state.error = null;
    setRefreshSpin(true);
    try {
      const urls = apiUrls();
      const [fr, mr] = await Promise.all([getJSON(urls.forecast), getJSON(urls.marine)]);
      state.forecast = normalizeForecast(fr);
      state.marine = normalizeMarine(mr);
      state.updatedAt = new Date();
      saveCache();
      recomputeBaseIndex();
      renderAll();
      refreshRain();
    } catch (err) {
      console.warn('[DK] load failed', err);
      if (!state.forecast) {
        if (!loadCache()) {
          state.error = err;
          renderError();
        } else {
          recomputeBaseIndex();
          renderAll();
          toast('최신 예보를 못 받아 저장된 자료를 보여줘요');
        }
      } else {
        toast('새로고침 실패 · 이전 자료 유지');
      }
    } finally {
      state.loading = false;
      setRefreshSpin(false);
    }
  }

  function recomputeBaseIndex() {
    if (!state.forecast) return;
    const times = state.forecast[0].time;
    const now = Date.now();
    let idx = 0;
    for (let i = 0; i < times.length; i++) {
      if (times[i].getTime() <= now + 30 * 60000) idx = i;
    }
    state.baseIdx = idx;
  }

  function absIndex() {
    if (!state.forecast) return 0;
    const len = state.forecast[0].time.length;
    return Math.min(state.baseIdx + state.hour, len - 1);
  }

  /* ------------------------------------------------------------------ *
   * 지표 계산
   * ------------------------------------------------------------------ */
  function pointAt(pi, idx) {
    const p = POINTS[pi];
    const f = state.forecast ? state.forecast[pi] : null;
    const m = state.marine ? state.marine[pi] : null;
    if (!f) return null;
    const wind = f.wind[idx];
    return {
      point: p,
      idx,
      time: f.time[idx],
      temp: f.temp[idx],
      feels: f.feels[idx],
      rainProb: f.rainProb[idx],
      rain: f.rain[idx],
      code: f.code[idx],
      press: f.press[idx],
      wind,
      windDir: f.windDir[idx],
      gust: f.gust[idx],
      wave: m ? m.wave[idx] : null,
      waveDir: m ? m.waveDir[idx] : null,
      wavePeriod: m ? m.wavePeriod[idx] : null,
      swell: m ? m.swell[idx] : null,
      swellDir: m ? m.swellDir[idx] : null,
      swellPeriod: m ? m.swellPeriod[idx] : null,
      cur: m ? m.cur[idx] : null,
      curDir: m ? m.curDir[idx] : null,
      sst: m ? m.sst[idx] : null,
      rel: C.windRelation(f.windDir[idx], p.seaBearing)
    };
  }

  function pressureDelta(pi, idx) {
    const f = state.forecast[pi];
    const j = Math.max(0, idx - 3);
    if (f.press[idx] == null || f.press[j] == null) return null;
    return f.press[idx] - f.press[j];
  }

  function fishingScore(snap, pi) {
    let score = 74;
    const reasons = [];
    const rel = snap.rel;
    if (rel.type === 'back') { score += 12; reasons.push('뒷바람 +12'); }
    else if (rel.type === 'side') { score -= 3; reasons.push('옆바람 -3'); }
    else if (rel.type === 'face') { score -= 14; reasons.push('맞바람 -14'); }

    const w = snap.wind;
    if (w != null) {
      if (w > 9) { score -= 22; reasons.push('강풍 -22'); }
      else if (w > 6) { score -= 12; reasons.push('바람 셈 -12'); }
      else if (w > 4) { score -= 5; reasons.push('바람 있음 -5'); }
      else if (w < 1.5) { score += 4; reasons.push('무풍 +4'); }
    }
    const g = snap.gust;
    if (g != null) {
      if (g > 14) { score -= 10; reasons.push('돌풍 -10'); }
      else if (g > 10) { score -= 4; reasons.push('돌풍 주의 -4'); }
    }
    const wv = snap.wave;
    if (wv != null) {
      if (wv > 1.5) { score -= 20; reasons.push('파고 높음 -20'); }
      else if (wv > 1.0) { score -= 10; reasons.push('파고 있음 -10'); }
      else if (wv > 0.7) { score -= 4; reasons.push('파고 다소 -4'); }
      else { score += 4; reasons.push('잔잔 +4'); }
    }
    const lunar = C.solarToLunar(C.kstParts(snap.time).y, C.kstParts(snap.time).m, C.kstParts(snap.time).d);
    const mt = C.multeOf(lunar.day);
    if (mt.rank === 2) { score += 6; reasons.push('물살 셈 +6'); }
    else if (mt.rank === 0) { score -= 4; reasons.push('물살 약함 -4'); }

    const rp = snap.rainProb;
    if (rp != null) {
      if (rp > 70) { score -= 10; reasons.push('비 가능성 -10'); }
      else if (rp > 40) { score -= 5; reasons.push('비 가능성 -5'); }
    }
    const dp = pressureDelta(pi, snap.idx);
    if (dp != null) {
      if (dp < -1.2) { score -= 6; reasons.push('기압 하강 -6'); }
      else if (dp > 1.2) { score += 2; reasons.push('기압 상승 +2'); }
    }
    score = Math.max(18, Math.min(98, Math.round(score)));
    const label = score >= 75 ? '좋음' : score >= 55 ? '보통' : '주의';
    return { score, label, reasons };
  }

  function relClass(rel) {
    return rel.type === 'back' ? 'back' : rel.type === 'face' ? 'face' : rel.type === 'side' ? 'side' : 'unknown';
  }

  /* ------------------------------------------------------------------ *
   * 지도
   * ------------------------------------------------------------------ */
  function initMap() {
    map = L.map('map', {
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true
    }).setView([35.12, 129.13], 10);

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    setTimeout(() => { map.invalidateSize(); fitBusan(); }, 260);

    POINTS.forEach((p, i) => {
      const html = `<div class="pm" data-i="${i}">
        <div class="pm-bubble"><span class="pm-temp">--</span><span class="pm-arrow"></span></div>
        <div class="pm-name">${p.name}</div>
      </div>`;
      const icon = L.divIcon({ html, className: 'pm-wrap', iconSize: [64, 46], iconAnchor: [32, 34] });
      const mk = L.marker([p.lat, p.lon], { icon, zIndexOffset: i === state.sel ? 400 : 0 }).addTo(map);
      mk.on('click', () => selectPoint(i));
      markers.push(mk);
    });

    canvas = document.createElement('canvas');
    canvas.className = 'vector-layer';
    map.getContainer().appendChild(canvas);
    ctx = canvas.getContext('2d');
    map.on('move zoom resize viewreset moveend zoomend', () => { resizeCanvas(); drawVectors(); });
    map.on('zoomend', () => { applyZoomClass(); updateMarkers(); });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    window.addEventListener('resize', () => { resizeCanvas(); drawVectors(); });
    setTimeout(() => { resizeCanvas(); drawVectors(); }, 300);
  }

  function fitBusan() {
    if (!map) return;
    const bounds = L.latLngBounds(POINTS.map((p) => [p.lat, p.lon]));
    map.fitBounds(bounds, {
      paddingTopLeft: [24, 200],
      paddingBottomRight: [24, 200],
      maxZoom: 12
    });
    applyZoomClass();
  }

  function applyZoomClass() {
    if (!map) return;
    const mini = map.getZoom() < 12;
    document.getElementById('app').classList.toggle('zoom-mini', mini);
  }

  function resizeCanvas() {
    if (!canvas || !map) return;
    const size = map.getSize();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.x * dpr;
    canvas.height = size.y * dpr;
    canvas.style.width = size.x + 'px';
    canvas.style.height = size.y + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function arrow(x0, y0, deg, len, color, width) {
    const rad = (deg - 90) * Math.PI / 180;
    const x1 = x0 + Math.cos(rad) * len;
    const y1 = y0 + Math.sin(rad) * len;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width || 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    const head = Math.max(4, len * 0.32);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - Math.cos(rad - 0.45) * head, y1 - Math.sin(rad - 0.45) * head);
    ctx.lineTo(x1 - Math.cos(rad + 0.45) * head, y1 - Math.sin(rad + 0.45) * head);
    ctx.closePath();
    ctx.fill();
  }

  function drawVectors() {
    if (!ctx || !map || !state.forecast) return;
    const size = map.getSize();
    ctx.clearRect(0, 0, size.x, size.y);
    const idx = absIndex();

    if (state.layers.current) {
      POINTS.forEach((p, i) => {
        const snap = pointAt(i, idx);
        if (!snap || snap.cur == null || snap.curDir == null) return;
        const pt = map.latLngToContainerPoint(p.sea);
        const len = 10 + Math.min(26, snap.cur * 55);
        arrow(pt.x, pt.y, snap.curDir, len, 'rgba(22,120,190,0.85)', 2);
        if (i === state.sel) {
          ctx.fillStyle = 'rgba(16,100,165,0.95)';
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.fillText(fmtNum(snap.cur * 100, 0) + 'cm/s', pt.x + 7, pt.y + 13);
        }
      });
    }

    if (state.layers.wind) {
      POINTS.forEach((p, i) => {
        const snap = pointAt(i, idx);
        if (!snap || snap.windDir == null) return;
        const pt = map.latLngToContainerPoint([p.lat, p.lon]);
        const y = pt.y - 34;
        const color = snap.rel.type === 'back' ? '#0f8a5f'
          : snap.rel.type === 'face' ? '#cf3f3a' : '#c47b16';
        const len = 12 + Math.min(30, snap.wind * 3.4);
        arrow(pt.x, y, C.windToDeg(snap.windDir), len, color, 2.4);
        if (i === state.sel) {
          ctx.fillStyle = color;
          ctx.font = '800 10.5px system-ui, sans-serif';
          ctx.fillText(fmtNum(snap.wind, 1), pt.x + 6, y + 13);
        }
      });
    }

    if (state.layers.current) {
      POINTS.forEach((p, i) => {
        const snap = pointAt(i, idx);
        if (!snap || snap.wave == null || snap.waveDir == null) return;
        const pt = map.latLngToContainerPoint(p.sea);
        const y = pt.y - 18;
        const len = 8 + Math.min(16, snap.wave * 22);
        arrow(pt.x - 16, y, (snap.waveDir + 180) % 360, len, 'rgba(13,148,136,0.7)', 1.8);
        if (i === state.sel) {
          ctx.fillStyle = 'rgba(13,148,136,0.95)';
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.fillText(fmtNum(snap.wave, 1) + 'm', pt.x + 2, y + 3);
        }
      });
    }
  }

  function updateMarkers() {
    if (!markers.length) return;
    const idx = absIndex();
    POINTS.forEach((p, i) => {
      const el = markers[i].getElement();
      if (!el) return;
      const inner = el.querySelector('.pm');
      if (!inner) return;
      const snap = pointAt(i, idx);
      inner.classList.toggle('sel', i === state.sel);
      inner.classList.remove('back', 'side', 'face', 'unknown');
      inner.classList.add(snap ? relClass(snap.rel) : 'unknown');
      const temp = inner.querySelector('.pm-temp');
      const arw = inner.querySelector('.pm-arrow');
      if (snap) {
        temp.textContent = snap.sst != null ? fmtNum(snap.sst, 1) + '°' : (snap.temp != null ? fmtNum(snap.temp, 1) + '°' : '--');
        arw.style.transform = `rotate(${snap.windDir != null ? C.windToDeg(snap.windDir) : 0}deg)`;
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * 비 레이어 (RainViewer, 키 없음)
   * ------------------------------------------------------------------ */
  async function refreshRain() {
    if (!state.layers.rain) return;
    try {
      const res = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('rain ' + res.status);
      const d = await res.json();
      const frames = (d.radar && d.radar.past) || [];
      const frame = frames[frames.length - 1];
      if (!frame) throw new Error('no radar frame');
      if (rainLayer) { map.removeLayer(rainLayer); rainLayer = null; }
      rainLayer = L.tileLayer(`https://tilecache.rainviewer.com${frame.path}/256/{z}/{x}/{y}/2/1_1.png`, {
        opacity: 0.55, maxZoom: 18, zIndex: 3, attribution: 'Radar &copy; RainViewer'
      }).addTo(map);
    } catch (e) {
      toast('레이더 영상을 불러오지 못했어요');
      state.layers.rain = false;
      document.querySelectorAll('.layer[data-layer="rain"]').forEach((b) => b.classList.remove('on'));
    }
  }

  function toggleRain(on) {
    if (!on) {
      if (rainLayer) { map.removeLayer(rainLayer); rainLayer = null; }
      if (rainTimer) { clearInterval(rainTimer); rainTimer = null; }
      return;
    }
    refreshRain();
    if (!rainTimer) rainTimer = setInterval(refreshRain, 5 * 60000);
  }

  /* ------------------------------------------------------------------ *
   * 상단 요약 카드
   * ------------------------------------------------------------------ */
  function multeForDate(date) {
    if (!date || isNaN(date.getTime())) return { lunar: { month: 0, day: 0 }, multe: { name: '--', strength: '--', rank: 0 } };
    const p = C.kstParts(date);
    const lunar = C.solarToLunar(p.y, p.m, p.d);
    return { lunar, multe: C.multeOf(lunar.day) };
  }

  function renderSummary() {
    const idx = absIndex();
    const snap = pointAt(state.sel, idx);
    if (!snap) return;
    const { lunar, multe } = multeForDate(snap.time);
    const next = C.nextTides(snap.time, snap.point.tide);

    document.getElementById('multeName').textContent = multe.name;
    const strEl = document.getElementById('multeStr');
    strEl.textContent = '물살 ' + multe.strength;
    strEl.dataset.rank = String(multe.rank);
    document.getElementById('pointName').textContent = snap.point.name;

    const meta = document.getElementById('sumMeta');
    const windTxt = snap.windDir != null
      ? `${C.compass16(snap.windDir)} ${fmtNum(snap.wind, 1)}m/s`
      : '바람 --';
    meta.innerHTML = `
      <span class="meta-i">음력 ${C.fmtLunar(lunar)}</span>
      <span class="dot"></span>
      <span class="meta-i">수온 <b>${fmtNum(snap.sst, 1)}°</b></span>
      <span class="dot"></span>
      <span class="meta-i">${windTxt}</span>
      <span class="badge ${relClass(snap.rel)}">${snap.rel.label}</span>
      <span class="dot"></span>
      <span class="meta-i">만조 <b>${next.high ? C.hhmm(next.high.time) : '--'}</b></span>
    `;

    document.querySelectorAll('#chips .chip').forEach((el) => {
      el.classList.toggle('on', Number(el.dataset.i) === state.sel);
    });

    const updated = state.updatedAt
      ? C.kstParts(state.updatedAt).h + ':' + C.pad2(C.kstParts(state.updatedAt).min) + ' 갱신'
      : '';
    document.getElementById('stamp').textContent = updated;
  }

  function renderChips() {
    const box = document.getElementById('chips');
    if (box.dataset.built === '1') return;
    box.innerHTML = POINTS.map((p, i) =>
      `<button class="chip" data-i="${i}">${p.name}</button>`).join('');
    box.dataset.built = '1';
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.chip');
      if (b) selectPoint(Number(b.dataset.i));
    });
  }

  /* ------------------------------------------------------------------ *
   * 하단 시간 슬라이더 · 막대 그래프
   * ------------------------------------------------------------------ */
  let bars = [];

  function buildChart() {
    const chart = document.getElementById('chart');
    chart.innerHTML = '';
    bars = [];
    for (let i = 0; i < 48; i++) {
      const b = document.createElement('button');
      b.className = 'bar';
      b.dataset.i = i;
      b.setAttribute('aria-label', (i === 0 ? '지금' : '+' + i + '시간'));
      b.innerHTML = '<span class="bar-fill"></span><span class="bar-gust"></span><span class="bar-rain"></span>';
      chart.appendChild(b);
      bars.push(b);
    }
    chart.addEventListener('click', (e) => {
      const b = e.target.closest('.bar');
      if (!b) return;
      setHour(Number(b.dataset.i));
    });
  }

  function renderChart() {
    if (!state.forecast) return;
    const f = state.forecast[state.sel];
    const maxW = 15;
    for (let i = 0; i < 48; i++) {
      const idx = Math.min(state.baseIdx + i, f.time.length - 1);
      const w = f.wind[idx] == null ? 0 : f.wind[idx];
      const g = f.gust[idx] == null ? w : f.gust[idx];
      const rp = f.rainProb[idx] == null ? 0 : f.rainProb[idx];
      const bar = bars[i];
      const fill = bar.querySelector('.bar-fill');
      const gust = bar.querySelector('.bar-gust');
      const rain = bar.querySelector('.bar-rain');
      fill.style.height = Math.max(2, Math.min(100, w / maxW * 100)) + '%';
      fill.style.background = w >= 9 ? '#cf3f3a' : w >= 6 ? '#e08a2e' : w >= 3.5 ? '#2f7fb5' : '#6fb3cf';
      gust.style.bottom = Math.min(100, g / maxW * 100) + '%';
      rain.style.height = Math.max(0, Math.min(18, rp / 100 * 18)) + '%';
      rain.style.opacity = rp > 5 ? 1 : 0;
      bar.classList.toggle('on', i === state.hour);
    }
    const idxNow = Math.min(state.baseIdx + state.hour, f.time.length - 1);
    document.getElementById('tlWind').textContent =
      (f.windDir[idxNow] != null ? C.compass16(f.windDir[idxNow]) + ' ' : '') + fmtNum(f.wind[idxNow], 1) + 'm/s';
    document.getElementById('tlGust').textContent =
      '돌풍 ' + fmtNum(f.gust[idxNow], 1) + ' · 강수 ' + Math.round(f.rainProb[idxNow] || 0) + '%';
    const last = Math.min(state.baseIdx + 47, f.time.length - 1);
    document.getElementById('ax1').textContent = fmtShort(f.time[Math.min(state.baseIdx + 12, last)]);
    document.getElementById('ax2').textContent = fmtShort(f.time[Math.min(state.baseIdx + 24, last)]);
    document.getElementById('ax3').textContent = fmtShort(f.time[Math.min(state.baseIdx + 36, last)]);
    document.getElementById('ax4').textContent = fmtShort(f.time[last]);
    document.getElementById('tlLabel').textContent = state.hour === 0 ? '지금' : fmtShort(f.time[absIndex()]);
    document.getElementById('tlSub').textContent = fmtDateTime(f.time[absIndex()]);
  }

  function setHour(h) {
    state.hour = Math.max(0, Math.min(47, h));
    const range = document.getElementById('range');
    if (range.value !== String(state.hour)) range.value = String(state.hour);
    renderSummary();
    renderChart();
    updateMarkers();
    drawVectors();
    if (state.sheetOpen) renderSheet();
  }

  function selectPoint(i) {
    state.sel = i;
    document.querySelectorAll('#chips .chip').forEach((el) => {
      el.classList.toggle('on', Number(el.dataset.i) === i);
    });
    markers.forEach((m, k) => m.setZIndexOffset(k === i ? 400 : 0));
    renderSummary();
    renderChart();
    updateMarkers();
    drawVectors();
    if (state.sheetOpen) renderSheet();
    const p = POINTS[i];
    if (map) {
      const b = map.getBounds().pad(-0.12);
      if (!b.contains([p.lat, p.lon])) map.panTo([p.lat, p.lon], { animate: true });
    }
  }

  /* ------------------------------------------------------------------ *
   * 상세 시트
   * ------------------------------------------------------------------ */
  function relRow(snap) {
    const cls = relClass(snap.rel);
    const sideTxt = snap.rel.type === 'side' ? (snap.rel.side === 'right' ? '오른' : '왼') : '';
    return `<span class="badge ${cls}">${sideTxt}${snap.rel.label}</span>`;
  }

  function renderSheet() {
    const idx = absIndex();
    const snap = pointAt(state.sel, idx);
    if (!snap) return;
    const p = snap.point;
    const { lunar, multe } = multeForDate(snap.time);
    const tides = C.nextTides(snap.time, p.tide);
    const flow = C.tideFlow(snap.time, p.tide);
    const score = fishingScore(snap, state.sel);
    const moon = C.moonPhase(snap.time.getTime());
    const dayStart = C.kstDate(C.kstParts(snap.time).y, C.kstParts(snap.time).m, C.kstParts(snap.time).d, 0, 0);
    const ms = C.moonRiseSet(p.lat, p.lon, dayStart);
    const dp = pressureDelta(state.sel, idx);

    // 포인트 비교
    const compare = POINTS.map((pt, i) => {
      const s = pointAt(i, idx);
      if (!s) return null;
      const sc = fishingScore(s, i);
      return { i, name: pt.name, rel: s.rel, wind: s.wind, wave: s.wave, sst: s.sst, score: sc.score, label: sc.label };
    }).filter(Boolean).sort((a, b) => b.score - a.score);

    const backNow = compare.filter((c) => c.rel.type === 'back');

    const flowTxt = flow === 'rising' ? '들물' : flow === 'falling' ? '날물' : '물이 멈춘 때';

    const tideCurve = buildTideCurve(p.tide, snap.time);

    const rows = [];
    for (let d = 0; d < 7; d++) {
      const day0 = C.kstDate(C.kstParts(snap.time).y, C.kstParts(snap.time).m, C.kstParts(snap.time).d + d, 0, 0);
      const ex = C.tideExtremes(day0, new Date(day0.getTime() + 86400000), p.tide, 5);
      const hi = ex.filter((e) => e.type === 'H').map((e) => C.hhmm(e.time));
      const lo = ex.filter((e) => e.type === 'L').map((e) => C.hhmm(e.time));
      const lp = C.kstParts(day0);
      const lun = C.solarToLunar(lp.y, lp.m, lp.d);
      const mul = C.multeOf(lun.day);
      const f = state.forecast[state.sel];
      let maxW = 0, maxWave = 0, rainMax = 0, hours = 0;
      for (let i = 0; i < f.time.length; i++) {
        const tp = C.kstParts(f.time[i]);
        if (tp.y === lp.y && tp.m === lp.m && tp.d === lp.d) {
          hours++;
          if (f.wind[i] != null && f.wind[i] > maxW) maxW = f.wind[i];
          const mv = state.marine[state.sel].wave[i];
          if (mv != null && mv > maxWave) maxWave = mv;
          if (f.rainProb[i] > rainMax) rainMax = f.rainProb[i];
        }
      }
      if (!hours) continue; // 예보가 없는 날은 표에서 제외
      const cond = maxWave > 1.2 || maxW > 9 ? '주의' : maxWave > 0.7 || maxW > 6 ? '보통' : '좋음';
      rows.push(`<tr>
        <td class="d">${C.dayLabel(day0)}</td>
        <td class="mu">${mul.name}<span>${C.fmtLunar(lun)}</span></td>
        <td class="td"><b>▲${hi.join(' · ') || '--'}</b><br><span>▼${lo.join(' · ') || '--'}</span></td>
        <td>${fmtNum(maxW, 1)}<span>m/s</span></td>
        <td>${fmtNum(maxWave, 1)}<span>m</span></td>
        <td class="cd ${cond === '좋음' ? 'good' : cond === '보통' ? 'mid' : 'bad'}">${cond}</td>
      </tr>`);
    }

    document.getElementById('sheetTitle').innerHTML = `${p.full} <span class="badge ${relClass(snap.rel)}">${snap.rel.label}</span>`;
    document.getElementById('sheetSub').textContent =
      `${fmtDateTime(snap.time)} · 음력 ${C.fmtLunar(lunar)} · ${multe.name} · ${multe.strength}`;

    document.getElementById('sheetBody').innerHTML = `
      <section class="block hero ${relClass(snap.rel)}">
        <div class="hero-badge">${snap.rel.label}</div>
        <div class="hero-txt">
          <div class="hero-sub">${snap.rel.sub}</div>
          <div class="hero-detail">바다 정면 ${Math.round(p.seaBearing)}° · 바람 ${snap.windDir != null ? Math.round(snap.windDir) + '° ' + C.compass16(snap.windDir) : '--'}
            ${snap.rel.diff != null ? `· 각도차 ${Math.abs(Math.round(snap.rel.diff))}°` : ''}</div>
        </div>
        <div class="hero-score"><b>${score.score}</b><span>${score.label}</span></div>
      </section>

      <section class="block">
        <h3>포인트 바람 비교 <span class="h3-sub">뒷바람 ${backNow.length}곳 · 전체 ${compare.length}곳</span></h3>
        <div class="cmp">
          ${compare.map((c) => `
            <button class="cmp-row ${c.i === state.sel ? 'on' : ''}" data-i="${c.i}">
              <span class="cmp-name">${c.name}</span>
              <span class="badge ${relClass(c.rel)}">${c.rel.label}</span>
              <span class="cmp-v">${fmtNum(c.wind, 1)}m/s</span>
              <span class="cmp-v">${fmtNum(c.wave, 1)}m</span>
              <span class="cmp-score ${c.score >= 75 ? 'good' : c.score >= 55 ? 'mid' : 'bad'}">${c.label} ${c.score}</span>
            </button>`).join('')}
        </div>
        <p class="fine">점수는 바람·너울·물살·기압·강수로 계산한 DK 자체 지수입니다.</p>
      </section>

      <section class="block">
        <h3>바다 · 바람</h3>
        <div class="grid">
          <div class="cell"><span class="k">수온</span><b>${fmtNum(snap.sst, 1)}<i>°C</i></b><em>해수면 온도</em></div>
          <div class="cell"><span class="k">바람</span><b>${snap.windDir != null ? C.compass16(snap.windDir) : '--'} ${fmtNum(snap.wind, 1)}<i>m/s</i></b><em>돌풍 ${fmtNum(snap.gust, 1)}</em></div>
          <div class="cell"><span class="k">파고</span><b>${fmtNum(snap.wave, 2)}<i>m</i></b><em>주기 ${fmtNum(snap.wavePeriod, 1)}초</em></div>
          <div class="cell"><span class="k">너울</span><b>${fmtNum(snap.swell, 2)}<i>m</i></b><em>${snap.swellDir != null ? C.compass16(snap.swellDir) + '에서' : '--'} · ${fmtNum(snap.swellPeriod, 1)}초</em></div>
          <div class="cell"><span class="k">해류</span><b>${snap.cur != null ? fmtNum(snap.cur, 2) : '--'}<i>m/s</i></b><em>${snap.curDir != null ? C.compass16(snap.curDir) + '쪽으로' : '유속 없음'}</em></div>
          <div class="cell"><span class="k">기압</span><b>${fmtNum(snap.press, 0)}<i>hPa</i></b><em>${dp == null ? '--' : (dp > 0 ? '+' : '') + fmtNum(dp, 1) + ' (3시간)'}</em></div>
          <div class="cell"><span class="k">달</span><b>${fmtNum(moon.illumination, 0)}<i>%</i></b><em>${C.phaseName(moon.age)}</em></div>
          <div class="cell"><span class="k">월출/월몰</span><b>${ms.rise ? C.hhmm(ms.rise) : '--'}<i>/${ms.set ? C.hhmm(ms.set) : '--'}</i></b><em>월령 ${fmtNum(moon.age, 1)}일</em></div>
          <div class="cell"><span class="k">기온</span><b>${fmtNum(snap.temp, 1)}<i>°C</i></b><em>체감 ${fmtNum(snap.feels, 1)}° · ${WEATHER_TEXT[snap.code] || '--'}</em></div>
        </div>
        <p class="fine">낚시 컨디션 ${score.score}점(${score.label}) · ${score.reasons.join(', ')}</p>
      </section>

      <section class="block">
        <h3>물때 · 조위 <span class="h3-sub">${multe.name} · 물살 ${multe.strength}</span></h3>
        <div class="tide-head">
          <div class="tide-now">
            <b>${flowTxt}</b>
            <em>${tides.high ? '다음 만조 ' + C.hhmm(tides.high.time) + ' (' + Math.round(tides.high.height * 100) + 'cm)' : ''}</em>
            <em>${tides.low ? '다음 간조 ' + C.hhmm(tides.low.time) + ' (' + Math.round(tides.low.height * 100) + 'cm)' : ''}</em>
          </div>
          <div class="tide-lunar">음력 ${C.fmtLunar(lunar)}<br><span>${multe.name}</span></div>
        </div>
        ${tideCurve}
      </section>

      <section class="block">
        <h3>주간 물때 · 바람 · 너울 <span class="h3-sub">7일 예보</span></h3>
        <div class="table-wrap">
          <table class="wk">
            <thead><tr><th>날짜</th><th>물때</th><th>만조 / 간조</th><th>바람</th><th>파고</th><th>판정</th></tr></thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>
      </section>

      <section class="block src">
        <p>${p.note}</p>
        <p>예보 <b>Open-Meteo</b> (바람·기온·기압·강수, 해상 파고·너울·수온·해류) · 지도 <b>OpenStreetMap</b>${state.layers.rain ? ' · 레이더 RainViewer' : ''}</p>
        <p>물때·조위·달은 <b>자체 계산</b>입니다. 조위는 국립해양조사원 부산 예측값에 맞춘 조화상수 추정치로, 실제와 ±10분·±10cm 차이가 날 수 있습니다.</p>
        <p>낚시 판정(뒷바람/맞바람)은 포인트별 바다 정면 방위와 풍향의 각도차로 계산합니다. 안전을 위한 참고용으로만 사용하세요.</p>
      </section>
    `;

    const body = document.getElementById('sheetBody');
    body.querySelectorAll('.cmp-row').forEach((b) => {
      b.addEventListener('click', () => selectPoint(Number(b.dataset.i)));
    });
  }

  function buildTideCurve(adjust, refTime) {
    const p = C.kstParts(refTime);
    const day0 = C.kstDate(p.y, p.m, p.d, 0, 0);
    const W = 320, H = 96, padT = 12, padB = 16;
    const pts = [];
    let min = 99, max = -99;
    for (let m = 0; m <= 1440; m += 10) {
      const t = new Date(day0.getTime() + m * 60000);
      const h = C.tideHeight(t, adjust);
      pts.push([m, h]);
      if (h < min) min = h;
      if (h > max) max = h;
    }
    const range = Math.max(0.25, max - min);
    const x = (m) => (m / 1440) * W;
    const y = (h) => padT + (1 - (h - min) / range) * (H - padT - padB);
    const line = pts.map(([m, h], i) => (i === 0 ? 'M' : 'L') + x(m).toFixed(1) + ' ' + y(h).toFixed(1)).join(' ');
    const area = line + ` L ${W} ${H - padB} L 0 ${H - padB} Z`;

    const ex = C.tideExtremes(day0, new Date(day0.getTime() + 86400000), adjust, 5);
    const marks = ex.map((e) => {
      const m = (e.time.getTime() - day0.getTime()) / 60000;
      return `<g><circle cx="${x(m).toFixed(1)}" cy="${y(e.height).toFixed(1)}" r="3" class="tide-dot ${e.type === 'H' ? 'h' : 'l'}"/>
        <text x="${x(m).toFixed(1)}" y="${(y(e.height) + (e.type === 'H' ? -7 : 12)).toFixed(1)}" class="tide-lab">${C.hhmm(e.time)}</text></g>`;
    }).join('');

    const nowMin = (refTime.getTime() - day0.getTime()) / 60000;
    const nowH = C.tideHeight(refTime, adjust);
    const nowX = x(nowMin), nowY = y(nowH);

    return `<div class="tide-chart">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="오늘 조위 곡선">
        <path d="${area}" class="tide-area"/>
        <path d="${line}" class="tide-line"/>
        ${marks}
        <line x1="${nowX.toFixed(1)}" x2="${nowX.toFixed(1)}" y1="4" y2="${H - padB}" class="tide-now-line"/>
        <circle cx="${nowX.toFixed(1)}" cy="${nowY.toFixed(1)}" r="4.5" class="tide-now-dot"/>
      </svg>
      <div class="tide-axis"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
    </div>`;
  }

  function openSheet() {
    if (!state.forecast) { toast('예보를 아직 받지 못했어요'); return; }
    state.sheetOpen = true;
    renderSheet();
    document.getElementById('sheet').classList.add('open');
    document.getElementById('backdrop').classList.add('show');
    document.body.classList.add('sheet-on');
  }

  function closeSheet() {
    state.sheetOpen = false;
    document.getElementById('sheet').classList.remove('open');
    document.getElementById('backdrop').classList.remove('show');
    document.body.classList.remove('sheet-on');
  }

  /* ------------------------------------------------------------------ *
   * 기타 UI
   * ------------------------------------------------------------------ */
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function setRefreshSpin(on) {
    const b = document.getElementById('btnRefresh');
    if (!b) return;
    b.classList.toggle('spin', on);
    b.disabled = on;
  }

  function renderError() {
    document.getElementById('sumMeta').innerHTML = '<span class="err">예보를 불러오지 못했어요. 새로고침을 눌러 주세요.</span>';
  }

  function renderAll() {
    renderChips();
    renderSummary();
    renderChart();
    updateMarkers();
    drawVectors();
    if (state.sheetOpen) renderSheet();
  }

  function initInfo() {
    const modal = document.getElementById('infoModal');
    document.getElementById('btnInfo').addEventListener('click', () => modal.classList.add('show'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-close]')) modal.classList.remove('show');
    });
  }

  function initEvents() {
    document.getElementById('btnRefresh').addEventListener('click', () => load(true));
    document.getElementById('range').addEventListener('input', (e) => setHour(Number(e.target.value)));
    document.getElementById('btnSheetTop').addEventListener('click', openSheet);
    document.getElementById('sheetClose').addEventListener('click', closeSheet);
    document.getElementById('backdrop').addEventListener('click', closeSheet);

    document.querySelectorAll('.layer[data-layer]').forEach((b) => {
      b.addEventListener('click', () => {
        const k = b.dataset.layer;
        state.layers[k] = !state.layers[k];
        b.classList.toggle('on', state.layers[k]);
        if (k === 'rain') toggleRain(state.layers.rain);
        drawVectors();
      });
    });

    document.getElementById('btnFit').addEventListener('click', fitBusan);

    document.getElementById('btnLocate').addEventListener('click', () => {
      if (!navigator.geolocation) { toast('이 브라우저에서 위치를 쓸 수 없어요'); return; }
      navigator.geolocation.getCurrentPosition((pos) => {
        const ll = [pos.coords.latitude, pos.coords.longitude];
        if (myMarker) map.removeLayer(myMarker);
        myMarker = L.circleMarker(ll, { radius: 7, color: '#1b6fd0', fillColor: '#4ea1ff', fillOpacity: 0.9, weight: 2 }).addTo(map);
        map.setView(ll, 12);
        toast('내 위치로 이동했어요');
      }, () => toast('위치 권한이 꺼져 있어요'), { timeout: 8000 });
    });

    document.getElementById('pointBtn').addEventListener('click', () => {
      document.getElementById('chips').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.sheetOpen) closeSheet();
    });
  }

  /* 시트 드래그(간단) */
  function initDrag() {
    const sheet = document.getElementById('sheet');
    const grab = document.getElementById('grab');
    let startY = null, dy = 0;
    const down = (e) => {
      startY = (e.touches ? e.touches[0].clientY : e.clientY);
      dy = 0;
      document.addEventListener('mousemove', move);
      document.addEventListener('touchmove', move, { passive: false });
      document.addEventListener('mouseup', up);
      document.addEventListener('touchend', up);
    };
    const move = (e) => {
      if (startY === null) return;
      const y = (e.touches ? e.touches[0].clientY : e.clientY);
      dy = Math.max(0, y - startY);
      sheet.style.transform = `translateY(${dy}px)`;
      if (e.cancelable) e.preventDefault();
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('touchmove', move);
      document.removeEventListener('mouseup', up);
      document.removeEventListener('touchend', up);
      sheet.style.transform = '';
      if (dy > 110) closeSheet();
      startY = null;
    };
    grab.addEventListener('mousedown', down);
    grab.addEventListener('touchstart', down, { passive: true });
  }

  /* ------------------------------------------------------------------ *
   * 시작
   * ------------------------------------------------------------------ */
  function boot() {
    initMap();
    buildChart();
    initEvents();
    initInfo();
    initDrag();
    const hadCache = loadCache();
    if (hadCache) {
      recomputeBaseIndex();
      renderAll();
    }
    load(false);
    setInterval(() => {
      recomputeBaseIndex();
      renderAll();
      load(true);
    }, 15 * 60000);
    window.addEventListener('orientationchange', () => setTimeout(() => { map.invalidateSize(); resizeCanvas(); drawVectors(); }, 300));
  }

  window.DKApp = {
    POINTS, state,
    _test: { pointAt, fishingScore, multeForDate, absIndex, C }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
