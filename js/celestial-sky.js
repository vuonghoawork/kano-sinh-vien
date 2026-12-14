// ============================================================================
// KANO SINH VIÊN — AUTO 24H CELESTIAL SKY (SUN / MOON SEMICIRCLE ORBIT)
// - Auto-adjusts Light/Dark mode by real clock time (06:00-17:59 Light, 18:00-05:59 Dark)
// - Moves Sun / Moon along a 24h semicircle arc across the viewport:
//     00:00 -> bottom-left (midnight moon)
//     06:00 -> upper-left 45° (sunrise dawn)
//     12:00 -> top-center 90° (midday sun + sunlight glow)
//     18:00 -> upper-right 45° (sunset dusk)
//     24:00 -> bottom-right (midnight moon)
// - Syncs smoothly with active web theme & updates every minute
// ============================================================================
(function () {
  const AUTO_SKY_KEY = 'kano_sv_auto_sky_v1';
  let autoSkyEnabled = false;
  let autoSkyInterval = null;
  let lastAutoIsDay = null;
  let previewHourOverride = null; // optional dev/test hook via window.previewCelestialSkyHour(12)

  function isAutoSkyStoredEnabled() {
    try {
      return localStorage.getItem(AUTO_SKY_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function getCurrentDecimalHour() {
    if (typeof previewHourOverride === 'number' && !Number.isNaN(previewHourOverride)) {
      return ((previewHourOverride % 24) + 24) % 24;
    }
    const now = new Date();
    return now.getHours() + now.getMinutes() / 60;
  }

  function getSkyPhaseInfo(decHour) {
    const h = ((decHour % 24) + 24) % 24;
    // Semicircle arc inside the workspace below the header:
    // t in [0, 1] -> theta from PI (12AM/00:00 bottom-left) to 0 (12AM/24:00 bottom-right)
    const t = h / 24;
    const theta = Math.PI * (1 - t);
    const xPct = 50 + 46 * Math.cos(theta); // 4% at 00:00 -> 17.5% at 06:00 -> 50% at 12:00 -> 82.5% at 18:00 -> 96% at 24:00
    const yPct = 94 - 86 * Math.sin(theta); // 94% at 00:00 -> 33.2% at 06:00 -> 8% at 12:00 -> 33.2% at 18:00 -> 94% at 24:00

    const isDay = h >= 6 && h < 18;
    let phase = 'midnight';
    let label = 'Khuya tối';
    let glowA = 'rgba(59, 130, 246, 0.16)';
    let glowB = 'rgba(15, 23, 42, 0.24)';
    let orbColor = '#cbd5e1';
    let orbHalo = 'rgba(147, 197, 253, 0.42)';

    if (h >= 5 && h < 7.5) {
      phase = 'dawn';
      label = 'Bình minh';
      glowA = 'rgba(251, 146, 60, 0.22)';
      glowB = 'rgba(253, 224, 71, 0.12)';
      orbColor = '#fb923c';
      orbHalo = 'rgba(251, 146, 60, 0.5)';
    } else if (h >= 7.5 && h < 11) {
      phase = 'morning';
      label = 'Buổi sáng nắng nhẹ';
      glowA = 'rgba(250, 204, 21, 0.18)';
      glowB = 'rgba(56, 189, 248, 0.10)';
      orbColor = '#facc15';
      orbHalo = 'rgba(250, 204, 21, 0.52)';
    } else if (h >= 11 && h < 14.5) {
      phase = 'noon';
      label = 'Trưa nắng rực rỡ';
      glowA = 'rgba(250, 204, 21, 0.26)';
      glowB = 'rgba(251, 191, 36, 0.13)';
      orbColor = '#eab308';
      orbHalo = 'rgba(253, 224, 71, 0.65)';
    } else if (h >= 14.5 && h < 17) {
      phase = 'afternoon';
      label = 'Chiều nắng ấm';
      glowA = 'rgba(245, 158, 11, 0.20)';
      glowB = 'rgba(251, 146, 60, 0.10)';
      orbColor = '#f59e0b';
      orbHalo = 'rgba(245, 158, 11, 0.5)';
    } else if (h >= 17 && h < 19.5) {
      phase = 'sunset';
      label = 'Hoàng hôn';
      glowA = 'rgba(249, 115, 22, 0.24)';
      glowB = 'rgba(139, 92, 246, 0.16)';
      orbColor = '#f97316';
      orbHalo = 'rgba(251, 113, 133, 0.52)';
    } else if (h >= 19.5 && h < 22.5) {
      phase = 'evening';
      label = 'Buổi tối trăng sáng';
      glowA = 'rgba(99, 102, 241, 0.20)';
      glowB = 'rgba(30, 27, 75, 0.22)';
      orbColor = '#e2e8f0';
      orbHalo = 'rgba(165, 180, 252, 0.45)';
    }

    return { h, isDay, phase, label, xPct, yPct, glowA, glowB, orbColor, orbHalo };
  }

  function ensureCelestialDom() {
    if (document.getElementById('kanoCelestialSkyLayer')) return;
    const layer = document.createElement('div');
    layer.id = 'kanoCelestialSkyLayer';
    layer.className = 'kano-celestial-layer hidden';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = `
      <div id="kanoCelestialWash" class="kano-celestial-wash"></div>
      <div id="kanoCelestialStars" class="kano-celestial-stars">
        <span style="left:12%;top:16%;animation-delay:0s"></span>
        <span style="left:24%;top:11%;animation-delay:0.8s"></span>
        <span style="left:38%;top:19%;animation-delay:1.5s"></span>
        <span style="left:62%;top:14%;animation-delay:0.4s"></span>
        <span style="left:76%;top:21%;animation-delay:1.9s"></span>
        <span style="left:87%;top:13%;animation-delay:1.1s"></span>
        <span style="left:19%;top:38%;animation-delay:2.2s"></span>
        <span style="left:82%;top:36%;animation-delay:0.6s"></span>
      </div>
      <svg class="kano-celestial-arc-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="kanoArcFade" x1="0%" y1="100%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="currentColor" stop-opacity="0.12" />
            <stop offset="25%" stop-color="currentColor" stop-opacity="0.55" />
            <stop offset="50%" stop-color="currentColor" stop-opacity="0.7" />
            <stop offset="75%" stop-color="currentColor" stop-opacity="0.55" />
            <stop offset="100%" stop-color="currentColor" stop-opacity="0.12" />
          </linearGradient>
        </defs>
        <path d="M 4 94 A 46 86 0 0 1 96 94" fill="none" stroke="url(#kanoArcFade)" class="kano-celestial-arc-path" />
      </svg>
      <div id="kanoCelestialOrb" class="kano-celestial-orb"></div>
    `;
    document.body.appendChild(layer);
  }

  function buildOrbMarkup(info) {
    if (info.isDay) {
      const isNoon = info.phase === 'noon';
      return `
        <div class="kano-sun-rays ${isNoon ? 'is-noon' : ''}"></div>
        <div class="kano-sun-core" style="background:radial-gradient(circle at 35% 32%, #fef9c3 0%, ${info.orbColor} 68%, #d97706 100%); box-shadow:0 0 10px 2px ${info.orbHalo};"></div>
      `;
    }
    return `
      <div class="kano-moon-wrap" style="filter:drop-shadow(0 0 14px ${info.orbHalo});">
        <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
          <path d="M25.6 22.8A11.5 11.5 0 0 1 13.2 10.4a11.5 11.5 0 0 1 1.6-5.8A12.5 12.5 0 1 0 31.4 21.2a11.5 11.5 0 0 1-5.8 1.6z" fill="${info.orbColor}" />
        </svg>
      </div>
    `;
  }

  function syncAutoSkyButtonUi(info = null) {
    const btn = document.getElementById('headerAutoSkyBtn');
    const badge = document.getElementById('sidebarAutoSkyBadge');
    if (badge) {
      badge.textContent = autoSkyEnabled ? 'Đang bật' : 'Tắt';
      badge.className = autoSkyEnabled
        ? 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-600 text-white shrink-0'
        : 'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-500 text-white shrink-0';
    }
    if (!btn) return;
    btn.setAttribute('aria-pressed', autoSkyEnabled ? 'true' : 'false');
    btn.classList.toggle('is-active', autoSkyEnabled);
    if (autoSkyEnabled && info) {
      const hh = String(Math.floor(info.h)).padStart(2, '0');
      const mm = String(Math.floor((info.h % 1) * 60)).padStart(2, '0');
      btn.setAttribute(
        'title',
        `Giao diện tự động theo giờ đang BẬT (${hh}:${mm} · ${info.label}) — Bấm để tắt`
      );
    } else {
      btn.setAttribute(
        'title',
        'Tự động điều chỉnh Sáng/Tối & quỹ đạo Mặt Trời/Mặt Trăng 24h theo thời gian hiện tại'
      );
    }
  }

  function updateCelestialSkyNow(syncColorMode = true) {
    ensureCelestialDom();
    const layer = document.getElementById('kanoCelestialSkyLayer');
    const wash = document.getElementById('kanoCelestialWash');
    const stars = document.getElementById('kanoCelestialStars');
    const orb = document.getElementById('kanoCelestialOrb');

    if (!autoSkyEnabled) {
      document.documentElement.removeAttribute('data-sky-phase');
      if (layer) layer.classList.add('hidden');
      syncAutoSkyButtonUi(null);
      return;
    }

    const info = getSkyPhaseInfo(getCurrentDecimalHour());
    document.documentElement.setAttribute('data-sky-phase', info.phase);

    if (syncColorMode && typeof applyTheme === 'function') {
      const shouldBeDark = !info.isDay;
      const isCurrentlyDark = document.documentElement.classList.contains('dark');
      // Sync Light/Dark on initial enable or when crossing 06:00 / 18:00, without fighting manual toggles in between
      if (lastAutoIsDay === null || lastAutoIsDay !== info.isDay) {
        if (shouldBeDark !== isCurrentlyDark) {
          applyTheme(shouldBeDark);
        }
      }
    }
    lastAutoIsDay = info.isDay;

    if (layer) layer.classList.remove('hidden');
    if (wash) {
      wash.style.background = `radial-gradient(circle at ${info.xPct.toFixed(1)}% ${info.yPct.toFixed(1)}%, ${info.glowA} 0%, ${info.glowB} 38%, transparent 74%)`;
    }
    if (stars) {
      stars.style.opacity = info.isDay ? '0' : info.phase === 'sunset' ? '0.35' : '0.85';
    }
    if (orb) {
      orb.style.left = `${info.xPct.toFixed(2)}%`;
      orb.style.top = `${info.yPct.toFixed(2)}%`;
      orb.innerHTML = buildOrbMarkup(info);
    }
    syncAutoSkyButtonUi(info);
  }

  function setAutoSkyMode(enabled, options = {}) {
    autoSkyEnabled = Boolean(enabled);
    try {
      localStorage.setItem(AUTO_SKY_KEY, autoSkyEnabled ? '1' : '0');
    } catch (_) {}

    if (autoSkyInterval) {
      clearInterval(autoSkyInterval);
      autoSkyInterval = null;
    }

    if (autoSkyEnabled) {
      lastAutoIsDay = null;
      updateCelestialSkyNow(true);
      autoSkyInterval = setInterval(() => updateCelestialSkyNow(true), 60000);
      if (!options.silent && typeof showToast === 'function') {
        const info = getSkyPhaseInfo(getCurrentDecimalHour());
        showToast(`☀️🌙 Đã bật giao diện tự động theo giờ (${info.label})!`);
      }
    } else {
      lastAutoIsDay = null;
      previewHourOverride = null;
      updateCelestialSkyNow(false);
      if (!options.silent && typeof showToast === 'function') {
        showToast('Đã tắt giao diện tự động theo thời gian');
      }
    }
  }

  function toggleAutoSkyMode() {
    setAutoSkyMode(!autoSkyEnabled);
    if (typeof triggerHaptic === 'function') triggerHaptic(10);
  }

  // Optional helper to preview any hour of the day (e.g. previewCelestialSkyHour(0), 6, 12, 18, 24)
  function previewCelestialSkyHour(hourVal) {
    previewHourOverride = hourVal === null || hourVal === undefined ? null : Number(hourVal);
    if (!autoSkyEnabled) setAutoSkyMode(true, { silent: true });
    else updateCelestialSkyNow(true);
  }

  function isAutoSkyModeEnabled() {
    return autoSkyEnabled;
  }

  function initAutoSkyMode() {
    ensureCelestialDom();
    if (isAutoSkyStoredEnabled()) {
      setAutoSkyMode(true, { silent: true });
    } else {
      syncAutoSkyButtonUi(null);
    }
  }

  window.isAutoSkyModeEnabled = isAutoSkyModeEnabled;
  window.toggleAutoSkyMode = toggleAutoSkyMode;
  window.setAutoSkyMode = setAutoSkyMode;
  window.updateCelestialSkyNow = updateCelestialSkyNow;
  window.previewCelestialSkyHour = previewCelestialSkyHour;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAutoSkyMode);
  } else {
    initAutoSkyMode();
  }
})();
