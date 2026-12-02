/*!
 * 해운대 루어낚시 — core.js
 * 음력 변환 · 물때 · 조위(조화상수) · 달 · 바람/바다 방위 판정
 * 외부 라이브러리/API 키 없이 순수 계산으로 동작합니다.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 1. 음력 변환 (1900 ~ 2100)
   *    lunarInfo: 1900년부터 1년 1엔트리, 표준 음양력 데이터 테이블.
   * ------------------------------------------------------------------ */
  const LUNAR_INFO = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900
    0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910
    0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920
    0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930
    0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940
    0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960
    0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970
    0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980
    0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0, // 1990
    0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020
    0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030
    0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040
    0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06aa0, 0x1a6c4, 0x0aae0, // 2050
    0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060
    0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080
    0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252, // 2090
    0x0d520 // 2100
  ];

  const BASE_SOLAR = Date.UTC(1900, 0, 31); // 1900-01-31 = 음력 1900-01-01

  function leapMonth(y) { return LUNAR_INFO[y - 1900] & 0xf; }
  function leapMonthDays(y) { return (LUNAR_INFO[y - 1900] & 0x10000) ? 30 : 29; }
  function monthDays(y, m) { return (LUNAR_INFO[y - 1900] & (0x10000 >> m)) ? 30 : 29; }
  function lunarYearDays(y) {
    let sum = 0;
    for (let m = 1; m <= 12; m++) sum += monthDays(y, m);
    if (leapMonth(y)) sum += leapMonthDays(y);
    return sum;
  }

  /** 양력 (연,월,일) → 음력 { year, month, day, isLeap } */
  function solarToLunar(y, m, d) {
    const utc = Date.UTC(y, m - 1, d);
    let offset = Math.round((utc - BASE_SOLAR) / 86400000);
    let year = 1900;
    while (year < 2101) {
      const yd = lunarYearDays(year);
      if (offset < yd) break;
      offset -= yd;
      year++;
    }
    let month = 1;
    let isLeap = false;
    let done = false;
    let day = 1;
    while (month <= 12 && !done) {
      const md = monthDays(year, month);
      if (offset < md) { day = offset + 1; done = true; break; }
      offset -= md;
      if (leapMonth(year) === month) {
        const lmd = leapMonthDays(year);
        if (offset < lmd) { day = offset + 1; isLeap = true; done = true; break; }
        offset -= lmd;
      }
      month++;
    }
    if (!done) { day = offset + 1; }
    return { year, month, day, isLeap };
  }

  /* ------------------------------------------------------------------ *
   * 2. 물때 (남해·동해 8물때식 기준: 음력 9·24일 = 1물, 8·23일 = 조금)
   * ------------------------------------------------------------------ */
  function multeOf(lunarDay) {
    // 8물때식: n = ((day - 1 + 7) mod 15) + 1,  n === 15 → 조금
    let n = ((lunarDay - 1 + 7) % 15) + 1;
    const isNeap = n === 15;
    const name = isNeap ? '조금' : n + '물';
    let strength, rank; // rank 0(약함) ~ 2(셈)
    if (isNeap || n === 1 || n === 2 || n === 14) { strength = '약함'; rank = 0; }
    else if (n >= 6 && n <= 10) { strength = '셈'; rank = 2; }
    else { strength = '보통'; rank = 1; }
    return { num: isNeap ? 0 : n, name, strength, rank, isNeap };
  }

  /* ------------------------------------------------------------------ *
   * 3. 조위 (부산 인근 예측값에 맞춘 자체 조화상수)
   *    h(t) = Z0 + Σ A·cos(ωt − φ)   [t: 2026-01-01 00:00 KST 기준 시간]
   * ------------------------------------------------------------------ */
  const TIDE = {
    epochMs: Date.parse('2026-01-01T00:00:00+09:00'),
    z0: 0.621,
    comps: [
      { n: 'M2', amp: 0.3675, ph: 170.80, sp: 28.9841042 },
      { n: 'S2', amp: 0.2079, ph: 274.21, sp: 30.0 },
      { n: 'N2', amp: 0.0953, ph: 171.08, sp: 28.4397295 },
      { n: 'K2', amp: 0.1093, ph: 59.78, sp: 30.0821373 },
      { n: 'K1', amp: 0.0926, ph: 96.72, sp: 15.0410686 },
      { n: 'O1', amp: 0.0139, ph: 154.48, sp: 13.9430356 },
      { n: 'P1', amp: 0.0657, ph: 254.07, sp: 14.9589314 },
      { n: 'Q1', amp: 0.0084, ph: 123.12, sp: 13.3986609 },
      { n: 'M4', amp: 0.0163, ph: 107.67, sp: 57.9682084 },
      { n: 'MS4', amp: 0.0050, ph: 272.89, sp: 58.9841042 }
    ]
  };

  /**
   * 조위(해수면 높이, m). 지점 보정은 { ampScale, offsetMin }.
   */
  function tideHeight(date, adjust) {
    const adj = adjust || { ampScale: 1, offsetMin: 0 };
    const t = (date.getTime() - adj.offsetMin * 60000 - TIDE.epochMs) / 3600000;
    let h = TIDE.z0;
    for (let i = 0; i < TIDE.comps.length; i++) {
      const c = TIDE.comps[i];
      const w = (c.sp * t) * Math.PI / 180;
      h += c.amp * adj.ampScale * Math.cos(w - c.ph * Math.PI / 180);
    }
    return h;
  }

  /** 기간 내 만조/간조 목록 [{time,type,height}] (5분 간격 스캔) */
  function tideExtremes(start, end, adjust, stepMin) {
    const step = (stepMin || 5) * 60000;
    const out = [];
    let t0 = start.getTime();
    let hm1 = tideHeight(new Date(t0 - step), adjust);
    let h0 = tideHeight(new Date(t0), adjust);
    for (let t = t0 + step; t <= end.getTime(); t += step) {
      const h1 = tideHeight(new Date(t), adjust);
      if (h1 < h0 && hm1 < h0) out.push({ time: new Date(t - step), type: 'H', height: h0 });
      else if (h1 > h0 && hm1 > h0) out.push({ time: new Date(t - step), type: 'L', height: h0 });
      hm1 = h0; h0 = h1;
    }
    return out;
  }

  /** 특정 시각 이후 다음 만조/간조 */
  function nextTides(from, adjust) {
    const end = new Date(from.getTime() + 36 * 3600000);
    const ex = tideExtremes(new Date(from.getTime() - 2 * 3600000), end, adjust, 5);
    const res = { high: null, low: null };
    for (let i = 0; i < ex.length; i++) {
      const e = ex[i];
      if (e.time.getTime() <= from.getTime()) continue;
      if (e.type === 'H' && !res.high) res.high = e;
      if (e.type === 'L' && !res.low) res.low = e;
      if (res.high && res.low) break;
    }
    return res;
  }

  /** 들물/날물 판정 */
  function tideFlow(date, adjust) {
    const a = tideHeight(new Date(date.getTime() - 10 * 60000), adjust);
    const b = tideHeight(new Date(date.getTime() + 10 * 60000), adjust);
    return b > a ? 'rising' : b < a ? 'falling' : 'slack';
  }

  /* ------------------------------------------------------------------ *
   * 4. 달 — 위상(조명비율) · 월출/월몰 (근사)
   * ------------------------------------------------------------------ */
  const SYNODIC = 29.530588853;

  function julianDay(ms) {
    return ms / 86400000 + 2440587.5;
  }

  /** 달 황경/적경/적위 (저정밀) */
  function moonEq(ms) {
    const d = julianDay(ms) - 2451545.0;
    const L = (218.316 + 13.176396 * d) % 360;
    const M = ((134.963 + 13.064993 * d) % 360) * Math.PI / 180;
    const F = ((93.272 + 13.229350 * d) % 360) * Math.PI / 180;
    const lam = L * Math.PI / 180 + 6.289 * Math.PI / 180 * Math.sin(M);
    const beta = 5.128 * Math.PI / 180 * Math.sin(F);
    const eps = 23.4397 * Math.PI / 180;
    const ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(beta) * Math.sin(eps), Math.cos(lam));
    const dec = Math.asin(Math.sin(beta) * Math.cos(eps) + Math.cos(beta) * Math.sin(eps) * Math.sin(lam));
    return { ra: (ra * 180 / Math.PI + 360) % 360, dec: dec * 180 / Math.PI, lam: (lam * 180 / Math.PI + 360) % 360 };
  }

  function sunLongitude(ms) {
    const d = julianDay(ms) - 2451545.0;
    const L = ((280.460 + 0.9856474 * d) % 360) * Math.PI / 180;
    const g = ((357.528 + 0.9856003 * d) % 360) * Math.PI / 180;
    const lam = L + 1.915 * Math.PI / 180 * Math.sin(g) + 0.020 * Math.PI / 180 * Math.sin(2 * g);
    return (lam * 180 / Math.PI + 360) % 360;
  }

  /** 달 조명비율(0~100%)과 삭망 주기상 나이(일) */
  function moonPhase(ms) {
    const elongation = (moonEq(ms).lam - sunLongitude(ms) + 720) % 360;
    const ill = (1 - Math.cos(elongation * Math.PI / 180)) / 2 * 100;
    return { elongation, illumination: ill, age: elongation / 360 * SYNODIC };
  }

  function phaseName(age) {
    if (age < 1.0) return '삭';
    if (age < 6.4) return '초승달';
    if (age < 8.4) return '상현달';
    if (age < 13.8) return '보름달 전';
    if (age < 15.8) return '보름달';
    if (age < 21.0) return '하현달 전';
    if (age < 23.0) return '하현달';
    if (age < 28.2) return '그믐달';
    return '그믐';
  }

  function gmstDeg(ms) {
    const d = julianDay(ms) - 2451545.0;
    return (280.46061837 + 360.98564736629 * d) % 360;
  }

  /**
   * 월출/월몰 (근사). 로컬 날짜 기준으로 그날의 이벤트를 찾고,
   * 자정 경계에서 걸친 이벤트는 하루 전날 값을 함께 반환.
   */
  function moonRiseSet(lat, lon, dayStart) {
    const h0 = 0.125;
    const step = 60000;
    const latR = lat * Math.PI / 180;
    let rise = null, set = null;
    let prev = null, prev2 = null;
    const start = dayStart.getTime();
    for (let t = start; t <= start + 24 * 3600000; t += step) {
      const mp = moonEq(t);
      const lst = (gmstDeg(t) + lon + 360) % 360;
      const H = ((lst - mp.ra + 540) % 360 - 180) * Math.PI / 180;
      const dec = mp.dec * Math.PI / 180;
      const alt = Math.asin(Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(H)) * 180 / Math.PI;
      if (prev !== null && prev2 !== null) {
        if (prev2 < h0 && prev >= h0 && rise === null) rise = new Date(t - step);
        if (prev2 >= h0 && prev < h0 && set === null) set = new Date(t - step);
      }
      prev2 = prev; prev = alt;
    }
    return { rise, set };
  }

  /* ------------------------------------------------------------------ *
   * 5. 방위 · 바람 판정
   * ------------------------------------------------------------------ */
  const COMPASS16 = ['북', '북북동', '북동', '동북동', '동', '동남동', '남동', '남남동',
    '남', '남남서', '남서', '서남서', '서', '서북서', '북서', '북북서'];

  function compass16(deg) {
    const d = ((deg % 360) + 360) % 360;
    return COMPASS16[Math.round(d / 22.5) % 16];
  }

  function norm180(a) {
    a = ((a + 180) % 360 + 360) % 360 - 180;
    return a;
  }

  /**
   * 풍향(바람이 불어오는 방향)과 바다 정면 방위 비교
   * → 뒷바람(등바람) / 옆바람 / 맞바람(정면바람)
   */
  function windRelation(windFromDeg, seaBearing) {
    if (windFromDeg === null || windFromDeg === undefined || isNaN(windFromDeg)) {
      return { type: 'unknown', label: '—', sub: '바람 정보 없음', diff: null, side: null };
    }
    const diff = norm180(windFromDeg - seaBearing);
    const a = Math.abs(diff);
    if (a <= 45) {
      return { type: 'face', label: '맞바람', sub: '정면바람 · 너울 주의', diff, side: null };
    }
    if (a >= 135) {
      return { type: 'back', label: '뒷바람', sub: '등바람 · 캐스팅 유리', diff, side: null };
    }
    return { type: 'side', label: '옆바람', sub: '횡풍 · 캐스팅 주의', diff, side: diff > 0 ? 'right' : 'left' };
  }

  /** 풍향 화살표 회전각(바람이 가는 방향) */
  function windToDeg(windFromDeg) {
    return (windFromDeg + 180) % 360;
  }

  /* ------------------------------------------------------------------ *
   * 6. 유틸
   * ------------------------------------------------------------------ */
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  /** KST 고정 오프셋(+9) 기준 날짜 조각 */
  function kstParts(date) {
    const d = new Date(date.getTime() + 9 * 3600000);
    return {
      y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
      h: d.getUTCHours(), min: d.getUTCMinutes(), wd: d.getUTCDay()
    };
  }

  function kstDate(y, m, d, h, min) {
    return new Date(Date.UTC(y, m - 1, d, (h || 0) - 9, min || 0, 0));
  }

  function hhmm(date) {
    const p = kstParts(date);
    return pad2(p.h) + ':' + pad2(p.min);
  }

  function dayLabel(date) {
    const p = kstParts(date);
    const wd = ['일', '월', '화', '수', '목', '금', '토'][p.wd];
    return p.m + '/' + p.d + '(' + wd + ')';
  }

  function fmtLunar(l) {
    return l.month + '.' + l.day + (l.isLeap ? '윤' : '');
  }

  const api = {
    solarToLunar, multeOf, tideHeight, tideExtremes, nextTides, tideFlow, TIDE,
    moonEq, moonPhase, phaseName, moonRiseSet,
    compass16, windRelation, windToDeg, norm180,
    kstParts, kstDate, hhmm, dayLabel, fmtLunar, pad2
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.DKCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
