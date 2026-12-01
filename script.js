'use strict';

(() => {
    /* =====================================================================
       DOM и общее состояние
       ===================================================================== */
    const $ = (id) => document.getElementById(id);

    const canvas = $('particles');
    const ctx = canvas.getContext('2d');
    const card = document.querySelector('.sub-5-div');
    const mainContainer = document.querySelector('.main_div');
    const bgVideo = document.querySelector('.bg-video');
    const entryOverlay = $('entry-overlay');
    const choiceButtons = document.querySelectorAll('.choice-btn');
    const bioElement = $('bio-text');
    const trailCanvas = $('trail-canvas');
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

    const TAU = Math.PI * 2;
    const NORMAL_MODE = 'normal-mode';

    const ICONS = {
        volume: 'Source/icons/volume.png',
        mute: 'Source/icons/volume-mute.png',
        pause: 'Source/icons/pause.png',
        play: 'Source/icons/play-button.png',
    };

    const playlist = [
        { title: 'Not Like Us by Kendrick Lamar', src: 'Source/music/track1.mp3' },
        { title: 'Track 2 - Artist', src: 'Source/music/track2.mp3' },
        { title: 'Track 3 - Artist', src: 'Source/music/track3.mp3' },
    ];

    let weatherMode = 'snow';
    let videoAudioFinished = false;
    let isVideoFlipped = false;
    let mouseX = 0;
    let mouseY = 0;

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
       Экран выбора при входе
       ===================================================================== */
    choiceButtons.forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            videoAudioFinished = false;
            hidePlayerBox();

            const newSrc = btn.dataset.video;
            isVideoFlipped = btn.dataset.flip === 'true';

            if (newSrc) {
                bgVideo.src = newSrc;
                bgVideo.style.transform = isVideoFlipped ? 'scaleX(-1)' : 'none';
                bgVideo.load();
                bgVideo.play().catch((err) => console.log('Ошибка запуска видео:', err));
            }

            weatherMode = btn.dataset.weather || 'snow';

            entryOverlay.style.transition = 'opacity 0.5s ease';
            entryOverlay.style.opacity = '0';
            entryOverlay.style.pointerEvents = 'none';
            setTimeout(() => { entryOverlay.style.display = 'none'; }, 500);
        });
    });

    /* =====================================================================
       Частицы: искры за курсором, снег, дождь
       ===================================================================== */
    const SNOW_COUNT = 120;
    const RAIN_COUNT = 160;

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
            this.x = Math.random() * canvas.width;
            this.y = initial ? Math.random() * canvas.height : -15;
            this.radius = this.z * 3.5 + 1;
            this.speedY = this.z * 1.1 + 0.3;
            this.opacity = this.z * 0.75 + 0.15;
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
        draw() {
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius, 0, TAU);
            ctx.fillStyle = `rgba(255, 255, 255, ${this.opacity})`;
            ctx.fill();
        }
    }

    class Raindrop {
        constructor(initial = false) {
            this.reset(initial);
        }
        reset(initial = false) {
            this.z = Math.random() * 0.8 + 0.2;
            this.x = Math.random() * (canvas.width + 200) - 100;
            this.y = initial ? Math.random() * canvas.height : -30;
            this.length = this.z * 18 + 10;
            this.speedY = this.z * 14 + 10;
            this.windX = -2.5;
            this.opacity = this.z * 0.5 + 0.15;
        }
        update() {
            this.y += this.speedY;
            this.x += this.windX + mouseX * this.z * 3;

            if (this.y > canvas.height + 30) this.reset(false);
            if (this.x > canvas.width + 100) this.x = -100;
            if (this.x < -100) this.x = canvas.width + 100;
        }
        draw() {
            ctx.beginPath();
            ctx.moveTo(this.x, this.y);
            ctx.lineTo(this.x + this.windX * 1.5, this.y + this.length);
            ctx.strokeStyle = `rgba(200, 225, 255, ${this.opacity})`;
            ctx.lineWidth = this.z * 1.2 + 0.5;
            ctx.lineCap = 'round';
            ctx.stroke();
        }
    }

    function resizeCanvas() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    resizeCanvas(); // размер холста нужен ДО создания снежинок
    window.addEventListener('resize', resizeCanvas);

    const sparks = [];
    const weather = {
        snow: Array.from({ length: SNOW_COUNT }, () => new Snowflake(true)),
        rain: Array.from({ length: RAIN_COUNT }, () => new Raindrop(true)),
    };

    // Все искры рисуются с одним и тем же стилем — выставляем его один раз
    function drawSparks(color) {
        ctx.save();
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
        for (const s of sparks) {
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size, 0, TAU);
            ctx.fill();
        }
        ctx.restore();
    }

    // На телефоне мышь не двигается — искры тянутся за пальцем
    function sparkAt(x, y) {
        sparks.push(new Spark(x, y), new Spark(x, y));
    }
    ['touchstart', 'touchmove'].forEach((evt) => {
        window.addEventListener(evt, (e) => {
            const t = e.touches[0];
            if (t) sparkAt(t.clientX, t.clientY);
        }, { passive: true });
    });

    window.addEventListener('mousemove', (e) => {
        sparks.push(new Spark(e.clientX, e.clientY), new Spark(e.clientX, e.clientY));

        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        mouseX = (e.clientX - centerX) / centerX;
        mouseY = (e.clientY - centerY) / centerY;
    });

    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const particles = weather[weatherMode];
        if (particles) {
            for (const p of particles) {
                p.update();
                p.draw();
            }
        }

        for (const s of sparks) s.update();
        drawSparks('#ffffff');

        // Убираем «догоревшие» искры на месте, без splice в цикле
        let alive = 0;
        for (let i = 0; i < sparks.length; i++) {
            if (sparks[i].size > 0.2) sparks[alive++] = sparks[i];
        }
        sparks.length = alive;

        // Чёрные искры рисуем только внутри карточки, пока она инвертирована
        if (sparks.length > 0 && !card.classList.contains(NORMAL_MODE)) {
            const rect = card.getBoundingClientRect();
            const radius = parseFloat(getComputedStyle(card).borderRadius) || 0;

            ctx.save();
            ctx.beginPath();
            ctx.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
            ctx.clip();
            drawSparks('#000000');
            ctx.restore();
        }

        requestAnimationFrame(animate);
    }
    animate();

    /* =====================================================================
       Наклон карточки за курсором
       ===================================================================== */
    const TILT_INTENSITY = 15;
    const NEAR_CARD_BUFFER = 40;
    const coarsePointer = window.matchMedia('(pointer: coarse)');

    const tiltTransform = (x, y) => `perspective(1000px) rotateX(${x}deg) rotateY(${y}deg)`;

    function resetTilt() {
        card.style.transition = 'transform 0.5s ease-out';
        card.style.transform = tiltTransform(0, 0);
    }

    function applyTilt(clientX, clientY) {
        if (window.innerWidth <= 1024 || coarsePointer.matches) {
            card.style.transform = 'none';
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
       ===================================================================== */
    (function initTrail() {
        const tCtx = trailCanvas.getContext('2d');
        const maskCanvas = document.createElement('canvas');
        const mCtx = maskCanvas.getContext('2d');

        const LINE_THICKNESS = 4;
        const TAPER_LENGTH = 18;      // сколько точек хвоста заострять
        const MAX_POINTS = 150;
        const MIN_STEP = 2;           // минимальный сдвиг мыши для новой точки, px
        const REWIND_EVERY = 10000;   // раз в 10 с хвост «убегает»
        const WAVE_EASING = 0.07;

        let points = [];
        let isRewinding = false;
        const wave = { active: false, x: 0, y: 0, radius: 0, targetRadius: 0 };

        function syncCanvasSize() {
            if (trailCanvas.width !== card.clientWidth || trailCanvas.height !== card.clientHeight) {
                trailCanvas.width = maskCanvas.width = card.clientWidth;
                trailCanvas.height = maskCanvas.height = card.clientHeight;
            }
        }

        // Клик по карточке (кроме кнопок и ссылок) -> волна инверсии
        card.addEventListener('click', (e) => {
            if (e.target.closest('.buttons, a, button, .player-controls')) return;

            syncCanvasSize();
            const rect = card.getBoundingClientRect();
            wave.x = (e.clientX - rect.left) * (trailCanvas.width / rect.width);
            wave.y = (e.clientY - rect.top) * (trailCanvas.height / rect.height);

            // Радиус до самого дальнего угла карточки
            const maxRadius = Math.hypot(
                Math.max(wave.x, trailCanvas.width - wave.x),
                Math.max(wave.y, trailCanvas.height - wave.y)
            ) + 10;

            wave.active = !wave.active;
            wave.targetRadius = wave.active ? maxRadius : 0;
            card.classList.toggle(NORMAL_MODE, wave.active);
        });

        // pointermove + getCoalescedEvents ловят все промежуточные точки при резком движении
        card.addEventListener('pointermove', (e) => {
            syncCanvasSize();

            const rect = card.getBoundingClientRect();
            const scaleX = trailCanvas.width / rect.width;
            const scaleY = trailCanvas.height / rect.height;
            const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];

            for (const ev of events) {
                const x = (ev.clientX - rect.left) * scaleX;
                const y = (ev.clientY - rect.top) * scaleY;
                const last = points[points.length - 1];

                if (!last || last.break || Math.hypot(x - last.x, y - last.y) >= MIN_STEP) {
                    points.push({ x, y, break: false });
                }
            }

            if (points.length > MAX_POINTS) points.shift();
        });

        // Метка разрыва при выходе мыши за карточку, чтобы линии не склеивались
        card.addEventListener('pointerleave', () => {
            if (points.length > 0) points[points.length - 1].break = true;
        });

        setInterval(() => {
            if (points.length > 0) isRewinding = true;
        }, REWIND_EVERY);

        function drawMask() {
            mCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
            mCtx.save();
            mCtx.fillStyle = '#ffffff';
            mCtx.strokeStyle = '#ffffff';
            mCtx.lineCap = 'round';
            mCtx.lineJoin = 'round';

            if (wave.radius > 0.5) {
                mCtx.beginPath();
                mCtx.arc(wave.x, wave.y, wave.radius, 0, TAU);
                mCtx.fill();
            }

            // Гладкая кривая Безье по серединам отрезков — без углов
            if (points.length > 1) {
                const taper = Math.min(TAPER_LENGTH, points.length);

                for (let i = 0; i < points.length - 1; i++) {
                    const p0 = points[i];
                    const p1 = points[i + 1];
                    if (p0.break) continue;

                    const prev = i > 0 && !points[i - 1].break ? points[i - 1] : p0;
                    const ratio = i < taper ? (i + 1) / taper : 1;
                    mCtx.lineWidth = Math.max(0.5, LINE_THICKNESS * ratio);

                    mCtx.beginPath();
                    mCtx.moveTo((prev.x + p0.x) / 2, (prev.y + p0.y) / 2);
                    mCtx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
                    mCtx.stroke();
                }
            }

            mCtx.restore();
        }

        // Рисуем видео «как object-fit: cover» со сдвигом под позицию карточки
        function drawVideoThroughMask() {
            const cardRect = card.getBoundingClientRect();
            const videoAspect = bgVideo.videoWidth / bgVideo.videoHeight;
            const windowAspect = window.innerWidth / window.innerHeight;
            let drawW, drawH, offsetX, offsetY;

            if (windowAspect > videoAspect) {
                drawW = window.innerWidth;
                drawH = window.innerWidth / videoAspect;
                offsetX = 0;
                offsetY = (window.innerHeight - drawH) / 2;
            } else {
                drawH = window.innerHeight;
                drawW = window.innerHeight * videoAspect;
                offsetX = (window.innerWidth - drawW) / 2;
                offsetY = 0;
            }

            tCtx.save();
            if (isVideoFlipped) {
                tCtx.translate(trailCanvas.width, 0);
                tCtx.scale(-1, 1);
                const rightEdge = window.innerWidth - cardRect.right;
                tCtx.drawImage(bgVideo, offsetX - rightEdge, offsetY - cardRect.top, drawW, drawH);
            } else {
                tCtx.drawImage(bgVideo, offsetX - cardRect.left, offsetY - cardRect.top, drawW, drawH);
            }
            tCtx.restore();
        }

        function animateTrail() {
            if (bgVideo.readyState >= 2 && trailCanvas.width > 0) {
                tCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height);

                if (Math.abs(wave.targetRadius - wave.radius) > 0.5) {
                    wave.radius += (wave.targetRadius - wave.radius) * WAVE_EASING;
                } else {
                    wave.radius = wave.targetRadius;
                }

                if (isRewinding) {
                    // Стираем по 6+ точек за кадр, чтобы хвост убегал быстро и плавно
                    points.splice(0, Math.max(6, Math.ceil(points.length / 20)));
                    if (points.length === 0) isRewinding = false;
                }

                if (points.length > 0 || wave.radius > 0.5) {
                    drawMask();

                    tCtx.globalCompositeOperation = 'source-over';
                    tCtx.drawImage(maskCanvas, 0, 0);
                    tCtx.globalCompositeOperation = 'source-in';
                    drawVideoThroughMask();
                }
            }

            requestAnimationFrame(animateTrail);
        }
        animateTrail();
    })();

    /* =====================================================================
       Глитч-анимация текста био
       ===================================================================== */
    (function initBioGlitch() {
        const originalText = bioElement.innerText;
        const chars = originalText.split('');
        const weirdChars = 'a8F$k9#Lm2@pQ7!xZ4&vN';
        const TICK_MS = 30;
        let timer = null;
        let isAnimating = false;

        const randomChar = () => weirdChars[Math.floor(Math.random() * weirdChars.length)];

        // scrambleBelow = true  -> «портим» буквы слева от курсора (текст рассыпается)
        // scrambleBelow = false -> «портим» буквы справа от курсора (текст собирается)
        function run(scrambleBelow, onDone) {
            let iteration = 0;

            timer = setInterval(() => {
                bioElement.innerText = chars
                    .map((ch, i) => {
                        if (ch === ' ') return ' ';
                        return (i < iteration) === scrambleBelow ? randomChar() : ch;
                    })
                    .join('');

                if (iteration >= originalText.length) {
                    clearInterval(timer);
                    onDone();
                }

                iteration += 0.5;
            }, TICK_MS);
        }

        function decode() {
            run(false, () => {
                bioElement.innerText = originalText;
                isAnimating = false;
            });
        }

        function playFullGlitch() {
            if (isAnimating) return;
            isAnimating = true;
            clearInterval(timer);
            run(true, () => setTimeout(decode, 250));
        }

        setTimeout(playFullGlitch, 500);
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
    (function initVisualizer() {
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

        // Размер холста в CSS-пикселях и плотность экрана (для чёткости на телефонах)
        let cssW = 0;
        let cssH = 0;
        let dpr = 1;

        // Значения, зависящие только от числа столбцов, считаем один раз, а не в каждом кадре
        let barCount = 0;
        let smoothBars = null;
        let rawValues = null;
        let binLow = null;
        let binFrac = null;
        let tilt = null;
        let gain = MIN_GAIN;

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

        function resizeVisCanvas() {
            const w = midDiv.clientWidth;
            const h = midDiv.clientHeight;
            const ratio = Math.min(window.devicePixelRatio || 1, 2);

            if (w !== cssW || h !== cssH || ratio !== dpr) {
                cssW = w;
                cssH = h;
                dpr = ratio;
                visCanvas.width = Math.round(w * ratio);
                visCanvas.height = Math.round(h * ratio);
                vCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
            }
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
                }

                if (audioCtx.state === 'suspended') audioCtx.resume();

                // Видео и MP3-плеер подключаем независимо друг от друга
                if (!isVideoConnected) {
                    audioCtx.createMediaElementSource(bgVideo).connect(analyser);
                    isVideoConnected = true;
                }
                if (!isMp3Connected) {
                    audioCtx.createMediaElementSource(customAudio).connect(analyser);
                    isMp3Connected = true;
                }
            } catch (err) {
                console.warn('Ошибка подключения аудио:', err);
            }
        }

        // Будим звук при любом действии и при старте любого трека/видео
        ['click', 'pointerdown', 'keydown', 'touchstart'].forEach((evt) => {
            window.addEventListener(evt, connectAudioSources, { capture: true, passive: true });
        });
        bgVideo.addEventListener('play', connectAudioSources);
        customAudio.addEventListener('play', connectAudioSources);

        function drawBar(x, y, w, h) {
            if (w >= 3 && vCtx.roundRect) {
                vCtx.beginPath();
                vCtx.roundRect(x, y, w, h, Math.min(2, w / 2));
                vCtx.fill();
            } else {
                vCtx.fillRect(x, y, w, h);
            }
        }

        function drawVisualizer() {
            resizeVisCanvas();
            vCtx.clearRect(0, 0, cssW, cssH);

            // На узком экране столбики чуть шире — иначе они сливаются в штриховку
            const pitch = cssW < 400 ? 6 : 5;
            const count = Math.max(10, Math.floor((cssW + GAP) / pitch));
            if (count !== barCount) setupBars(count);
            const barWidth = (cssW - GAP * (count - 1)) / count;

            const isNormalMode = card.classList.contains(NORMAL_MODE);
            const barColor = isNormalMode ? '#ffffff' : '#000000';
            const glowColor = isNormalMode ? '#ffffff' : '#07b9ff';

            const isVideoSound = !bgVideo.paused && !bgVideo.muted;
            const isMp3Sound = !customAudio.paused && !customAudio.muted;
            const isPlaying = analyser && dataArray && (isVideoSound || isMp3Sound);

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

            vCtx.save();
            vCtx.fillStyle = barColor;
            vCtx.shadowColor = glowColor;
            vCtx.shadowBlur = 6;

            for (let i = 0; i < count; i++) {
                const prev = rawValues[Math.max(0, i - 1)];
                const next = rawValues[Math.min(count - 1, i + 1)];
                const target = prev * 0.25 + rawValues[i] * 0.5 + next * 0.25;

                // Быстро растём, медленно падаем
                smoothBars[i] += (target - smoothBars[i]) * (target > smoothBars[i] ? 0.6 : 0.18);

                const barHeight = Math.max(2, Math.min(1, smoothBars[i]) * maxBarHeight);
                drawBar(i * (barWidth + GAP), cssH - barHeight, barWidth, barHeight);
            }

            vCtx.restore();
            requestAnimationFrame(drawVisualizer);
        }
        drawVisualizer();
    })();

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
   Флаг videoAudioFinished теперь означает «включена музыка»
   (true — управляем музыкой, false — управляем звуком видео). */
function updateVolumeIcon() {
    const isMuted = videoAudioFinished ? customAudio.muted : bgVideo.muted;
    const volume = videoAudioFinished ? customAudio.volume || 0 : bgVideo.volume;
    const showMute = isMuted || volume === 0;

    muteIcon.src = showMute ? ICONS.mute : ICONS.volume;
    muteIcon.alt = showMute ? 'Mute' : 'Vol';
}

function syncSlider() {
    const source = videoAudioFinished ? customAudio : bgVideo;
    volumeSlider.value = source.muted ? 0 : source.volume;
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

    if (on) {
        // громкость и mute переносим на музыку, звук видео глушим
        customAudio.volume = bgVideo.volume;
        customAudio.muted = bgVideo.muted;
        bgVideo.muted = true;
        showPlayerBox();
    } else {
        // обратно: музыка на паузу, звук видео возвращаем с теми же настройками
        bgVideo.volume = customAudio.volume;
        bgVideo.muted = customAudio.muted;
        hidePlayerBox();
    }

    syncSlider();
    updateVolumeIcon();
    updateSourceButton();
}

// После 1-го круга видео звук само переходит на музыку (один раз).
// Дальше источник меняется только кнопкой.
bgVideo.loop = false;
bgVideo.addEventListener('ended', () => {
    if (!autoSwitchDone) {
        autoSwitchDone = true;
        setMusicMode(true);
    }
    bgVideo.currentTime = 0;
    bgVideo.play();
});

/* =====================================================================
   Громкость
   ===================================================================== */
(function initVolume() {
    const savedVol = store.get('siteVolume');
    const savedMute = store.get('siteMuted') === 'true';

    const initialVol = savedVol !== null ? parseFloat(savedVol) : 0.5;
    let lastVolume = savedVol !== null && parseFloat(savedVol) > 0 ? parseFloat(savedVol) : 0.5;

    bgVideo.volume = initialVol;
    bgVideo.muted = savedMute || initialVol === 0;
    syncSlider();
    updateVolumeIcon();
    updateSourceButton();

    volumeSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        const isZero = val === 0;

        if (val > 0) {
            lastVolume = val;
            store.set('siteVolume', val);
        }
        store.set('siteMuted', isZero);

        if (!videoAudioFinished) {
            bgVideo.volume = val;
            bgVideo.muted = isZero;
        } else {
            bgVideo.muted = true; // в режиме музыки видео всегда без звука
        }

        customAudio.volume = val;
        customAudio.muted = isZero;
        updateVolumeIcon();
    });

    muteBtn.addEventListener('click', () => {
            // На телефоне нажатие на иконку открывает/закрывает ползунок (mute — перетаскиванием в 0)
            if (mobileQuery.matches) {
                volumeControl.classList.toggle('open');
                return;
            }

        const currentlyMuted = videoAudioFinished ? customAudio.muted : bgVideo.muted;

        if (currentlyMuted) {
            const targetVol = lastVolume || 0.5;
            volumeSlider.value = targetVol;
            store.set('siteVolume', targetVol);
            store.set('siteMuted', false);

            if (!videoAudioFinished) {
                bgVideo.muted = false;
                bgVideo.volume = targetVol;
            }
            customAudio.muted = false;
            customAudio.volume = targetVol;
        } else {
            volumeSlider.value = 0;
            store.set('siteMuted', true);

            bgVideo.muted = true;
            customAudio.muted = true;
        }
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
