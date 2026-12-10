/* ═════════════════════════════════════════════════════════════════════════════
   js/orbits.js — единая публичная библиотека орбит сайта (Петровские реформы).
   Одна и та же геометрия для отрисовки, попадания курсором и слежения.

   Численный контракт Java (НЕ менять по своему вкусу):
     rateRadiansPerSecond = 0.04 / sqrt(max(0.01, meanRadiusAu))
     periodTicks          = (2π / 0.04) * sqrt(max(0.01, meanRadiusAu)) * 20   (double, без round)
     initialMeanAnomaly   = FNV1a32(десятичная signed-строка seed) / 2^32 * 2π
     угол(t)              = initialMeanAnomaly + 2π * (ticks - epochTicks) / periodTicks
   Это существующая скорость карты Minecraft, а не закон Кеплера: астрономический
   период сюда подставлять нельзя.

   Эксцентриситеты, наклонения и узлы — ТОЛЬКО для веба: игра остаётся круговой.
   Солнечная система берёт реальные e/i (NASA fact sheet, по списку заказчика) и
   реальные Ω/ω (JPL SSD «Approximate Positions», Pluto и карлики — JPL SBDB).
   Вымышленные системы получают детерминированные e/i/node/arg из seed планеты без
   дополнительных RNG-вызовов генератора.
   ═════════════════════════════════════════════════════════════════════════════ */
'use strict';
(function () {
  const TAU = Math.PI * 2;
  const TICKS_PER_SECOND = 20;      // тиков Minecraft в реальной секунде карты
  const RATE_1AU = 0.04;            // рад/с при 1 а.е. — контракт Java
  /* Реалистичный режим: сутки Minecraft = 20 мин = 24000 тиков, год = 365,25 суток.
     Тогда период по Кеплеру: T = год · a^1.5 (a в а.е.).
     Земля — 8 766 000 тиков = 5,07 реальных суток при ×1. */
  const TICKS_PER_DAY = 24000;
  const DAYS_PER_YEAR = 365.25;
  const REAL_YEAR_TICKS = TICKS_PER_DAY * DAYS_PER_YEAR;
  let realisticMode = false;
  const E_CAP = 0.10;               // потолок эксцентриситета вымышленных орбит
  const AU_WORLD_MAX = 2.75;        // радиус самой внешней орбиты системы в мире
  const MAP_Y = 0.86;               // сжатие карты по вертикали (как было на сайте)
  const MAP_Z = 0.55;               // вклад высоты над плоскостью орбиты
  const DEG = Math.PI / 180;

  /* ── FNV-1a 32: тот же hash, что в Java OrbitElements.unit ─────────────────── */
  const utf8 = (typeof TextEncoder !== 'undefined') ? new TextEncoder() : null;
  function fnv1a32(text) {
    let h = 0x811c9dc5 >>> 0;
    if (utf8) {
      const bytes = utf8.encode(String(text));
      for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    } else {
      const s = String(text);
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i) & 0xff; h = Math.imul(h, 0x01000193) >>> 0; }
    }
    return h >>> 0;
  }
  /** unit(key) = FNV1a32(key) / 2^32 — ровно как OrbitElements.unit в Java. */
  function unit(key) { return fnv1a32(key) / 4294967296; }
  /** Начальная фаза планеты: FNV1a32(decimal signed seed) / 2^32 * 2π. */
  function seedPhase(seed) { return unit(String(seed)) * TAU; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function periodTicksFor(meanAu, starKey) {
    const a = Math.max(0.01, Number(meanAu) || 1);
    if (realisticMode) {
      // Кеплер: T = год · a^1,5 / √(M*/M☉). Масса звезды — из светимости
      // (L ≈ M^3,5), таблица классов живёт в генераторе.
      const gen = (typeof window !== 'undefined' && window.EUGenerator) || null;
      const lum = gen && gen.starLuminosity ? Math.max(1e-4, gen.starLuminosity(starKey)) : 1;
      const mass = Math.max(0.08, Math.pow(lum, 1 / 3.5));
      return REAL_YEAR_TICKS * Math.pow(a, 1.5) / Math.sqrt(mass);
    }
    return (TAU / RATE_1AU) * Math.sqrt(a) * TICKS_PER_SECOND;
  }
  /** Переключение «условная ↔ реалистичная». Кеш элементов сбрасывается, иначе
      планеты остались бы со старыми периодами до перезагрузки страницы. */
  function setRealistic(value) {
    const next = !!value;
    if (next === realisticMode) return realisticMode;
    realisticMode = next;
    SYSTEM_ELEMENTS = new WeakMap();
    PLANET_ELEMENT = new WeakMap();
    return realisticMode;
  }
  function isRealistic() { return realisticMode; }
  function rateFor(meanAu) { return RATE_1AU / Math.sqrt(Math.max(0.01, meanAu)); }

  /* ── Реальные элементы Солнечной системы ────────────────────────────────────
     e/i: NASA Planetary Fact Sheet (округления из ТЗ).
     Ω (node) и ω (argument): JPL SSD Approximate Positions, Table 1 (J2000),
     ω = ϖ − Ω. Pluto и карликовые планеты — JPL SBDB API (J2000):
       Pluto 134340, Ceres 1, Haumea 136108, Quaoar 50000,
       Makemake 136472, Eris 136199.
     a для солнечных = старый orbitAu из SpaceGenerator (контракт).            */
  const SOLAR = {
    'Меркурий': { e: 0.206, i: 7.0,  node: 48.33076593, arg: 29.12703035 },
    'Венера':   { e: 0.007, i: 3.4,  node: 76.67984255, arg: 54.92262463 },
    'Земля':    { e: 0.017, i: 0.0,  node: 0.0,         arg: 102.93768193 },
    'Марс':     { e: 0.094, i: 1.8,  node: 49.55953891, arg: 286.49684850 },
    'Церера':   { e: 0.0797, i: 10.6, node: 80.2,       arg: 73.3 },
    'Юпитер':   { e: 0.049, i: 1.3,  node: 100.47390909, arg: 274.25457074 },
    'Сатурн':   { e: 0.052, i: 2.5,  node: 113.66242448, arg: 338.93645383 },
    'Уран':     { e: 0.047, i: 0.8,  node: 74.01692503, arg: 96.93735127 },
    'Нептун':   { e: 0.010, i: 1.8,  node: 131.78422574, arg: 273.18053653 },
    'Плутон':   { e: 0.244, i: 17.2, node: 110,         arg: 114 },
    'Хаумеа':   { e: 0.194, i: 28.2, node: 122,         arg: 241 },
    'Кваоар':   { e: 0.0352, i: 7.99, node: 189,        arg: 163 },
    'Макемаке': { e: 0.159, i: 29.0, node: 79.3,        arg: 297 },
    'Эрида':    { e: 0.438, i: 43.9, node: 36,          arg: 151 }
  };

  /* ── Кэши: ключ — объект системы/планеты, при перегенерации они новые ────── */
  let SYSTEM_ELEMENTS = new WeakMap();   // пересоздаётся при смене режима
  let PLANET_ELEMENT = new WeakMap();   // тоже пересоздаётся при смене режима

  function isSolar(system) {
    return !!system && (system.formalName === 'Sol' || system.name === 'Солнечная система');
  }
  function meanAu(p) {
    const v = Number(p && p.orbitAu);
    return Number.isFinite(v) && v > 0 ? v : 0.1;
  }

  /** e вымышленной планеты: около соседей в умеренной зоне почти 0,
      у далёких и изолированных больше. Только seed и соседние средние радиусы.
      spacing = min |a_j − a_i| по ВСЕМ другим планетам / a_i (без cap 1):
      у изолированной планеты gap = Infinity → spacing 1, у совпавших a — 0.
      Именно так Java считает nearestGap/radius. */
  function generatedE(planet, planets, index) {
    const a = meanAu(planet);
    let gap = Infinity;
    for (let j = 0; j < planets.length; j++) {
      if (j === index) continue;
      gap = Math.min(gap, Math.abs(meanAu(planets[j]) - a));
    }
    const spacing = Number.isFinite(gap) ? gap / a : 1;
    const far = clamp((a - 1.0) / 2.5, 0, 1);
    const iso = clamp((spacing - 0.5) / 1.5, 0, 1);
    const hz = a >= 0.66 && a <= 1.5;
    const base = (hz && spacing < 0.55) ? 0.0025 : 0.012 + 0.055 * far + 0.030 * iso;
    const s = String(planet.seed);
    const seeded = 0.70 + 0.30 * unit(s + '|e');
    const jitter = 0.003 * (unit(s + '|ej') - 0.5);
    return clamp(base * seeded + jitter, 0.001, E_CAP);
  }

  function baseElement(system, planet, index, planets) {
    const mean = meanAu(planet);
    const imported = planet.orbitData && typeof planet.orbitData === 'object';
    const solar = !imported && isSolar(system) && SOLAR[planet.name];
    const seeded = seedPhase(planet.seed);
    let e, iRad, nodeRad, argRad, a, m0, period, epoch, gameR, real = false, source = '';
    gameR = mean;
    if (imported) {
      const od = planet.orbitData;
      e = clamp(Number(od.eccentricity) || 0, 0, 0.95);
      iRad = (Number(od.inclinationDeg) || 0) * DEG;
      nodeRad = (Number(od.ascendingNodeDeg) || 0) * DEG;
      argRad = (Number(od.argumentPeriapsisDeg) || 0) * DEG;
      a = Number(od.semiMajorAxisAu);
      if (!(a > 0)) a = mean;
      m0 = Number(od.initialMeanAnomaly);
      if (!Number.isFinite(m0)) m0 = seeded;
      // gameRadiusAu — радиус ИГРОВОЙ (круговой) орбиты; meanRadiusAu остаётся
      // климатическим/средним. У пары NCS-3301 2 они намеренно разные.
      gameR = Number(od.gameRadiusAu);
      if (!(gameR > 0)) gameR = Number(od.meanRadiusAu) || mean;
      period = Number(od.periodTicks);
      if (!(period > 0)) period = periodTicksFor(gameR, system.star);
      epoch = Number(od.epochTicks) || 0;
      real = true; source = 'server';
    } else if (solar) {
      e = solar.e;
      iRad = solar.i * DEG;
      nodeRad = solar.node * DEG;
      argRad = solar.arg * DEG;
      a = mean;
      m0 = seeded;
      period = periodTicksFor(mean, system.star);
      epoch = 0;
      real = true; source = 'nasa';
    } else {
      e = generatedE(planet, planets, index);
      iRad = (0.6 + 2.4 * unit(String(planet.seed) + '|incl')) * DEG;
      nodeRad = unit(String(planet.seed) + '|node') * TAU;
      argRad = unit(String(planet.seed) + '|arg') * TAU;
      // semiMajorAxis поддерживает прежний средний по времени радиус:
      a = mean / (1 + e * e / 2);
      m0 = seeded;
      period = periodTicksFor(mean, system.star);
      epoch = 0;
      source = 'generated';
    }
    return {
      planet, index, meanRadiusAu: mean, gameRadiusAu: gameR, semiMajorAxisAu: a,
      e, iRad, nodeRad, argRad, m0, periodTicks: period, epochTicks: epoch, real, source,
      // Solar сохраняет прежнее отображение: метка модели каталога не меняет масштаб её карты.
      imported:!!imported,physicsV2:!isSolar(system)&&['ClassicClimateV2','ClassicClimateV3','ClassicClimateV4'].includes(system.generationModel),dMax:AU_WORLD_MAX,path:null
    };
  }

  /** Массив элементов системы. Для вымышленных орбит — ровно Java-ограничение
      create(nearestGap): gap = ближайшая по |a| соседняя планета (сама планета
      исключена по identity, совпавшие a дают gap 0 → e 0),
      g = gap / (2·a + gap), e = min(e, 0.40·g, E_CAP).
      Реальные солнечные орбиты не трогаем — у Нептуна и Плутона диапазоны
      честно пересекаются. */
  function elementsFor(system) {
    if (!system || !Array.isArray(system.planets)) return [];
    let els = SYSTEM_ELEMENTS.get(system);
    if (els) return els;
    const planets = system.planets;
    els = planets.map((p, i) => baseElement(system, p, i, planets));
    for (let i = 0; i < els.length; i++) {
      if (els[i].real) continue;
      let gap = Infinity;
      for (let j = 0; j < els.length; j++) {
        if (j === i || els[j].planet === els[i].planet) continue;
        gap = Math.min(gap, Math.abs(els[j].meanRadiusAu - els[i].meanRadiusAu));
      }
      if (!Number.isFinite(gap)) gap = els[i].meanRadiusAu; // единственная планета
      const g = gap / (2 * els[i].meanRadiusAu + gap);
      els[i].e = Math.min(els[i].e, 0.40 * g, E_CAP);
    }
    // Пересчёт a/периода после возможного ограничения e.
    for (const el of els) {
      if (!el.imported && !el.real) el.semiMajorAxisAu = el.meanRadiusAu / (1 + el.e * el.e / 2);
    }
    // NCS-3301 1/2 — намеренная пара вокруг барицентра: одна ИГРОВАЯ орбита и
    // период от первой планеты (.85), климатический meanRadiusAu у второй
    // остаётся своим (1.10). Фазы строго противоположны. Фикс мёртвой ветки
    // «NBC-3301»: реальное имя системы — NCS-3301 (Smesharia 1.1.3);
    // в Java id системы nbc_3301.
    if (system.name === 'NCS-3301' && els.length > 1 && !els[0].imported) {
      const first = els[0];
      const m0 = seedPhase(planets[0].seed);
      for (let i = 0; i < 2; i++) {
        els[i].gameRadiusAu = first.gameRadiusAu;
        els[i].semiMajorAxisAu = first.semiMajorAxisAu;
        els[i].e = first.e;
        els[i].iRad = first.iRad;
        els[i].nodeRad = first.nodeRad;
        els[i].argRad = first.argRad;
        els[i].m0 = m0 + (i === 0 ? 0 : Math.PI);
        els[i].periodTicks = first.periodTicks;
        els[i].epochTicks = first.epochTicks;
      }
    }
    let dMax = 0.01;
    for (const el of els) dMax = Math.max(dMax, el.semiMajorAxisAu * (1 + el.e) * 1.05);
    for (const el of els) {
      el.dMax = dMax;
      el.path = null;
      PLANET_ELEMENT.set(el.planet, el);
    }
    SYSTEM_ELEMENTS.set(system, els);
    return els;
  }

  function elementFor(system, planet) {
    let el = PLANET_ELEMENT.get(planet);
    if (el) return el;
    const els = elementsFor(system);
    return els.find(x => x.planet === planet) || null;
  }

  /* ── Плоскость орбиты → эклиптика → проекция карты ───────────────────────── */
  function ecliptic(x, y, el) {
    const ca = Math.cos(el.argRad), sa = Math.sin(el.argRad);
    const x1 = x * ca - y * sa;
    const y1 = x * sa + y * ca;
    const ci = Math.cos(el.iRad), si = Math.sin(el.iRad);
    const y2 = y1 * ci, z2 = y1 * si;
    const cn = Math.cos(el.nodeRad), sn = Math.sin(el.nodeRad);
    return { x: x1 * cn - y2 * sn, y: x1 * sn + y2 * cn, z: z2 };
  }
  /** Радиальная √-нормировка по системе — как orbitWorld в Java-карте.
      Монотонна, поэтому порядок и пересечения радиальных диапазонов сохраняются. */
  function project(x,y,z,dMax,linear){const px=x,py=y*MAP_Y-z*MAP_Z,d=Math.hypot(px,py);if(d<1e-9)return{x:0,y:0};const k=(linear?AU_WORLD_MAX*.52/Math.max(1e-9,dMax):AU_WORLD_MAX*Math.sqrt(d/Math.max(1e-9,dMax))/d);return{x:px*k,y:py*k};}
  function perifocal(el, E) {
    const cosE = Math.cos(E), sinE = Math.sin(E);
    return {
      x: el.semiMajorAxisAu * (cosE - el.e),
      y: el.semiMajorAxisAu * Math.sqrt(Math.max(0, 1 - el.e * el.e)) * sinE
    };
  }
  /** Решение уравнения Кеплера M = E − e·sin E (M уже в радианах). */
  function eccentricAnomaly(M, e) {
    M = ((M % TAU) + TAU) % TAU;
    let E = e < 0.8 ? M + e * Math.sin(M) : Math.PI;
    for (let k = 0; k < 8; k++) {
      const f = E - e * Math.sin(E) - M;
      const d = f / (1 - e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-10) break;
    }
    return E;
  }

  /** Положение планеты относительно звезды в мировых единицах карты. */
  function hierarchyOrbit(system,planet){return ['ClassicClimateV3','ClassicClimateV4'].includes(system.generationModel)&&system.stellarHierarchy&&planet.orbitData&&planet.orbitHost!=='primary';}
  function localPosition(system, planet, ticks) {
    if(hierarchyOrbit(system,planet)){const h=system.stellarHierarchy,q=EUHierarchy.position(planet.orbitData,ticks,EUHierarchy.mass(h,planet.orbitHost),realisticMode),k=EUHierarchy.scale(h,system.planets);return{x:q.x*k,y:(q.z*MAP_Y-q.y*MAP_Z)*k};}
    const el = elementFor(system, planet);
    if (!el) return { x: 0, y: 0 };
    const M = el.m0 + TAU * ((ticks - el.epochTicks) / el.periodTicks);
    const E = eccentricAnomaly(M, el.e);
    const pf = perifocal(el, E);
    const ec = ecliptic(pf.x, pf.y, el);
    return project(ec.x,ec.y,ec.z,el.dMax,el.physicsV2);
  }

  /** Путь орбиты (замкнутая линия) в мировых единицах относительно звезды. */
  function orbitPath(system, planet) {
    if(hierarchyOrbit(system,planet)){const k=EUHierarchy.scale(system.stellarHierarchy,system.planets),pts=new Float32Array(258);for(let i=0;i<=128;i++){const q=EUHierarchy.positionAtE(planet.orbitData,i*TAU/128);pts[i*2]=q.x*k;pts[i*2+1]=(q.z*MAP_Y-q.y*MAP_Z)*k;}return pts;}
    const el = elementFor(system, planet);
    if (!el) return null;
    if (el.path) return el.path;
    const N = el.e > 0.2 ? 192 : 128;
    const pts = new Float32Array((N + 1) * 2);
    for (let i = 0; i <= N; i++) {
      const E = (i / N) * TAU;
      const pf = perifocal(el, E);
      const ec = ecliptic(pf.x, pf.y, el);
      const p=project(ec.x,ec.y,ec.z,el.dMax,el.physicsV2);
      pts[i * 2] = p.x;
      pts[i * 2 + 1] = p.y;
    }
    el.path = pts;
    return pts;
  }

  /** Угол луны: initial = phaseOffset·2π, далее 2π·ticks/periodTicks.
      Без k/count и без mi·1.7 — строго MoonSpec. */
  function moonAngle(m, ticks, epochTicks) {
    // В реалистичном режиме — кеплеров период вокруг своей планеты
    // (periodTicksReal считает генератор по массе и расстоянию).
    const raw = realisticMode && m && m.periodTicksReal ? m.periodTicksReal : (m && m.periodTicks);
    const period = Math.max(1, Number(raw) || 1);
    const phase = Number(m && (m.phaseOffset != null ? m.phaseOffset : m.phase)) || 0;
    const epoch = Number(epochTicks) || 0;
    return phase * TAU + TAU * (ticks - epoch) / period;
  }
  function companionAngle(companion, phase, ticks) {
    const a = Math.max(0.01, Number(companion && companion.orbitAu) || 1);
    return phase + TAU * ticks / periodTicksFor(a);
  }

  /* ── Чёрные дыры (BlackHoleCatalog.java): те же ключи и формулы ─────────────
     Это НЕ системы: отдельный слой галактического LOD. Если каталог пришёл из
     мира (root.blackHoles), берём готовые xLy/zLy; иначе повторяем генерацию
     Java от worldSeed, чтобы автономное превью выглядело так же по смыслу. */
  const BH_TEXTURES = ['black_hole.png', 'dark_black_hole.png', 'reversed_rare_black_hole.png'];
  function javaJitter(seed, index, k1, k2, shift) {
    const v = BigInt.asUintN(64, seed * k1 + BigInt(index) * k2);
    return (Number((v >> BigInt(shift)) & 0xFFFFn) / 65535) - 0.5;
  }
  /** Java BlackHoleCatalog.systemPosition: [xMap, 0, zMap]. */
  function javaSystemLy(worldSeed,index,distanceLy,physicsV2=false){
    const seed=BigInt.asIntN(64,BigInt(worldSeed));if(physicsV2&&index===0&&Number(distanceLy)===0)return[0,0,0];
    const angle=index*2.399963229728653;
    const radius=(physicsV2?distanceLy:10+distanceLy)*260;
    const jx = javaJitter(seed, index, 0x9E3779B97F4A7C15n, 0xBF58476D1CE4E5B9n, 11);
    const jy = javaJitter(seed, index, 0xC2B2AE3D27D4EB4Fn, 0x94D049BB133111EBn, 13);
    return [
      (Math.cos(angle) * radius + jx * 180) / 260,
      0,
      (Math.sin(angle) * radius * 0.58 + jy * 90) / (260 * 0.58)
    ];
  }
  /** Единственная галактическая compress-функция сайта: ly-координаты Java
      (positionLy систем и xLy/zLy чёрных дыр) → мировые единицы карты.
      Система на distanceLy стоит на 150+√d·48; направление сохраняется.
      Так системы и дыры пространственно согласованы в ОДНОЙ шкале. */
  function galaxyWorld(xLy,zLy,physicsV2=false){const x=Number(xLy)||0,z=Number(zLy)||0,r=Math.hypot(x,z),ang=Math.atan2(z,x),wr=physicsV2?r*2.5:150+Math.sqrt(Math.max(0,r))*48;return{x:Math.cos(ang)*wr,y:Math.sin(ang)*wr*.58};}
  /** Позиция системы: импорт — positionLy через общую compress, иначе null. */
  function systemPosition(system) {
    const pos = system && system.positionLy;
    if (!pos) return null;
    return galaxyWorld(pos.x,pos.z,['ClassicClimateV2','ClassicClimateV3','ClassicClimateV4'].includes(system.generationModel));
  }
  /** Ближайшая к дыре система — расстояние в ly ДО map compression.
      Для импортированного мира берём systems[].positionLy (Java map units),
      для автономного превью — ту же формулу BlackHoleCatalog.systemPosition. */
  function nearestSystemLy(hole, systems, worldSeed) {
    if (!hole || !Array.isArray(systems)) return null;
    const ws = worldSeed != null ? worldSeed : hole.worldSeed;
    const seed = BigInt.asIntN(64, BigInt(ws != null ? ws : 0));
    let best = null, bestD = Infinity;
    systems.forEach((s, i) => {
      const pos = (s.positionLy && typeof s.positionLy === 'object')
        ? s.positionLy
        : (() => { const p = javaSystemLy(seed, i, Number(s.distanceLy) || 0); return { x: p[0], y: p[1], z: p[2] }; })();
      const d = Math.hypot((Number(hole.xLy) || 0) - pos.x,
        (Number(hole.zLy) || 0) - pos.z,
        (Number(hole.yLy) || 0) - (Number(pos.y) || 0));
      if (d < bestD) { bestD = d; best = s; }
    });
    return best ? { system: best, distanceLy: bestD } : null;
  }
  function blackHoles(catalog) {
    if (!catalog) return [];
    const listed = Array.isArray(catalog.blackHoles) ? catalog.blackHoles : null;
    const out = [];
    if (listed && listed.length) {
      listed.forEach((h, i) => {
        const xLy = Number(h.xLy != null ? h.xLy : h.x != null ? h.x : h.centerLy && h.centerLy[0]);
        const zLy = Number(h.zLy != null ? h.zLy : h.z != null ? h.z : h.centerLy && h.centerLy[2]);
        const yLy = Number(h.yLy != null ? h.yLy : h.y) || 0;
        out.push({
          id: String(h.id || ('black_hole_' + i)), name: h.name || null,
          massSolar:h.massSolar,schwarzschildKm:h.schwarzschildKm,
          spin:h.spin,accretion:h.accretion,
          diskTemperatureK:h.diskTemperatureK,diskRgb:h.diskRgb,
          xLy, yLy, zLy, texture: h.texture || BH_TEXTURES[i % BH_TEXTURES.length],
          world:galaxyWorld(xLy,zLy,catalog.generationModel==='ClassicClimateV2'||(['ClassicClimateV3','ClassicClimateV4'].includes(catalog.generationModel)&&catalog.imported)),real:true, worldSeed: String(catalog.worldSeed)
        });
      });
      return out;
    }
    const systems = catalog.systems || [];
    const ws = String(catalog.worldSeed != null ? catalog.worldSeed : 0);
    const seed = BigInt.asIntN(64, BigInt(catalog.worldSeed != null ? catalog.worldSeed : 0));
    const n = systems.length;
    const count = 2 + (unit(ws + ':black-hole-count') >= 0.5 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const key = ws + ':black-hole:' + i;
      const anchor = n <= 1 ? 0 : 1 + Math.floor(unit(key + ':anchor') * (n - 1));
      const physicsV2=['ClassicClimateV2','ClassicClimateV3','ClassicClimateV4'].includes(catalog.generationModel),center=n?javaSystemLy(seed,anchor,Number(systems[anchor].distanceLy)||0,physicsV2):[0,0,0];
      const angle = unit(key + ':angle') * TAU;
      const distance = 8 + unit(key + ':distance') * 14;
      const xLy = center[0] + Math.cos(angle) * distance;
      const zLy = center[2] + Math.sin(angle) * distance;
      const yLy = (unit(key + ':height') - 0.5) * 5;
      out.push({
        id: 'black_hole_' + i, name: null, xLy, yLy, zLy,
        texture:BH_TEXTURES[i%BH_TEXTURES.length],world:galaxyWorld(xLy,zLy,catalog.generationModel==='ClassicClimateV2'||(['ClassicClimateV3','ClassicClimateV4'].includes(catalog.generationModel)&&catalog.imported)),
        real: false, worldSeed: ws
      });
    }
    return out;
  }

  /* ── Проверка импортируемого каталога ДО замены текущего мира ─────────────
     Кривой JSON (1e999 → Infinity, битый seed, periodTicks≤0, NaN в позиции)
     не должен стереть рабочий каталог и оставить пустой холст. */
  function finiteField(v, where) {
    if (v === undefined || v === null) return;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(where + ': нечисловое значение');
  }
  function positiveField(v, where, required) {
    if (v === undefined || v === null) {
      if (required) throw new Error(where + ': отсутствует');
      return;
    }
    finiteField(v, where);
    if (Number(v) <= 0) throw new Error(where + ': должно быть > 0');
  }
  function nonNegativeField(v, where, required) {
    if (v === undefined || v === null) {
      if (required) throw new Error(where + ': отсутствует');
      return;
    }
    finiteField(v, where);
    if (Number(v) < 0) throw new Error(where + ': должно быть >= 0');
  }
  function seedField(v, where) {
    if (v === undefined || v === null) throw new Error(where + ': отсутствует seed');
    // Число 9007199254740993 в JSON уже округлено до ...992: такие seed
    // молча теряют мир, поэтому принимаем только safe integer или строку.
    if ((typeof v !== 'string' && typeof v !== 'number') || (typeof v === 'number' && !Number.isSafeInteger(v))) {
      throw new Error('seed must be decimalstring');
    }
    const str = String(v);
    if (!/^-?\d+$/.test(str)) throw new Error(where + ': seed не десятичная строка');
    try {
      const b = BigInt(str);
      if (BigInt.asIntN(64, b) !== b) throw new Error(where + ': seed вне int64');
    } catch (e) { throw new Error(where + ': seed вне int64'); }
  }
  function positionField(v, where, required) {
    if (v === undefined || v === null) {
      if (required) throw new Error(where + ': нет координат');
      return;
    }
    if (typeof v !== 'object') throw new Error(where + ': нет координат');
    for (const k of ['x', 'y', 'z']) {
      if (v[k] === undefined || v[k] === null || v[k] === '') {
        if (required) throw new Error(where + '.' + k + ': отсутствует');
        continue;
      }
      finiteField(v[k], where + '.' + k);
    }
  }
  // Повторяем структурный контракт Java StellarHierarchy без перестройки дерева.
  function validateHierarchy(h, where) {
    if (h == null) return;
    const fail = message => { throw new Error(where + ': ' + message); };
    if (!Array.isArray(h.components) || h.components.length < 1 || h.components.length > 5 || !Array.isArray(h.orbits)) fail('hierarchy needs 1..5 components');
    const ids = new Set(), nodes = new Map(), parents = new Set();
    const add = id => { if (typeof id !== 'string' || !id || ids.has(id)) fail('duplicate/invalid id'); ids.add(id); };
    for (const c of h.components) {
      if (!c || typeof c !== 'object') fail('invalid component');
      add(c.id);
      positiveField(c.mass, where + '.mass', true);
      positiveField(c.radiusAu, where + '.radiusAu', true);
      nonNegativeField(c.luminosity, where + '.luminosity', true);
      positiveField(c.temperatureK, where + '.temperatureK', true);
    }
    for (const o of h.orbits) {
      if (!o || typeof o !== 'object') fail('invalid orbit');
      add(o.id); nodes.set(o.id, o);
      positiveField(o.semiMajorAu, where + '.semiMajorAu', true);
      for (const key of ['eccentricity', 'inclinationRad', 'phase']) {
        if (o[key] == null) fail('missing ' + key);
        finiteField(o[key], where + '.' + key);
      }
      finiteField(o.ascendingNodeRad, where + '.ascendingNodeRad');
      finiteField(o.argumentPeriapsisRad, where + '.argumentPeriapsisRad');
      if (Number(o.eccentricity) < 0 || Number(o.eccentricity) >= .9 || Number(o.inclinationRad) < 0 || Number(o.inclinationRad) > Math.PI) fail('invalid orbital range');
    }
    if (!ids.has(h.root)) fail('missing root');
    for (const o of h.orbits) {
      for (const child of [o.left, o.right]) {
        if (!ids.has(child) || parents.has(child)) fail('missing child or multiple parents');
        parents.add(child);
      }
    }
    const reached = new Set(), active = new Set();
    function visit(id) {
      if (active.has(id)) fail('hierarchy cycle');
      active.add(id); reached.add(id);
      const node = nodes.get(id);
      if (node) { visit(node.left); visit(node.right); }
      active.delete(id);
    }
    visit(h.root);
    if (reached.size !== ids.size) fail('disconnected hierarchy');
    return ids;
  }
  // Decode the supplement against this import's actual targets, never the displayed
  // world, generated holes, barycentres or guessed legacy components.
  function readCompactPopulation(json) {
    if (!Object.hasOwn(json, 'compactPopulation')) return undefined;
    const section = json.compactPopulation, codec = globalThis.EUCompactPopulation;
    if (!codec || typeof codec.fromJson !== 'function') throw new Error('compactPopulation codec unavailable');
    if (!section || typeof section !== 'object' || Array.isArray(section) ||
        Object.keys(section).length !== 2 || !Object.hasOwn(section, 'attachments') ||
        section.version !== codec.VERSION || !Array.isArray(section.attachments) || section.attachments.length > 4096)
      throw new Error('Invalid compactPopulation section or attachment count');
    seedField(json.worldSeed, 'worldSeed');
    const seed = BigInt(json.worldSeed).toString(), keys = new Set(), hosts = new Map(), holes = new Set();
    for (const s of json.systems) {
      if (s.id == null) continue;
      if (hosts.has(s.id)) throw new Error('Duplicate system id');
      hosts.set(s.id, s.stellarHierarchy);
    }
    for (const h of json.blackHoles || []) {
      if (h.id == null) continue;
      if (holes.has(h.id)) throw new Error('Duplicate black hole id');
      holes.add(h.id);
    }
    const attachments = [];
    for (const record of section.attachments) {
      const a = codec.fromJson(record);
      if (a.worldSeed !== seed || keys.has(a.key)) throw new Error('Invalid compactPopulation seed or duplicate slot');
      const target = a.role === codec.BH_HOST_STAR
        ? a.hostComponentId === 'BH' && holes.has(a.hostSystemId)
        : /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(a.hostSystemId) &&
          hosts.get(a.hostSystemId)?.components?.some(c => c.id === a.hostComponentId);
      if (!target) throw new Error('Unknown compactPopulation host: ' + a.hostSystemId + '/' + a.hostComponentId);
      keys.add(a.key);
      attachments.push(a);
    }
    return Object.freeze({ version: codec.VERSION, attachments: Object.freeze(attachments) });
  }
  function readCompactHostPlanets(json) {
    if (!Object.hasOwn(json, 'compactHostPlanets')) return undefined;
    const bridge = globalThis.EUCompactHostCatalog;
    if (!bridge || typeof bridge.read !== 'function') throw new Error('compactHostPlanets catalog adapter unavailable');
    return bridge.read(json);
  }
  function validateServerCatalog(json) {
    if (!json || !Array.isArray(json.systems)) throw new Error('нет systems[]');
    seedField(json.worldSeed, 'worldSeed');
    finiteField(json.dayTimeTicks, 'dayTimeTicks');
    json.systems.forEach((s, si) => {
      const sb = 'systems[' + si + ']';
      nonNegativeField(s.distanceLy !== undefined ? s.distanceLy : s.distance, sb + '.distanceLy', true);
      positionField(s.positionLy, sb + '.positionLy', true);
      const hostIds = validateHierarchy(s.stellarHierarchy, sb + '.stellarHierarchy');
      (s.planets || []).forEach((p, pi) => {
        if (hostIds && p.orbitHost && !['primary', 'secondary', 'barycenter'].includes(p.orbitHost) && !hostIds.has(p.orbitHost)) throw new Error(sb + ': missing orbit host');
        const pb = sb + '.planets[' + pi + ']';
        seedField(p.seed, pb + '.seed');
        // orbitAu — климатический mean; если его нет, схема допускает mean из orbit.
        const savedOrbit = p.orbit || p.orbitData || p.orbitalElements;
        positiveField(p.orbitAu !== undefined && p.orbitAu !== null ? p.orbitAu : (savedOrbit && savedOrbit.meanRadiusAu), pb + '.orbitAu', true);
        finiteField(p.temperatureC !== undefined ? p.temperatureC : p.temperature, pb + '.temperatureC');
        finiteField(p.gravity, pb + '.gravity');
        positiveField(p.diameterEarth, pb + '.diameterEarth', true);
        finiteField(p.radiation, pb + '.radiation');
        if (savedOrbit) {
          const o = savedOrbit;
          positiveField(o.meanRadiusAu, pb + '.orbit.meanRadiusAu');
          positiveField(o.gameRadiusAu, pb + '.orbit.gameRadiusAu');
          positiveField(o.semiMajorAxisAu, pb + '.orbit.semiMajorAxisAu');
          finiteField(o.eccentricity, pb + '.orbit.eccentricity');
          if (o.eccentricity !== undefined && (Number(o.eccentricity) < 0 || Number(o.eccentricity) >= 1)) throw new Error(pb + '.orbit.eccentricity: вне [0,1)');
          finiteField(o.inclinationDeg, pb + '.orbit.inclinationDeg');
          finiteField(o.ascendingNodeDeg, pb + '.orbit.ascendingNodeDeg');
          finiteField(o.argumentPeriapsisDeg, pb + '.orbit.argumentPeriapsisDeg');
          finiteField(o.initialMeanAnomaly, pb + '.orbit.initialMeanAnomaly');
          positiveField(o.periodTicks, pb + '.orbit.periodTicks');
          finiteField(o.epochTicks, pb + '.orbit.epochTicks');
        }
        (p.moonSpecs || []).forEach((m, mi) => {
          const mb = pb + '.moonSpecs[' + mi + ']';
          nonNegativeField(m.distanceKm, mb + '.distanceKm', true);
          positiveField(m.radiusKm, mb + '.radiusKm');
          positiveField(m.periodTicks, mb + '.periodTicks');
          finiteField(m.phaseOffset !== undefined ? m.phaseOffset : m.phase, mb + '.phaseOffset');
        });
      });
    });
    (json.blackHoles || []).forEach((h, hi) => {
      positionField({ x: h.xLy, y: h.yLy, z: h.zLy }, 'blackHoles[' + hi + ']', true);
    });
    readCompactPopulation(json);
    readCompactHostPlanets(json);
    return true;
  }

  /* ── Импорт реального каталога мира (schemaVersion 2, /spacecatalog) ───────
     Поля принимаются либерально: старые имена (orbitAu, formal, distance) и
     новые (meanRadiusAu, formalName, distanceLy) дают один и тот же каталог. */
  function adaptServerCatalog(json) {
    if (!json || !Array.isArray(json.systems)) throw new Error('нет systems[]');
    const generation = json.generationModel || json.generationType || 'Classic';
    const model = typeof generation === 'object' ? String(generation.generator || 'Classic') : String(generation);
    const systems = json.systems.map((s, si) => {
      const planets = (s.planets || []).map((p, pi) => {
        const od=p.orbit||p.orbitData||p.orbitalElements||null;
        const mean = Number(od && od.meanRadiusAu != null ? od.meanRadiusAu : (p.meanRadiusAu != null ? p.meanRadiusAu : p.orbitAu));
        const planet = {
          id: String(p.id || ('import_' + si + '_' + pi)),
          designation: String(p.designation || p.name || ('P-' + (pi + 1))),
          name: String(p.name || p.designation || ('P-' + (pi + 1))),
          category: String(p.category || 'distant'),
          atmosphere: String(p.atmosphere || 'none'),
          temperatureC: Number(p.temperatureC != null ? p.temperatureC : p.temperature) || 0,
          gravity: Number(p.gravity) || 1,
          radiation: Number(p.radiation) || 0,
          gauss: Number(p.gauss != null ? p.gauss : p.magneticGauss) || 0.5,
          rings: !!p.rings,
          moons: Number(p.moons != null ? p.moons : (p.moonSpecs ? p.moonSpecs.length : 0)) || 0,
          orbitAu: Number.isFinite(mean) && mean > 0 ? mean : 0.1,
          diameterEarth: Number(p.diameterEarth) || 1,
          aliases: Array.isArray(p.aliases) ? p.aliases : [],
          biomes: Array.isArray(p.biomes) ? p.biomes.map(String) : [],
          composition: Array.isArray(p.composition) ? p.composition.map(String) : [],
          archetype: String(p.archetype || ''),
          aerosol:String(p.aerosol||'none'),
          orbitHost:String(p.orbitHost||'primary'),
          seed: String(p.seed != null ? p.seed : '0'),
          systemIndex: si, index: pi
        };
        if (od) planet.orbitData = od;
        // Наклон оси и магнитный полюс: приходят из Java PlanetRotation только в
        // импортированном каталоге (schemaVersion 2). Без импорта ниже есть
        // реальная таблица Солнечной системы; вымышленным мирам строку не врём.
        if (p.rotation && typeof p.rotation === 'object') planet.rotation = p.rotation;
        if (Array.isArray(p.moonSpecs)) {
          planet.exportMoonSpecs = p.moonSpecs.map((m, mi) => ({
            index: m.index != null ? m.index : mi,
            name: String(m.name || ('Луна ' + (mi + 1))),
            distanceKm: Number(m.distanceKm) || 0,
            radiusKm: Number(m.radiusKm) || 0,
            gravity: Number(m.gravity) || 0.2,
            tiltDeg: Number(m.tiltDeg) || 0,
            yawDeg: Number(m.yawDeg) || 0,
            periodTicks: Number(m.periodTicks) || 72000,
            phaseOffset: Number(m.phaseOffset != null ? m.phaseOffset : m.phase) || 0,
            phase: Number(m.phaseOffset != null ? m.phaseOffset : m.phase) || 0,
            type: String(m.category || m.type || 'distant'),
            category: String(m.category || m.type || 'distant'),
            archetype: String(m.archetype || ''),
            atmosphere: String(m.atmosphere || 'none'),
            composition: Array.isArray(m.composition) ? m.composition.map(String) : [],
            biomes: Array.isArray(m.biomes) ? m.biomes.map(String) : [],
            temperatureC: Number(m.temperatureC) || 0,
            radiation: Number(m.radiation) || 0
          }));
          planet.customMoons = planet.exportMoonSpecs; // moonSpecs() вернёт их как есть
        }
        return planet;
      });
      const pos = s.positionLy || s.position || null;
      return {
        id: String(s.id || ('system_' + si)),
        name: String(s.name || s.formalName || s.formal || ('SYS-' + si)),
        formalName: String(s.formalName || s.formal || s.name || ('SYS-' + si)),
        star: String(s.star || 'yellow_dwarf'),
        massSolar:Number(s.massSolar)||undefined,stellarHierarchy:s.stellarHierarchy||null,
        companion: s.companion ? {...s.companion} : s.companionStar ? {
          star:String(s.companionStar),name:String(s.companionName||''),orbitAu:Number(s.companionOrbitAu||s.companionOrbit)||1,
          massSolar:Number(s.companionMassSolar)||undefined
        } : null,
        distanceLy: Number(s.distanceLy != null ? s.distanceLy : s.distance) || 0,
        positionLy: pos ? {
          x:Number(pos.x??pos.xLy)||0,
          y:Number(pos.y??pos.yLy)||0,
          z:Number(pos.z??pos.zLy??pos.y)||0,
          exclusionLy:Number(pos.exclusionLy)||0
        } : null,
        smesharia:!!s.smesharia,
        generationModel:model,
        planets
      };
    });
    const compactPopulation = readCompactPopulation(json);
    const compactHostPlanets = readCompactHostPlanets(json);
    return {
      ...(compactPopulation === undefined ? {} : { compactPopulation }),
      ...(compactHostPlanets === undefined ? {} : { compactHostPlanets }),
      worldSeed: String(json.worldSeed != null ? json.worldSeed : (json.seed != null ? json.seed : '0')),
      dayTimeTicks: Number(json.dayTimeTicks) || 0,
      // Синтетические тики — это НЕ время мира: не выдаём их за синхронизацию.
      dayTimeTicksSynthetic: !!json.dayTimeTicksSynthetic,
      sourceCatalog:json.sourceCatalog!=null?String(json.sourceCatalog):'',
      generationType:model,generationModel:model,smesharia:!!json.smesharia,
      systems,
      blackHoles: Array.isArray(json.blackHoles) ? json.blackHoles : [],
      imported: true
    };
  }

  /* ── Наклон оси и магнитный полюс ───────────────────────────────────────────
     Реальные числа: NASA NSSDCA Planetary Fact Sheet, колонка «Obliquity to
     Orbit» (обновление 18.03.2025), и наклон магнитного диполя к оси вращения
     (Bagenal 1992 / обзор Stern 2002): Земля 11.3°, Юпитер 9.6°, Сатурн ~0°,
     Уран 59°, Нептун 47°. У Венеры и Марса глобального диполя нет.
     Для импортированного мира берём точные значения из каталога (поле rotation). */
  const SOLAR_ROTATION = {
    'Меркурий': { obliquityDeg: 0.034, magneticTiltDeg: 4, retrograde: false },
    'Венера':   { obliquityDeg: 177.4, magneticTiltDeg: 0, retrograde: true },
    'Земля':    { obliquityDeg: 23.4,  magneticTiltDeg: 11.3, retrograde: false },
    'Марс':     { obliquityDeg: 25.2,  magneticTiltDeg: 0, retrograde: false },
    'Церера':   { obliquityDeg: 4.0,   magneticTiltDeg: 0, retrograde: false },
    'Юпитер':   { obliquityDeg: 3.1,   magneticTiltDeg: 9.6, retrograde: false },
    'Сатурн':   { obliquityDeg: 26.7,  magneticTiltDeg: 0, retrograde: false },
    'Уран':     { obliquityDeg: 97.8,  magneticTiltDeg: 59, retrograde: true },
    'Нептун':   { obliquityDeg: 28.3,  magneticTiltDeg: 47, retrograde: false },
    'Плутон':   { obliquityDeg: 119.5, magneticTiltDeg: 0, retrograde: true }
  };
  // Java PlanetRotation SplitMix64 parity. BigInt preserves signed 64-bit seeds.
  function rotationUnit(seed, salt) {
    let n; try { n = BigInt(String(seed == null ? 0 : seed)); } catch (_) { n = 0n; }
    const u = x => BigInt.asUintN(64, x);
    let z = u(n + salt * 0x9E3779B97F4A7C15n);
    z = u((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n);
    z = u((z ^ (z >> 27n)) * 0x94D049BB133111EBn);
    return Number((z ^ (z >> 31n)) >> 11n) / 9007199254740992;
  }
  function wrapRoll(v) { return ((v + 180) % 360 + 360) % 360 - 180 || 0; }
  const ROTATION_CACHE = new WeakMap();
  function rotationOf(planet) {
    if (!planet) return null;
    const r = planet.rotation;
    if (r && Number.isFinite(Number(r.obliquityDeg))) {
      const obliquity = clamp(Number(r.obliquityDeg), 0, 180);
      return {
        obliquityDeg: obliquity,
        magneticTiltDeg: Number.isFinite(Number(r.magneticTiltDeg)) ? Number(r.magneticTiltDeg) : 0,
        retrograde: !!r.retrograde || obliquity > 90,
        auroraLatitudeDeg: Number.isFinite(Number(r.auroraLatitudeDeg)) ? Number(r.auroraLatitudeDeg) : null,
        skyRollDeg: Number.isFinite(Number(r.skyRollDeg)) ? Number(r.skyRollDeg) : wrapRoll(obliquity),
        source: String(r.source || 'catalog')
      };
    }
    if (ROTATION_CACHE.has(planet)) return ROTATION_CACHE.get(planet);
    const known = SOLAR_ROTATION[planet.name];
    let result;
    if (known) result = Object.assign({ auroraLatitudeDeg: null, source: 'nasa', skyRollDeg: wrapRoll(known.obliquityDeg) }, known);
    else {
      const u = rotationUnit(planet.seed, 0x0B4F2A7D6C1E93n);
      const obliquity = u < .70 ? 25*u/.70 : u < .92 ? 25+20*(u-.70)/.22 : u < .98 ? 45+45*(u-.92)/.06 : 90+30*(u-.98)/.02;
      const side = rotationUnit(planet.seed, 0x2F9C1D3E7B6A45n) < .5 ? -1 : 1;
      result = { obliquityDeg: obliquity, magneticTiltDeg: 5+35*rotationUnit(planet.seed,0x6D3B7A1C9E5F42n),
        auroraLatitudeDeg: 60+18*rotationUnit(planet.seed,0x1B7E4C9D2A8F36n), retrograde: obliquity>90,
        skyRollDeg: wrapRoll(side*obliquity), source: 'seed / Java PlanetRotation' };
    }
    ROTATION_CACHE.set(planet,result); return result;
  }

  /** Uncompressed orbital coordinates in AU: x/y in orbital plane, z out of plane. */
  function physicalPosition(system, planet, ticks) {
    if(hierarchyOrbit(system,planet)){const q=EUHierarchy.position(planet.orbitData,ticks,EUHierarchy.mass(system.stellarHierarchy,planet.orbitHost),realisticMode);return{x:q.x,y:q.z,z:q.y};}
    const el=elementFor(system,planet);if(!el)return null;
    const E=eccentricAnomaly(el.m0+TAU*((ticks-el.epochTicks)/el.periodTicks),el.e);
    const pf=perifocal(el,E);return ecliptic(pf.x,pf.y,el);
  }

  /* Measurement charts invert the actual display projection. Distances are in
     the named map plane: a screen point cannot recover an object's 3-D depth.
     These helpers never mutate the catalog or consume the generator RNG. */
  const KM_PER_AU = 149597870.7;
  const KM_PER_LY = 9460730472580.8;
  const KM_PER_PC = KM_PER_AU * 648000 / Math.PI;
  const GALAXY_WORLD_PER_LY = 2.5;
  const GALAXY_FLATTEN_Y = 0.58;
  const MAX_CAMERA_ZOOM = 1e14;
  function chartRadius(frame, radius, inverse) {
    if (radius === 0) return 0;
    if (frame.projection === 'sqrt') return inverse
      ? (radius / AU_WORLD_MAX) ** 2 * frame.dMax
      : AU_WORLD_MAX * Math.sqrt(radius / frame.dMax);
    if (frame.projection === 'moon') {
      // Match every existing moon orbit, extending continuously to the origin.
      const inner = frame.innerDistance, r0 = frame.bodyRadius * (2 + 5 * inner / frame.extent);
      return inverse
        ? (radius <= r0 ? radius * inner / r0 : (radius / frame.bodyRadius - 2) * frame.extent / 5)
        : (radius <= inner ? radius * r0 / inner : frame.bodyRadius * (2 + 5 * radius / frame.extent));
    }
    return inverse ? radius / frame.scale : radius * frame.scale;
  }
  function planeToWorld(frame, point) {
    const x = point.x, y = point.y * frame.flattenY;
    const r = Math.hypot(x, frame.projection === 'moon' ? point.y : y);
    const k = r > 0 ? chartRadius(frame, r, false) / r : 0;
    return { x: frame.origin.x + x * k, y: frame.origin.y + y * k };
  }
  function worldToPlane(frame, point) {
    const x = point.x - frame.origin.x, y = point.y - frame.origin.y;
    const r = Math.hypot(x, frame.projection === 'moon' ? y / frame.flattenY : y);
    const k = r > 0 ? chartRadius(frame, r, true) / r : 0;
    return { x: x * k, y: y * k / frame.flattenY };
  }
  function chartDistanceKm(frame, a, b) {
    const p = worldToPlane(frame, a), q = worldToPlane(frame, b);
    return Math.hypot(q.x - p.x, q.y - p.y) * frame.unitKm;
  }
  function galaxyMeasureFrame(origin = { x: 0, y: 0 }) {
    return { projection: 'linear', origin, scale: GALAXY_WORLD_PER_LY,
      flattenY: GALAXY_FLATTEN_Y, unitKm: KM_PER_LY };
  }
  function systemMeasureFrame(system, origin, hierarchyScale) {
    if (hierarchyScale > 0) return { projection: 'linear', origin,
      scale: hierarchyScale, flattenY: MAP_Y, unitKm: KM_PER_AU };
    const el = elementsFor(system)[0];
    if (!el) return null;
    return { projection: el.physicsV2 ? 'linear' : 'sqrt', origin, dMax: el.dMax,
      scale: AU_WORLD_MAX * .52 / el.dMax, flattenY: MAP_Y, unitKm: KM_PER_AU };
  }
  function moonMeasureFrame(planet, moons, origin, bodyRadius) {
    const distances = moons.map(m => Number(m.distanceKm)).filter(d => d > 0 && Number.isFinite(d));
    if (!distances.length) return null;
    return { projection: 'moon', origin, bodyRadius, flattenY: .8, unitKm: 1,
      extent: Math.max(500, 6371 * planet.diameterEarth, ...distances), innerDistance: Math.min(...distances) };
  }
  function cameraLimits(radius, width, height) {
    const galaxyRadius = Math.max(AU_WORLD_MAX, Number(radius) || 0);
    const maxDistance = galaxyRadius * 10;
    const halfDiagonal = Math.hypot(Math.max(1, width), Math.max(1, height)) / 2;
    return { galaxyRadius, maxDistance, minZoom: halfDiagonal / maxDistance, maxZoom: MAX_CAMERA_ZOOM };
  }
  function clampCameraZoom(zoom, limits) {
    const z = Number(zoom);
    return clamp(Number.isNaN(z) ? limits.minZoom : z, limits.minZoom, limits.maxZoom);
  }
  function clampCamera(camera, limits) {
    const z = clampCameraZoom(camera.z, limits);
    const x = Number.isFinite(camera.x) ? camera.x : 0, y = Number.isFinite(camera.y) ? camera.y : 0;
    // The entire viewport stays inside the ten-radius envelope, also when panning.
    const available = Math.max(0, limits.maxDistance * (1 - limits.minZoom / z));
    const r = Math.hypot(x, y), k = r > available ? available / r : 1;
    return { x: x * k, y: y * k, z };
  }
  function distanceUnit(km) {
    const d = Math.abs(km);
    return d >= 10 * KM_PER_PC ? { key: 'pc', km: KM_PER_PC }
      : d >= .1 * KM_PER_LY ? { key: 'ly', km: KM_PER_LY }
      : d >= .01 * KM_PER_AU ? { key: 'au', km: KM_PER_AU } : { key: 'km', km: 1 };
  }
  function gridStepKm(km) {
    const unit = distanceUnit(km), value = Math.max(1e-12, km / unit.km);
    const decade = 10 ** Math.floor(Math.log10(value)), f = value / decade;
    return (f < Math.sqrt(5) ? 1 : f < Math.sqrt(50) ? 5 : 10) * decade * unit.km;
  }
  const mapGeometry = { KM_PER_AU, KM_PER_LY, KM_PER_PC, GALAXY_WORLD_PER_LY, GALAXY_FLATTEN_Y,
    planeToWorld, worldToPlane, chartDistanceKm, galaxyMeasureFrame, systemMeasureFrame,
    moonMeasureFrame, cameraLimits, clampCameraZoom, clampCamera, distanceUnit, gridStepKm };

  const API = {
    mapGeometry,
    TAU, TICKS_PER_SECOND, RATE_1AU, E_CAP, AU_WORLD_MAX,
    fnv1a32, unit, seedPhase, clamp, periodTicksFor, rateFor,
    setRealistic, isRealistic, REAL_YEAR_TICKS, TICKS_PER_DAY, DAYS_PER_YEAR,
    elementsFor,elementFor,hierarchyOrbit,localPosition,orbitPath,moonAngle,companionAngle,
    blackHoles, galaxyWorld, systemPosition, nearestSystemLy, adaptServerCatalog,
    validateServerCatalog, rotationOf, physicalPosition, javaSystemLy,
    solarElements: SOLAR, solarRotation: SOLAR_ROTATION
  };
  if (typeof window !== 'undefined') window.EUOrbits = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
