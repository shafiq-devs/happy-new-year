(() => {
  const canvas = document.getElementById('fireworksCanvas');
  const ctx = canvas.getContext('2d', { alpha: false });

  // UI Elements
  const topBar = document.getElementById('topBar');
  const controlDock = document.getElementById('controlDock');
  const autoBtn = document.getElementById('autoBtn');
  const showBtn = document.getElementById('showBtn');
  const soundBtn = document.getElementById('soundBtn');
  const hideUiBtn = document.getElementById('hideUiBtn');
  const showUiBtn = document.getElementById('showUiBtn');
  const heroCard = document.getElementById('heroCard');
  const appToast = document.getElementById('appToast');
  const colorButtons = document.querySelectorAll('.color-btn');

  let toastTimer = null;
  function showToast(message) {
    if (!appToast) return;
    appToast.textContent = message;
    appToast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      appToast.classList.remove('visible');
    }, 1350);
  }

  function haptic(duration = 10) {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(duration);
      } catch {}
    }
  }

  let celebrateTimer = null;
  function pulseHeroGreeting() {
    if (!heroCard) return;
    heroCard.classList.remove('celebrate');
    void heroCard.offsetWidth;
    heroCard.classList.add('celebrate');
    clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(() => {
      heroCard.classList.remove('celebrate');
    }, 800);
  }

  // Canvas sizing with DPR
  let width = canvas.clientWidth || window.innerWidth;
  let height = canvas.clientHeight || window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function isCompactViewport() {
    return width < 640;
  }

  function getMaxParticles() {
    return isCompactViewport() ? 1600 : 2600;
  }

  function resizeCanvas() {
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initStars();
  }

  // State
  let activePalette = 'rainbow';
  let autoMode = true;
  let soundEnabled = true;
  let isShowRunning = false;
  let uiHidden = false;

  const rockets = [];
  const particles = [];
  const shockwaves = [];
  let stars = [];
  let skyFlash = 0;

  // Color Palettes (HSL hues)
  const PALETTES = {
    rainbow: () => [
      Math.random() * 360,
      (Math.random() * 360 + 45) % 360,
      (Math.random() * 360 + 180) % 360,
    ],
    gold: () => [36 + Math.random() * 14, 44 + Math.random() * 10, 28 + Math.random() * 10],
    neon: () => [195 + Math.random() * 30, 255 + Math.random() * 35, 305 + Math.random() * 25],
    crimson: () => [345 + Math.random() * 20, 140 + Math.random() * 25, 10 + Math.random() * 20],
  };

  function pickPaletteHues() {
    return (PALETTES[activePalette] || PALETTES.rainbow)();
  }

  // Web Audio API Synthesizer (No external audio files needed)
  let audioCtx = null;
  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        audioCtx = new AudioContext();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playBurstSound(isMega = false) {
    const ac = ensureAudio();
    if (!ac) return;

    const now = ac.currentTime;
    const duration = isMega ? 0.95 : 0.45;
    const bufferSize = Math.floor(ac.sampleRate * duration);
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, isMega ? 1.8 : 2.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ac.createBufferSource();
    noise.buffer = buffer;

    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isMega ? 520 : 880, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + duration);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(isMega ? 0.28 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    noise.start(now);
  }

  function playLaunchSound() {
    const ac = ensureAudio();
    if (!ac) return;

    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(180 + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(520 + Math.random() * 140, now + 0.18);

    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  // Background Stars
  function initStars() {
    const count = Math.min(180, Math.floor((width * height) / 9000));
    stars = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * (height * 0.82),
      r: Math.random() * 1.4 + 0.3,
      phase: Math.random() * Math.PI * 2,
      speed: 0.015 + Math.random() * 0.03,
    }));
  }

  // Particle Class
  class Particle {
    constructor(x, y, vx, vy, hue, options = {}) {
      this.x = x;
      this.y = y;
      this.prevX = x;
      this.prevY = y;
      this.vx = vx;
      this.vy = vy;
      this.hue = hue;
      this.saturation = options.saturation ?? 95;
      this.lightness = options.lightness ?? 62;
      this.alpha = 1;
      this.decay = options.decay ?? (0.012 + Math.random() * 0.014);
      this.gravity = options.gravity ?? 0.065;
      this.drag = options.drag ?? 0.968;
      this.size = options.size ?? (1.6 + Math.random() * 1.6);
      this.twinkle = options.twinkle ?? (Math.random() < 0.35);
      this.trailLength = options.trailLength ?? 1;
      this.subBurst = options.subBurst ?? false;
    }

    update() {
      this.prevX = this.x;
      this.prevY = this.y;

      this.vx *= this.drag;
      this.vy *= this.drag;
      this.vy += this.gravity;

      this.x += this.vx;
      this.y += this.vy;
      this.alpha -= this.decay;

      if (this.subBurst && this.alpha < 0.45 && Math.random() < 0.08) {
        this.subBurst = false;
        spawnMiniCrackle(this.x, this.y, this.hue);
      }

      return this.alpha > 0.02;
    }

    draw() {
      let drawAlpha = this.alpha;
      if (this.twinkle && Math.random() < 0.35) {
        drawAlpha *= 0.3;
      }

      ctx.beginPath();
      ctx.moveTo(this.prevX, this.prevY);
      ctx.lineTo(this.x, this.y);
      ctx.strokeStyle = `hsla(${this.hue}, ${this.saturation}%, ${this.lightness}%, ${drawAlpha})`;
      ctx.lineWidth = this.size;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  // Shockwave Ring for Mega Fireworks
  class Shockwave {
    constructor(x, y, hue, maxRadius) {
      this.x = x;
      this.y = y;
      this.hue = hue;
      this.radius = 6;
      this.maxRadius = maxRadius;
      this.alpha = 0.7;
    }

    update() {
      this.radius += (this.maxRadius - this.radius) * 0.14 + 2.5;
      this.alpha *= 0.91;
      return this.alpha > 0.03;
    }

    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${this.hue}, 100%, 75%, ${this.alpha})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }

  // Rocket Class (launches from bottom or drag)
  class Rocket {
    constructor(startX, startY, targetX, targetY, options = {}) {
      this.x = startX;
      this.y = startY;
      this.prevX = startX;
      this.prevY = startY;
      this.targetX = targetX;
      this.targetY = targetY;

      const dx = targetX - startX;
      const dy = targetY - startY;
      const dist = Math.hypot(dx, dy) || 1;
      const speed = options.speed ?? (11 + Math.random() * 4);

      this.vx = (dx / dist) * speed;
      this.vy = (dy / dist) * speed;
      this.hue = options.hue ?? pickPaletteHues()[0];
      this.isMega = options.isMega ?? false;
      this.shellType = options.shellType ?? null;
      this.isDragSpark = options.isDragSpark ?? false;
      this.silent = options.silent ?? false;
      this.life = 0;
      this.maxLife = options.maxLife ?? Math.max(12, Math.floor(dist / speed));
    }

    update() {
      this.prevX = this.x;
      this.prevY = this.y;

      this.x += this.vx;
      this.y += this.vy;
      if (this.isDragSpark) {
        this.vy += 0.12;
      }
      this.life++;

      // Emit small trail spark
      if (particles.length < getMaxParticles() && Math.random() < 0.75) {
        particles.push(
          new Particle(
            this.x,
            this.y,
            (Math.random() - 0.5) * 1.2,
            (Math.random() - 0.5) * 1.2 + 0.8,
            this.hue,
            {
              decay: 0.045,
              gravity: 0.04,
              size: 1.5,
              lightness: 75,
              twinkle: false,
            }
          )
        );
      }

      if (this.life >= this.maxLife) {
        if (this.isDragSpark) {
          explodeFirework(this.x, this.y, { scale: 0.55, count: 26, hues: [this.hue] });
        } else {
          explodeFirework(this.x, this.y, {
            isMega: this.isMega,
            shellType: this.shellType,
            silent: this.silent,
          });
        }
        return false;
      }
      return true;
    }

    draw() {
      ctx.beginPath();
      ctx.moveTo(this.prevX, this.prevY);
      ctx.lineTo(this.x, this.y);
      ctx.strokeStyle = `hsl(${this.hue}, 100%, 78%)`;
      ctx.lineWidth = this.isMega ? 3.5 : 2.4;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  function spawnMiniCrackle(x, y, hue) {
    if (particles.length > getMaxParticles() - 20) return;
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 2.5;
      particles.push(
        new Particle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, hue, {
          decay: 0.03 + Math.random() * 0.02,
          size: 1.3,
          lightness: 80,
          twinkle: true,
        })
      );
    }
  }

  // Core Explosion Generator
  function explodeFirework(x, y, options = {}) {
    const isMega = options.isMega ?? false;
    const hues = options.hues ?? pickPaletteHues();
    const viewportFactor = width < 520 ? Math.max(0.68, width / 520) : 1;
    const scale = (options.scale ?? (isMega ? 1.85 : 0.9 + Math.random() * 0.35)) * viewportFactor;

    const shellTypes = ['chrysanthemum', 'willow', 'ring', 'crackle'];
    const shellType =
      options.shellType ??
      (isMega ? 'mega' : shellTypes[Math.floor(Math.random() * shellTypes.length)]);

    const defaultCount = isMega
      ? (isCompactViewport() ? 150 : 210)
      : (isCompactViewport() ? 55 + Math.floor(Math.random() * 30) : 75 + Math.floor(Math.random() * 45));
    const baseCount = options.count ?? defaultCount;
    const available = Math.max(0, getMaxParticles() - particles.length);
    const count = Math.min(baseCount, available);

    if (isMega) {
      skyFlash = 0.22;
      shockwaves.push(new Shockwave(x, y, hues[0], 170 * viewportFactor));
      playBurstSound(true);
      pulseHeroGreeting();
    } else if (!options.silent) {
      playBurstSound(false);
    }

    for (let i = 0; i < count; i++) {
      const hue = hues[i % hues.length];
      let angle = Math.random() * Math.PI * 2;
      let speed = (1.5 + Math.random() * 5.2) * scale;
      let pOpts = {};

      if (shellType === 'ring') {
        angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.05;
        speed = (4.2 + (Math.random() - 0.5) * 0.45) * scale;
        pOpts = { decay: 0.015, gravity: 0.045, size: 2.2 };
      } else if (shellType === 'willow') {
        speed = (1.2 + Math.random() * 4.5) * scale;
        pOpts = {
          hue: hues[0],
          decay: 0.008 + Math.random() * 0.006,
          gravity: 0.095,
          drag: 0.975,
          size: 2.0,
          lightness: 70,
          twinkle: true,
        };
      } else if (shellType === 'crackle') {
        pOpts = {
          decay: 0.014,
          subBurst: i % 5 === 0,
          twinkle: true,
          size: 2.1,
        };
      } else if (shellType === 'mega') {
        // Multi-layered mega shell
        const layer = i % 3;
        if (layer === 0) {
          angle = (i / count) * Math.PI * 2;
          speed = 6.8 * viewportFactor * (0.9 + Math.random() * 0.2);
          pOpts = { size: 2.8, decay: 0.01, twinkle: true, subBurst: i % 9 === 0 };
        } else if (layer === 1) {
          speed = (2.5 + Math.random() * 4.8) * viewportFactor;
          pOpts = { size: 2.3, decay: 0.012, gravity: 0.07 };
        } else {
          speed = (1.2 + Math.random() * 2.5) * viewportFactor;
          pOpts = { size: 1.8, decay: 0.016, lightness: 80 };
        }
      }

      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;
      particles.push(new Particle(x, y, vx, vy, hue, pOpts));
    }
  }

  function launchRocketTo(targetX, targetY, options = {}) {
    const startX = targetX + (Math.random() - 0.5) * 140;
    const clampedStartX = Math.max(40, Math.min(width - 40, startX));
    rockets.push(new Rocket(clampedStartX, height + 10, targetX, targetY, options));
    if (!options.silent) playLaunchSound();
  }

  // Grand Full-Screen Fireworks Show
  let showTimers = [];
  function startFireworksShow() {
    if (isShowRunning) return;
    isShowRunning = true;
    showBtn.classList.add('running');

    const schedule = (delay, fn) => {
      const id = setTimeout(fn, delay);
      showTimers.push(id);
    };

    // Wave 1: Synchronized 5-rocket fan launch
    const skyTop = isCompactViewport() ? 0.24 : 0.22;
    for (let i = 0; i < 5; i++) {
      const tx = width * (0.15 + i * 0.175);
      const ty = height * (skyTop + (i % 2) * 0.1);
      schedule(i * 120, () => launchRocketTo(tx, ty, { speed: 14 }));
    }

    // Wave 2: Rapid crossfire volleys
    for (let i = 0; i < 12; i++) {
      schedule(1200 + i * 260, () => {
        const tx = width * (0.1 + Math.random() * 0.8);
        const ty = height * ((isCompactViewport() ? 0.22 : 0.15) + Math.random() * 0.34);
        launchRocketTo(tx, ty, { speed: 13 + Math.random() * 3 });
      });
    }

    // Wave 3: Golden Willow Symphony
    for (let i = 0; i < 6; i++) {
      schedule(4600 + i * 220, () => {
        const tx = width * (0.12 + i * 0.15);
        const ty = height * ((isCompactViewport() ? 0.24 : 0.2) + Math.random() * 0.16);
        launchRocketTo(tx, ty, { shellType: 'willow', hue: 42, speed: 14 });
      });
    }

    // Wave 4: Grand Mega Finale across the entire sky!
    for (let i = 0; i < 5; i++) {
      schedule(6600 + i * 280, () => {
        const tx = width * (0.15 + i * 0.175);
        const ty = height * (skyTop + (i % 2) * 0.11);
        launchRocketTo(tx, ty, { isMega: true, speed: 15 });
      });
    }

    // End show state
    schedule(9200, () => {
      isShowRunning = false;
      showBtn.classList.remove('running');
      showTimers = [];
    });
  }

  // Pointer Interactions: Click/Tap, Double Click/Tap, Multi-touch Drag
  const activePointers = new Map();
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  let suppressNextDblClickUntil = 0;

  canvas.addEventListener('pointerdown', (e) => {
    ensureAudio();
    activePointers.set(e.pointerId, {
      downX: e.clientX,
      downY: e.clientY,
      hasDragged: false,
      lastDragTime: 0,
    });
  });

  canvas.addEventListener('pointermove', (e) => {
    const pointer = activePointers.get(e.pointerId);
    if (!pointer) return;

    const dist = Math.hypot(e.clientX - pointer.downX, e.clientY - pointer.downY);
    if (dist > 10) {
      pointer.hasDragged = true;
    }

    const now = performance.now();
    if (pointer.hasDragged && now - pointer.lastDragTime > 48) {
      pointer.lastDragTime = now;
      // Shoot shooting-star / roman-candle rockets from the drag cursor
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.1;
      const travel = 90 + Math.random() * 110;
      const tx = e.clientX + Math.cos(angle) * travel;
      const ty = e.clientY + Math.sin(angle) * travel;
      rockets.push(
        new Rocket(e.clientX, e.clientY, tx, ty, {
          speed: 9 + Math.random() * 4,
          isDragSpark: true,
          maxLife: 16 + Math.floor(Math.random() * 10),
        })
      );
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    const pointer = activePointers.get(e.pointerId);
    if (!pointer) return;
    activePointers.delete(e.pointerId);

    if (!pointer.hasDragged) {
      if (e.pointerType !== 'mouse') {
        const now = performance.now();
        const isDoubleTap =
          now - lastTapTime < 300 &&
          Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 42;

        if (isDoubleTap) {
          lastTapTime = 0;
          suppressNextDblClickUntil = now + 450;
          haptic(18);
          explodeFirework(e.clientX, e.clientY, { isMega: true });
          return;
        }

        lastTapTime = now;
        lastTapX = e.clientX;
        lastTapY = e.clientY;
      }

      // Single tap/click: burst firework right at the spot!
      if (e.pointerType !== 'mouse') haptic(8);
      explodeFirework(e.clientX, e.clientY);
    }
  });

  canvas.addEventListener('pointercancel', (e) => {
    activePointers.delete(e.pointerId);
  });

  // Double Click: Mega Firework!
  canvas.addEventListener('dblclick', (e) => {
    if (performance.now() < suppressNextDblClickUntil) return;
    ensureAudio();
    explodeFirework(e.clientX, e.clientY, { isMega: true });
  });

  // UI Controls
  const PALETTE_LABELS = {
    rainbow: '🌈 Rainbow Mode',
    gold: '✨ Gold Mode',
    neon: '💜 Neon Mode',
    crimson: '🎆 Festive Mode',
  };

  colorButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      colorButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activePalette = btn.dataset.palette;
      haptic(10);
      showToast(PALETTE_LABELS[activePalette] || activePalette);
    });
  });

  autoBtn.addEventListener('click', () => {
    autoMode = !autoMode;
    autoBtn.setAttribute('aria-pressed', String(autoMode));
    haptic(10);
    showToast(autoMode ? '✨ Auto Mode: ON' : '⏸️ Auto Mode: OFF');
  });

  showBtn.addEventListener('click', () => {
    ensureAudio();
    haptic(16);
    showToast('🎇 Grand Show!');
    startFireworksShow();
  });

  soundBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundBtn.setAttribute('aria-pressed', String(soundEnabled));
    soundBtn.setAttribute('aria-label', soundEnabled ? 'সাউন্ড বন্ধ করুন' : 'সাউন্ড চালু করুন');
    const iconSpan = soundBtn.querySelector('span');
    if (iconSpan) {
      iconSpan.textContent = soundEnabled ? '🔊' : '🔇';
    } else {
      soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
    }
    if (soundEnabled) ensureAudio();
    haptic(10);
    showToast(soundEnabled ? '🔊 Sound: ON' : '🔇 Sound: Muted');
  });

  function toggleUI() {
    uiHidden = !uiHidden;
    topBar.classList.toggle('hidden', uiHidden);
    controlDock.classList.toggle('hidden', uiHidden);
    showUiBtn.classList.toggle('visible', uiHidden);
    haptic(10);
  }

  // Swipe down on mobile bottom sheet to collapse controls like a native app
  let sheetTouchStartY = null;
  controlDock.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) {
        sheetTouchStartY = e.touches[0].clientY;
      }
    },
    { passive: true }
  );

  controlDock.addEventListener(
    'touchend',
    (e) => {
      if (sheetTouchStartY === null || e.changedTouches.length === 0) return;
      const deltaY = e.changedTouches[0].clientY - sheetTouchStartY;
      sheetTouchStartY = null;
      if (deltaY > 45 && !uiHidden && isCompactViewport()) {
        toggleUI();
      }
    },
    { passive: true }
  );

  hideUiBtn.addEventListener('click', toggleUI);
  showUiBtn.addEventListener('click', toggleUI);

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      ensureAudio();
      startFireworksShow();
    } else if (e.key.toLowerCase() === 'a') {
      autoBtn.click();
    } else if (e.key.toLowerCase() === 'm') {
      soundBtn.click();
    } else if (e.key.toLowerCase() === 'h') {
      toggleUI();
    }
  });

  // Auto-launch timer & continuous sky show
  let lastAutoLaunch = -1000;
  let nextAutoDelay = 450;
  let autoLaunchCount = 0;

  function runAutoFireworksWave() {
    autoLaunchCount++;
    const compact = isCompactViewport();
    const minSkyY = compact ? 0.22 : 0.14;
    const silent = !(audioCtx && audioCtx.state === 'running');

    if (autoLaunchCount % 10 === 0) {
      // Automatic Mega Finale or Golden Willow volley
      const useWillow = autoLaunchCount % 20 === 0;
      const count = compact ? 2 : 3;
      for (let i = 0; i < count; i++) {
        const tx = width * (0.2 + (i / Math.max(1, count - 1)) * 0.6 + (Math.random() - 0.5) * 0.08);
        const ty = height * (minSkyY + 0.06 + Math.random() * 0.18);
        setTimeout(() => {
          if (!autoMode || document.hidden) return;
          launchRocketTo(tx, ty, {
            isMega: !useWillow,
            shellType: useWillow ? 'willow' : null,
            hue: useWillow ? 42 : undefined,
            speed: 14,
            silent,
          });
        }, i * 160);
      }
      nextAutoDelay = compact ? 1150 : 950;
      return;
    }

    if (autoLaunchCount % 5 === 0) {
      // Synchronized multi-rocket fan from the bottom
      const fanCount = compact ? 2 : 3;
      for (let i = 0; i < fanCount; i++) {
        const tx = width * (0.22 + i * (0.56 / Math.max(1, fanCount - 1)));
        const ty = height * (minSkyY + Math.random() * 0.24);
        setTimeout(() => {
          if (!autoMode || document.hidden) return;
          launchRocketTo(tx, ty, { speed: 13 + Math.random() * 2, silent });
        }, i * 120);
      }
      nextAutoDelay = compact ? 820 : 680;
      return;
    }

    // Continuous single or twin rocket stream
    const rocketsNow = Math.random() < 0.35 ? 2 : 1;
    for (let i = 0; i < rocketsNow; i++) {
      const tx = width * (0.12 + Math.random() * 0.76);
      const ty = height * (minSkyY + Math.random() * 0.34);
      launchRocketTo(tx, ty, {
        speed: 11.5 + Math.random() * 3.5,
        silent: silent || i > 0,
      });
    }
    nextAutoDelay = (compact ? 420 : 320) + Math.random() * (compact ? 460 : 420);
  }

  // Main Animation Loop
  function animate(timestamp) {
    requestAnimationFrame(animate);

    // Trail fade effect (semi-transparent dark sky overlay)
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(5, 7, 18, 0.2)`;
    ctx.fillRect(0, 0, width, height);

    // Sky flash on Mega Fireworks
    if (skyFlash > 0.005) {
      ctx.fillStyle = `rgba(255, 245, 220, ${skyFlash})`;
      ctx.fillRect(0, 0, width, height);
      skyFlash *= 0.84;
    }

    // Draw twinkling stars
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      s.phase += s.speed;
      const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(s.phase));
      ctx.fillStyle = `rgba(226, 232, 240, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle water horizon glow at the bottom
    const waterY = height * 0.9;
    const waterGrad = ctx.createLinearGradient(0, waterY, 0, height);
    waterGrad.addColorStop(0, 'rgba(15, 23, 55, 0.0)');
    waterGrad.addColorStop(1, 'rgba(20, 30, 75, 0.32)');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, waterY, width, height - waterY);

    // Auto Fireworks Mode (continuous bottom launches without clicking)
    if (autoMode && !isShowRunning && !document.hidden && timestamp - lastAutoLaunch > nextAutoDelay) {
      lastAutoLaunch = timestamp;
      runAutoFireworksWave();
    }

    // Additive blending for glowing fireworks
    ctx.globalCompositeOperation = 'lighter';

    for (let i = rockets.length - 1; i >= 0; i--) {
      if (!rockets[i].update()) {
        rockets.splice(i, 1);
      } else {
        rockets[i].draw();
      }
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      if (!shockwaves[i].update()) {
        shockwaves.splice(i, 1);
      } else {
        shockwaves[i].draw();
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      if (!particles[i].update()) {
        particles.splice(i, 1);
      } else {
        particles[i].draw();
      }
    }
  }

  // Initialize
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', resizeCanvas);
  }
  resizeCanvas();

  // Initial welcome burst from the bottom (no click needed)
  setTimeout(() => {
    if (!autoMode) return;
    launchRocketTo(width * 0.28, height * 0.3, { silent: true, speed: 13 });
    setTimeout(() => launchRocketTo(width * 0.5, height * 0.24, { silent: true, speed: 14 }), 140);
    setTimeout(() => launchRocketTo(width * 0.72, height * 0.29, { silent: true, speed: 13 }), 280);
  }, 200);

  requestAnimationFrame(animate);
})();
