// src/desktop/drum.js — навбар-барабан и шапка (только десктоп ≥1081px)
// Активный пункт стоит в центре: при раскрытии едут высота, верх и скролл.
(function () {
  'use strict';
  var mq = window.matchMedia('(min-width: 1081px)');
  var root = document.documentElement;
  var menu = document.querySelector('.nav-menu');
  var nav = document.getElementById('mainNav');
  if (!menu || !nav) return;

  // Лента барабана: li живут в .nav-track, и всё движение (закрытый ролл, recenter,
  // раскрытие/закрытие, полёт раскрытого) идёт через translate3d этого слоя.
  // Почему не menu.scrollTop: Chrome квантует scrollTop (~0.57 px на DPR2), и шаги
  // ленты получались рваными (2.86 → 1.72 → 2.28 → 0.57 → 2.28 px/кадр) при плавном
  // скролле страницы; плюс scrollTop перерисовывал ленту в маске каждый кадр.
  // translate3d — композиторный слой: субпиксельно, без layout/paint на кадр.
  var track = null;
  var rollPos = 0; // текущая «прокрутка» ленты в px (0 = открытый барабан, active*SLOT = закрытый)
  function ensureTrack() {
    if (track) return track;
    if (!mq.matches) return null;
    track = document.createElement('div');
    track.className = 'nav-track';
    while (menu.firstChild) track.appendChild(menu.firstChild);
    menu.appendChild(track);
    menu.scrollTop = 0;
    return track;
  }
  function unwrapTrack() {
    if (!track) return;
    while (track.firstChild) menu.insertBefore(track.firstChild, track);
    track.remove();
    track = null;
    rollPos = 0;
    menu.scrollTop = 0;
  }
  function applyRoll(s) {
    rollPos = s;
    if (track) track.style.transform = 'translate3d(0,' + (-s).toFixed(2) + 'px,0)';
    else menu.scrollTop = Math.round(s);
  }

  var logo = nav.querySelector('.nav-logo');
  if (logo) {
    var header = document.createElement('header');
    header.className = 'site-header';
    header.appendChild(logo);
    document.body.insertBefore(header, document.body.firstChild);
  }

  // появление блоков: один раз при входе раздела
  document.documentElement.classList.add('has-js');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.3 });
    Array.prototype.forEach.call(document.querySelectorAll('.landing-section'), function (s) { io.observe(s); });
  } else {
    Array.prototype.forEach.call(document.querySelectorAll('.landing-section'), function (s) { s.classList.add('is-in'); });
  }

  var SLOT = 44;
  var CLOSED = 220;
  var OPEN = 528;
  var HALF = 110;
  var CONTENT = 528;
  var DUR_OPEN = 300;
  var DUR_CLOSE = 420;
  var raf = null;
  var opened = false;

  function links() { return Array.prototype.slice.call(menu.querySelectorAll('.nav-link')); }
  function activeIndex() {
    var i = links().findIndex(function (a) { return a.classList.contains('active'); });
    return i < 0 ? 0 : i;
  }
  function centerY() { return window.innerHeight / 2; }
  function closedTop() { return centerY() - HALF; }
  function openTop() { return closedTop() - activeIndex() * SLOT; }
  function maxScroll(h) { return Math.max(0, CONTENT - h); }
  function ease(t) { return 1 - Math.pow(1 - t, 2); }
  var navAnimating = false;
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = null; } navAnimating = false; }

  function animate(h1, t1, s1, dur, h0, t0, s0, done) {
    stop();
    navAnimating = true;
    var t0ms = performance.now();
    menu.style.height = h0 + 'px';
    function step(t) {
      var p = Math.min(1, (t - t0ms) / dur);
      var e = ease(p);
      var h = h0 + (h1 - h0) * e;
      // пишем только изменившиеся значения: при «докрутке» закрытого барабана
      // высота и top не меняются, и лишние записи зря инвалидируют layout
      var topStr = (t0 + (t1 - t0) * e).toFixed(2) + 'px';
      if (nav.style.top !== topStr) nav.style.top = topStr;
      var hStr = h.toFixed(1) + 'px';
      if (menu.style.height !== hStr) { menu.style.height = hStr; nav.style.height = hStr; }
      applyRoll(s0 + (s1 - s0) * e);
      if (p < 1) { raf = requestAnimationFrame(step); return; }
      raf = null;
      menu.style.height = '';
      nav.style.height = '';
      navAnimating = false;
      if (done) done();
    }
    raf = requestAnimationFrame(step);
  }

  // «Барабан» в раскрытом виде: при переходе между разделами активная ячейка
  // стоит на месте, а сквозь неё проезжают промежуточные пункты.
  var flightRaf = 0;
  function setActiveOnly(i) {
    var all = links();
    for (var k = 0; k < all.length; k++) all[k].classList.toggle('active', k === i);
  }
  function openTopFor(i) { return closedTop() - i * SLOT; }
  function startDrumFlight(to) {
    var from = activeIndex();
    if (from === to) return;
    var secs = Array.prototype.slice.call(document.querySelectorAll('.landing-section'));
    if (!secs[to]) return;
    var startY = window.pageYOffset;
    var endY = secs[to].offsetTop;
    var lastIdx = -1;
    window.__drumFlight = true;
    cancelAnimationFrame(flightRaf);
    function step() {
      var span = endY - startY;
      var t = span === 0 ? 1 : (window.pageYOffset - startY) / span;
      t = Math.max(0, Math.min(1, t));
      var idxF = from + (to - from) * t;
      nav.style.top = (closedTop() - idxF * SLOT).toFixed(2) + 'px';
      var idx = Math.round(idxF);
      if (idx !== lastIdx) { lastIdx = idx; setActiveOnly(idx); }
      if (window.__drumFlight) { flightRaf = requestAnimationFrame(step); }
      else {
        setActiveOnly(to);
        applyRoll(0);
        nav.style.top = Math.round(openTopFor(to)) + 'px';
        checkProximity();
      }
    }
    flightRaf = requestAnimationFrame(step);
  }
  window.__drumFlightEnd = function () {
    window.__drumFlight = false;
  };
  window.__drumIsOpen = function () { return opened; };
  window.__drumFlightStart = startDrumFlight;

  // Синхронизация закрытого «барабана» с переходом разделов: на время твина
  // прокрутки список и активный пункт идут ровно по прогрессу перехода
  // (та же кривая и длительность), без собственной 260-мс анимации recenter,
  // которая раньше стартовала только в момент смены класса .active (в середине
  // или конце пролёта) и визуально не совпадала с движением секции.
  var syncDriving = false;
  window.__drumSync = function (idxF) {
    if (!mq.matches || opened) return;
    if (!syncDriving) { syncDriving = true; stop(); }
    var n = links().length;
    var f = Math.max(0, Math.min(n - 1, idxF));
    applyRoll(f * SLOT);           // без Math.round: трансформ субпиксельный
    var idx = Math.round(f);
    if (idx !== activeIndex()) { setActiveOnly(idx); updateDists(); }
  };
  // keepAnimated=true — для мгновенных переходов (lite / reduced / ?step=instant):
  // страница переключается сразу, а закрытый барабан плавно докручивается за 260 мс
  // (как было до синхронизации; синхронизировать нечего — скролла нет).
  window.__drumSyncEnd = function (to, keepAnimated) {
    if (!mq.matches) return;
    syncDriving = false;
    stop();
    setActiveOnly(to);
    updateDists();
    if (opened) {
      applyRoll(0);
      nav.style.top = Math.round(openTopFor(to)) + 'px';
      return;
    }
    if (keepAnimated) {
      if (Math.abs(rollPos - activeIndex() * SLOT) > 1) recenter(true);
      return;
    }
    recenter(false);
  };

  function open() {
    if (gameActive()) return;
    // пока грузится style.css (страница на critical CSS) — раскрытое меню не стилизовано;
    // откроется после html.css-ready (клики по пунктам в это время очередятся inline-скриптом)
    if (root.classList.contains('css-loading')) return;
    if (!mq.matches || opened) return;
    var h0 = menu.getBoundingClientRect().height;
    var t0 = nav.getBoundingClientRect().top;
    var s0 = rollPos;
    menu.style.height = h0 + 'px';
    nav.style.height = h0 + 'px';
    var k = activeIndex();
    opened = true;
    menu.classList.add('is-open');
    menu.classList.add('is-expanded');
    // высота, верх и прокрутка едут вместе: ни один пункт не перепрыгивает
    animate(OPEN, openTop(), 0, DUR_OPEN, h0, t0, s0);
  }

  function close() {
    if (window.__drumFlight) return;
    if (!mq.matches || !opened) return;
    var h0 = menu.getBoundingClientRect().height;
    var t0 = nav.getBoundingClientRect().top;
    var s0 = rollPos;
    menu.style.height = h0 + 'px';
    nav.style.height = h0 + 'px';
    opened = false;
    menu.classList.remove('is-expanded');
    menu.classList.remove('is-open');
    links().forEach(function (a) { a.classList.remove('reveal-in'); });
    animate(CLOSED, closedTop(), activeIndex() * SLOT, DUR_CLOSE, h0, t0, s0, function () {
      // лента уже в целевой позиции (s1 = active*SLOT) — просто фиксируем состояние
      recenter(false);
    });
  }

  // Плавная доводка закрытого барабана к активному пункту (внешние смены раздела,
  // lite-переходы). На время ролла выключаем цветовые/масштабные transition пунктов:
  // иначе смена активного запускала 300-мс перекраску текста в маске (лишние paint).
  function recenter(animated, done) {
    if (!mq.matches || opened || navAnimating) return;
    var s = activeIndex() * SLOT;
    if (animated) {
      var h0 = menu.getBoundingClientRect().height;
      if (h0 < 1) h0 = CLOSED;
      root.classList.add('nav-syncing');
      animate(CLOSED, closedTop(), s, 260, h0, nav.getBoundingClientRect().top, rollPos, function () {
        root.classList.remove('nav-syncing');
        if (done) done();
      });
    } else {
      stop();
      menu.style.height = '';
      nav.style.top = Math.round(closedTop()) + 'px';
      applyRoll(s);
    }
  }

  // мягкий триггер по приближению курсора
  var NEAR = 30, FAR = 56;
  var nearX = 0, nearY = 0, queued = false;
  function navZone() {
    var mid = window.innerHeight / 2;
    var pad = 26;
    if (opened) {
      var r = nav.getBoundingClientRect();
      var top = Math.min(r.top, openTop());
      return { left: r.left - 18, right: r.right + 18, top: top - pad, bottom: top + OPEN + pad };
    }
    return { left: nav.offsetLeft - 12, right: nav.offsetLeft + nav.offsetWidth + 12,
             top: mid - HALF - 44, bottom: mid + HALF + 44 };
  }
  function distanceToNav() {
    var r = navZone();
    var dx = Math.max(r.left - nearX, 0, nearX - r.right);
    var dy = Math.max(r.top - nearY, 0, nearY - r.bottom);
    return Math.sqrt(dx * dx + dy * dy);
  }
  function gameActive() { return !!document.querySelector('.bug-layer'); }
  function checkProximity() {
    // nav-scroll-guard
    queued = false;
    if (!mq.matches) return;
    if (gameActive()) { if (opened) close(); return; }   // во время пасхалки барабан не раскрываем
    var d = distanceToNav();
    if (d <= NEAR) { if (!opened) open(); }
    else if (d >= FAR) { if (opened) close(); }
  }
  document.addEventListener('mousemove', function (e) {
    nearX = e.clientX; nearY = e.clientY;
    // во время пасхалки барабан не раскрываем и rAF на каждое движение мыши не гоняем
    // (закрытие при старте игры делает gameObs)
    if (gameActive()) return;
    if (!queued) { queued = true; requestAnimationFrame(checkProximity); }
  }, { passive: true });

  nav.addEventListener('focusin', function () { if (!gameActive()) open(); });
  nav.addEventListener('focusout', function (e) { if (!nav.contains(e.relatedTarget)) close(); });

  function updateDists() {
    var all = links();
    var k = activeIndex();
    for (var i = 0; i < all.length; i++) all[i].setAttribute("data-dist", String(Math.min(4, Math.abs(i - k))));
  }
  var gameObs = new MutationObserver(function () {
    if (gameActive() && opened) close();
  });
  gameObs.observe(document.body, { childList: true });
  var obs = new MutationObserver(function () {
    updateDists();
    // в раскрытом состоянии не двигаем барабан: он уже показывает все пункты,
    // а прыжок на 44px при смене активного и был тем самым «скачком».
    // Во время синхронизированного перехода список ведёт __drumSync.
    // После __drumSyncEnd список уже стоит в нужной позиции — повторный recenter
    // не нужен (иначе после каждого перехода запускался пустой 260-мс цикл).
    if (!opened && !syncDriving) {
      var target = activeIndex() * SLOT;
      if (Math.abs(rollPos - target) > 1) recenter(true);
    }
  });
  updateDists();
  links().forEach(function (a) { obs.observe(a, { attributes: true, attributeFilter: ['class'] }); });

  function reset() {
    stop();
    menu.classList.remove('is-open');
    menu.classList.remove('is-expanded');
    menu.style.height = '';
    nav.style.height = '';
    opened = false;
    root.classList.remove('nav-syncing');
    if (mq.matches) { ensureTrack(); nav.style.transform = 'none'; recenter(false); }
    else { unwrapTrack(); nav.style.transform = ''; nav.style.top = ''; menu.scrollTop = 0; }
  }

  window.addEventListener('resize', reset);
  mq.addEventListener('change', reset);
  window.addEventListener('load', function () { recenter(false); });

  if (mq.matches) { ensureTrack(); nav.style.transform = 'none'; recenter(false); }

})();



// мягкая прокрутка разделов: один контроллер для колеса, клавиш и меню
(function () {
  'use strict';
  var mq = window.matchMedia('(min-width: 1081px)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var sections = Array.prototype.slice.call(document.querySelectorAll('.landing-section'));
  // общее число слайдов для фолио "02 / 08"
  var TOTAL = ("0" + sections.length).slice(-2);
  for (var si = 0; si < sections.length; si++) sections[si].setAttribute("data-total", TOTAL);
  if (!sections.length) return;

  var root = document.documentElement;
  var animating = false, raf = 0, jumpRaf = 0, queued = 0;
  // тихий режим (script.js включает его на слабом GPU): переход без blur и scale —
  // на Retina blur всего main-content в программном композиторе съедает кадры целиком
  function liteMode() { return root.classList.contains('perf-lite'); }
  // ?step=instant — переход без анимации (один композит экрана вместо серии).
  // Нужно, чтобы на слабом GPU подобрать: анимированный переход или мгновенный.
  var STEP_INSTANT = /[?&]step=instant(&|$)/.test(location.search);
  // ?scroll=native — обычная свободная прокрутка вместо переходов по разделам.
  // На слабом GPU серия мгновенных прыжков на 768px читается хуже, чем плавный скролл.
  var SCROLL_NATIVE = /[?&]scroll=native(&|$)/.test(location.search);
  // ?scroll=deck — вернуть прыжки по разделам даже в тихом режиме
  var SCROLL_DECK = /[?&]scroll=deck(&|$)/.test(location.search);
  if (SCROLL_NATIVE || SCROLL_DECK) root.classList.add(SCROLL_DECK ? 'scroll-deck' : 'scroll-native');
  // ?step=dip — мягкий переход «через затемнение»: дорогой композит экрана только один,
  // остальное — плавное изменение прозрачности одной шторки (её композитор тянет легче).
  var STEP_DIP = /[?&]step=dip(&|$)/.test(location.search);
  var DIP_IN = Math.min(600, Math.max(60, +(new URLSearchParams(location.search).get('dipin') || 150)));
  var DIP_OUT = Math.min(900, Math.max(80, +(new URLSearchParams(location.search).get('dipout') || 260)));
  var veil = null;
  function getVeil() {
    if (veil) return veil;
    veil = document.createElement('div');
    veil.id = 'deckVeil';
    veil.setAttribute('aria-hidden', 'true');
    veil.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;margin:0;z-index:80;' +
      'pointer-events:none;background:#070a0e;opacity:0;will-change:opacity;';
    document.body.appendChild(veil);
    return veil;
  }
  function dipTo(target, done) {
    var v = getVeil();
    animating = true;
    v.style.transition = 'opacity ' + DIP_IN + 'ms ease';
    v.style.opacity = '0.94';
    setTimeout(function () {
      root.classList.add('snap-off');
      var prev = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo(0, target);
      root.style.scrollBehavior = prev;
      root.classList.remove('snap-off');
      v.style.transition = 'opacity ' + DIP_OUT + 'ms ease';
      v.style.opacity = '0';
      setTimeout(function () { animating = false; done(); }, DIP_OUT + 30);
    }, DIP_IN + 10);
  }

  var DUR_MIN = 650, DUR_MAX = 810, DUR_FACTOR = 0.69;

  function indexAt(y) {
    var best = 0, bestD = Infinity;
    for (var i = 0; i < sections.length; i++) {
      var d = Math.abs(sections[i].offsetTop - y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  function setActive(i) {
    var links = document.querySelectorAll('.nav-menu .nav-link');
    for (var k = 0; k < links.length; k++) links[k].classList.toggle('active', k === i);
  }

  function flush() {
    if (!queued) return;
    var q = queued; queued = 0;
    goTo(indexAt(window.pageYOffset) + q);
  }

  // прыжок через несколько разделов: один кадр растворения, без пролёта
  function snapshot(el) {
    var clone = el.cloneNode(true);
    if (clone.id) clone.removeAttribute('id');
    var ids = clone.querySelectorAll('[id]');
    for (var i = 0; i < ids.length; i++) ids[i].removeAttribute('id');
    clone.setAttribute('aria-hidden', 'true');
    clone.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;margin:0;' +
      'z-index:60;pointer-events:none;opacity:1;transform:none;background:#070a0e;' +
      'transition:opacity 650ms ease, transform 650ms ease, filter 650ms ease;filter:blur(0px);';
    document.body.appendChild(clone);
    return clone;
  }

  function jumpTo(i, from, target, delta) {
    var fromEl = sections[from];
    var dirUp = delta > 0;
    // в тихом режиме переход короче: на Retina каждый кадр прокрутки = полный композит экрана
    var DUR = liteMode() ? 300 : 650;

    var out = snapshot(fromEl);
    var t0 = performance.now();

    root.classList.add('snap-off');
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, target);

    function frame(t) {
      var p = Math.min(1, (t - t0) / DUR);
      if (!liteMode()) {
        out.style.transform = 'scale(' + (1 + (dirUp ? -1 : 1) * 0.09 * Math.pow(p, 0.5)).toFixed(4) + ')';
        out.style.filter = 'blur(' + (12 * Math.pow(p, 0.55)).toFixed(1) + 'px)';
      }
      out.style.opacity = String(Math.max(0, 1 - 0.82 * p));
      if (p < 1) { jumpRaf = requestAnimationFrame(frame); return; }
      if (out.parentNode) out.parentNode.removeChild(out);
      root.classList.remove('snap-off');
      animating = false;
      flush();
    }
    cancelAnimationFrame(jumpRaf);
    jumpRaf = requestAnimationFrame(frame);
  }

  function goTo(i, lock) {
    if (i < 0 || i >= sections.length) return;
    var target = sections[i].offsetTop;
    var start = window.pageYOffset;
    var delta = target - start;
    if (Math.abs(delta) < 1) { animating = false; flush(); return; }
    if (STEP_DIP) { dipTo(target, flush); return; }
    // в тихом режиме переход мгновенный: на слабом GPU анимированный скролл всё равно рвётся
    if (reduce.matches || STEP_INSTANT || liteMode()) {
      cancelAnimationFrame(raf);
      window.scrollTo(0, target);
      // мгновенный путь не гоняет frame(), поэтому флаг сбрасываем вручную:
      // иначе обработчик клика навсегда выходит по if (animating) return
      if (window.__drumFlightEnd) window.__drumFlightEnd();
      if (window.__drumSyncEnd) window.__drumSyncEnd(i, true);
      window.__deckTween = false;
      animating = false;
      flush();
      return;
    }

    var DUR_MIN = 650, DUR_MAX = 810, FACTOR = 0.69;
    var back = delta < 0;
    var dur = Math.min(DUR_MAX, Math.max(DUR_MIN, Math.abs(delta) * FACTOR));
    // обратный переход чуть короче: «хвост» не должен читаться как задержка исчезновения раздела
    if (back) dur = Math.max(540, Math.round(dur * 0.86));
    // фиксируем выбранный раздел на всё время пролёта — только для явного выбора (тап/клик),
    // при прокрутке колесом подсветка идёт за фактической позицией
    if (lock) {
      window.__deckLockId = sections[i].id;
      window.__deckLockUntil = performance.now() + dur + 400;
    }
    var t0 = performance.now();
    var from = indexAt(start);
    var fromEl = sections[from];
    fromEl.style.transformOrigin = back ? '50% 100%' : '50% 0%';
    fromEl.style.willChange = 'transform, opacity, filter';
    var far = Math.abs(i - from) > 1;
    var toEl = sections[i];
    var incomingBlur = !far && from !== i;
    var scene = document.querySelector('.main-content') || document.body;
    animating = true;
    root.classList.add('snap-off');
    // на время пролёта выключаем 300-мс color/scale-transition пунктов: смена активного
    // не должна запускать перекраску текста в маске на каждом кадре (см. 60-overrides)
    root.classList.add('nav-syncing');
    // на время твина подсветкой и прокруткой барабана управляет синхронизация ниже,
    // а script.js не перебивает активный пункт своей логикой onScroll
    window.__deckTween = true;

    function frame(t) {
      var p = Math.min(1, (t - t0) / dur);
      var e = ease(p);
      window.scrollTo(0, start + delta * e);
      if (window.__drumSync) window.__drumSync(from + (i - from) * e);
      var lite = liteMode();
      if (!lite && far) { var bp = Math.min(1, p / 0.82);
        scene.style.filter = 'blur(' + (10 * Math.sin(Math.PI * bp)).toFixed(2) + 'px)'; }
      if (from !== i) {
        var k = p;
        // в обратном переходе уходящая секция гаснет полностью до конца пролёта: иначе её
        // масштабированный край (origin 50% 100%) ещё висит внизу и пропадает рывком в конце
        fromEl.style.opacity = String(back ? Math.max(0, 1 - 1.12 * k) : Math.max(0, 1 - 0.82 * k));
        if (!lite) {
          fromEl.style.filter = 'blur(' + (12 * Math.pow(k, 0.55)).toFixed(1) + 'px)';
          fromEl.style.transform = 'scale(' + (1 + (back ? 1 : -1) * 0.125 * Math.pow(k, 0.5)).toFixed(4) + ')';
        }
        if (incomingBlur) {
          var ip = Math.min(1, p / 0.7);
          var ie = 1 - Math.pow(1 - ip, 3);
          if (!lite) toEl.style.filter = 'blur(' + (7 * (1 - ie)).toFixed(2) + 'px)';
          toEl.style.opacity = String((0.55 + 0.45 * ie).toFixed(3));
        }
      }
      if (p < 1) { raf = requestAnimationFrame(frame); return; }
      animating = false;
      if (window.__drumFlight && window.__drumFlightEnd) window.__drumFlightEnd();
      // барабан приезжает ровно в конечную точку вместе с секцией
      if (window.__drumSyncEnd) window.__drumSyncEnd(i);
      window.__deckTween = false;
      window.__deckLockId = null;
      window.__deckLockUntil = 0;
      root.classList.remove('snap-off');
      root.classList.remove('nav-syncing');
      fromEl.style.opacity = '';
      fromEl.style.filter = '';
      fromEl.style.transform = '';
      fromEl.style.willChange = '';
      toEl.style.opacity = '';
      toEl.style.filter = '';
      // resync-after-tween
      if (typeof checkProximity === 'function') checkProximity();
      scene.style.filter = '';
      flush();
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }

  function intent(dir) {
    if (!mq.matches || !dir) return;
    if (animating) return;   // без цепочек: один жест = один переход
    goTo(indexAt(window.pageYOffset) + dir);
  }

  // catch-nav-click
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('.nav-menu .nav-link[href^="#"]') : null;
    if (!a || !mq.matches) return;
    var sec = document.getElementById(a.getAttribute('href').slice(1));
    if (!sec) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var i = sections.indexOf(sec);
    var from = indexAt(window.pageYOffset);
    if (i < 0) return;
    if (i === from) return;
    if (animating) return;
    animating = true;
    if (window.__drumIsOpen && window.__drumIsOpen()) {
      window.__drumFlightStart(i);
      goTo(i, false);
    } else {
      goTo(i, true);
    }
  }, true);
  // Колесо и тачпад: один жест = один переход.
  // Тачпад шлёт десятки мелких событий, а после пальцев ещё и инерцию. Без накопления
  // дельты и «хвоста» после анимации один жест прокрутки проскакивал 2-3 раздела подряд.
  var wheelAcc = 0, wheelDir = 0, wheelLastT = 0, wheelLocked = false;
  var WHEEL_STEP = 35;      // накопленная дельта жеста: тачпад шлёт 1-3px за событие
  var WHEEL_NOTCH = 90;     // одно крупное событие (щелчок колеса) = жест сразу
  var WHEEL_GAP = 250;      // тишина, после которой жест считается законченным
  window.addEventListener('wheel', function (e) {
    // В тихом режиме прокрутка по умолчанию свободная (как на обычных сайтах):
    // перехват колеса на слабом GPU даёт «нужно уверенно проводить по тачпаду».
    if (SCROLL_NATIVE) return;   // свободная прокрутка только по явному ?scroll=native
    if (!mq.matches || e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    var now = performance.now();
    // deltaMode: 0 — пиксели, 1 — строки, 2 — страницы
    var d = e.deltaMode === 1 ? e.deltaY * 16 : (e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY);
    var dir = d > 0 ? 1 : -1;
    var quiet = now - wheelLastT;
    wheelLastT = now;
    if (quiet > WHEEL_GAP) { wheelAcc = 0; wheelLocked = false; }   // начался новый жест
    if (wheelLocked || animating) return;
    if (dir !== wheelDir) { wheelAcc = 0; wheelDir = dir; }
    if (Math.abs(d) >= WHEEL_NOTCH) wheelAcc = WHEEL_STEP;   // колесо мыши: один щелчок = переход
    wheelAcc += Math.abs(d);
    if (wheelAcc < WHEEL_STEP) return;
    wheelAcc = 0;
    wheelLocked = true;   // до конца жеста (пауза ≥250мс) больше не прыгаем
    intent(dir);
  }, { passive: false });

  var lastKeyIntent = 0;
  window.addEventListener('keydown', function (e) {
    if (!mq.matches || e.metaKey || e.altKey) return;
    var k = e.key;
    if (k === 'Home') { e.preventDefault(); goTo(0); return; }
    if (k === 'End') { e.preventDefault(); goTo(sections.length - 1); return; }
    var dir = 0;
    if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) dir = 1;
    else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) dir = -1;
    if (!dir) return;
    e.preventDefault();
    if (performance.now() - lastKeyIntent < 150) return;
    lastKeyIntent = performance.now();
    intent(dir);
  }, { passive: false });


  // мост для script.js: клики по элементам (в т.ч. из хиро) идут через тот же переход
  window.__deckGoTo = function (i) {
    if (!mq || !mq.matches) return false;
    if (typeof i !== 'number' || i < 0 || i >= sections.length) return false;
    if (animating) return true;
    goTo(i, true);
    return true;
  };
})();
