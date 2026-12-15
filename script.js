// Spatial Liquid Glass — single-page engine
// i18n (single source: assets/translations.js), ambient canvas,
// cursor light, magnetic buttons, accessible dialog.

(function () {
    'use strict';

    const root = document.documentElement;
    const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const FINE_POINTER = window.matchMedia('(pointer: fine)').matches;

    let translations = {};

    // Safe localStorage (won't crash in private/blocked storage)
    const store = {
        get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
        set(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ignore */ } }
    };

    init();

    function init() {
        initI18n();            // read translations, then set language
        initApp();
    }

    function initApp() {
        setupNavigation();
        setupClock();
        setupDustCanvas();
        setupLighting();
        setupDurations();
        setupAvatarOverlay();
        setupMobileAutoHide();
        setupPrintButton();
        setupCopyButtons();
        console.log('%c✦ Spatial CV — QA Game Tester Portfolio', 'color:#38bdf8; font-size:14px; font-weight:bold;');
    }

    /* ==================== I18N ==================== */

    function initI18n() {
        const data = (typeof window.__I18N__ === 'object') ? window.__I18N__ : null;
        if (data && data.ru && data.en) {
            translations = data;
        } else {
            // Fall back to the English defaults already present in the HTML.
            console.warn('[i18n] Translations unavailable, using built-in English defaults.');
            translations = {};
        }
        setupLanguageSwitcher();
    }

    function getNested(obj, path) {
        return path.split('.').reduce((p, c) => (p && p[c] !== undefined) ? p[c] : undefined, obj);
    }

    function setupLanguageSwitcher() {
        const buttons = document.querySelectorAll('.lang-option');
        const urlLang = new URLSearchParams(location.search).get('lang');

        let lang = urlLang || store.get('cv_lang');
        if (!lang) {
            lang = (navigator.language || '').toLowerCase().startsWith('ru') ? 'ru' : 'en';
        }
        lang = (lang === 'ru') ? 'ru' : 'en';

        setLanguage(lang);

        buttons.forEach(btn => {
            btn.addEventListener('click', () => {
                const next = btn.dataset.lang;
                if (next === (root.lang === 'ru' ? 'ru' : 'en')) return;
                warmLanguageFonts().then(() => setLanguage(next));
            });
        });

        // Первое посещение: заранее прогреваем глифы кириллицы, чтобы первый клик
        // по RU был мгновенным. Во время первого рендера главный поток не занимаем:
        // ждём `load`, потом — простоя браузера.
        function preloadLater() {
            const idle = window.requestIdleCallback || (fn => setTimeout(fn, 1200));
            idle(() => warmLanguageFonts(), { timeout: 3000 });
        }
        if (document.readyState === 'complete') preloadLater();
        else window.addEventListener('load', preloadLater, { once: true });
    }

    // При переключении языка в него подгружаются глифы кириллицы (Jost/Manrope).
    // Шрифты self-host: latin+cyrillic @font-face и preload — к моменту load кириллица
    // уже загружена, поэтому прогрев резолвится сразу; если preload не сработал —
    // дождёмся загрузки, чтобы текст не «перескакивал» системным шрифтом.
    const FONT_READY_MS = 800;
    let fontWarm = false;

    function warmLanguageFonts() {
        if (fontWarm || !document.fonts) return Promise.resolve();
        fontWarm = true;
        const probes = ['16px Jost', '600 16px Jost', '16px Manrope', '600 16px Manrope'];
        // Кириллица (їж) входит в cyrillic-сабсет обоих семейств (см. @font-face в index.html).
        const loads = probes.map(f => (document.fonts.load(f, 'їж').then(r => r && r.length) || Promise.resolve()).catch(() => 0));
        return Promise.race([
            Promise.all(loads),
            new Promise(resolve => setTimeout(resolve, FONT_READY_MS))
        ]);
    }

    function setLanguage(lang) {
        // Идемпотентно: ранняя i18n (inline до первого кадра) уже могла выставить язык и классы.
        // Не мутируем DOM/классы без нужды — иначе на медленной сети script.js в конце загрузки
        // запускает лишний репейнт (и LCP-запись обновляется на его время).
        if (root.lang !== lang) root.lang = lang;
        var langClass = 'lang-' + lang;
        var otherLangClass = lang === 'ru' ? 'lang-en' : 'lang-ru';
        if (root.classList.contains(otherLangClass)) root.classList.remove(otherLangClass);
        if (!root.classList.contains(langClass)) root.classList.add(langClass);

        document.querySelectorAll('.lang-option').forEach(btn => {
            const active = btn.dataset.lang === lang;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        store.set('cv_lang', lang);
        applyDOMTranslations(lang);
        applyDurationLanguage(lang);
        syncLangUrl(lang);
        updateSeoTags(lang);

        // Reveal the page now that translations are applied.
        root.classList.add('i18n-ready');
    }

    // В адресной строке держим только ?lang=… — без якорей секций (#experience и т.п.),
    // чтобы клик по навигации не оставлял в URL мусор, который потом копируется в ссылку.
    function syncLangUrl(lang) {
        try {
            const url = new URL(location.href);
            if (url.searchParams.get('lang') === lang && !url.hash) return;
            url.hash = ''; // removeHash/сеттер не трогают прокрутку
            url.searchParams.set('lang', lang);
            history.replaceState(null, '', url);
        } catch (e) { /* non-critical */ }
    }

    function updateSeoTags(lang) {
        // Базовая ссылка на сайт
        const baseUrl = 'https://viktorfedoruk.github.io/game_qa_cv/';
        
        // Если язык русский, добавляем параметр, иначе оставляем чистый URL
        const currentUrl = (lang === 'ru') ? baseUrl + '?lang=ru' : baseUrl;
        const meta = (translations[lang] && translations[lang].meta) || {};
        const setMeta = (selector, value) => {
            if (!value) return;
            const el = document.querySelector(selector);
            if (el && el.getAttribute('content') !== value) el.setAttribute('content', value);
        };

        // 1. Обновляем canonical (главную ссылку для Google)
        const canonicalTag = document.querySelector('link[rel="canonical"]');
        if (canonicalTag) {
            canonicalTag.setAttribute('href', currentUrl);
        }

        // 2. Обновляем og:url (ссылку для соцсетей)
        const ogUrlTag = document.querySelector('meta[property="og:url"]');
        if (ogUrlTag) {
            ogUrlTag.setAttribute('content', currentUrl);
        }

        // 3. Локаль OG — чтобы соцсети видели правильный язык версии
        const ogLocale = document.querySelector('meta[property="og:locale"]');
        if (ogLocale) ogLocale.setAttribute('content', lang === 'ru' ? 'ru_RU' : 'en_US');
        document.querySelectorAll('meta[property="og:locale:alternate"]').forEach(function (el) {
            el.setAttribute('content', lang === 'ru' ? 'en_US' : 'ru_RU');
        });

        // 4. Заголовок/описание для соцсетей и превью — на текущем языке
        //    (title совпадает с meta.title, описание — с meta.og_description).
        setMeta('meta[property="og:site_name"]', meta.title);
        setMeta('meta[property="og:title"]', meta.title);
        setMeta('meta[name="twitter:title"]', meta.title);
        setMeta('meta[property="og:description"]', meta.og_description);
        setMeta('meta[name="twitter:description"]', meta.og_description);
        setMeta('meta[property="og:image:alt"]', meta.og_image_alt);
        setMeta('meta[name="twitter:image:alt"]', meta.og_image_alt);
    }

    function applyDOMTranslations(lang) {
        const langData = translations[lang];
        if (!langData) return;

        if (langData.meta) {
            if (langData.meta.title && document.title !== langData.meta.title) document.title = langData.meta.title;
            const metaDesc = document.querySelector('meta[name="description"]');
            if (metaDesc && langData.meta.description && metaDesc.getAttribute('content') !== langData.meta.description) metaDesc.setAttribute('content', langData.meta.description);
        }

        const year = new Date().getFullYear();

        document.querySelectorAll('[data-i18n]').forEach(el => {
            const val = getNested(langData, el.dataset.i18n);
            if (val === undefined || val === null) return;
            let text = String(val);
            if (el.dataset.i18nYear === 'true') text = text.replace(/\{year\}/g, year);
            const target = el.dataset.i18nTarget;
            if (target === 'placeholder') { if (el.placeholder !== text) el.placeholder = text; }
            else if (target === 'title') { if (el.title !== text) el.title = text; }
            else if (el.textContent !== text) el.textContent = text;
        });

        document.querySelectorAll('[data-i18n-alt]').forEach(el => {
            const val = getNested(langData, el.dataset.i18nAlt);
            if (val !== undefined && val !== null && el.getAttribute('alt') !== String(val)) el.setAttribute('alt', String(val));
        });

        document.querySelectorAll('[data-i18n-aria]').forEach(el => {
            const val = getNested(langData, el.dataset.i18nAria);
            if (val !== undefined && val !== null && el.getAttribute('aria-label') !== String(val)) el.setAttribute('aria-label', String(val));
        });
    }

    /* ==================== NAVIGATION ==================== */

    function setupNavigation() {
        const navLinks = document.querySelectorAll('.nav-link');
        const sections = document.querySelectorAll('.landing-section');

        // Пока идёт плавная прокрутка, вызванная кликом по пункту меню,
        // onScroll не должен перебивать выбранный пункт — иначе активный
        // фон мигает на несколько кадров, пока скролл не дойдёт до раздела.
        let lockedUntil = 0;
        let lockTarget = null;
        const HEADER_OFFSET = 140; // отступ от верха: под него «прилипает» раздел

        let activeId = '';
        function setActive(id) {
            activeId = id;
            navLinks.forEach(link => {
                const isActive = link.getAttribute('href') === '#' + id;
                link.classList.toggle('active', isActive);
                if (isActive) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
            });
        }

        // Какой раздел сейчас на экране — с поправкой на «липкую» верхнюю зону.
        // Берём верх раздела минус отступ и смотрим, какой раздел ближе всего к верху:
        // так корректно и когда раздел уже прилип к верху, и когда мы чуть не доехали.
        function sectionAtViewport() {
            const probe = window.scrollY + HEADER_OFFSET;
            let current = sections.length ? sections[0].id : '';
            for (const sec of sections) {
                if (sec.offsetTop - HEADER_OFFSET / 2 <= probe) current = sec.id;
            }
            return current;
        }

        // Снимаем блокировку, когда долистали до нужного раздела
        // (или по таймауту — на случай, если раздел уже был на экране).
        function releaseLockWhenArrived() {
            if (!lockTarget) return;
            const sec = document.getElementById(lockTarget);
            if (!sec) { lockTarget = null; return; }
            const delta = sec.getBoundingClientRect().top;
            if (Math.abs(delta) < 4 || performance.now() >= lockedUntil) {
                const arrived = lockTarget;
                lockTarget = null;
                // после прибытия подсветка берётся по фактической позиции раздела
                setActive(arrived === 'hero' ? 'hero' : sectionAtViewport());
            } else {
                requestAnimationFrame(releaseLockWhenArrived);
            }
        }

        navLinks.forEach(link => {
            link.addEventListener('click', e => {
                const targetId = link.getAttribute('href');
                const target = document.querySelector(targetId);
                if (!target) return;
                e.preventDefault();
                scrollToSection(targetId, true);
            });
        });

        // Плавный переход к разделу без записи якоря в адресную строку (?lang=… остаётся,
        // но #experience/#projects/… туда не попадают).
        function scrollToSection(targetId, setActiveLink) {
            const target = document.querySelector(targetId);
            if (!target) return;
            const id = targetId.slice(1);
            // __deckJump: на десктопе переход делает контроллер src/desktop/drum.js
            try {
                if (window.__deckGoTo && window.matchMedia('(min-width: 1081px)').matches) {
                    const deckList = Array.prototype.slice.call(document.querySelectorAll('.landing-section'));
                    const deckIdx = deckList.findIndex(function (sec) { return sec.id === id; });
                    if (deckIdx >= 0 && window.__deckGoTo(deckIdx) === true) { setActive(id); return; }
                }
            } catch (err) { console.warn('deck jump failed', err); }

            lockTarget = id;
            // страховочный таймаут: плавная прокрутка обычно < 800 мс
            lockedUntil = performance.now() + (REDUCED ? 0 : 1200);
            if (setActiveLink) setActive(id);
            // на мобиле плавный переход идёт нативным scrollIntoView — прячем
            // индикаторы разделов сразу, не дожидаясь первого scroll-события
            if (window.__markSwitching) window.__markSwitching();
            target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
            requestAnimationFrame(releaseLockWhenArrived);
            // Браузеру нечего писать в URL: навигация уже сделана через scrollIntoView.
            // Так переход из hero-карточки не оставляет #experience даже на мгновение.
            if (location.hash && history.replaceState) {
                history.replaceState(null, '', location.pathname + location.search);
            }
        }

        // Ссылки-переходы по всему документу: пилюли и кнопки в hero-карточке
        // (#experience / #projects / #tools / #contact) и skip-link. Без этого браузер
        // сам дописывал якорь в адресную строку.
        document.addEventListener('click', e => {
            const a = e.target.closest && e.target.closest('a[href^="#"]');
            if (!a) return;
            const href = a.getAttribute('href');
            if (href.length < 2) return;
            const target = document.querySelector(href);
            if (!target) return;
            e.preventDefault();
            scrollToSection(href, !!a.classList.contains('nav-link'));
        });

        let ticking = false;
        function onScroll() {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                // во время перехода разделов на десктопе подсветкой и барабаном
                // управляет синхронизированный __drumSync (drum.js)
                if (window.__deckTween) { ticking = false; return; }
                // в раскрытом барабане подсветкой управляет сам барабан
                if (window.__drumFlight) { ticking = false; return; }
                // десктопный барабан на время пролёта фиксирует выбранный раздел
                if (window.__deckLockId) {
                    if (activeId !== window.__deckLockId) setActive(window.__deckLockId);
                    if (performance.now() > (window.__deckLockUntil || 0)) window.__deckLockId = null;
                    ticking = false;
                    return;
                }
                // клик уже выбрал пункт — не перебиваем его до прибытия,
                // но и не теряем подсветку выбранного раздела (в т.ч. при клике из hero)
                if (lockTarget) {
                    if (activeId !== lockTarget) setActive(lockTarget);
                    ticking = false;
                    return;
                }
                const scrollPos = window.scrollY + HEADER_OFFSET;
                const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 140;
                let current = sections.length ? sections[sections.length - 1].id : '';

                if (!nearBottom) {
                    for (const sec of sections) {
                        const top = sec.offsetTop;
                        const height = sec.offsetHeight;
                        if (scrollPos >= top && scrollPos < top + height) { current = sec.id; break; }
                    }
                }
                if (current) setActive(current);
                ticking = false;
            });
        }

        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
    }

    /* ==================== CLOCK ==================== */

    function setupClock() {
        const container = document.getElementById('currentTime');
        if (!container) return;
        const el = container.querySelector('span');
        if (!el) return;

        const pad = n => String(n).padStart(2, '0');
        let timer = null;

        // Каждое обновление выровнено по границе секунды (а не «каждые 1000 мс» с дрейфом)
        // и останавливается, пока вкладка скрыта.
        const update = () => {
            const now = new Date();
            el.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
            timer = setTimeout(update, 1000 - (Date.now() % 1000));
        };
        const start = () => { if (timer === null) update(); };
        const stop = () => { if (timer !== null) { clearTimeout(timer); timer = null; } };
        document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
        start();
    }

    /* ==================== AMBIENT PARTICLE FIELD ==================== */

    function setupDustCanvas() {
        const canvas = document.getElementById('dustCanvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');

        let W = 0, H = 0;
        let particles = [];
        let rafId = null;
        let timerId = null;
        let lastT = 0;
        let lastDraw = 0;

        const SPEC = [
            { hex: '#67e8f9', rgba: 'rgba(103,232,249,' },
            { hex: '#38bdf8', rgba: 'rgba(56,189,248,' },
            { hex: '#34d399', rgba: 'rgba(52,211,153,' },
            { hex: '#cbd5e1', rgba: 'rgba(203,213,225,' }
        ];

        function resize() {
            // Пыль — мягкие точки 0.4–4 px: держать под неё текстуру в 2× (Retina)
            // дорого для GPU (5.2 млн пикселей на слой), а разницы не видно.
            const dpr = 1;
            W = window.innerWidth;
            H = window.innerHeight;
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            build();
        }

        function build() {
            const count = Math.min(100, Math.max(45, Math.round((W * H) / 15000)));
            particles = Array.from({ length: count }, () => {
                const orb = Math.random() < 0.16;
                return {
                    x: Math.random() * W,
                    y: Math.random() * H,
                    r: orb ? 1.8 + Math.random() * 2.4 : 0.4 + Math.random() * 1.2,
                    o: orb ? 0.05 + Math.random() * 0.07 : 0.07 + Math.random() * 0.26,
                    rise: 0.05 + Math.random() * 0.15,
                    swayA: 0.08 + Math.random() * 0.22,
                    swayF: 0.15 + Math.random() * 0.35,
                    twF: 0.3 + Math.random() * 0.6,
                    ph: Math.random() * Math.PI * 2,
                    spec: SPEC[(Math.random() * SPEC.length) | 0],
                    orb: orb
                };
            });
        }

        // Пока пыль полностью скрыта первым экраном (hero-карточка с blur), кадры
        // пропускаем: в покое canvas ничего не рисует, на экране выглядит как раньше.
        let dustVisible = true;
        if ('IntersectionObserver' in window) {
            dustVisible = false;
            new IntersectionObserver(entries => {
                dustVisible = entries[entries.length - 1].isIntersecting;
            }, { threshold: 0 }).observe(canvas);
        }

        // ПЕРФ: раньше на каждый «шарик» каждый кадр создавался createRadialGradient.
        // Теперь градиент рисуется один раз в спрайт на каждый цвет — результат тот же.
        const ORB_SPRITES = SPEC.map(spec => {
            const S = 64;
            const c = document.createElement('canvas');
            c.width = S; c.height = S;
            const g2 = c.getContext('2d');
            const grd = g2.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
            grd.addColorStop(0, spec.rgba + '1)');
            grd.addColorStop(1, spec.rgba + '0)');
            g2.fillStyle = grd;
            g2.fillRect(0, 0, S, S);
            return c;
        });

        function draw(t, dt) {
            if (!dustVisible) return;
            ctx.clearRect(0, 0, W, H);
            const tSec = t * 0.001;

            for (const p of particles) {
                // gentle upward drift + organic lateral sway
                p.y -= p.rise * dt;
                p.x += Math.sin(tSec * p.swayF + p.ph) * p.swayA * dt;

                if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
                else if (p.y > H + 10) { p.y = -10; }
                if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;

                // soft twinkle
                const tw = 0.62 + 0.38 * Math.sin(tSec * p.twF + p.ph);
                const a = Math.max(0, Math.min(1, p.o * tw));

                if (p.orb) {
                    const rad = p.r * 5;
                    const spr = ORB_SPRITES[SPEC.indexOf(p.spec)];
                    ctx.globalAlpha = a;
                    ctx.drawImage(spr, p.x - rad, p.y - rad, rad * 2, rad * 2);
                }

                ctx.globalAlpha = a;
                ctx.fillStyle = p.spec.hex;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        }

        // На слабом железе (в т.ч. когда браузер уходит в программный композитор)
        // пыль — самый дорогой слой: полноэкранный canvas перерисовывается каждый кадр.
        // Даём снаружи ручку, чтобы перевести её в «редкий» режим.
        let dustStopped = false;

        function isLite() { return root.classList.contains('perf-lite'); }

        // ПЕРФ (замеры runtime): непрерывный rAF-цикл (60 вызовов/с) сам по себе гоняет
        // полный кадр: BeginMainFrame + софт-композит на CPU-композитинге. Поэтому кадры
        // планируем таймером и просим rAF только под сам кадр:
        //  - тихий режим (perf-lite): пыль живая, но ≈9 fps (2–4 кадра/с на CPU-композитинге
        //    в разы дешевле, чем 30 fps × полный композит);
        //  - L0: 30 fps — пыль дрейфует по 0.05–0.15 px за кадр, движение то же по скорости.
        // Интервал вычитает один vsync: setTimeout ждёт остаток, rAF добирает кадр.
        const L0_INTERVAL = 34;    // ≈30 fps
        const LITE_INTERVAL = 112; // ≈9 fps
        function frameInterval() { return isLite() ? LITE_INTERVAL : L0_INTERVAL; }

        function clearScheduled() {
            if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
            if (timerId) { clearTimeout(timerId); timerId = null; }
        }

        function schedule() {
            if (dustStopped || REDUCED || rafId || timerId || document.hidden) return;
            const elapsed = lastDraw ? performance.now() - lastDraw : 0;
            // −9 мс: таймер срабатывает уже после ближайшего vsync, поэтому rAF добирает
            // следующий кадр (60 Гц → 30 fps в L0 и ≈8.6 fps в lite), а не текущий.
            const wait = Math.max(0, frameInterval() - 9 - elapsed);
            timerId = setTimeout(() => {
                timerId = null;
                if (dustStopped || REDUCED || document.hidden) return;
                rafId = requestAnimationFrame(loop);
            }, wait);
        }

        function loop(t) {
            rafId = null;
            if (dustStopped || REDUCED) return;
            const dt = lastT ? Math.min(80, t - lastT) / 16.667 : 1;
            lastT = t;
            lastDraw = t;
            draw(t, dt);
            schedule();
        }

        function reschedule() {
            clearScheduled();
            if (dustStopped || REDUCED) return;
            lastT = 0;
            lastDraw = 0;
            schedule();
        }

        window.__dustStop = function () {
            dustStopped = true;
            clearScheduled();
        };
        window.__dustResume = function () {
            if (!dustStopped) return;
            dustStopped = false;
            lastT = 0;
            lastDraw = 0;
            if (!REDUCED) schedule();
        };

        resize();
        if (REDUCED) {
            draw(0, 1); // single static frame
        } else {
            schedule();
            document.addEventListener('visibilitychange', () => {
                if (document.hidden) {
                    clearScheduled();
                    lastT = 0;
                    lastDraw = 0;
                } else if (!dustStopped) {
                    schedule();
                }
            });
            // auto-lite включается после загрузки (adaptToWeakGpu): перепланируем кадры
            // под 9 fps, как только на <html> появился/снялся класс perf-lite.
            if ('MutationObserver' in window) {
                let wasLite = isLite();
                new MutationObserver(() => {
                    const nowLite = isLite();
                    if (nowLite === wasLite) return;
                    wasLite = nowLite;
                    reschedule();
                }).observe(root, { attributes: true, attributeFilter: ['class'] });
            }
        }

        window.addEventListener('resize', () => {
            resize();
            if (REDUCED) { draw(0, 1); }
            else { lastT = 0; lastDraw = 0; reschedule(); }
        });
    }

    /* ==================== LIGHTING: parallax, shimmer, magnetic ==================== */

    function setupLighting() {
        if (!FINE_POINTER || REDUCED) return;

        let px = 0, py = 0;

        // Параллакс фоновой сцены: inline translate на 4 элементах сцены (без :root-переменных).
        // Дрейф аврор — CSS transform-анимации (compositor-only). Запись --angle убрана:
        // потребителей в CSS нет (.glass::before/.avatar-glow удалены css-arch, task-6),
        // поэтому и idle-цикла в покое больше нет — rAF только на движение курсора.
        const PARALLAX = [
            ['.aurora-a', 30],
            ['.aurora-b', -22],
            ['.aurora-c', 14],
            ['#dustCanvas', 10]
        ].map(([sel, k]) => [document.querySelector(sel), k]).filter(p => p[0]);

        let pxApplied = 999;
        let pyApplied = 999;
        let rafId = 0;
        function isLite() { return root.classList.contains('perf-lite'); }

        function paintParallax() {
            const nx = (px / window.innerWidth) * 2 - 1;
            const ny = (py / window.innerHeight) * 2 - 1;
            if (Math.abs(nx - pxApplied) > 0.002 || Math.abs(ny - pyApplied) > 0.002) {
                pxApplied = nx;
                pyApplied = ny;
                for (const [el, k] of PARALLAX) {
                    el.style.translate = (nx * k).toFixed(2) + 'px ' + (ny * k).toFixed(2) + 'px';
                }
            }
        }

        // Параллакс обновляется только по движению курсора; в покое rAF-цикла нет.
        window.addEventListener('pointermove', e => {
            px = e.clientX;
            py = e.clientY;
            if (isLite()) return;
            if (!rafId) rafId = requestAnimationFrame(() => {
                rafId = 0;
                if (!isLite()) paintParallax();
            });
        }, { passive: true });

        // Первый кадр — как раньше: начальная позиция параллакса (курсор 0,0); в lite не трогаем.
        if (!isLite()) requestAnimationFrame(paintParallax);

        // Magnetic buttons.
        document.querySelectorAll('.btn').forEach(btn => {
            btn.addEventListener('pointermove', e => {
                const r = btn.getBoundingClientRect();
                const dx = (e.clientX - (r.left + r.width / 2)) * 0.16;
                const dy = (e.clientY - (r.top + r.height / 2)) * 0.26;
                btn.style.setProperty('--mx', dx.toFixed(1) + 'px');
                btn.style.setProperty('--my', dy.toFixed(1) + 'px');
            });
            btn.addEventListener('pointerleave', () => {
                btn.style.setProperty('--mx', '0px');
                btn.style.setProperty('--my', '0px');
            });
        });
    }

    /* ==================== DURATIONS ==================== */

    function parseDate(str) {
        const [y, m, d] = str.split('-').map(Number);
        return new Date(y, (m || 1) - 1, d || 1);
    }

    function calcDuration(startStr, endStr) {
        const start = parseDate(startStr);
        const end = endStr ? parseDate(endStr) : new Date();
        let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
        if (end.getDate() >= start.getDate()) months++;
        const years = Math.floor(months / 12);
        return { years, months: months % 12 };
    }

    function ruYear(c) { return c === 1 ? 'год' : (c >= 2 && c <= 4 ? 'года' : 'лет'); }
    function ruMonth(c) { return c === 1 ? 'месяц' : (c >= 2 && c <= 4 ? 'месяца' : 'месяцев'); }

    function formatDuration(d, lang) {
        const parts = [];
        if (lang === 'ru') {
            if (d.years) parts.push(d.years + ' ' + ruYear(d.years));
            if (d.months) parts.push(d.months + ' ' + ruMonth(d.months));
            if (!parts.length) parts.push('0 месяцев');
        } else {
            if (d.years) parts.push(d.years + (d.years === 1 ? ' year' : ' years'));
            if (d.months) parts.push(d.months + (d.months === 1 ? ' month' : ' months'));
            if (!parts.length) parts.push('0 months');
        }
        return parts.join(' ');
    }

    function compactDuration(d, lang) {
        if (lang === 'ru') {
            const y = d.years ? `${d.years} ${ruYear(d.years)}` : '';
            const m = d.months ? `${d.months} мес.` : '';
            return [y, m].filter(Boolean).join(' ') || '0 мес.';
        }
        const y = d.years ? `${d.years} yr` : '';
        const m = d.months ? `${d.months} mo` : '';
        return [y, m].filter(Boolean).join(' ') || '0 mo';
    }

    function setupDurations() {
        // Идемпотентно: ранняя i18n уже посчитала даты/стаж и выставила dataset-ы; повторная запись
        // тех же атрибутов в hero (stat-pill) давала лишний репейнт в конце загрузки.
        document.querySelectorAll('.timeline-duration[data-start]').forEach(el => {
            const d = calcDuration(el.dataset.start, el.dataset.end);
            const ru = formatDuration(d, 'ru'), en = formatDuration(d, 'en');
            if (el.dataset.ru !== ru) el.dataset.ru = ru;
            if (el.dataset.en !== en) el.dataset.en = en;
        });

        const expPill = document.querySelector('.stat-pill[data-experience-start]');
        if (expPill) {
            const valueEl = expPill.querySelector('.status-value');
            if (valueEl) {
                const d = calcDuration(expPill.getAttribute('data-experience-start'), null);
                const ru = compactDuration(d, 'ru'), en = compactDuration(d, 'en');
                if (valueEl.dataset.ru !== ru) valueEl.dataset.ru = ru;
                if (valueEl.dataset.en !== en) valueEl.dataset.en = en;
            }
        }

        applyDurationLanguage(currentLang());
    }

    function applyDurationLanguage(lang) {
        document.querySelectorAll('.timeline-duration, .status-value').forEach(el => {
            if (el.dataset[lang] && el.textContent !== el.dataset[lang]) el.textContent = el.dataset[lang];
        });
    }

    function currentLang() {
        return store.get('cv_lang') || (root.lang === 'ru' ? 'ru' : 'en');
    }

    /* ==================== MOBILE AUTO-HIDE (nav + language switcher) ==================== */

    function setupMobileAutoHide() {
        const mq = window.matchMedia('(max-width: 768px)');
        const nav = document.getElementById('mainNav');
        const switcher = document.querySelector('.language-switcher');
        if (!nav || !switcher) return;

        let lastY = window.scrollY;
        let hidden = false;

        function update() {
            const y = window.scrollY;
            const delta = y - lastY;
            lastY = y;

            if (!mq.matches) {
                if (hidden) {
                    nav.classList.remove('hidden');
                    switcher.classList.remove('hidden');
                    hidden = false;
                }
                return;
            }

            if (y <= 8 || delta < -6) {
                if (hidden) {
                    nav.classList.remove('hidden');
                    switcher.classList.remove('hidden');
                    hidden = false;
                }
            } else if (delta > 6 && y > 96) {
                if (!hidden) {
                    nav.classList.add('hidden');
                    switcher.classList.add('hidden');
                    hidden = true;
                }
            }
        }

        window.addEventListener('scroll', update, { passive: true });
        mq.addEventListener('change', update);
        update();
    }

    /* ==================== COPY CONTACT ==================== */

    // Копирование значения из карточки контакта. Атрибут data-copy содержит именно
    // то, что удобно вставить (адрес, ссылку, ник), а подпись показывается
    // в aria-label кнопки и в подписи карточки — на текущем языке.
    function setupCopyButtons() {
        const buttons = document.querySelectorAll('.copy-btn[data-copy]');
        if (!buttons.length) return;

        const msg = (key, fallback) => {
            const dict = (typeof window.__I18N__ === 'object' && window.__I18N__) ? window.__I18N__[root.lang === 'ru' ? 'ru' : 'en'] : null;
            const val = key.split('.').reduce((o, k) => (o && o[k] !== undefined) ? o[k] : undefined, dict);
            return (val === undefined || val === null) ? fallback : String(val);
        };

        function fallbackCopy(text) {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
            document.body.appendChild(ta);
            ta.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
            document.body.removeChild(ta);
            return ok;
        }

        function copyText(text) {
            if (navigator.clipboard && window.isSecureContext) {
                return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
            }
            return Promise.resolve(fallbackCopy(text));
        }

        buttons.forEach(btn => {
            let resetTimer = null;
            btn.addEventListener('click', () => {
                const value = btn.getAttribute('data-copy');
                if (!value) return;
                copyText(value).then(ok => {
                    const key = btn.dataset.i18nAria;
                    const label = btn.getAttribute('aria-label') || '';
                    // Мгновенная визуальная реакция: иконка меняется на галочку.
                    btn.classList.add('is-copied');
                    if (ok) btn.setAttribute('aria-label', msg('contact.copied', 'Copied'));
                    clearTimeout(resetTimer);
                    resetTimer = setTimeout(() => {
                        btn.classList.remove('is-copied');
                        btn.setAttribute('aria-label', label);
                    }, 1400);
                });
            });
        });
    }

    /* ==================== PRINT / PDF ==================== */

    function setupPrintButton() {
        const btn = document.getElementById('downloadPdf');
        if (btn) btn.addEventListener('click', () => window.print());
    }

    /* ==================== AVATAR + OVERLAY DIALOG ==================== */

    function setupAvatarOverlay() {
        const avatar = document.querySelector('.avatar-image');
        const overlay = document.getElementById('avatarOverlay');
        const overlayImage = document.getElementById('overlayImage');
        const closeBtn = document.getElementById('overlayClose');
        const backdrop = document.querySelector('.overlay-backdrop');
        if (!avatar || !overlay || !overlayImage || !closeBtn || !backdrop) return;

        // Entrance fade once loaded. Только если первый кадр ещё не показан: при progressive-загрузке
        // (critical CSS + LQIP) аватар уже виден, и повторный fade в конце загрузки = мигание + поздняя LCP-запись.
        function showAvatar() {
            avatar.style.opacity = '1';
            avatar.style.transform = 'scale(1)';
        }
        var alreadyPainted = false;
        try { alreadyPainted = performance.getEntriesByType('paint').length > 0; } catch (e) {}
        if (!alreadyPainted) {
            avatar.addEventListener('load', showAvatar);
            avatar.style.opacity = '0';
            avatar.style.transform = 'scale(.85)';
            avatar.style.transition = 'opacity .8s ease, transform .8s ease';
            if (avatar.complete) showAvatar();
        }

        // Offline-safe fallback
        avatar.addEventListener('error', function onError() {
            avatar.removeEventListener('error', onError);
            avatar.src = 'https://api.dicebear.com/7.x/avataaars/svg?seed=QAEngineer';
        });

        let lastFocus = null;

        function setBackgroundInert(inert) {
            const main = document.getElementById('mainContent');
            const nav = document.getElementById('mainNav');
            const switcher = document.querySelector('.language-switcher');
            if (main) main.inert = inert;
            if (nav) nav.inert = inert;
            if (switcher) switcher.inert = inert;
        }

        // Морф аватара: фиксированный контейнер, анимируются transform + clip-path.
        // Старт и финиш совпадают с превью (тот же центральный кроп).
        var frame = document.createElement('div');
        frame.className = 'overlay-frame';
        overlayImage.parentNode.insertBefore(frame, overlayImage);
        frame.appendChild(overlayImage);

        function thumbRect() { return avatar.getBoundingClientRect(); }

        function targetRect() {
            var maxH = Math.min(window.innerHeight * 0.90, 920);
            var maxW = Math.min(window.innerWidth * 0.94, 960);
            var ratio = (overlayImage.naturalWidth || avatar.naturalWidth || 3) /
                        (overlayImage.naturalHeight || avatar.naturalHeight || 4);
            var h = maxH, w = h * ratio;
            if (w > maxW) { w = maxW; h = w / ratio; }
            return { w: w, h: h, left: (window.innerWidth - w) / 2, top: (window.innerHeight - h) / 2 };
        }

        function thumbState(r, t) {
            var s0 = t.width / r.w;
            var tx = (t.left + t.width / 2) - (r.left + r.w / 2);
            var ty = (t.top + t.height / 2) - (r.top + r.h / 2);
            var insetY = Math.max(0, (r.h - r.w) / 2);
            return {
                transform: 'translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0) scale(' + s0.toFixed(4) + ')',
                clip: 'inset(' + insetY.toFixed(2) + 'px 0px round ' + (r.w / 2).toFixed(1) + 'px)'
            };
        }

        var OPEN_CLIP = 'inset(0px 0px round 18px)';
        var SHADOW = '0 40px 120px -28px rgba(0,0,0,.85), 0 0 0 1px rgba(160,235,250,.18)';
        var EASE = 'cubic-bezier(.22,1,.36,1)';
        var anims = [];
        var inertTimer = 0;

        function stopAnims() {
            anims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
            anims = [];
        }

        function placeFrame(r) {
            frame.style.left = r.left + 'px';
            frame.style.top = r.top + 'px';
            frame.style.width = r.w + 'px';
            frame.style.height = r.h + 'px';
        }

        function lockScroll(on) {
            if (on) {
                var sb = window.innerWidth - document.documentElement.clientWidth;
                if (sb > 0) document.body.style.paddingRight = sb + 'px';
                document.body.style.overflow = 'hidden';
            } else {
                document.body.style.overflow = '';
                document.body.style.paddingRight = '';
            }
        }

        function open() {
            lastFocus = document.activeElement;
            overlayImage.src = avatar.getAttribute('data-overlay-src') || avatar.currentSrc || avatar.src;
            overlay.classList.remove('closing');
            overlay.classList.add('active');
            // подложка сразу непрозрачная и без CSS-перехода: гаснет только вручную, в такт морфу
            backdrop.style.transition = 'none';
            backdrop.style.opacity = '1';
            closeBtn.focus();
            stopAnims();
            clearTimeout(inertTimer);

            var run = function () {
                var r = targetRect();
                var t = thumbRect();
                var st = thumbState(r, t);
                var dur = window.matchMedia('(max-width:1080px)').matches ? 380 : 440;

                placeFrame(r);
                frame.style.borderRadius = '18px';
                frame.style.boxShadow = 'none';
                frame.style.transform = st.transform;
                frame.style.clipPath = st.clip;
                overlayImage.style.opacity = '1';

                // фиксируем фон до старта анимации: сдвиг из-за скроллбара скрыт подложкой
                lockScroll(true);
                setBackgroundInert(true);

                // трансформ и маска живут с разными таймингами: маска приходит к кругу
                // раньше, чтобы на финише не было «таблетки» и скачка в аватар
                var anim = frame.animate([
                    { transform: st.transform },
                    { transform: 'translate3d(0,0,0) scale(1)' }
                ], { duration: dur, easing: EASE, fill: 'both' });
                var clipAnim = frame.animate([
                    { clipPath: st.clip },
                    { clipPath: OPEN_CLIP }
                ], { duration: Math.round(dur * 0.55), easing: 'ease-out', fill: 'both' });

                frame.style.opacity = '0';
                var fadeIn = frame.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out', fill: 'both' });
                anims = [anim, clipAnim, fadeIn];

                anim.finished.then(function () {
                    if (!overlay.classList.contains('active')) return;
                    frame.style.transform = '';
                    frame.style.clipPath = '';
                    frame.style.boxShadow = SHADOW;
                    frame.style.opacity = '1';
                    stopAnims();
                }).catch(function () {});
            };
            if (overlayImage.complete && overlayImage.naturalWidth) run();
            else overlayImage.addEventListener('load', function once() {
                overlayImage.removeEventListener('load', once);
                run();
            });
        }

        function close() {
            var r = targetRect();
            var t = thumbRect();
            var st = thumbState(r, t);
            var dur = window.matchMedia('(max-width:1080px)').matches ? 360 : 440;

            stopAnims();
            clearTimeout(inertTimer);
            placeFrame(r);
            frame.style.transform = '';
            frame.style.clipPath = '';
            frame.style.boxShadow = 'none';

            if (lastFocus && lastFocus.focus) lastFocus.focus();

            frame.style.opacity = '1';
            var anim = frame.animate([
                { transform: 'translate3d(0,0,0) scale(1)' },
                { transform: st.transform }
            ], { duration: dur, easing: 'cubic-bezier(.2,.9,.26,1)', fill: 'both' });
            var clipAnim = frame.animate([
                { clipPath: OPEN_CLIP },
                { clipPath: st.clip }
            ], { duration: Math.round(dur * 0.68), easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'both' });

            var fadeOut = frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(dur * 0.34), delay: Math.round(dur * 0.58), easing: 'ease-in', fill: 'both' });

            // затемнение уходим плавно и ДО конца морфа, чтобы в момент посадки страница
            // уже проявлялась, а не вспыхивала после снятия класса
            backdrop.style.transition = 'none';
            var fadeBackdrop = backdrop.animate([
                { opacity: 1 },
                { opacity: 0 }
            ], { duration: Math.round(dur * 0.55), delay: Math.round(dur * 0.38), easing: 'ease-in-out', fill: 'both' });

            anims = [anim, clipAnim, fadeOut, fadeBackdrop];

            // разблокируем страницу сразу: пересчёт происходит под непрозрачной подложкой,
            // поэтому в конце не будет ни скачка скроллбара, ни вспышки
            requestAnimationFrame(function () {
                lockScroll(false);
                setBackgroundInert(false);
            });



            anim.finished.then(function () {
                overlay.classList.remove('active');
                frame.style.transform = '';
                frame.style.clipPath = '';
                frame.style.boxShadow = SHADOW;
                frame.style.opacity = '0';
                backdrop.style.opacity = '0';
                stopAnims();
            }).catch(function () {});
        }

        avatar.addEventListener('click', open);
        avatar.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open();
            }
        });

        closeBtn.addEventListener('click', close);
        backdrop.addEventListener('click', close);

        overlay.addEventListener('keydown', e => {
            if (e.key === 'Escape') { close(); return; }
            if (e.key !== 'Tab') return;

            const focusables = overlay.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])');
            if (!focusables.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];

            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        });
    }
})();

// Колонтитул браузера при печати: дата и нумерация остаются, а дублирующий заголовок убираем
(function printTitleGuard() {
    var originalTitle = document.title;
    window.addEventListener('beforeprint', function () { document.title = ' '; });
    window.addEventListener('afterprint', function () { document.title = originalTitle; });
})();

// Печать: дата в верхнем колонтитуле (CSS @page margin box), без URL и без дубля заголовка
(function printStamp() {
    var root = document.documentElement;
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function stamp() {
        var d = new Date();
        var text = pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() +
                   '  ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        root.style.setProperty('--print-date', '"' + text + '"');
    }
    window.addEventListener('beforeprint', stamp);
    window.addEventListener('afterprint', function () { root.style.removeProperty('--print-date'); });
})();

// Мобильный пейджер разделов (вариант B): горизонтальный трек + нижняя «Щель»
(function mobilePager() {
    var mq = window.matchMedia('(max-width: 1080px)');
    var track = document.getElementById('mainContent');
    if (!track) return;
    var sections = Array.prototype.slice.call(track.querySelectorAll('.landing-section'));
    var menu = document.querySelector('.main-nav .nav-menu');
    var links = Array.prototype.slice.call(document.querySelectorAll('.main-nav .nav-link'));
    var current = 0;

    function centerNav(i) {
        if (!menu || !links[i]) return;
        var r = links[i].getBoundingClientRect();
        var m = menu.getBoundingClientRect();
        var target = menu.scrollLeft + (r.left - m.left) - (m.width - r.width) / 2;
        menu.scrollTo({ left: target, behavior: 'smooth' });
    }

    function setActive(i, center) {
        current = i;
        links.forEach(function (a, k) {
            a.classList.toggle('active', k === i);
            if (k === i) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
        if (center) centerNav(i);
    }

    function goTo(i, smooth) {
        i = Math.max(0, Math.min(sections.length - 1, i));
        track.scrollTo({ left: i * (track.clientWidth || window.innerWidth), behavior: smooth ? 'smooth' : 'auto' });
        setActive(i, true);
    }

    function indexOfHash(hash) {
        var id = (hash || '').replace('#', '');
        for (var k = 0; k < sections.length; k++) if (sections[k].id === id) return k;
        return -1;
    }

    if (!mq.matches) return;

    links.forEach(function (a, i) {
        a.addEventListener('click', function (e) {
            if (!mq.matches) return;
            e.preventDefault();
            var k = indexOfHash(a.getAttribute('href'));
            goTo(k < 0 ? i : k, true);
        });
    });

    // любые внутренние ссылки на разделы (кнопки в hero, статистика)
    document.addEventListener('click', function (e) {
        if (!mq.matches) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
        if (!a || a.closest('.main-nav') || a.closest('.m-slit')) return;
        var k = indexOfHash(a.getAttribute('href'));
        if (k < 0) return;
        e.preventDefault();
        goTo(k, true);
    }, true);

    var switchingTimer = 0, touchSwitching = false;
    function markSwitching() {
        track.classList.add('is-switching');
        clearTimeout(switchingTimer);
        // пока палец на ленте — не показываем индикаторы, даже если драг замер на паузу
        if (!touchSwitching) {
            switchingTimer = setTimeout(function () { track.classList.remove('is-switching'); }, 420);
        }
    }
    function endTouchSwitching() {
        touchSwitching = false;
        clearTimeout(switchingTimer);
        switchingTimer = setTimeout(function () { track.classList.remove('is-switching'); }, 420);
    }
    // касание/драг ленты: индикаторы разделов скрываются сразу, ещё до первого scroll-события
    track.addEventListener('touchstart', function () { touchSwitching = true; markSwitching(); }, { passive: true });
    track.addEventListener('touchend', endTouchSwitching, { passive: true });
    track.addEventListener('touchcancel', endTouchSwitching, { passive: true });
    window.__markSwitching = markSwitching;

    var t = 0;
    track.addEventListener('scroll', function () {
        markSwitching();
        clearTimeout(t);
        t = setTimeout(function () {
            var W = track.clientWidth || window.innerWidth;
            var i = Math.round(track.scrollLeft / W);
            if (i !== current) setActive(i, true);
        }, 90);
    }, { passive: true });

    sections.forEach(function (s) {
        s.addEventListener('scroll', function () { s.dataset.st = String(Math.round(s.scrollTop)); }, { passive: true });
    });

    window.addEventListener('resize', function () { if (mq.matches) goTo(current, false); });

    setActive(0, true);
})();

// Мобильная «Щель»: собственная нижняя навигация (концепт 01) + синхронизация с треком
(function mobileSlit() {
    var mq = window.matchMedia('(max-width: 1080px)');
    var track = document.getElementById('mainContent');
    if (!track) return;
    var source = Array.prototype.slice.call(document.querySelectorAll('.main-nav .nav-link'));
    if (!source.length) return;
    var bar = null, menu = null, items = [], accent = null;
    var sections = Array.prototype.slice.call(track.querySelectorAll('.landing-section'));
    var current = 0, navLock = false;
    var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
    function bezier(t) { return t * t * (3 - 2 * t); }

    function build() {
        // Статическая разметка .m-slit есть в HTML: на мобиле она видна с первого кадра (critical CSS),
        // поэтому при первом запуске переиспользуем её; пересборка (язык/ресайз) — как раньше, через createElement.
        var existing = document.querySelector('.m-slit');
        var reuse = !bar && existing && existing.querySelector('.m-slit-menu') &&
            existing.querySelectorAll('.m-slit-menu a').length === source.length &&
            existing.querySelector('.m-slit-accent');
        if (reuse) {
            bar = existing;
            menu = bar.querySelector('.m-slit-menu');
            accent = bar.querySelector('.m-slit-accent');
            items = Array.prototype.slice.call(menu.querySelectorAll('a'));
        } else {
            if (bar) bar.remove();
            else if (existing) existing.remove();
            bar = document.createElement('nav');
            bar.className = 'm-slit';
            menu = document.createElement('ul');
            menu.className = 'm-slit-menu';
            items = [];
        }
        // Подпись навигации — на текущем языке (словарь; при смене языка лента пересобирается).
        var slitDict = (window.__I18N__ && window.__I18N__[document.documentElement.lang === 'ru' ? 'ru' : 'en']) || {};
        bar.setAttribute('aria-label', (slitDict.a11y && slitDict.a11y.slit_label) || (document.documentElement.lang === 'ru' ? 'Разделы резюме' : 'Resume sections'));
        source.forEach(function (src, i) {
            var a = items[i];
            if (!a) {
                var li = document.createElement('li');
                a = document.createElement('a');
                li.appendChild(a);
                menu.appendChild(li);
                items.push(a);
            }
            a.href = src.getAttribute('href') || '#';
            a.textContent = (src.querySelector('.nav-label') || src).textContent.trim();
            a.addEventListener('click', function (e) { e.preventDefault(); goTo(i, true); });
        });
        // scroll-ленты: нужен и для статической разметки (свайп по «Щели» переключает раздел), и для пересобранной
        menu.addEventListener('scroll', onMenuScroll, { passive: true });
        if (!reuse) {
            bar.appendChild(menu);
            bar.appendChild(accent);
            document.body.appendChild(bar);
        }
        setActive(current, false);
        measureNav();
        // после пересборки (например, смены языка) возвращаем ленту к активному пункту:
        // иначе она прыгает в начало, хотя раздел остался прежним
        menu.scrollLeft = centerTarget(current);
        requestAnimationFrame(function () { measureNav(); menu.scrollLeft = centerTarget(current); markCenter(); });
    }

    var tween = 0, accRaf = 0, tweening = false;
    // позиция прокрутки, при которой пункт i стоит по центру ленты
    // одна длительность на обе анимации: лента навбара и переход секций
    // считаются от дистанции в экранах, а не от собственной ширины
    function transitionDur(dist) {
        return Math.min(780, Math.max(620, 620 + 70 * dist));
    }
    var navDurOverride = null;
    // Кэш геометрии: центры пунктов в координатах контента ленты и половина её ширины.
    // Считается один раз на сборку — пункты разной ширины (RU/EN), поэтому арифметика
    // "scrollLeft / шаг" врёт после смены языка.
    var itemCenters = [], navHalf = 0;
    function measureNav() {
        if (!menu || !items.length) return;
        var base = menu.scrollLeft;
        var mr = menu.getBoundingClientRect();
        navHalf = menu.clientWidth / 2;
        itemCenters = items.map(function (el) {
            var r = el.getBoundingClientRect();
            return (r.left - mr.left) + base + r.width / 2;
        });
    }
    function nearestIndex(sl) {
        if (!itemCenters.length) return current;
        var target = sl + navHalf;
        var best = 0, bestD = Infinity;
        for (var k = 0; k < itemCenters.length; k++) {
            var d = Math.abs(itemCenters[k] - target);
            if (d < bestD) { bestD = d; best = k; }
        }
        return best;
    }
    function centerTarget(i) {
        if (!itemCenters.length) return 0;
        return Math.max(0, itemCenters[i] - navHalf);
    }
    function centerNav(i) {
        if (!menu || !items[i]) return;
        var target = centerTarget(i);
        if (RM.matches) { menu.scrollLeft = target; markCenter(); return; }
        cancelAnimationFrame(tween);
        var from = menu.scrollLeft, delta = target - from, t0 = 0;
        // единая формула: та же длительность, что у перехода секций (transitionDur)
        var dur = dragging ? 260 : (navDurOverride != null ? navDurOverride : 520);
        tweening = true;
        // CSS задаёт scroll-snap-type:x mandatory !important, поэтому инлайновое ''none''
        // без !important его не перебивало: браузер тянул ленту к точке привязки в каждом
        // кадре — это и читалось как рывки
        menu.style.setProperty('scroll-snap-type', 'none', 'important');
        markCenter();
        function step(ts) {
            if (!t0) t0 = ts;
            var t = Math.min(1, (ts - t0) / dur);
            var e = 1 - Math.pow(1 - t, 2);
            menu.scrollLeft = from + delta * e;
            markCenter();
            if (t < 1) tween = requestAnimationFrame(step);
            else {
                tweening = false;
                menu.style.removeProperty('scroll-snap-type');
                markCenter();
            }
        }
        tween = requestAnimationFrame(step);
    }

    // маркер неподвижен и стоит по центру ленты (позиция в CSS), поэтому двигается
    // только подсветка пункта, который сейчас под ним. Без rect-чтений и трансформов.
    function centerIndexOf() {
        if (!menu || !items.length) return current;
        return Math.max(0, Math.min(items.length - 1, nearestIndex(menu.scrollLeft)));
    }
    function markCenter() {
        var i = centerIndexOf();
        items.forEach(function (a, k) { a.classList.toggle('is-center', k === i); });
    }

    var prevIndex = -1;
    function setActive(i, center) {
        var prev = prevIndex;
        prevIndex = i;
        current = i;
        items.forEach(function (a, k) {
            a.classList.toggle('active', k === i);
            if (k === i) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
        markCenter();
        if (center) centerNav(i);
    }

    function goTo(i, smooth) {
        i = Math.max(0, Math.min(sections.length - 1, i));
        var W = track.clientWidth || window.innerWidth;
        var from = track.scrollLeft, to = i * W;
        var dist = Math.abs(to - from) / W;
        var dur = transitionDur(dist);
        navDurOverride = dur;
        setActive(i, true);
        navDurOverride = null;
        if (!smooth || RM.matches || Math.abs(to - from) < 2) { track.scrollLeft = to; return; }
        navLock = true;
        // индикаторы разделов скрываем сразу при старте перехода (не ждём scroll)
        track.classList.add('is-switching');
        track.style.setProperty('scroll-snap-type', 'none', 'important');
        var t0 = 0;
        function step(ts) {
            if (!t0) t0 = ts;
            var t = Math.min(1, (ts - t0) / dur);
            var e = 1 - Math.pow(1 - t, 2);
            track.scrollLeft = from + (to - from) * e;
            if (t < 1) trackTween = requestAnimationFrame(step);
            else {
                track.scrollLeft = to;
                track.style.removeProperty('scroll-snap-type');
                navLock = false;
            }
        }
        trackTween = requestAnimationFrame(step);
    }

    // ===== Вариант B: тащишь ленту — раздел переключается на отпускании =====
    // (свайп остаётся свайпом, но центральный пункт становится активным разделом)
    var scrubbing = false, scrubTimer = 0, scrubStartX = 0, scrubStartScroll = 0;

    function scrubIndex() { return centerIndexOf(); }

    function commitScrub() {
        if (!menu || tweening || !scrubbing) return;
        scrubbing = false;
        var i = scrubIndex();
        if (i !== current) goTo(i, true);
        else markCenter();
    }


    // делегирование на document: лента пересобирается (язык/ресайз), а слушатели живут
    document.addEventListener('touchstart', function (e) {
        if (!mq.matches || !menu || !menu.contains(e.target)) return;
        // палец важнее анимации: если лента ещё доезжает к пункту, а человек уже
        // начал новый свайп — гасим твин, иначе жест игнорировался и раздел не
        // переключался при быстрых свайпах подряд
        if (tweening) {
            cancelAnimationFrame(tween);
            tweening = false;
            menu.style.removeProperty('scroll-snap-type');
        }
        scrubbing = true;
        scrubStartX = e.touches[0].clientX;
        scrubStartScroll = menu.scrollLeft;
        clearTimeout(scrubTimer);
    }, { passive: true });
    document.addEventListener('touchend', function () {
        if (!scrubbing || !menu) return;
        // лёгкий тап (лента не сдвинулась) — пусть сработает обычный клик по пункту
        if (Math.abs(menu.scrollLeft - scrubStartScroll) < 8) { scrubbing = false; markCenter(); }
    }, { passive: true });
    document.addEventListener('touchcancel', function () {
        if (!scrubbing) return;
        scrubbing = false; markCenter();
    }, { passive: true });

    function onMenuScroll() {
        if (accRaf || tweening) return;
        accRaf = requestAnimationFrame(function () {
            accRaf = 0;
            if (tweening) return;
            // пока ленту тащат пальцем — акцент идёт за ближайшим к центру пунктом:
            // это превью, раздел переключаем на отпускании
            markCenter();
            if (scrubbing) {
                clearTimeout(scrubTimer);
                scrubTimer = setTimeout(commitScrub, 150);
            }
        });
    }

    var sraf = 0, dragging = false, trackTween = 0, touchStartX = 0, touchMoved = false;
    track.addEventListener('touchstart', function (e) {
        dragging = true;
        touchMoved = false;
        touchStartX = e.touches[0].clientX;
    }, { passive: true });
    // палец по секциям важнее анимации перехода: иначе твин продолжал тянуть трек
    // к цели, пока человек вёл в другую сторону, и навбар оставался на прежней цели
    track.addEventListener('touchmove', function (e) {
        if (!touchMoved && Math.abs(e.touches[0].clientX - touchStartX) > 6) touchMoved = true;
        if (!touchMoved || !navLock) return;
        cancelAnimationFrame(trackTween);
        navLock = false;
        track.style.removeProperty('scroll-snap-type');
    }, { passive: true });
    track.addEventListener('touchend', function () { dragging = false; touchMoved = false; }, { passive: true });
    track.addEventListener('touchcancel', function () { dragging = false; touchMoved = false; }, { passive: true });

    track.addEventListener('scroll', function () {
        if (sraf) return;
        sraf = requestAnimationFrame(function () {
            sraf = 0;
            if (navLock) return;
            var W2 = track.clientWidth || window.innerWidth;
            var sl = track.scrollLeft;
            var pos = sl / W2;
            var i = Math.round(pos);
            if (i !== current) {
                var dir = i > current ? 1 : -1;
                var progress = dir > 0 ? (pos - current) : (current - pos);
                if (progress >= 0.56) setActive(i, true);
            }
        });
    }, { passive: true });

    window.addEventListener('resize', function () { if (mq.matches) goTo(current, false); });

    if (mq.matches) build();
    // шрифты догружаются позже — после них ширины пунктов меняются, кэш надо обновить
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () { measureNav(); menu && (menu.scrollLeft = centerTarget(current)); markCenter(); });
    }
    window.addEventListener('resize', function () { if (mq.matches) { measureNav(); markCenter(); } });
    mq.addEventListener('change', function (e) {
        if (e.matches) build();
        else if (bar) { bar.remove(); bar = null; }
    });

    document.addEventListener('click', function (e) {
        if (!mq.matches || !bar) return;
        if (e.target.closest && e.target.closest('.language-switcher')) setTimeout(build, 120);
    }, true);
})();

// Мобильный индикатор прокрутки внутри раздела
(function mobileScrollIndicators() {
    var mq = window.matchMedia("(max-width: 1080px)");
    var track = document.getElementById("mainContent");
    if (!track) return;
    var bars = [];

    function build() {
        bars.forEach(function (b) { b.el.remove(); });
        bars = [];
        if (!mq.matches) return;
        Array.prototype.forEach.call(track.querySelectorAll(".landing-section"), function (sec) {
            var bar = document.createElement("span");
            bar.className = "m-scrollbar";
            var thumb = document.createElement("i");
            bar.appendChild(thumb);
            sec.appendChild(bar);
            var rec = { sec: sec, el: bar, thumb: thumb, on: false, travel: 0, max: 0, raf: 0 };
            bars.push(rec);
            sec.addEventListener("scroll", function () {
                if (rec.raf) return;
                rec.raf = requestAnimationFrame(function () { rec.raf = 0; paint(rec); });
            }, { passive: true });
            measure(rec);
        });
    }

    // Размеры считаем только при сборке/ресайзе, на скролле — один transform.
    function measure(rec) {
        var sec = rec.sec;
        var sh = sec.scrollHeight, ch = sec.clientHeight;
        var scrollable = sh - ch > 32;
        if (rec.on !== scrollable) { rec.on = scrollable; sec.classList.toggle("has-scroll", scrollable); }
        if (!scrollable) return;
        var trackH = rec.el.clientHeight;
        var thumbH = Math.min(Math.round(trackH * 0.34), Math.max(28, Math.round(trackH * ch / sh)));
        rec.max = sh - ch;
        rec.travel = Math.max(0, trackH - thumbH);
        rec.thumb.style.height = thumbH + "px";
    }

    function paint(rec) {
        if (!rec.on || !rec.max) return;
        var k = Math.min(1, Math.max(0, rec.sec.scrollTop / rec.max));
        rec.thumb.style.transform = 'translate3d(0,' + (rec.travel * k).toFixed(1) + 'px,0)';
    }

    function refreshIndicators() { bars.forEach(function (b) { measure(b); paint(b); }); }

    if (mq.matches) build();
    setTimeout(refreshIndicators, 600);
    document.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('.language-switcher')) setTimeout(refreshIndicators, 400);
    }, true);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { setTimeout(refreshIndicators, 200); });
    mq.addEventListener("change", build);
    window.addEventListener("resize", function () { bars.forEach(function (b) { measure(b); paint(b); }); });
})();

// Мобильный копирайт внизу контактов
(function mobileCopyright() {
    var mq = window.matchMedia("(max-width: 1080px)");

    function build() {
        var old = document.querySelector(".m-copyright");
        if (old) old.remove();
        var contact = document.getElementById("contact");
        var footer = document.querySelector(".main-footer");
        if (!contact || !footer) return;
        var src = footer.querySelector("p");
        if (!src) return;
        var el = document.createElement("p");
        el.className = "m-copyright";
        el.textContent = src.textContent.replace(/\s+/g, " ").trim();
        contact.appendChild(el);
    }

    build();
    window.addEventListener("resize", build);
    document.addEventListener("click", function (e) {
        if (e.target.closest && e.target.closest(".language-switcher")) setTimeout(build, 450);
    }, true);
    window.addEventListener("load", function () { setTimeout(build, 300); });
})();


// Мобильные переходы разделов: «фокус» (B) по scrollLeft
(function mobileTransitions() {
    var mq = window.matchMedia('(max-width: 1080px)');
    var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
    var track = document.getElementById('mainContent');
    if (!track) return;
    var recs = [], raf = 0, arrivalTimer = 0, lastIndex = -1;

    function weak() {
        return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 2;
    }

    function unwrap() {
        recs.forEach(function (o) {
            [].slice.call(o.inner.children).forEach(function (el) { o.sec.insertBefore(el, o.inner); });
            o.inner.remove();
            o.sec.style.removeProperty('will-change');
        });
        recs = [];
    }

    function wrap() {
        unwrap();
        if (!mq.matches || RM.matches || weak()) return;
        var sections = [].slice.call(track.querySelectorAll('.landing-section'));
        sections.forEach(function (sec) {
            var inner = document.createElement('div');
            inner.className = 'mtr-inner';
            [].slice.call(sec.children).forEach(function (el) {
                if (el.classList.contains('m-scrollbar') || el.classList.contains('m-copyright')) return;
                inner.appendChild(el);
            });
            sec.insertBefore(inner, sec.firstChild);
            recs.push({ sec: sec, inner: inner, on: false });
        });
        paint();
        arrival(true);
    }

    var prevSl = null;
    function clearFx() {
        recs.forEach(function (o) {
            if (!o.on) return;
            o.inner.style.transform = "";
            o.inner.style.opacity = "";
            o.inner.style.filter = "";
            o.on = false;
        });
    }
    function paint() {
        raf = 0;
        if (!recs.length) return;
        var W = track.clientWidth || window.innerWidth;
        var sl = track.scrollLeft;
        // дальний программный прыжок: лента летит десятки px за кадр, эффекты на всех
        // проезжающих секциях только жрут кадры и на телефоне дают «ватность»
        var fast = prevSl !== null && Math.abs(sl - prevSl) > 40;
        prevSl = sl;
        if (fast) { clearFx(); prevSl = sl; return; }
        recs.forEach(function (o) {
            var base = o.sec.offsetLeft;
            var a = Math.min(1, Math.abs((base - sl) / W));
            if (a > 1.25) {
                if (o.on) {
                    o.inner.style.transform = '';
                    o.inner.style.opacity = '';
                    o.inner.style.filter = '';
                    o.on = false;
                }
                return;
            }
            o.on = true;
            var e = Math.pow(a, 1.05);
            var outgoing = (base - sl) < 0;
            var scale = outgoing ? 1 - 0.09 * e : 1 - 0.04 * e;
            o.inner.style.transform = 'scale(' + scale.toFixed(4) + ')';
            o.inner.style.opacity = (1 - (outgoing ? 0.70 : 0.50) * e).toFixed(3);
            // Блюр убран: это paint-свойство, на мобилке съедало кадры. Фокус — масштабом и прозрачностью.
        });
        clearTimeout(arrivalTimer);
        arrivalTimer = setTimeout(arrival, 170);
    }

    function arrival(force) {
        if (!recs.length) return;
        var W = track.clientWidth || window.innerWidth;
        var i = Math.round(track.scrollLeft / W);
        if (i === lastIndex && !force) return;
        lastIndex = i;
        var rec = recs[i];
        if (!rec) return;
        return;
    }

    var settleTimer = 0;
    function settle() {
        var W = track.clientWidth || window.innerWidth;
        var i = Math.round(track.scrollLeft / W);
        recs.forEach(function (o, k) {
            if (k === i && o.on) {
                o.inner.style.transform = '';
                o.inner.style.opacity = '';
                o.inner.style.filter = '';
                o.on = false;
            }
        });
    }

    track.addEventListener('scroll', function () {
        if (!recs.length) return;
        if (!raf) raf = requestAnimationFrame(paint);
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, 140);
    }, { passive: true });

    mq.addEventListener('change', wrap);
    RM.addEventListener('change', wrap);
    window.addEventListener('beforeprint', function () {
        recs.forEach(function (o) {
            o.inner.style.transform = '';
            o.inner.style.opacity = '';
            o.inner.style.filter = '';
        });
    });

    wrap();
    setTimeout(wrap, 400);
})();


// Доводка просмотра аватара: пружинка при открытии и смахивание вниз
(function avatarPolish() {
    var overlay = document.getElementById('avatarOverlay');
    var image = document.getElementById('overlayImage');
    var closeBtn = document.getElementById('overlayClose');
    var backdrop = overlay ? overlay.querySelector('.overlay-backdrop') : null;
    var frame = image ? image.closest('.overlay-frame') : null;
    if (!overlay || !image || !closeBtn || !frame) return;
    var RM = window.matchMedia('(prefers-reduced-motion: reduce)');

    new MutationObserver(function () {
        var on = overlay.classList.contains('active');
        if (!on) {
            frame.style.transform = '';
            // не сбрасываем в '', иначе на мобилке без своей opacity-правил
            // подложка остаётся opacity:1 и экран «темнеет» после закрытия
            if (backdrop) backdrop.style.opacity = '0';
        }
    }).observe(overlay, { attributes: true, attributeFilter: ['class'] });

    var startY = 0, dy = 0, dragging = false, t0 = 0;

    image.addEventListener('pointerdown', function (e) {
        if (!overlay.classList.contains('active')) return;
        dragging = true; startY = e.clientY; dy = 0; t0 = performance.now();
        image.classList.add('is-dragging');
        if (image.setPointerCapture) image.setPointerCapture(e.pointerId);
    });

    image.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        dy = e.clientY - startY;
        var d = Math.min(Math.abs(dy), 220);
        var scale = 1 - d / 2600;
        frame.style.transform = 'translate3d(0,' + dy + 'px,0) scale(' + scale.toFixed(4) + ')';
        if (backdrop) backdrop.style.opacity = String(Math.max(0.35, 1 - d / 320));
    });

    function endDrag(e) {
        if (!dragging) return;
        dragging = false;
        image.classList.remove('is-dragging');
        var v = Math.abs(dy) / Math.max(1, performance.now() - t0);
        if (Math.abs(dy) > 120 || v > 0.55) {
            closeBtn.click();
            return;
        }
        frame.style.transform = '';
        if (backdrop) backdrop.style.opacity = '';
    }

    image.addEventListener('pointerup', endDrag);
    image.addEventListener('pointercancel', endDrag);
})();


// «Фонарик» у курсора: мягкое пятно по странице и блик внутри карточек.


// «Фонарик» у курсора: мягкое пятно, следующее за указателем по странице.
// Только точный указатель, без reduced-motion, не на печати и не на мобильной вёрстке.
(function cursorLight() {
    if (!window.matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var SIZE = 280, HALF = SIZE / 2, K = 40;
    var glow = document.createElement('div');
    glow.className = 'cursor-glow';
    glow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(glow);

    var gx = innerWidth / 2, gy = innerHeight / 2;
    var tx = gx, ty = gy, raf = 0, last = 0, visible = false;
    // в lite во время пасхалки «фонарик» не нужен: у игры свой прицел/мухобойка,
    // а лишний слой и rAF на каждое движение мыши на CPU-композитинге только мешают
    function gameLite() {
        return document.documentElement.classList.contains('perf-lite') &&
            document.body.classList.contains('bugs-active');
    }

    function place() {
        glow.style.transform = 'translate3d(' + (gx - HALF).toFixed(1) + 'px,' + (gy - HALF).toFixed(1) + 'px,0)';
    }
    // экспоненциальное сглаживание по времени кадра: одинаково на 60 и 120 Гц
    function frame(now) {
        if (gameLite()) { raf = 0; last = 0; return; }
        var dt = Math.min(48, last ? now - last : 16) / 1000;
        last = now;
        var a = 1 - Math.exp(-K * dt);
        gx += (tx - gx) * a;
        gy += (ty - gy) * a;
        place();
        if (Math.abs(tx - gx) > 0.35 || Math.abs(ty - gy) > 0.35) {
            raf = requestAnimationFrame(frame);
        } else {
            raf = 0; last = 0; gx = tx; gy = ty; place();
        }
    }
    function show() { visible = true; glow.style.opacity = '1'; }
    function hide() { visible = false; glow.style.opacity = '0'; }

    window.addEventListener('pointermove', function (e) {
        tx = e.clientX; ty = e.clientY;
        if (gameLite()) { if (visible) hide(); return; }
        if (!visible) show();
        if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: true });

    // курсор ушёл из окна/вкладки — фонарик гаснет, а не висит в последней точке
    document.addEventListener('pointerleave', hide);
    window.addEventListener('pointerleave', hide);
    document.addEventListener('pointerout', function (e) { if (!e.relatedTarget) hide(); });
    document.addEventListener('mouseout', function (e) { if (!e.relatedTarget && !e.toElement) hide(); });
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', function () { if (document.hidden) hide(); });
    window.addEventListener('pointerenter', function () { if (!visible) show(); });

    place();
    show();
})();

// ==================== АДАПТАЦИЯ ПОД СЛАБОЕ ЖЕЛЕЗО ====================
// Бывает, что браузер уходит в программный композитор (Chrome на старых Mac/Intel
// с выключенным GPU-композитингом). Тогда каждый кадр — копирование всех слоёв,
// и анимированные авроры + полноэкранный canvas пыли съедают кадры.
// Меряем кадры сразу после загрузки: если 60 fps не держатся — гасим фоновое движение.
(function adaptToWeakGpu() {
    var root = document.documentElement;
    var reduceMotion = false;
    try { reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    // ?fx=none — в тихом режиме убрать и декор. По умолчанию эффекты остаются:
    // замеры на Mac-трейсах показали, что пыль+фонарик+дрейф стоят ~2 fps из 31,
    // а вся цена — полный композит экрана при прокрутке (поэтому гасим ambient и переход).
    var fx = "";
    try { fx = new URLSearchParams(location.search).get("fx") || ""; } catch (e) {}
    var fxNone = fx.split(/[,\s+]+/).indexOf("none") >= 0;

    function enable() {
        root.classList.add("perf-lite");
        if (fxNone) root.classList.add("fx-none");
        window.__perfLite = true;
    }

    // Автодетект: пассивный монитор кадров вместо разового замера.
    // Разовый замер отменялся, если пользователь начинал листать сразу после загрузки,
    // и на медленных машинах lite не включался вообще.
    function start() {
        // Скользящее окно из последних 40 кадров. Раньше ждали 45 кадров и две серии подряд —
        // на маке это ~4 секунды, за которые пользователь успевал проскочить 5 разделов.
        // ПЕРФ: монитор кадров нужен только на старте. Раньше он крутился rAF-циклом 60/с
        // весь сеанс (в L0 это лишние ~60 rAF/с в покое и +время main-thread). Если за 8 с
        // кадры стабильные — выключаем; на слабой машине lite включится за первые 1–2 с.
        var AUTO_LITE_MS = 8000;
        var buf = [], last = 0, bad = 0, done = false, n = 0, t0 = performance.now();
        function tick(t) {
            if (done) return;
            requestAnimationFrame(tick);
            if (document.hidden) { buf.length = 0; last = 0; t0 = performance.now(); return; }
            if (last) buf.push(t - last);
            last = t;
            if (buf.length > 24) buf.shift();
            if (performance.now() - t0 < 500) return;   // кадры загрузки не судим
            if (buf.length < 12) return;
            if (++n % 3) return;                        // смотрим каждые 3 кадра
            var s = buf.slice().sort(function (a, b) { return a - b; });
            var med = s[s.length >> 1];
            var p75 = s[Math.floor((s.length - 1) * 0.75)];
            if (med > 28 || p75 > 26) { enable(); done = true; return; }   // явно плохо - сразу
            if (med > 21) { if (++bad >= 2) { enable(); done = true; } } else bad = 0;
            if (!done && performance.now() - t0 > AUTO_LITE_MS) done = true; // кадры стабильные — монитор больше не нужен
        }
        requestAnimationFrame(tick);
    }

    // ?bg=baked — запечённый фон: авроры и зерно одной картинкой (один слой вместо четырёх).
    // Дрейф аврор при этом пропадает, поэтому это опция, а не поведение по умолчанию.
    if (/[?&]bg=baked(&|$)/.test(location.search) || root.classList.contains("bg-baked")) {
        root.classList.add("bg-baked");
    }

    // ручное включение для проверки на конкретной машине: ?lite=1
    var forced = /[?&]lite=1(&|$)/.test(location.search) || /(^|#)lite$/.test(location.hash);
    if (forced) {
        if (document.readyState === "complete") enable(); else window.addEventListener("load", enable);
        return;
    }

    if (reduceMotion) {
        if (document.readyState === "complete") enable(); else window.addEventListener("load", enable);
        return;
    }

    if (document.readyState !== "loading") start();
    else document.addEventListener("DOMContentLoaded", start);
})();
