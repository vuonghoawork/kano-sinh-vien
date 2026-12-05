// ============================================================================
// KANO SINH VIÊN — SLIM ADAPTIVE HEADER 4-SEASON ATMOSPHERIC ENGINE (ULTRA-CALM)
// Draw inside the main and sidebar headers:
// • Đông: Hạt tuyết tròn nhỏ rơi chậm -> chạm dải tuyết nhấp nhô mảnh mịn ở mép dưới
//         thì nằm dẹt xuống hòa vào nền tuyết (giới hạn <= 5.5px) + frost nhẹ
// • Xuân: Cánh hoa đào/mai & phấn hoa rơi chậm -> đáp êm xuống nền đất cỏ,
//         nằm dẹt nhẹ rồi tan biến mờ dần
// • Thu:  Lá phong/lá vàng thưa & chậm -> lượn cong đáp êm xuống nền đất thu,
//         nằm ngang rồi tan biến mờ dần
// • Hạ:   Nền cát vàng + sóng xanh lăn tăn dịu, dù & lát cam mini, bokeh nắng chậm
// ============================================================================

(function initKanoSeasonalFxEngine() {
  const HEADER_ID = 'slimAdaptiveHeader';
  const CANVAS_ID = 'kanoHeaderSeasonCanvas';
  const GLOW_ID = 'kanoHeaderSeasonGlow';

  const SEASON_META = {
    auto: { id: 'auto', icon: '✨', label: 'Tự động', fullLabel: 'Tự động theo tháng' },
    spring: { id: 'spring', icon: '🌸', label: 'Xuân', fullLabel: 'Mùa Xuân · Hoa đào, mai & thảm cỏ' },
    summer: { id: 'summer', icon: '☀️', label: 'Hạ', fullLabel: 'Mùa Hè · Nắng biển & cát vàng' },
    autumn: { id: 'autumn', icon: '🍁', label: 'Thu', fullLabel: 'Mùa Thu · Lá phong trầm lắng' },
    winter: { id: 'winter', icon: '❄️', label: 'Đông', fullLabel: 'Mùa Đông · Tuyết rơi tinh khôi' },
    off: { id: 'off', icon: '🚫', label: 'Tắt', fullLabel: 'Tắt hiệu ứng mùa' },
  };

  const INTENSITY_MULT = {
    light: 0.6,
    medium: 1.0,
    vivid: 1.4,
  };

  const SNOW_BINS = 128; // Fine organic bumpy snow ridge matching reference image
  const MAX_SNOW_HEIGHT = 5.5;
  const FRAME_MS = 1000 / 30;
  const glowSlices = new WeakMap();

  let headerEl = null;
  let canvas = null;
  let headerCtx = null;
  const scene = document.createElement('canvas');
  let ctx = null;
  let glowEl = null;
  let sidebarHeader = null;
  let sidebarGlow = null;
  let sidebarCanvas = null;
  let sidebarCtx = null;
  let particles = [];
  let windRibbons = [];
  let restingItems = []; // Smoothly flattening & slow-fading petals/leaves/snow drops
  let snowPile = new Float32Array(SNOW_BINS);
  let rafId = null;
  let lastTs = 0;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let activeSeason = 'off';
  let activeIntensity = 'medium';
  let listenersBound = false;
  let resizeObserver = null;

  function detectSeasonByMonth(date = new Date()) {
    const m = date.getMonth() + 1;
    if (m >= 2 && m <= 4) return 'spring';
    if (m >= 5 && m <= 7) return 'summer';
    if (m >= 8 && m <= 10) return 'autumn';
    return 'winter';
  }

  function getConfiguredMode() {
    if (typeof themePrefs !== 'undefined' && themePrefs && typeof themePrefs.seasonMode === 'string') {
      return SEASON_META[themePrefs.seasonMode] ? themePrefs.seasonMode : 'auto';
    }
    return 'auto';
  }

  function getConfiguredIntensity() {
    if (typeof themePrefs !== 'undefined' && themePrefs && typeof themePrefs.seasonIntensity === 'string') {
      return INTENSITY_MULT[themePrefs.seasonIntensity] ? themePrefs.seasonIntensity : 'medium';
    }
    return 'medium';
  }

  function resolveEffectiveSeason(mode) {
    if (mode === 'off') return 'off';
    if (mode === 'auto') return detectSeasonByMonth(new Date());
    return SEASON_META[mode] ? mode : 'off';
  }

  function isDarkThemeActive() {
    if (typeof isDarkMode === 'function') {
      try {
        return Boolean(isDarkMode());
      } catch (e) {}
    }
    return document.documentElement.classList.contains('dark');
  }

  function ensureHeaderLayers() {
    ['kanoSeasonalFxCanvas', 'kanoSeasonalAmbientGlow'].forEach((oldId) => {
      const old = document.getElementById(oldId);
      if (old) old.remove();
    });

    headerEl = document.getElementById(HEADER_ID) || document.querySelector('header');
    if (!headerEl) return false;

    if (!glowEl || !headerEl.contains(glowEl)) {
      glowEl = document.getElementById(GLOW_ID);
      if (!glowEl) {
        glowEl = document.createElement('div');
        glowEl.id = GLOW_ID;
        Object.assign(glowEl.style, {
          position: 'absolute',
          inset: '0',
          pointerEvents: 'none',
          zIndex: '0',
          transition: 'opacity 0.5s ease, background 0.5s ease, box-shadow 0.5s ease',
          opacity: '0',
        });
        headerEl.insertBefore(glowEl, headerEl.firstChild);
      }
    }

    if (!canvas || !headerEl.contains(canvas)) {
      canvas = document.getElementById(CANVAS_ID);
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = CANVAS_ID;
        Object.assign(canvas.style, {
          position: 'absolute',
          inset: '0',
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: '1',
        });
        headerEl.insertBefore(canvas, glowEl.nextSibling);
      }
      headerCtx = canvas.getContext('2d');
      ctx = scene.getContext('2d');
    }

    if (!sidebarCanvas) {
      sidebarHeader = document.getElementById('sidebarBrandHeader');
      if (sidebarHeader) {
        sidebarGlow = glowEl.cloneNode();
        sidebarGlow.removeAttribute('id');
        sidebarGlow.setAttribute('aria-hidden', 'true');
        sidebarCanvas = canvas.cloneNode();
        sidebarCanvas.removeAttribute('id');
        sidebarCanvas.setAttribute('aria-hidden', 'true');
        sidebarHeader.prepend(sidebarGlow, sidebarCanvas);
        sidebarCtx = sidebarCanvas.getContext('2d');
      }
    }

    if (!listenersBound) {
      listenersBound = true;
      window.addEventListener('resize', resizeCanvas, { passive: true });
      if (typeof ResizeObserver === 'function' && headerEl) {
        resizeObserver = new ResizeObserver(() => resizeCanvas());
        resizeObserver.observe(headerEl);
        if (sidebarHeader) resizeObserver.observe(sidebarHeader);
      }
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          stopLoop();
        } else if (activeSeason !== 'off') {
          lastTs = performance.now();
          startLoop();
        }
      });
    }
    return true;
  }

  function resizeCanvas() {
    if (!headerEl || !canvas || !ctx) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextWidth = Math.max(1, document.documentElement.clientWidth || window.innerWidth);
    const nextHeight = Math.max(1, headerEl.clientHeight);
    if (nextWidth !== width || nextHeight !== height || nextDpr !== dpr) {
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      document.documentElement.style.setProperty('--app-header-scene-width', `${width}px`);
      scene.width = Math.round(width * dpr);
      scene.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resizeHeaderLayer(headerEl, canvas);
    if (sidebarCanvas) resizeHeaderLayer(sidebarHeader, sidebarCanvas);
  }

  function resizeHeaderLayer(element, layer) {
    const layerWidth = Math.max(1, Math.round(element.clientWidth * dpr));
    const layerHeight = Math.max(1, Math.round(element.clientHeight * dpr));
    if (layer.width !== layerWidth) layer.width = layerWidth;
    if (layer.height !== layerHeight) layer.height = layerHeight;
  }

  function paintHeaderSlice(element, layer, layerCtx, glow) {
    if (!layerCtx) return;
    const left = element.getBoundingClientRect().left + element.clientLeft;
    const sourceX = Math.round(left * dpr);
    if (sourceX + layer.width <= 0 || sourceX >= scene.width) return;

    // Sample the same viewport coordinates in both headers, including during drawer motion.
    layerCtx.clearRect(0, 0, layer.width, layer.height);
    layerCtx.drawImage(scene, sourceX, 0, layer.width, scene.height, 0, 0, layer.width, layer.height);
    const previous = glowSlices.get(glow);
    if (!previous || previous.width !== width || previous.sourceX !== sourceX) {
      glow.style.backgroundSize = `${width}px 100%`;
      glow.style.backgroundPosition = `${-sourceX / dpr}px 0`;
      glow.style.backgroundRepeat = 'no-repeat';
      glowSlices.set(glow, { width, sourceX });
    }
  }

  function applyHeaderAtmosphere(season) {
    if (!glowEl || !headerEl) return;
    if (season === 'off') {
      glowEl.style.opacity = '0';
      glowEl.style.backgroundImage = 'none';
      glowEl.style.boxShadow = 'none';
      return;
    }

    const dark = isDarkThemeActive();
    if (season === 'spring') {
      glowEl.style.backgroundImage = dark
        ? 'linear-gradient(90deg, rgba(74,222,128,0.10) 0%, rgba(244,114,182,0.12) 50%, rgba(253,224,71,0.09) 100%)'
        : 'linear-gradient(90deg, rgba(134,239,172,0.15) 0%, rgba(251,207,232,0.18) 50%, rgba(254,240,138,0.16) 100%)';
      glowEl.style.boxShadow = 'inset 0 -1px 0 rgba(74,222,128,0.22)';
    } else if (season === 'summer') {
      glowEl.style.backgroundImage = dark
        ? 'linear-gradient(100deg, rgba(14,165,233,0.16) 0%, rgba(56,189,248,0.10) 50%, rgba(251,146,60,0.12) 82%, rgba(250,204,21,0.18) 100%)'
        : 'linear-gradient(100deg, rgba(56,189,248,0.13) 0%, rgba(186,230,253,0.16) 50%, rgba(253,186,116,0.15) 82%, rgba(254,240,138,0.24) 100%)';
      glowEl.style.boxShadow = 'inset 0 -1px 0 rgba(251,191,36,0.30)';
    } else if (season === 'autumn') {
      glowEl.style.backgroundImage = dark
        ? 'linear-gradient(95deg, rgba(180,83,9,0.14) 0%, rgba(194,65,12,0.11) 52%, rgba(127,29,29,0.11) 100%)'
        : 'linear-gradient(95deg, rgba(254,243,199,0.26) 0%, rgba(254,215,170,0.20) 52%, rgba(254,202,202,0.14) 100%)';
      glowEl.style.boxShadow = 'inset 0 -1px 0 rgba(180,83,9,0.20)';
    } else if (season === 'winter') {
      glowEl.style.backgroundImage = dark
        ? 'linear-gradient(90deg, rgba(148,163,184,0.10) 0%, rgba(56,189,248,0.08) 50%, rgba(224,242,254,0.08) 100%)'
        : 'linear-gradient(90deg, rgba(226,232,240,0.32) 0%, rgba(224,242,254,0.38) 50%, rgba(241,245,249,0.40) 100%)';
      glowEl.style.boxShadow = dark
        ? 'inset 0 1px 6px rgba(186,230,253,0.14), inset 0 -1px 0 rgba(226,232,240,0.32)'
        : 'inset 0 1px 6px rgba(255,255,255,0.75), inset 0 -1px 0 rgba(147,197,253,0.45)';
    }
    glowEl.style.opacity = '1';
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function createParticle(season, randomY = false) {
    const startX = randomY ? rand(0, width) : season === 'autumn' ? rand(-12, width * 0.9) : rand(0, width);
    const startY = randomY ? rand(0, Math.max(8, height - 8)) : rand(-8, -1);

    if (season === 'spring') {
      const r = Math.random();
      const kind = r < 0.44 ? 'peach' : r < 0.74 ? 'apricot' : 'pollen';
      const color =
        kind === 'peach'
          ? ['#f9a8d4', '#fbcfe8', '#f472b6'][Math.floor(Math.random() * 3)]
          : kind === 'apricot'
          ? ['#fde047', '#facc15', '#fef08a'][Math.floor(Math.random() * 3)]
          : '#fef08a';
      return {
        kind,
        x: startX,
        y: startY,
        size: kind === 'pollen' ? rand(0.9, 1.5) : rand(2.2, 3.6),
        vx: rand(0.08, 0.24),
        vy: kind === 'pollen' ? rand(-0.06, 0.08) : rand(0.11, 0.25),
        angle: rand(0, Math.PI * 2),
        spin: rand(-0.016, 0.016),
        phase: rand(0, Math.PI * 2),
        phaseSpeed: rand(0.014, 0.03),
        alpha: kind === 'pollen' ? rand(0.38, 0.75) : rand(0.55, 0.85),
        color,
      };
    }

    if (season === 'summer') {
      const colors = ['#fde047', '#fef08a', '#38bdf8', '#fdba74', '#ffffff'];
      return {
        kind: 'bokeh',
        x: rand(0, width),
        y: randomY ? rand(4, Math.max(10, height - 10)) : rand(height * 0.2, Math.max(12, height - 10)),
        size: rand(2.2, 5.5),
        vx: rand(-0.1, 0.12),
        vy: rand(-0.06, 0.04),
        phase: rand(0, Math.PI * 2),
        phaseSpeed: rand(0.012, 0.026),
        alpha: rand(0.14, 0.3),
        color: colors[Math.floor(Math.random() * colors.length)],
      };
    }

    if (season === 'autumn') {
      const palette = ['#d97706', '#c2410c', '#b45309', '#a16207', '#9a3412', '#b91c1c'];
      return {
        kind: Math.random() < 0.6 ? 'maple' : 'goldleaf',
        x: startX,
        y: startY,
        size: rand(2.8, 4.4),
        vx: rand(0.16, 0.4),
        vy: rand(0.09, 0.22),
        angle: rand(0, Math.PI * 2),
        spin: rand(-0.016, 0.016),
        phase: rand(0, Math.PI * 2),
        phaseSpeed: rand(0.015, 0.032),
        curveAmp: rand(0.1, 0.24),
        alpha: rand(0.48, 0.74),
        color: palette[Math.floor(Math.random() * palette.length)],
      };
    }

    // winter — pure tiny round snowflakes like the reference image, falling very calmly
    return {
      kind: 'snowdot',
      x: startX,
      y: startY,
      size: rand(0.95, 2.05),
      vx: rand(-0.06, 0.1),
      vy: rand(0.12, 0.34),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.42, 0.9),
    };
  }

  function resetGroundState(season) {
    restingItems = [];
    snowPile = new Float32Array(SNOW_BINS);
    if (season === 'winter') {
      // Fine organic bumpy snow ridge along the bottom edge (just like the reference image)
      for (let i = 0; i < SNOW_BINS; i++) {
        const wave = Math.sin(i * 0.35) * 0.65 + Math.cos(i * 0.85) * 0.45 + Math.sin(i * 1.9) * 0.3;
        snowPile[i] = Math.max(1.4, Math.min(3.8, 2.5 + wave));
      }
    }
  }

  function populateParticles(season, intensity) {
    particles = [];
    windRibbons = [];
    resetGroundState(season);
    if (season === 'off') return;

    const isMobile = width < 640;
    const baseMap = {
      spring: isMobile ? 10 : 18,
      summer: isMobile ? 8 : 14,
      autumn: isMobile ? 5 : 10,
      winter: isMobile ? 16 : 28,
    };
    const mult = INTENSITY_MULT[intensity] || 1;
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = Math.max(4, Math.round((baseMap[season] || 14) * mult * (reduced ? 0.45 : 1)));

    for (let i = 0; i < count; i++) {
      particles.push(createParticle(season, true));
    }

    if (season === 'autumn') {
      for (let w = 0; w < 2; w++) {
        windRibbons.push({
          x: rand(-100, width),
          y: rand(10, Math.max(16, height - 14)),
          len: rand(55, 105),
          speed: rand(0.55, 0.9),
          amp: rand(2.0, 4.0),
          alpha: rand(0.07, 0.14),
        });
      }
    }
  }

  function spawnRestingItem(item) {
    restingItems.push(item);
    const maxCap = activeSeason === 'winter' ? 28 : activeSeason === 'spring' ? 22 : 14;
    if (restingItems.length > maxCap) {
      restingItems.shift();
    }
  }

  function accumulateSnowAt(x) {
    if (width <= 0) return;
    const bin = Math.max(0, Math.min(SNOW_BINS - 1, Math.floor((x / width) * SNOW_BINS)));
    const add = (idx, amt) => {
      if (idx < 0 || idx >= SNOW_BINS) return;
      snowPile[idx] = Math.min(MAX_SNOW_HEIGHT, snowPile[idx] + amt);
    };
    add(bin, 0.18);
    add(bin - 1, 0.1);
    add(bin + 1, 0.1);
    add(bin - 2, 0.04);
    add(bin + 2, 0.04);
  }

  // ---- Ground Strips & Micro-Scenery ----
  function drawSpringGroundAndMotifs(now, dark) {
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(92,64,51,0.42)' : 'rgba(120,83,58,0.26)';
    ctx.fillRect(0, height - 2.4, width, 2.4);

    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 18) {
      const y = height - 4.2 + Math.sin(x * 0.045) * 1.0;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = dark ? 'rgba(74,222,128,0.25)' : 'rgba(74,222,128,0.32)';
    ctx.fill();
    ctx.restore();

    // Delicate swaying spring sprouts & buds
    const sway = Math.sin(now * 0.0014) * 0.06;
    ctx.save();
    ctx.translate(8, height - 3);
    ctx.rotate(sway);
    ctx.strokeStyle = dark ? 'rgba(74,222,128,0.42)' : 'rgba(34,197,94,0.38)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(4, -height * 0.28, 13, -height * 0.42);
    ctx.stroke();
    ctx.fillStyle = dark ? 'rgba(134,239,172,0.42)' : 'rgba(74,222,128,0.38)';
    ctx.beginPath();
    ctx.ellipse(6.5, -height * 0.22, 4, 1.8, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark ? 'rgba(249,168,212,0.58)' : 'rgba(244,114,182,0.46)';
    ctx.beginPath();
    ctx.arc(13, -height * 0.42, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(width - 8, 0);
    ctx.rotate(-sway * 0.8);
    ctx.strokeStyle = dark ? 'rgba(180,83,9,0.34)' : 'rgba(146,64,14,0.24)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-14, height * 0.16, -30, height * 0.26);
    ctx.stroke();
    ctx.fillStyle = dark ? 'rgba(253,224,71,0.54)' : 'rgba(234,179,8,0.46)';
    ctx.beginPath();
    ctx.arc(-20, height * 0.19, 2.2, 0, Math.PI * 2);
    ctx.arc(-30, height * 0.26, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSummerBeachGroundAndScene(now, dark) {
    const flarePulse = 0.82 + 0.18 * Math.sin(now * 0.0011);
    ctx.save();
    const sunX = width - 28;
    const sunY = -4;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, Math.min(170, width * 0.28));
    sunGrad.addColorStop(0, `rgba(253,224,71,${(dark ? 0.24 : 0.32) * flarePulse})`);
    sunGrad.addColorStop(0.5, `rgba(251,191,36,${(dark ? 0.08 : 0.11) * flarePulse})`);
    sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = (dark ? 0.05 : 0.09) * flarePulse;
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      const offset = i * 44;
      ctx.moveTo(sunX - offset, 0);
      ctx.lineTo(sunX - offset - 18, 0);
      ctx.lineTo(sunX - offset - 70, height);
      ctx.lineTo(sunX - offset - 44, height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Gentle ocean wave + golden sand beach ground
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 18) {
      const y = height - 6.5 + Math.sin(x * 0.022 + now * 0.0014) * 1.4;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = dark ? 'rgba(56,189,248,0.20)' : 'rgba(56,189,248,0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 22) {
      const y = height - 4.0 + Math.cos(x * 0.018) * 0.9;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    const sandGrad = ctx.createLinearGradient(0, height - 6, 0, height);
    sandGrad.addColorStop(0, dark ? 'rgba(251,191,36,0.32)' : 'rgba(253,224,71,0.56)');
    sandGrad.addColorStop(1, dark ? 'rgba(217,119,6,0.40)' : 'rgba(251,191,36,0.66)');
    ctx.fillStyle = sandGrad;
    ctx.fill();
    ctx.restore();

    if (width >= 520) {
      const ux = width - 36;
      const uy = height - 4;
      ctx.save();
      ctx.globalAlpha = dark ? 0.26 : 0.32;
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ux, uy);
      ctx.lineTo(ux + 3.2, uy - 15);
      ctx.stroke();

      ctx.translate(ux + 3.2, uy - 14);
      ctx.rotate(0.14);
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 9.5, Math.PI * 1.32, Math.PI * 1.56);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = dark ? 0.28 : 0.34;
      const fx = width - 16;
      const fy = height - 5;
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(fx, fy, 4.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(fx, fy, 3.2, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawAutumnGroundAndWind(dt, dark) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 22) {
      const y = height - 3.8 + Math.sin(x * 0.03) * 0.85;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = dark ? 'rgba(120,53,15,0.40)' : 'rgba(180,83,9,0.20)';
    ctx.fill();
    ctx.restore();

    ctx.save();
    for (let i = 0; i < windRibbons.length; i++) {
      const w = windRibbons[i];
      w.x += w.speed * dt;
      if (w.x - w.len > width + 30) {
        w.x = -w.len - rand(40, 140);
        w.y = rand(10, Math.max(16, height - 14));
      }
      ctx.beginPath();
      ctx.strokeStyle = dark ? `rgba(217,119,6,${w.alpha})` : `rgba(180,83,9,${w.alpha})`;
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      ctx.moveTo(w.x, w.y);
      ctx.bezierCurveTo(
        w.x + w.len * 0.35,
        w.y - w.amp,
        w.x + w.len * 0.65,
        w.y + w.amp,
        w.x + w.len,
        w.y - w.amp * 0.3
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWinterSnowGround(dark) {
    // Organic finely bumped snow ridge matching the reference screenshot
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    const step = width / (SNOW_BINS - 1);
    for (let i = 0; i < SNOW_BINS; i++) {
      const sx = i * step;
      const sy = height - snowPile[i];
      if (i === 0) {
        ctx.lineTo(sx, sy);
      } else {
        const prevX = (i - 1) * step;
        const prevY = height - snowPile[i - 1];
        ctx.quadraticCurveTo(prevX, prevY, (prevX + sx) * 0.5, (prevY + sy) * 0.5);
      }
    }
    ctx.lineTo(width, height - snowPile[SNOW_BINS - 1]);
    ctx.lineTo(width, height);
    ctx.closePath();

    const snowGrad = ctx.createLinearGradient(0, height - MAX_SNOW_HEIGHT, 0, height);
    if (dark) {
      snowGrad.addColorStop(0, 'rgba(241,245,249,0.88)');
      snowGrad.addColorStop(1, 'rgba(203,213,225,0.72)');
    } else {
      snowGrad.addColorStop(0, 'rgba(240,249,255,0.96)');
      snowGrad.addColorStop(1, 'rgba(186,230,253,0.82)');
    }
    ctx.fillStyle = snowGrad;
    ctx.fill();
    ctx.restore();
  }

  function shortestFlatDelta(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    // Lying flat works at both 0 and 180 deg — cap rotation to <= 90 deg so it never spins in circles
    if (d > Math.PI * 0.5) d -= Math.PI;
    if (d < -Math.PI * 0.5) d += Math.PI;
    return d;
  }

  // ---- Smooth Resting / Flattening / Slow-Fading Items ----
  function updateAndDrawRestingItems(dt, dark) {
    for (let i = restingItems.length - 1; i >= 0; i--) {
      const r = restingItems[i];
      r.age += dt * 16.67; // ms

      // Smoothly ease into a flat resting posture during first 700ms
      const settleT = Math.min(1, r.age / 700);
      const easeOut = 1 - Math.pow(1 - settleT, 3);

      // Slow fade out in final phase
      let fadeAlpha = r.baseAlpha;
      const fadeStart = r.holdMs;
      const totalMs = r.holdMs + r.fadeMs;
      if (r.age > fadeStart) {
        const ft = Math.min(1, (r.age - fadeStart) / Math.max(1, r.fadeMs));
        fadeAlpha = r.baseAlpha * (1 - ft);
      }
      if (r.age >= totalMs || fadeAlpha <= 0.01) {
        restingItems.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.globalAlpha = fadeAlpha;

      if (r.kind === 'snowflat') {
        // Round snow dot smoothly squashes flat onto the snow ridge!
        const rx = r.size * (1 + easeOut * 1.15);
        const ry = r.size * (1 - easeOut * 0.62);
        ctx.fillStyle = dark ? '#f8fafc' : '#bae6fd';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, Math.max(0.45, ry), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Spring petal or autumn leaf gently settles flat via shortest angle (<= 90 deg), never spinning!
        const curAngle = r.startAngle + r.angleDelta * easeOut;
        const scaleY = 1 - easeOut * 0.62;
        ctx.rotate(curAngle);
        ctx.scale(1, scaleY);
        ctx.fillStyle = r.color;
        if (r.kind === 'maple') {
          const s = r.size;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.24, -s * 0.35);
          ctx.lineTo(s * 0.82, -s * 0.42);
          ctx.lineTo(s * 0.38, -s * 0.04);
          ctx.lineTo(s * 0.62, s * 0.4);
          ctx.lineTo(0, s * 0.72);
          ctx.lineTo(-s * 0.62, s * 0.4);
          ctx.lineTo(-s * 0.38, -s * 0.04);
          ctx.lineTo(-s * 0.82, -s * 0.42);
          ctx.lineTo(-s * 0.24, -s * 0.35);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, r.size, r.size * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // ---- Compact Falling Particle Drawers ----
  function drawSpringPetal(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.scale(1, 0.52 + 0.48 * Math.abs(Math.cos(p.phase)));
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    const r = p.size;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.bezierCurveTo(r * 0.8, -r * 0.8, r * 0.85, r * 0.35, 0, r * 0.8);
    ctx.bezierCurveTo(-r * 0.85, r * 0.35, -r * 0.8, -r * 0.8, 0, -r * 0.72);
    ctx.fill();
    ctx.restore();
  }

  function drawAutumnLeaf(p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.scale(1, 0.48 + 0.52 * Math.abs(Math.cos(p.phase)));
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    const s = p.size;
    if (p.kind === 'maple') {
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.24, -s * 0.35);
      ctx.lineTo(s * 0.82, -s * 0.42);
      ctx.lineTo(s * 0.38, -s * 0.04);
      ctx.lineTo(s * 0.62, s * 0.4);
      ctx.lineTo(s * 0.14, s * 0.28);
      ctx.lineTo(0, s * 0.74);
      ctx.lineTo(-s * 0.14, s * 0.28);
      ctx.lineTo(-s * 0.62, s * 0.4);
      ctx.lineTo(-s * 0.38, -s * 0.04);
      ctx.lineTo(-s * 0.82, -s * 0.42);
      ctx.lineTo(-s * 0.24, -s * 0.35);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.76, s * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWinterDot(p, dark) {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = dark ? '#f8fafc' : '#60a5fa';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function tick(now) {
    if (activeSeason === 'off' || !ctx) {
      rafId = null;
      return;
    }

    const elapsed = now - lastTs;
    if (elapsed < FRAME_MS - 1) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(3, elapsed / 16.67);
    lastTs = now;

    ctx.clearRect(0, 0, width, height);
    const dark = isDarkThemeActive();

    // 1. Draw grounded strip & ambient scenery
    if (activeSeason === 'spring') {
      drawSpringGroundAndMotifs(now, dark);
    } else if (activeSeason === 'summer') {
      drawSummerBeachGroundAndScene(now, dark);
    } else if (activeSeason === 'autumn') {
      drawAutumnGroundAndWind(dt, dark);
    } else if (activeSeason === 'winter') {
      drawWinterSnowGround(dark);
    }

    // 2. Draw smoothly flattening & slow-fading landed items
    updateAndDrawRestingItems(dt, dark);

    // 3. Update & draw falling/floating particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      if (activeSeason === 'spring') {
        p.phase += p.phaseSpeed * dt;
        p.angle += p.spin * dt;
        p.x += (p.vx + Math.sin(p.phase) * 0.18) * dt;
        p.y += p.vy * dt;
        if (p.kind === 'pollen') {
          ctx.save();
          ctx.globalAlpha = p.alpha * (0.55 + 0.45 * Math.sin(p.phase * 1.3));
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          if (p.y > height - 4 || p.y < -8 || p.x > width + 10) {
            particles[i] = createParticle('spring', false);
          }
        } else {
          drawSpringPetal(p);
          if (p.y >= height - 3.8) {
            const targetAngle = rand(-0.22, 0.22);
            spawnRestingItem({
              kind: 'petal',
              x: p.x,
              y: height - rand(1.6, 3.6),
              size: p.size,
              color: p.color,
              startAngle: p.angle,
              angleDelta: shortestFlatDelta(p.angle, targetAngle),
              baseAlpha: p.alpha * 0.85,
              age: 0,
              holdMs: rand(4500, 7500),
              fadeMs: 2800,
            });
            particles[i] = createParticle('spring', false);
          } else if (p.x > width + 12) {
            particles[i] = createParticle('spring', false);
          }
        }
      } else if (activeSeason === 'summer') {
        p.phase += p.phaseSpeed * dt;
        p.x += p.vx * dt;
        p.y += (p.vy + Math.sin(p.phase) * 0.04) * dt;
        ctx.save();
        ctx.globalAlpha = p.alpha * (0.6 + 0.4 * Math.sin(p.phase));
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (p.x < -12 || p.x > width + 12 || p.y < -10 || p.y > height - 4) {
          particles[i] = createParticle('summer', true);
        }
      } else if (activeSeason === 'autumn') {
        p.phase += p.phaseSpeed * dt;
        p.angle += p.spin * dt;
        p.x += (p.vx + Math.cos(p.phase) * 0.2) * dt;
        p.y += (p.vy + Math.sin(p.phase) * p.curveAmp) * dt;
        drawAutumnLeaf(p);
        if (p.y >= height - 3.6) {
          const targetAngle = rand(-0.18, 0.18);
          spawnRestingItem({
            kind: p.kind,
            x: p.x,
            y: height - rand(1.4, 3.2),
            size: p.size,
            color: p.color,
            startAngle: p.angle,
            angleDelta: shortestFlatDelta(p.angle, targetAngle),
            baseAlpha: p.alpha * 0.85,
            age: 0,
            holdMs: rand(5500, 9000),
            fadeMs: 3200,
          });
          particles[i] = createParticle('autumn', false);
        } else if (p.x > width + 14) {
          particles[i] = createParticle('autumn', false);
        }
      } else if (activeSeason === 'winter') {
        p.phase += 0.012 * dt;
        p.x += (p.vx + Math.sin(p.phase) * 0.07) * dt;
        p.y += p.vy * dt;
        drawWinterDot(p, dark);
        const binIdx = Math.max(0, Math.min(SNOW_BINS - 1, Math.floor((p.x / Math.max(1, width)) * SNOW_BINS)));
        const snowSurfaceY = height - snowPile[binIdx];
        if (p.y >= snowSurfaceY) {
          accumulateSnowAt(p.x);
          spawnRestingItem({
            kind: 'snowflat',
            x: p.x,
            y: Math.min(height - 1, snowSurfaceY + 0.4),
            size: p.size,
            baseAlpha: p.alpha * 0.9,
            age: 0,
            holdMs: 900,
            fadeMs: 1400,
          });
          particles[i] = createParticle('winter', false);
        } else if (p.x > width + 8 || p.x < -8) {
          particles[i] = createParticle('winter', false);
        }
      }
    }

    paintHeaderSlice(headerEl, canvas, headerCtx, glowEl);
    if (sidebarCanvas) paintHeaderSlice(sidebarHeader, sidebarCanvas, sidebarCtx, sidebarGlow);
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId || activeSeason === 'off') return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function syncSidebarSeasonBadge() {
    const mode = getConfiguredMode();
    const eff = resolveEffectiveSeason(mode);
    const badgeEl = document.getElementById('sidebarSeasonBadge');
    const labelEl = document.getElementById('sidebarSeasonLabel');
    if (badgeEl) {
      if (mode === 'off') {
        badgeEl.textContent = 'Tắt';
      } else if (mode === 'auto') {
        badgeEl.textContent = `${SEASON_META[eff].icon} ${SEASON_META[eff].label}`;
      } else {
        badgeEl.textContent = `${SEASON_META[mode].icon} ${SEASON_META[mode].label}`;
      }
    }
    if (labelEl) {
      labelEl.textContent = mode === 'off' ? 'Hiệu ứng 4 Mùa (Tắt)' : 'Hiệu ứng 4 Mùa';
    }
  }

  function syncSeasonalPalette() {
    if (!glowEl) return;
    applyHeaderAtmosphere(activeSeason);
    if (sidebarGlow) {
      sidebarGlow.style.backgroundImage = glowEl.style.backgroundImage;
      sidebarGlow.style.boxShadow = glowEl.style.boxShadow;
      sidebarGlow.style.opacity = glowEl.style.opacity;
    }
  }

  function refreshSeasonalEffects() {
    if (!ensureHeaderLayers()) return;
    resizeCanvas();
    activeSeason = resolveEffectiveSeason(getConfiguredMode());
    activeIntensity = getConfiguredIntensity();
    syncSeasonalPalette();
    syncSidebarSeasonBadge();

    if (activeSeason === 'off') {
      stopLoop();
      particles = [];
      windRibbons = [];
      restingItems = [];
      if (ctx) ctx.clearRect(0, 0, width, height);
      if (headerCtx) headerCtx.clearRect(0, 0, canvas.width, canvas.height);
      if (sidebarCtx) sidebarCtx.clearRect(0, 0, sidebarCanvas.width, sidebarCanvas.height);
      return;
    }

    populateParticles(activeSeason, activeIntensity);
    if (!document.hidden) startLoop();
  }

  function setSeasonalMode(mode) {
    if (!SEASON_META[mode]) return;
    if (typeof themePrefs !== 'undefined' && themePrefs) {
      themePrefs.seasonMode = mode;
      if (typeof saveThemePrefs === 'function') saveThemePrefs();
    }
    refreshSeasonalEffects();
    if (typeof renderThemeStudioModal === 'function') renderThemeStudioModal();
    if (typeof triggerHaptic === 'function') triggerHaptic(8);
    if (typeof showToast === 'function') {
      const eff = resolveEffectiveSeason(mode);
      const extra = mode === 'auto' ? ` (${SEASON_META[eff].icon} ${SEASON_META[eff].label})` : '';
      showToast(`${SEASON_META[mode].icon} Header 4 Mùa: ${SEASON_META[mode].fullLabel}${extra}`);
    }
  }

  function setSeasonalIntensity(level) {
    if (!INTENSITY_MULT[level]) return;
    if (typeof themePrefs !== 'undefined' && themePrefs) {
      themePrefs.seasonIntensity = level;
      if (typeof saveThemePrefs === 'function') saveThemePrefs();
    }
    refreshSeasonalEffects();
    if (typeof renderThemeStudioModal === 'function') renderThemeStudioModal();
  }

  function cycleSeasonalMode() {
    const order = ['auto', 'spring', 'summer', 'autumn', 'winter', 'off'];
    const cur = getConfiguredMode();
    const next = order[(order.indexOf(cur) + 1) % order.length];
    setSeasonalMode(next);
  }

  window.KANO_SEASON_META = SEASON_META;
  window.refreshSeasonalEffects = refreshSeasonalEffects;
  window.syncSeasonalPalette = syncSeasonalPalette;
  window.setSeasonalMode = setSeasonalMode;
  window.setSeasonalIntensity = setSeasonalIntensity;
  window.cycleSeasonalMode = cycleSeasonalMode;
  window.getEffectiveSeasonName = () => resolveEffectiveSeason(getConfiguredMode());

  if (document.readyState === 'complete') {
    setTimeout(refreshSeasonalEffects, 200);
  } else {
    window.addEventListener('load', () => setTimeout(refreshSeasonalEffects, 200));
  }
})();
