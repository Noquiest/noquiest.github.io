'use strict';

(() => {
    /* =====================================================================
       DOM и общее состояние
       ===================================================================== */
    const $ = (id) => document.getElementById(id);
    const root = document.documentElement;

    const canvas = $('particles');
    const ctx = canvas.getContext('2d');
    const card = document.querySelector('.sub-5-div');
    const mainContainer = document.querySelector('.main_div');
    const bgVideo = document.querySelector('.bg-video');
    const entryOverlay = $('entry-overlay');
    const choiceButtons = document.querySelectorAll('.choice-btn');
    const bioElement = $('bio-text');
    let trailCanvas = $('trail-canvas'); // при «лечении» слоя заменяется новым элементом
    const visCanvas = $('audio-visualizer');
    const midDiv = document.querySelector('.mid_div');

    const volumeSlider = $('volume-slider');
    const muteBtn = $('mute-btn');
    const muteIcon = muteBtn.querySelector('img');
    const playerBox = $('player-box');
    const customAudio = $('custom-audio');
    const trackTitle = $('track-title');
    const trackTime = $('track-time');
    const playPauseBtn = $('play-pause-btn');
    const playIcon = playPauseBtn.querySelector('img');
    const prevTrackBtn = $('prev-track-btn');
    const nextTrackBtn = $('next-track-btn');
    const repeatTrackBtn = $('repeat-track-btn');
    const trackProgress = $('track-progress');
    const toMusicBtn = $('to-music-btn');
    const volumeControl = document.querySelector('.volume-control');

    const mobileQuery = window.matchMedia('(max-width: 800px)'); // тот же порог, что и в CSS
    const coarsePointer = window.matchMedia('(pointer: coarse)');
    const isTouchLike = () => coarsePointer.matches || mobileQuery.matches;

    const TAU = Math.PI * 2;
    const NORMAL_MODE = 'normal-mode';

    const ICONS = {
        volume: 'Source/icons/volume.png',
        mute: 'Source/icons/volume-mute.png',
        pause: 'Source/icons/pause.png',
        play: 'Source/icons/play-button.png',
    };
    // Прогреваем иконки плеера, чтобы при первом нажатии не было мигания
    Object.values(ICONS).forEach((src) => { new Image().src = src; });

    // Треки 2 и 3 пока не загружены в Source/music — раскомментируй, когда файлы появятся.
    // Иначе «следующий трек» и автопереход после первого трека ведут в пустоту.
    const playlist = [
        { title: 'Not Like Us by Kendrick Lamar', src: 'Source/music/track1.mp3' },
        // { title: 'Track 2 - Artist', src: 'Source/music/track2.mp3' },
        // { title: 'Track 3 - Artist', src: 'Source/music/track3.mp3' },
    ];

    // Громкость хранится здесь, а не в video.volume / audio.volume: iOS Safari их игнорирует.
    // Реальная громкость — GainNode (после первого касания); без Web Audio — запасной вариант через элементы.
    let volume = 0.5;      // последняя ненулевая громкость
    let isMuted = false;
    let masterGain = null;

    let weatherMode = 'snow';
    let videoAudioFinished = false;
    let isVideoFlipped = false;
    let mouseX = 0;
    let mouseY = 0;
    let started = false;   // пока открыт экран выбора, ничего не рисуем
    let frameNo = 0;
    let isNormal = false;  // карточка в «нормальном» (не инвертированном) режиме

    // localStorage может быть недоступен (приватный режим, file://) — не роняем скрипт
    const store = {
        get(key) {
            try { return localStorage.getItem(key); } catch { return null; }
        },
        set(key, value) {
            try { localStorage.setItem(key, value); } catch { /* ignore */ }
        },
    };

    /* =====================================================================
       Уровни качества
       0 — как задумано; 1 — без размытия фона и «свечений»; 2 — минимум.
       Уровень сам понижается, если устройство стабильно не тянет ~45 fps.
       Принудительно: ?q=0 / ?q=1 / ?q=2.  Счётчик FPS: ?fps (или #fps).
       ===================================================================== */
    const params = new URLSearchParams(location.search);
    const forcedTier = params.has('q') ? Math.min(2, Math.max(0, parseInt(params.get('q'), 10) || 0)) : null;
    let tier = forcedTier ?? 0;
    root.dataset.tier = String(tier);

    const DESKTOP_SCALE = [1, 0.6, 0.35];   // доля частиц от максимума
    const TOUCH_SCALE = [0.6, 0.4, 0.25];
    const VIS_INTERVAL = [0, 33, 50];       // минимальный интервал перерисовки эквалайзера, мс
    const MAX_SPARKS = [160, 100, 40];

    const particleScale = () => (isTouchLike() ? TOUCH_SCALE : DESKTOP_SCALE)[tier];

    // Диагностика для ?fps: помогает понять, что происходит в момент «слёта» инверсии
    const diag = { err: '', ev: '', draws: 0, vfc: 0, prevDraws: 0, prevVfc: 0 };
    const stamp = (name) => { diag.ev = `${name}@${(performance.now() / 1000).toFixed(1)}s`; };

    const perf = { frames: 0, acc: 0, bad: 0, warmup: 120, hud: null, hudAcc: 0, hudFrames: 0 };

    function setTier(next) {
        tier = next;
        root.dataset.tier = String(tier);
        perf.frames = 0;
        perf.acc = 0;
        perf.bad = 0;
        perf.warmup = 90;
    }

    function monitorFrame(dt) {
        if (dt > 400 || document.hidden) {   // вернулись из фона — не считаем
            perf.frames = 0;
            perf.acc = 0;
            return;
        }

        if (perf.hud) {
            perf.hudAcc += dt;
            perf.hudFrames++;
            if (perf.hudAcc >= 500) {
                const ms = perf.hudAcc / perf.hudFrames;
                const dr = (diag.draws - diag.prevDraws) * (1000 / perf.hudAcc);
                const vf = (diag.vfc - diag.prevVfc) * (1000 / perf.hudAcc);
                diag.prevDraws = diag.draws;
                diag.prevVfc = diag.vfc;
                perf.hud.textContent =
                    `${(1000 / ms).toFixed(0)} fps · ${ms.toFixed(1)} ms · tier ${tier}\n` +
                    `draw ${dr.toFixed(0)}/s · vfc ${vf.toFixed(0)}/s · rs ${bgVideo.readyState}${bgVideo.paused ? ' PAUSED' : ''}\n` +
                    `cv ${trailCanvas.width}x${trailCanvas.height} · ${diag.ev || '-'}` +
                    (diag.err ? `\nERR ${diag.err}` : '');
                perf.hudAcc = 0;
                perf.hudFrames = 0;
            }
        }

        if (forcedTier !== null || tier >= 2) return;
        if (perf.warmup > 0) { perf.warmup--; return; }

        perf.acc += dt;
        if (++perf.frames === 90) {
            const avg = perf.acc / perf.frames;
            perf.bad = avg > 24 ? perf.bad + 1 : 0;   // >24 мс ≈ меньше 42 fps
            perf.frames = 0;
            perf.acc = 0;
            if (perf.bad >= 2) setTier(tier + 1);
        }
    }

    if (params.has('fps') || location.hash === '#fps') {
        const hud = document.createElement('div');
        hud.style.cssText =
            'position:fixed;left:6px;top:6px;z-index:20000;padding:3px 7px;border-radius:6px;' +
            'font:11px/1.3 monospace;white-space:pre;color:#3f3;background:rgba(0,0,0,.65);pointer-events:none';
        document.body.appendChild(hud);
        perf.hud = hud;
    }

    /* =====================================================================
       Геометрия карточки (кэш, чтобы не дёргать layout в каждом кадре)
       ===================================================================== */
    const geom = {
        left: 0, top: 0, width: 0, height: 0,   // border-box карточки в координатах окна
        cw: 0, ch: 0, bl: 0, bt: 0,             // padding-box (размер canvas) и толщина рамки
        radius: 0,
        mainLeft: 0, mainTop: 0, mainW: 0, mainH: 0, // область под видео
    };
    let geomDirty = true;
    let rectFrame = -1;
    let trailSizeDirty = true;

    function readRects() {
        const r = card.getBoundingClientRect();
        geom.left = r.left;
        geom.top = r.top;
        geom.width = r.width;
        geom.height = r.height;
        const m = mainContainer.getBoundingClientRect();
        geom.mainLeft = m.left;
        geom.mainTop = m.top;
        geom.mainW = m.width;
        geom.mainH = m.height;
    }

    function readGeom() {
        readRects();
        geom.cw = card.clientWidth;
        geom.ch = card.clientHeight;
        geom.bl = card.clientLeft;
        geom.bt = card.clientTop;
        geom.radius = parseFloat(getComputedStyle(card).borderRadius) || 0;
        geomDirty = false;
        trailSizeDirty = true;
    }

    // На десктопе карточка наклоняется — её прямоугольник меняется, поэтому читаем раз в кадр.
    // На телефоне наклона нет — хватает кэша.
    function ensureRects() {
        if (geomDirty) {
            readGeom();
            rectFrame = frameNo;
        } else if (!isTouchLike() && rectFrame !== frameNo) {
            readRects();
            rectFrame = frameNo;
        }
    }

    if ('ResizeObserver' in window) {
        const ro = new ResizeObserver(() => { geomDirty = true; });
        ro.observe(card);
        ro.observe(mainContainer);
    }
    window.addEventListener('resize', () => { geomDirty = true; });
    window.addEventListener('orientationchange', () => { geomDirty = true; });

    /* =====================================================================
       Экран выбора при входе
       ===================================================================== */
    const startHooks = [];

    choiceButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            videoAudioFinished = false;
            hidePlayerBox();

            // На телефонах и планшетах отдаём облегчённую версию ролика (720p/30 fps)
            const newSrc = (isTouchLike() && btn.dataset.videoMobile) || btn.dataset.video;
            isVideoFlipped = btn.dataset.flip === 'true';

            if (newSrc) {
                bgVideo.src = newSrc; // сам запускает загрузку, отдельный load() не нужен
                bgVideo.style.transform = isVideoFlipped ? 'scaleX(-1)' : 'none';
                bgVideo.play().catch((err) => console.log('Ошибка запуска видео:', err));
            }

            weatherMode = btn.dataset.weather || 'snow';

            started = true;
            perf.warmup = 120;
            startHooks.forEach((fn) => fn());

            entryOverlay.style.transition = 'opacity 0.5s ease';
            entryOverlay.style.opacity = '0';
            entryOverlay.style.pointerEvents = 'none';
            setTimeout(() => { entryOverlay.style.display = 'none'; }, 500);
        });
    });

    /* =====================================================================
       Частицы: искры за курсором, снег, дождь
       Всё рисуется «пачками» (один path и один fill на группу), а не по одной частице.
       ===================================================================== */
    const SNOW_MAX = 120;
    const RAIN_MAX = 160;
    const SNOW_BUCKETS = 4;
    const RAIN_BUCKETS = 3;

    // Цвет/толщина группы считаются по центру диапазона z
    const bucketZ = (b, n) => 0.2 + ((b + 0.5) / n) * 0.8;
    const SNOW_FILL = Array.from({ length: SNOW_BUCKETS }, (_, b) => `rgba(255, 255, 255, ${bucketZ(b, SNOW_BUCKETS) * 0.75 + 0.15})`);
    const RAIN_STROKE = Array.from({ length: RAIN_BUCKETS }, (_, b) => `rgba(200, 225, 255, ${bucketZ(b, RAIN_BUCKETS) * 0.5 + 0.15})`);
    const RAIN_WIDTH = Array.from({ length: RAIN_BUCKETS }, (_, b) => bucketZ(b, RAIN_BUCKETS) * 1.2 + 0.5);

    class Spark {
        constructor(x, y) {
            this.x = x;
            this.y = y;
            this.size = Math.random() * 2 + 1;
            this.speedX = (Math.random() - 0.5) * 3;
            this.speedY = (Math.random() - 0.5) * 3;
        }
        update() {
            this.x += this.speedX;
            this.y += this.speedY;
            this.speedY += 0.04;
            if (this.size > 0.1) this.size -= 0.06;
        }
    }

    class Snowflake {
        constructor(initial = false) {
            this.reset(initial);
        }
        reset(initial = false) {
            this.z = Math.random() * 0.8 + 0.2;
            this.bucket = Math.min(SNOW_BUCKETS - 1, Math.floor(((this.z - 0.2) / 0.8) * SNOW_BUCKETS));
            this.x = Math.random() * canvas.width;
            this.y = initial ? Math.random() * canvas.height : -15;
            this.radius = this.z * 3.5 + 1;
            this.speedY = this.z * 1.1 + 0.3;
            this.swingAngle = Math.random() * TAU;
            this.swingSpeed = Math.random() * 0.015 + 0.005;
            this.swingRadius = this.z * 1.2;
        }
        update() {
            this.y += this.speedY;
            this.swingAngle += this.swingSpeed;

            this.x += Math.sin(this.swingAngle) * this.swingRadius + mouseX * this.z * 1.2;
            this.y += mouseY * this.z * 0.5;

            if (this.y > canvas.height + 15) this.reset(false);
            if (this.x > canvas.width + 15) this.x = -15;
            if (this.x < -15) this.x = canvas.width + 15;
        }
    }

    class Raindrop {
        constructor(initial = false) {
            this.reset(initial);
        }
        reset(initial = false) {
            this.z = Math.random() * 0.8 + 0.2;
            this.bucket = Math.min(RAIN_BUCKETS - 1, Math.floor(((this.z - 0.2) / 0.8) * RAIN_BUCKETS));
            this.x = Math.random() * (canvas.width + 200) - 100;
            this.y = initial ? Math.random() * canvas.height : -30;
            this.length = this.z * 18 + 10;
            this.speedY = this.z * 14 + 10;
            this.windX = -2.5;
        }
        update() {
            this.y += this.speedY;
            this.x += this.windX + mouseX * this.z * 3;

            if (this.y > canvas.height + 30) this.reset(false);
            if (this.x > canvas.width + 100) this.x = -100;
            if (this.x < -100) this.x = canvas.width + 100;
        }
    }

    function resizeCanvas() {
        // Присваивание width/height очищает и пересоздаёт буфер — делаем только при реальном изменении
        if (canvas.width !== window.innerWidth) canvas.width = window.innerWidth;
        if (canvas.height !== window.innerHeight) canvas.height = window.innerHeight;
    }
    resizeCanvas(); // размер холста нужен ДО создания снежинок
    let resizeQueued = false;
    window.addEventListener('resize', () => {
        if (resizeQueued) return;
        resizeQueued = true;
        requestAnimationFrame(() => { resizeQueued = false; resizeCanvas(); });
    });

    const sparks = [];
    const weather = {
        snow: Array.from({ length: SNOW_MAX }, () => new Snowflake(true)),
        rain: Array.from({ length: RAIN_MAX }, () => new Raindrop(true)),
    };

    function drawSnow(list, n) {
        for (let b = 0; b < SNOW_BUCKETS; b++) {
            let any = false;
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
                const f = list[i];
                if (f.bucket !== b) continue;
                ctx.moveTo(f.x + f.radius, f.y);
                ctx.arc(f.x, f.y, f.radius, 0, TAU);
                any = true;
            }
            if (any) {
                ctx.fillStyle = SNOW_FILL[b];
                ctx.fill();
            }
        }
    }

    function drawRain(list, n) {
        ctx.lineCap = 'round';
        for (let b = 0; b < RAIN_BUCKETS; b++) {
            let any = false;
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
                const d = list[i];
                if (d.bucket !== b) continue;
                ctx.moveTo(d.x, d.y);
                ctx.lineTo(d.x + d.windX * 1.5, d.y + d.length);
                any = true;
            }
            if (any) {
                ctx.strokeStyle = RAIN_STROKE[b];
                ctx.lineWidth = RAIN_WIDTH[b];
                ctx.stroke();
            }
        }
    }

    // blur — настоящая тень (дорого, только десктоп, уровень 0); halo — дешёвое «свечение» вторым слоем;
    // none — без свечения.
    function sparkGlowMode() {
        if (tier >= 2) return 'none';
        if (tier === 1 || isTouchLike()) return 'halo';
        return 'blur';
    }

    function sparksPath(scale) {
        ctx.beginPath();
        for (const s of sparks) {
            const r = s.size * scale;
            ctx.moveTo(s.x + r, s.y);
            ctx.arc(s.x, s.y, r, 0, TAU);
        }
    }

    // Все искры — одним path и одним fill
    function drawSparks(color) {
        if (sparks.length === 0) return;
        const mode = sparkGlowMode();

        ctx.fillStyle = color;
        if (mode === 'blur') {
            ctx.save();
            ctx.shadowColor = color;
            ctx.shadowBlur = 12;
            sparksPath(1);
            ctx.fill();
            ctx.restore();
            return;
        }
        if (mode === 'halo') {
            ctx.globalAlpha = 0.22;
            sparksPath(2.4);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
        sparksPath(1);
        ctx.fill();
    }

    function addSparks(x, y, count = 2) {
        if (sparks.length >= MAX_SPARKS[tier]) return;
        for (let i = 0; i < count; i++) sparks.push(new Spark(x, y));
    }

    // Телефон: события touchmove приходят чаще кадров — запоминаем палец и рождаем искры раз в кадр
    const finger = { x: 0, y: 0, lastX: 0, lastY: 0, active: false, fresh: false };
    window.addEventListener('touchstart', (e) => {
        const t = e.touches[0];
        if (!t) return;
        finger.x = finger.lastX = t.clientX;
        finger.y = finger.lastY = t.clientY;
        finger.active = finger.fresh = true;
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
        const t = e.touches[0];
        if (!t) return;
        finger.x = t.clientX;
        finger.y = t.clientY;
        finger.fresh = true;
    }, { passive: true });
    const endTouch = () => { finger.active = false; };
    window.addEventListener('touchend', endTouch, { passive: true });
    window.addEventListener('touchcancel', endTouch, { passive: true });

    window.addEventListener('mousemove', (e) => {
        addSparks(e.clientX, e.clientY, 2);

        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        mouseX = (e.clientX - centerX) / centerX;
        mouseY = (e.clientY - centerY) / centerY;
    });

    function spawnFingerSparks() {
        if (!finger.active || !finger.fresh) return;
        finger.fresh = false;
        // 3 искры вдоль пройденного за кадр отрезка — шлейф без «дырок» при быстром движении
        for (let i = 1; i <= 3; i++) {
            const k = i / 3;
            addSparks(finger.lastX + (finger.x - finger.lastX) * k, finger.lastY + (finger.y - finger.lastY) * k, 1);
        }
        finger.lastX = finger.x;
        finger.lastY = finger.y;
    }

    function drawParticles() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const scale = particleScale();
        if (weatherMode === 'snow') {
            const list = weather.snow;
            const n = Math.round(SNOW_MAX * scale);
            for (let i = 0; i < n; i++) list[i].update();
            drawSnow(list, n);
        } else if (weatherMode === 'rain') {
            const list = weather.rain;
            const n = Math.round(RAIN_MAX * scale);
            for (let i = 0; i < n; i++) list[i].update();
            drawRain(list, n);
        }

        spawnFingerSparks();
        if (sparks.length === 0) return;

        for (const s of sparks) s.update();
        drawSparks('#ffffff');

        // Убираем «догоревшие» искры на месте, без splice в цикле
        let alive = 0;
        for (let i = 0; i < sparks.length; i++) {
            if (sparks[i].size > 0.2) sparks[alive++] = sparks[i];
        }
        sparks.length = alive;

        // Чёрные искры рисуем только внутри карточки, пока она инвертирована
        if (sparks.length > 0 && !isNormal) {
            ensureRects();
            ctx.save();
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(geom.left, geom.top, geom.width, geom.height, geom.radius);
            else ctx.rect(geom.left, geom.top, geom.width, geom.height);
            ctx.clip();
            drawSparks('#000000');
            ctx.restore();
        }
    }

    /* =====================================================================
       Наклон карточки за курсором (только мышь)
       ===================================================================== */
    const TILT_INTENSITY = 15;
    const NEAR_CARD_BUFFER = 40;

    const tiltTransform = (x, y) => `perspective(1000px) rotateX(${x}deg) rotateY(${y}deg)`;

    function resetTilt() {
        card.style.transition = 'transform 0.5s ease-out';
        card.style.transform = tiltTransform(0, 0);
    }

    function applyTilt(clientX, clientY) {
        if (window.innerWidth <= 1024 || coarsePointer.matches) {
            if (card.style.transform !== 'none') card.style.transform = 'none';
            return;
        }

        const rect = mainContainer.getBoundingClientRect();
        const offsetX = (clientX - rect.left) / rect.width - 0.5;
        const offsetY = (clientY - rect.top) / rect.height - 0.5;

        const c = card.getBoundingClientRect();
        const isNearCard =
            clientX >= c.left - NEAR_CARD_BUFFER &&
            clientX <= c.right + NEAR_CARD_BUFFER &&
            clientY >= c.top - NEAR_CARD_BUFFER &&
            clientY <= c.bottom + NEAR_CARD_BUFFER;

        if (isNearCard) {
            card.style.transition = 'transform 0.1s linear';
            card.style.transform = tiltTransform(-offsetY * 2 * TILT_INTENSITY, offsetX * 2 * TILT_INTENSITY);
        } else {
            resetTilt();
        }
    }

    mainContainer.addEventListener('mousemove', (e) => applyTilt(e.clientX, e.clientY));
    mainContainer.addEventListener('mouseleave', resetTilt);

    /* =====================================================================
       Шлейф за курсором (видео сквозь маску) и волна инверсии по клику

       backdrop-filter никогда не включается/выключается на лету (Safari пересоздаёт его с задержкой).
       Canvas перерисовывается только при новом кадре видео или изменении маски.
       ===================================================================== */
    const trail = (function initTrail() {
        let tCtx = trailCanvas.getContext('2d');

        // На телефонах Safari нестабильно держит backdrop-filter над живым видео: эффект пропадает
        // при любой перерисовке внутри карточки и возвращается с задержкой. Поэтому там инверсию
        // с размытием рисуем сами в canvas, а backdrop-filter отключаем (см. data-inv в CSS).
        const canvasInvert = isTouchLike();
        root.dataset.inv = canvasInvert ? 'canvas' : 'css';

        // Вложенные слои внутри карточки (backdrop-filter и canvas) в Safari на iPhone иногда
        // перестают отображаться, хотя рисование идёт. Поэтому canvas выносим из карточки:
        // он становится соседним слоем прямо под ней и позиционируется по её размерам.
        if (canvasInvert) {
            card.parentNode.insertBefore(trailCanvas, card);
            trailCanvas.classList.add('trail-outside');
        }

        // Safari при drawImage(video) игнорирует режимы композиции (source-in и т.п.) и рисует видео
        // целиком, поэтому «видео сквозь маску» делаем так: маска рисуется в отдельный canvas,
        // видео — в слой целиком (обычным source-over), а маска применяется к слою
        // через destination-in уже как КАРТИНКА (canvas -> canvas), без участия видео.
        const maskCanvas = document.createElement('canvas');
        const mCtx = maskCanvas.getContext('2d');
        const layer = document.createElement('canvas');   // «нормальное» видео, вырезанное по маске
        const lCtx = layer.getContext('2d');
        // Размытие фона: пирамида 1/2 -> 1/4 -> 1/8 и обратно, каждый шаг ровно в 2 раза —
        // так билинейная интерполяция даёт плавный градиент, а не крупные «пиксели»
        const blur = [0, 1, 2].map(() => {
            const cv = document.createElement('canvas');
            return { cv, c: cv.getContext('2d') };
        });
        let ratio = 1;

        const LINE_THICKNESS = 4;
        const TAPER_LENGTH = 18;      // сколько точек хвоста заострять
        const MAX_POINTS = 150;
        const MIN_STEP = 2;           // минимальный сдвиг мыши для новой точки, px
        const REWIND_EVERY = 10000;   // раз в 10 с хвост «убегает»
        const WAVE_EASING = 0.07;
        const BLUR_DIV = 3;      // во сколько раз уменьшаем картинку перед размытием
        const BLUR_MARGIN = 14;  // поля вокруг карточки, CSS px
        const BLUR_TAPS = 9;     // сколько сдвинутых копий усредняем в каждом проходе (±4 px рабочего размера)
        const TINT = 'rgba(0, 0, 0, 0.25)'; // тот же полупрозрачный фон, что у карточки

        const points = [];
        let isRewinding = false;
        let maskDirty = true;   // маска изменилась
        let videoDirty = true;  // в видео пришёл новый кадр
        let painted = false;    // (режим css) на canvas что-то нарисовано
        const wave = { active: false, x: 0, y: 0, radius: 0, targetRadius: 0 };

        // Перерисовываем только когда у видео появился новый кадр (а не 60 раз в секунду при 30-fps ролике)
        const videoFrameAware = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
        if (videoFrameAware) {
            const onFrame = () => {
                diag.vfc++;
                videoDirty = true;
                bgVideo.requestVideoFrameCallback(onFrame);
                // На телефоне рисуем прямо здесь: иначе картинка в карточке выходит на кадр позже самого видео
                if (canvasInvert && started && bgVideo.readyState >= 2) {
                    try {
                        ensureRects();
                        syncCanvasSize();
                        draw();
                    } catch (e) { diag.err = 'vfc: ' + (e && e.message); }
                }
            };
            bgVideo.requestVideoFrameCallback(onFrame);
        }

        function syncCanvasSize() {
            if (!trailSizeDirty) return;
            trailSizeDirty = false;

            if (canvasInvert) {
                const st = trailCanvas.style;
                st.left = `${geom.left + geom.bl}px`;
                st.top = `${geom.top + geom.bt}px`;
                st.width = `${geom.cw}px`;
                st.height = `${geom.ch}px`;
                st.borderRadius = `${Math.max(0, geom.radius - geom.bl)}px`;
            }

            const r = canvasInvert ? Math.min(window.devicePixelRatio || 1, 2) : 1;
            const w = Math.round(geom.cw * r);
            const h = Math.round(geom.ch * r);
            if (trailCanvas.width === w && trailCanvas.height === h && r === ratio) return;

            ratio = r;
            trailCanvas.width = w;
            trailCanvas.height = h;
            tCtx.setTransform(r, 0, 0, r, 0, 0); // дальше рисуем в CSS-пикселях

            maskCanvas.width = layer.width = w;
            maskCanvas.height = layer.height = h;
            mCtx.setTransform(r, 0, 0, r, 0, 0);
            lCtx.setTransform(r, 0, 0, r, 0, 0);

            if (canvasInvert) {
                // рабочий размер размытия: 1/3 карточки + поля по краям (чтобы сдвиги не оголяли края)
                blur.forEach((b) => {
                    b.cv.width = Math.max(8, Math.round((geom.cw + 2 * BLUR_MARGIN) / BLUR_DIV));
                    b.cv.height = Math.max(8, Math.round((geom.ch + 2 * BLUR_MARGIN) / BLUR_DIV));
                    b.c.imageSmoothingEnabled = true;
                });
            }
            maskDirty = true;
        }

        // Клик по карточке (кроме кнопок и ссылок) -> волна инверсии
        card.addEventListener('click', (e) => {
            if (e.target.closest('.buttons, a, button, .player-controls')) return;

            geomDirty = true;
            ensureRects();
            syncCanvasSize();

            wave.x = e.clientX - geom.left - geom.bl;
            wave.y = e.clientY - geom.top - geom.bt;

            // Радиус до самого дальнего угла карточки
            const maxRadius = Math.hypot(
                Math.max(wave.x, geom.cw - wave.x),
                Math.max(wave.y, geom.ch - wave.y)
            ) + 10;

            wave.active = !wave.active;
            wave.targetRadius = wave.active ? maxRadius : 0;
            isNormal = wave.active;
            card.classList.toggle(NORMAL_MODE, wave.active);
            maskDirty = true;
            stamp('click');
            healSoon();
        });

        // pointermove + getCoalescedEvents ловят все промежуточные точки при резком движении
        card.addEventListener('pointermove', (e) => {
            // Волна уже накрыла карточку — шлейф всё равно не виден
            if (wave.active && wave.radius === wave.targetRadius) return;
            ensureRects();

            const originX = geom.left + geom.bl;
            const originY = geom.top + geom.bt;
            let events = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
            if (!events || events.length === 0) events = [e];

            for (const ev of events) {
                const x = ev.clientX - originX;
                const y = ev.clientY - originY;
                const last = points[points.length - 1];

                if (!last || last.break || Math.hypot(x - last.x, y - last.y) >= MIN_STEP) {
                    points.push({ x, y, break: false });
                }
            }

            if (points.length > MAX_POINTS) points.splice(0, points.length - MAX_POINTS);
            maskDirty = true;
        });

        // Метка разрыва при выходе мыши за карточку, чтобы линии не склеивались
        card.addEventListener('pointerleave', () => {
            if (points.length > 0) points[points.length - 1].break = true;
        });

        setInterval(() => {
            if (points.length > 0) isRewinding = true;
        }, REWIND_EVERY);

        function drawMask(c) {
            c.save();
            c.fillStyle = '#ffffff';
            c.strokeStyle = '#ffffff';
            c.lineCap = 'round';
            c.lineJoin = 'round';

            if (wave.radius > 0.5) {
                c.beginPath();
                c.arc(wave.x, wave.y, wave.radius, 0, TAU);
                c.fill();
            }

            // Гладкая кривая Безье по серединам отрезков — без углов
            const n = points.length;
            if (n > 1) {
                const taper = Math.min(TAPER_LENGTH, n);
                const segment = (i) => {
                    const p0 = points[i];
                    const p1 = points[i + 1];
                    const prev = i > 0 && !points[i - 1].break ? points[i - 1] : p0;
                    return { p0, p1, prev };
                };

                // Заострённый хвост: у каждого отрезка своя толщина — рисуем по одному (их немного)
                for (let i = 0; i < n - 1 && i < taper; i++) {
                    if (points[i].break) continue;
                    const { p0, p1, prev } = segment(i);
                    c.lineWidth = Math.max(0.5, LINE_THICKNESS * ((i + 1) / taper));
                    c.beginPath();
                    c.moveTo((prev.x + p0.x) / 2, (prev.y + p0.y) / 2);
                    c.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
                    c.stroke();
                }

                // Остальная линия одной толщины — один path и один stroke вместо сотни
                c.lineWidth = LINE_THICKNESS;
                c.beginPath();
                let open = false;
                for (let i = taper; i < n - 1; i++) {
                    if (points[i].break) { open = false; continue; }
                    const { p0, p1, prev } = segment(i);
                    if (!open) {
                        c.moveTo((prev.x + p0.x) / 2, (prev.y + p0.y) / 2);
                        open = true;
                    }
                    c.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
                }
                c.stroke();
            }

            c.restore();
        }

        // Где видео (как object-fit: cover) лежит в координатах canvas карточки, CSS-пиксели
        function coverRect() {
            const vw = geom.mainW || window.innerWidth;
            const vh = geom.mainH || window.innerHeight;
            const videoAspect = bgVideo.videoWidth / bgVideo.videoHeight;
            let w, h, x, y;

            if (vw / vh > videoAspect) {
                w = vw;
                h = vw / videoAspect;
                x = 0;
                y = (vh - h) / 2;
            } else {
                h = vh;
                w = vh * videoAspect;
                x = (vw - w) / 2;
                y = 0;
            }

            // сдвиг на положение canvas (padding-box карточки) внутри области видео
            return {
                x: x - (geom.left + geom.bl - geom.mainLeft),
                y: y - (geom.top + geom.bt - geom.mainTop),
                w,
                h,
            };
        }

        // width — ширина целевого холста в тех же единицах, что и rect (нужна для зеркала)
        function drawVideo(c, rect, width) {
            if (isVideoFlipped) {
                c.save();
                c.translate(width, 0);
                c.scale(-1, 1);
                c.drawImage(bgVideo, width - rect.x - rect.w, rect.y, rect.w, rect.h);
                c.restore();
            } else {
                c.drawImage(bgVideo, rect.x, rect.y, rect.w, rect.h);
            }
        }

        // Фон карточки в режиме canvas: видео -> размытие -> инверсия -> лёгкое затемнение
        function drawInvertedBackdrop(rect) {
            const w = geom.cw;
            const h = geom.ch;

            if (tier >= 2) {
                tCtx.fillStyle = '#c8c8c8'; // минимум: плоская светлая заливка
                tCtx.fillRect(0, 0, w, h);
                return;
            }

            if (tier === 0) {
                // Размытие без увеличения мелкой картинки в разы (Safari делает это ступеньками):
                // 1) видео -> 1/3 размера, 2) усредняем сдвинутые копии по горизонтали,
                // 3) то же по вертикали, 4) растягиваем в 3 раза, усредняя 4 копии со сдвигом в ~1 px.
                const [b1, b2, b3] = blur;
                const bw = b1.cv.width;
                const bh = b1.cv.height;
                const k = bw / (w + 2 * BLUR_MARGIN);
                drawVideo(b1.c, { x: (rect.x + BLUR_MARGIN) * k, y: (rect.y + BLUR_MARGIN) * k, w: rect.w * k, h: rect.h * k }, bw);

                const half = (BLUR_TAPS - 1) / 2;
                for (let i = 0; i < BLUR_TAPS; i++) {
                    b2.c.globalAlpha = 1 / (i + 1);                 // бегущее среднее
                    b2.c.drawImage(b1.cv, i - half, 0);
                }
                b2.c.globalAlpha = 1;
                for (let i = 0; i < BLUR_TAPS; i++) {
                    b3.c.globalAlpha = 1 / (i + 1);
                    b3.c.drawImage(b2.cv, 0, i - half);
                }
                b3.c.globalAlpha = 1;

                const fx = [-0.6, 0.6, -0.6, 0.6];
                const fy = [-0.6, -0.6, 0.6, 0.6];
                tCtx.imageSmoothingEnabled = true;
                for (let i = 0; i < 4; i++) {
                    tCtx.globalAlpha = 1 / (i + 1);
                    tCtx.drawImage(b3.cv, -BLUR_MARGIN + fx[i], -BLUR_MARGIN + fy[i], w + 2 * BLUR_MARGIN, h + 2 * BLUR_MARGIN);
                }
                tCtx.globalAlpha = 1;
            } else {
                drawVideo(tCtx, rect, w); // уровень 1: без размытия
            }

            // белый в режиме difference = инверсия цвета
            tCtx.globalCompositeOperation = 'difference';
            tCtx.fillStyle = '#ffffff';
            tCtx.fillRect(0, 0, w, h);
            tCtx.globalCompositeOperation = 'source-over';

            tCtx.fillStyle = TINT;
            tCtx.fillRect(0, 0, w, h);
        }

        // Обычное видео, вырезанное по маске (волна + шлейф), готовое слоем в layer
        function renderMaskedVideo(rect, w, h) {
            mCtx.clearRect(0, 0, w, h);
            drawMask(mCtx);

            lCtx.globalCompositeOperation = 'source-over';
            drawVideo(lCtx, rect, w);                    // видео целиком, обычным способом
            lCtx.globalCompositeOperation = 'destination-in';
            lCtx.drawImage(maskCanvas, 0, 0, w, h);      // маска как картинка — работает везде
            lCtx.globalCompositeOperation = 'source-over';
        }

        function draw() {
            if (!bgVideo.videoWidth || trailCanvas.width === 0) return;
            const w = geom.cw;
            const h = geom.ch;
            const rect = coverRect();

            if (canvasInvert) {
                const covered = wave.active && wave.radius === wave.targetRadius;

                if (covered) {
                    // Волна накрыла всю карточку — просто обычное видео, без лишних слоёв
                    drawVideo(tCtx, rect, w);
                } else {
                    drawInvertedBackdrop(rect);

                    if (wave.radius > 0.5 || points.length > 1) {
                        renderMaskedVideo(rect, w, h);
                        tCtx.drawImage(layer, 0, 0, w, h);
                    }
                }
            } else {
                // Десктоп: инверсию делает backdrop-filter, здесь только «нормальное» видео в маске
                renderMaskedVideo(rect, w, h);
                tCtx.clearRect(0, 0, w, h);
                tCtx.drawImage(layer, 0, 0, w, h);
            }

            diag.draws++;
            painted = true;
            maskDirty = false;
            videoDirty = !videoFrameAware; // без rVFC считаем, что кадр всегда новый
        }

        // Safari на iPhone иногда на несколько секунд перестаёт показывать слой с этим canvas,
        // хотя рисование идёт (счётчик draw/s не падает). Лечим заменой на НОВЫЙ элемент canvas:
        // браузер создаёт для него слой заново. Рисуем сразу же, чтобы не было мигания.
        function kick() {
            if (!canvasInvert) return;
            const fresh = trailCanvas.cloneNode(false);
            fresh.removeAttribute('width');
            fresh.removeAttribute('height');
            trailCanvas.parentNode.replaceChild(fresh, trailCanvas);
            trailCanvas = fresh;
            tCtx = trailCanvas.getContext('2d');
            ratio = 0;
            geomDirty = true;
            ensureRects();
            syncCanvasSize();
            maskDirty = true;
            draw();
            stamp('heal');
        }

        // Серия «лечений» после касания: потеря слоя длится до нескольких секунд
        const HEAL_AT = [60, 300, 800, 1600, 2800, 4500, 6500];
        let healTimers = [];
        function healSoon() {
            healTimers.forEach(clearTimeout);
            healTimers = HEAL_AT.map((ms) => setTimeout(kick, ms));
        }
        frame.heal = healSoon;
        return frame;

        function frame() {
            if (bgVideo.readyState < 2) return;

            ensureRects();
            syncCanvasSize();

            if (Math.abs(wave.targetRadius - wave.radius) > 0.5) {
                wave.radius += (wave.targetRadius - wave.radius) * WAVE_EASING;
                maskDirty = true;
            } else if (wave.radius !== wave.targetRadius) {
                wave.radius = wave.targetRadius;
                maskDirty = true;
            }

            if (isRewinding) {
                // Стираем по 6+ точек за кадр, чтобы хвост убегал быстро и плавно
                points.splice(0, Math.max(6, Math.ceil(points.length / 20)));
                if (points.length === 0) isRewinding = false;
                maskDirty = true;
            }

            if (!canvasInvert && points.length === 0 && wave.radius <= 0.5) {
                // Десктоп: пустой canvas не трогаем каждый кадр — достаточно один раз стереть
                if (painted) {
                    tCtx.clearRect(0, 0, geom.cw, geom.ch);
                    painted = false;
                }
                return;
            }

            if (maskDirty || videoDirty) draw();
        }
    })();

    /* =====================================================================
       Глитч-анимация текста био
       ===================================================================== */
    (function initBioGlitch() {
        const originalText = bioElement.textContent;
        bioElement.textContent = originalText;
        const textNode = bioElement.firstChild; // правим один текстовый узел — без пересоздания разметки
        const chars = originalText.split('');
        const weirdChars = 'a8F$k9#Lm2@pQ7!xZ4&vN';
        const TICK_MS = 45;   // было 30 мс по 0.5 символа — та же скорость, но на треть реже перерисовка
        const STEP = 0.75;
        let timer = null;
        let isAnimating = false;

        const randomChar = () => weirdChars[Math.floor(Math.random() * weirdChars.length)];

        // scrambleBelow = true  -> «портим» буквы слева от курсора (текст рассыпается)
        // scrambleBelow = false -> «портим» буквы справа от курсора (текст собирается)
        function run(scrambleBelow, onDone) {
            let iteration = 0;

            timer = setInterval(() => {
                let out = '';
                for (let i = 0; i < chars.length; i++) {
                    const ch = chars[i];
                    out += ch === ' ' || ch === '\n' ? ch : ((i < iteration) === scrambleBelow ? randomChar() : ch);
                }
                textNode.nodeValue = out;

                if (iteration >= originalText.length) {
                    clearInterval(timer);
                    onDone();
                }

                iteration += STEP;
            }, TICK_MS);
        }

        function decode() {
            run(false, () => {
                textNode.nodeValue = originalText;
                isAnimating = false;
            });
        }

        function playFullGlitch() {
            if (!started || document.hidden || isAnimating) return;
            isAnimating = true;
            clearInterval(timer);
            run(true, () => setTimeout(decode, 250));
        }

        startHooks.push(() => setTimeout(playFullGlitch, 300));
        bioElement.addEventListener('mouseenter', playFullGlitch);
        setInterval(playFullGlitch, 8000);
    })();

    /* =====================================================================
       Печатающийся заголовок вкладки
       ===================================================================== */
    (function initTabTitle() {
        const text = '@Nopix';
        const EMPTY_TITLE = '\u2800'; // невидимый символ, чтобы браузер не показывал адрес файла
        let index = 0;
        let isDeleting = false;

        function tick() {
            document.title = text.substring(0, index) || EMPTY_TITLE;

            let delay = 250; // печатаем

            if (!isDeleting) {
                index++;
                if (index > text.length) {
                    isDeleting = true;
                    delay = 1500; // пауза на полном слове
                }
            } else {
                index--;
                delay = 150; // стираем быстрее
                if (index === 0) {
                    isDeleting = false;
                    delay = 500; // пауза на пустой вкладке
                }
            }

            setTimeout(tick, delay);
        }
        tick();
    })();

    /* =====================================================================
       Аудио-визуализатор в стиле CAVA
       ===================================================================== */
    const visualizerFrame = (function initVisualizer() {
        const vCtx = visCanvas.getContext('2d');
        const GAP = 2;
        const MIN_BIN = 2;
        const MAX_BIN = 135;

        // Динамика: громкая музыка раньше упиралась в потолок и давала сплошную «стену».
        // Теперь чувствительность подстраивается под громкость трека, а кривая добавляет контраст.
        const GAIN_DECAY = 0.995; // как быстро возвращается чувствительность после громкого места
        const MIN_GAIN = 0.45;    // не усиливаем тишину сильнее, чем примерно в 2 раза
        const CURVE = 1.4;        // >1: тихие частоты ниже, пики выразительнее

        let audioCtx = null;
        let analyser = null;
        let dataArray = null;
        let isVideoConnected = false;
        let isMp3Connected = false;

        // Размер холста в CSS-пикселях (обновляется через ResizeObserver, без чтения layout в кадре)
        let cssW = midDiv.clientWidth;
        let cssH = midDiv.clientHeight;
        let dpr = 1;
        let sizeDirty = true;

        // Значения, зависящие только от числа столбцов, считаем один раз, а не в каждом кадре
        let barCount = 0;
        let smoothBars = null;
        let rawValues = null;
        let binLow = null;
        let binFrac = null;
        let tilt = null;
        let gain = MIN_GAIN;

        let lastDraw = 0;
        let lastKey = '';
        let settled = false; // столбики опустились и ничего не играет — перерисовывать нечего

        if ('ResizeObserver' in window) {
            new ResizeObserver(() => {
                cssW = midDiv.clientWidth;
                cssH = midDiv.clientHeight;
                sizeDirty = true;
            }).observe(midDiv);
        }

        function setupBars(count) {
            barCount = count;
            smoothBars = new Float32Array(count);
            rawValues = new Float32Array(count);
            binLow = new Uint16Array(count);
            binFrac = new Float32Array(count);
            tilt = new Float32Array(count);

            for (let i = 0; i < count; i++) {
                const t = Math.pow(i / (count - 1), 0.75);
                const exactBin = MIN_BIN + t * (MAX_BIN - MIN_BIN);
                binLow[i] = Math.floor(exactBin);
                binFrac[i] = exactBin - binLow[i];
                tilt[i] = 0.9 + (i / (count - 1)) * 0.45; // у высоких частот меньше энергии
            }
        }

        function applySize() {
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const w = Math.round(cssW * ratio);
            const h = Math.round(cssH * ratio);
            if (visCanvas.width !== w || visCanvas.height !== h) {
                visCanvas.width = w;
                visCanvas.height = h;
            }
            dpr = ratio;
            vCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
            sizeDirty = false;
            lastKey = '';
        }

        function connectAudioSources() {
            try {
                if (!audioCtx) {
                    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
                    audioCtx = new AudioContextClass();
                    analyser = audioCtx.createAnalyser();
                    analyser.fftSize = 1024;
                    analyser.smoothingTimeConstant = 0.65;
                    analyser.minDecibels = -90;
                    analyser.maxDecibels = -20;
                    analyser.connect(audioCtx.destination);
                    dataArray = new Uint8Array(analyser.frequencyBinCount);

                    // источники -> gain (громкость) -> analyser -> выход
                    masterGain = audioCtx.createGain();
                    masterGain.connect(analyser);
                    applyVolume();
                }

                if (audioCtx.state === 'suspended') audioCtx.resume();

                // Видео и MP3-плеер подключаем независимо друг от друга
                if (!isVideoConnected) {
                    audioCtx.createMediaElementSource(bgVideo).connect(masterGain);
                    isVideoConnected = true;
                }
                if (!isMp3Connected) {
                    audioCtx.createMediaElementSource(customAudio).connect(masterGain);
                    isMp3Connected = true;
                }
            } catch (err) {
                console.warn('Ошибка подключения аудио:', err);
            }
        }

        // Будим звук при любом действии и при старте любого трека/видео.
        // Когда всё уже подключено и контекст работает, обработчик почти ничего не делает.
        const wake = () => {
            if (audioCtx && audioCtx.state === 'running' && isVideoConnected && isMp3Connected) return;
            connectAudioSources();
        };
        ['click', 'pointerdown', 'keydown', 'touchstart'].forEach((evt) => {
            window.addEventListener(evt, wake, { capture: true, passive: true });
        });
        bgVideo.addEventListener('play', connectAudioSources);
        customAudio.addEventListener('play', connectAudioSources);

        return function frame(now) {
            if (sizeDirty) applySize();
            if (!cssW || !cssH) return;

            if (VIS_INTERVAL[tier] && now - lastDraw < VIS_INTERVAL[tier]) return;

            // На узком экране столбики чуть шире — иначе они сливаются в штриховку
            const pitch = cssW < 400 ? 6 : 5;
            const count = Math.max(10, Math.floor((cssW + GAP) / pitch));
            if (count !== barCount) setupBars(count);

            const barColor = isNormal ? '#ffffff' : '#000000';
            const glowColor = isNormal ? '#ffffff' : '#07b9ff';
            const useGlow = tier === 0;

            const isVideoSound = !bgVideo.paused && !bgVideo.muted;
            const isMp3Sound = !customAudio.paused && !customAudio.muted;
            const isPlaying = analyser && dataArray && (isVideoSound || isMp3Sound);

            // Тишина и все столбики уже внизу — холст не трогаем, пока не изменится цвет/размер
            const key = `${barColor}|${cssW}|${cssH}|${dpr}|${useGlow}`;
            if (!isPlaying && settled && key === lastKey) return;
            lastKey = key;
            lastDraw = now;

            if (isPlaying) {
                analyser.getByteFrequencyData(dataArray);
                const lastBin = dataArray.length - 1;
                let frameMax = 0;

                for (let i = 0; i < count; i++) {
                    const low = binLow[i];
                    const high = Math.min(lastBin, low + 1);
                    const frac = binFrac[i];
                    const v = ((dataArray[low] * (1 - frac) + dataArray[high] * frac) / 255) * tilt[i];
                    rawValues[i] = v;
                    if (v > frameMax) frameMax = v;
                }

                // Автоматическая чувствительность: быстро реагируем на рост громкости, медленно возвращаемся
                gain = Math.max(frameMax, gain * GAIN_DECAY, MIN_GAIN);

                for (let i = 0; i < count; i++) {
                    rawValues[i] = Math.pow(Math.min(1, rawValues[i] / gain), CURVE);
                }
            } else {
                rawValues.fill(0);
                gain = Math.max(gain * GAIN_DECAY, MIN_GAIN);
            }

            const maxBarHeight = cssH * 0.88;
            const barWidth = (cssW - GAP * (count - 1)) / count;
            const rounded = barWidth >= 3 && !!vCtx.roundRect;
            let maxValue = 0;

            vCtx.clearRect(0, 0, cssW, cssH);
            vCtx.fillStyle = barColor;
            if (useGlow) {
                vCtx.shadowColor = glowColor;
                vCtx.shadowBlur = 6;
            } else {
                vCtx.shadowBlur = 0;
            }

            // Все столбики — одним path и одним fill (тень считается один раз, а не на каждый столбик)
            vCtx.beginPath();
            for (let i = 0; i < count; i++) {
                const prev = rawValues[Math.max(0, i - 1)];
                const next = rawValues[Math.min(count - 1, i + 1)];
                const target = prev * 0.25 + rawValues[i] * 0.5 + next * 0.25;

                // Быстро растём, медленно падаем
                smoothBars[i] += (target - smoothBars[i]) * (target > smoothBars[i] ? 0.6 : 0.18);
                if (smoothBars[i] > maxValue) maxValue = smoothBars[i];

                const barHeight = Math.max(2, Math.min(1, smoothBars[i]) * maxBarHeight);
                const x = i * (barWidth + GAP);
                const y = cssH - barHeight;
                if (rounded) vCtx.roundRect(x, y, barWidth, barHeight, Math.min(2, barWidth / 2));
                else vCtx.rect(x, y, barWidth, barHeight);
            }
            vCtx.fill();

            settled = !isPlaying && maxValue < 0.003;
        };
    })();

    /* =====================================================================
       Главный цикл: один requestAnimationFrame вместо трёх
       ===================================================================== */
    let prevTs = 0;
    function mainLoop(now) {
        requestAnimationFrame(mainLoop);
        if (!started) { prevTs = now; return; }

        frameNo++;
        monitorFrame(now - prevTs);
        prevTs = now;

        try { drawParticles(); } catch (e) { diag.err = 'particles: ' + (e && e.message); }
        try { trail(); } catch (e) { diag.err = 'trail: ' + (e && e.message); }
        try { visualizerFrame(now); } catch (e) { diag.err = 'vis: ' + (e && e.message); }
    }
    requestAnimationFrame(mainLoop);

    /* =====================================================================
       MP3-плеер и источник звука (видео / музыка)
       ===================================================================== */
    let currentTrackIndex = 0;
    let isTrackRepeat = false;
    let autoSwitchDone = false; // автопереход на музыку после 1-го круга видео — только один раз

    function formatTime(sec) {
        if (isNaN(sec)) return '0:00';
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    }

    function loadTrack(index, autoPlay = true) {
        if (playlist.length === 0) return;
        currentTrackIndex = (index + playlist.length) % playlist.length;
        const track = playlist[currentTrackIndex];

        customAudio.src = track.src;
        trackTitle.textContent = track.title;
        trackProgress.value = 0;
        trackTime.textContent = '0:00 / 0:00';

        if (autoPlay) {
            customAudio.play()
                .then(() => { playIcon.src = ICONS.pause; })
                .catch(() => {});
        }
    }

    function showPlayerBox() {
        playerBox.classList.add('visible');
        card.classList.add('has-player');

        if (customAudio.getAttribute('src')) {
            // трек уже загружался раньше — продолжаем с того же места
            customAudio.play()
                .then(() => { playIcon.src = ICONS.pause; })
                .catch(() => {});
        } else {
            loadTrack(currentTrackIndex, true);
        }
    }

    function hidePlayerBox() {
        playerBox.classList.remove('visible');
        card.classList.remove('has-player');

        customAudio.pause();
        playIcon.src = ICONS.play;
    }

    /* ---------- состояние громкости ----------
       Флаг videoAudioFinished означает «включена музыка» (звук видео при этом всегда выключен). */
    // Пишем свойства медиа-элементов только если они реально меняются:
    // лишние присваивания volume/muted у <video> заставляют Safari перестраивать его слой.
    const setProp = (el, key, value) => { if (el[key] !== value) el[key] = value; };

    function applyVolume() {
        const level = isMuted ? 0 : volume;
        if (masterGain) {
            if (masterGain.gain.value !== level) masterGain.gain.value = level;
            setProp(bgVideo, 'volume', 1);
            setProp(customAudio, 'volume', 1);
            setProp(bgVideo, 'muted', videoAudioFinished);
            setProp(customAudio, 'muted', false);
        } else {
            setProp(bgVideo, 'volume', level);
            setProp(customAudio, 'volume', level);
            setProp(bgVideo, 'muted', videoAudioFinished || level === 0);
            setProp(customAudio, 'muted', level === 0);
        }
    }

    function updateVolumeIcon() {
        const showMute = isMuted || volume === 0;

        const nextIcon = showMute ? ICONS.mute : ICONS.volume;
        if (muteIcon.getAttribute('src') !== nextIcon) {
            muteIcon.src = nextIcon;
            muteIcon.alt = showMute ? 'Mute' : 'Vol';
        }
    }

    function syncSlider() {
        volumeSlider.value = isMuted ? 0 : volume;
    }

    function updateSourceButton() {
        const text = videoAudioFinished ? 'Переключить на звук видео' : 'Переключить на музыку';
        toMusicBtn.title = text;
        toMusicBtn.setAttribute('aria-label', text);
    }

    // on = true — музыка, on = false — звук видео
    function setMusicMode(on) {
        if (on === videoAudioFinished) return;
        videoAudioFinished = on;

        applyVolume();
        if (on) showPlayerBox();
        else hidePlayerBox();

        syncSlider();
        updateVolumeIcon();
        updateSourceButton();
    }

    // Видео крутится штатным loop (плавнее, чем ручной перезапуск по 'ended').
    // После 1-го круга звук сам переходит на музыку (один раз): круг определяем по скачку currentTime назад.
    // Дальше источник меняется только кнопкой.
    bgVideo.loop = true;
    let lastVideoTime = 0;
    bgVideo.addEventListener('loadstart', () => { lastVideoTime = 0; });
    bgVideo.addEventListener('timeupdate', () => {
        const t = bgVideo.currentTime;
        if (!autoSwitchDone && t + 0.5 < lastVideoTime) {
            autoSwitchDone = true;
            setMusicMode(true);
        }
        lastVideoTime = t;
    });

    /* =====================================================================
       Громкость
       ===================================================================== */
    (function initVolume() {
        const savedVol = store.get('siteVolume');
        const savedVolume = savedVol !== null ? parseFloat(savedVol) : 0.5;

        volume = savedVolume > 0 ? savedVolume : 0.5;
        isMuted = store.get('siteMuted') === 'true' || savedVolume === 0;

        applyVolume();
        syncSlider();
        updateVolumeIcon();
        updateSourceButton();

        // После любого касания блока громкости запускаем «лечение» слоя карточки
        const kickAfterTouch = () => { stamp('vol-end'); trail.heal(); };
        ['pointerup', 'pointercancel', 'touchend', 'change'].forEach((evt) => {
            volumeControl.addEventListener(evt, kickAfterTouch, { passive: true });
        });

        volumeSlider.addEventListener('input', (e) => {
            stamp('vol-input');
            const val = parseFloat(e.target.value);

            if (val > 0) {
                volume = val;
                store.set('siteVolume', val);
            }
            isMuted = val === 0;
            store.set('siteMuted', isMuted);

            applyVolume();
            updateVolumeIcon();
        });

        muteBtn.addEventListener('click', () => {
            // На телефоне нажатие на иконку открывает/закрывает ползунок (mute — перетаскиванием в 0)
            if (mobileQuery.matches) {
                volumeControl.classList.toggle('open');
                return;
            }

            isMuted = !isMuted;
            store.set('siteMuted', isMuted);
            if (!isMuted) store.set('siteVolume', volume);

            applyVolume();
            syncSlider();
            updateVolumeIcon();
        });
    })();

    // Нажатие в любом месте вне громкости закрывает выехавший ползунок
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.volume-control')) volumeControl.classList.remove('open');
    }, true);

    /* =====================================================================
       Кнопки и прогресс MP3-плеера
       ===================================================================== */
    // Клик по плееру не должен запускать волну инверсии
    playerBox.addEventListener('click', (e) => e.stopPropagation());

    // Переключатель источника звука: видео <-> музыка
    toMusicBtn.addEventListener('click', () => {
        autoSwitchDone = true; // ручной выбор важнее автоперехода после 1-го круга
        setMusicMode(!videoAudioFinished);
    });

    playPauseBtn.addEventListener('click', () => {
        if (customAudio.paused) {
            customAudio.play();
            playIcon.src = ICONS.pause;
        } else {
            customAudio.pause();
            playIcon.src = ICONS.play;
        }
    });

    prevTrackBtn.addEventListener('click', () => loadTrack(currentTrackIndex - 1, true));
    nextTrackBtn.addEventListener('click', () => loadTrack(currentTrackIndex + 1, true));

    repeatTrackBtn.addEventListener('click', () => {
        isTrackRepeat = !isTrackRepeat;
        repeatTrackBtn.classList.toggle('active', isTrackRepeat);
    });

    customAudio.addEventListener('ended', () => {
        if (isTrackRepeat) {
            customAudio.currentTime = 0;
            customAudio.play();
        } else {
            loadTrack(currentTrackIndex + 1, true);
        }
    });

    customAudio.addEventListener('timeupdate', () => {
        if (customAudio.duration) {
            trackProgress.value = (customAudio.currentTime / customAudio.duration) * 100;
            trackTime.textContent = `${formatTime(customAudio.currentTime)} / ${formatTime(customAudio.duration)}`;
        }
    });

    trackProgress.addEventListener('input', (e) => {
        if (customAudio.duration) {
            customAudio.currentTime = (e.target.value / 100) * customAudio.duration;
        }
    });
})();
