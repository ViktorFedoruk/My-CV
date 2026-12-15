/* ==========================================================================
   effects.js — визуальные эффекты FX-1…FX-8 (task-2 / task-7)
   Подключать <script defer> ПОСЛЕ drum.js и ДО script.js.
   Только transform/opacity; lite и prefers-reduced-motion — выключено/мгновенно.
   Выключатели: ?fx=no-tilt,no-spot (или ?fx=none — оба сразу) / классы html.fx-no-tilt, fx-no-spot.
   ========================================================================== */
(function () {
  'use strict';
  var root = document.documentElement;
  var mq = window.matchMedia('(min-width: 1081px)');
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FINE = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  function isLite() { return root.classList.contains('perf-lite'); }
  var flags = [];
  try { flags = ((new URLSearchParams(location.search).get('fx') || '').split(/[,\s+]+/)); } catch (e) {}
  var FX_NONE = flags.indexOf('none') >= 0;
  var NO_TILT = FX_NONE || flags.indexOf('no-tilt') >= 0 || root.classList.contains('fx-no-tilt');
  var NO_SPOT = FX_NONE || flags.indexOf('no-spot') >= 0 || root.classList.contains('fx-no-spot');

  root.classList.add('fx-ready');

  /* ===================== FX-1. прогресс-линия ===================== */
  (function () {
    var bar = document.createElement('div');
    bar.className = 'fx-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = '<i></i>';
    document.body.appendChild(bar);
    var fill = bar.firstChild, max = 1, raf = 0;
    function measure() {
      // 100% — ровно когда верх последнего раздела на верху экрана (позиция дека),
      // даже если снизу есть технический запас прокрутки/скроллбар: иначе на
      // «Контактах» линия не доходила до конца.
      var d = document.documentElement;
      var full = d.scrollHeight - window.innerHeight;
      var secs = document.querySelectorAll('.landing-section');
      var lastTop = secs.length ? secs[secs.length - 1].offsetTop : 0;
      max = Math.max(1, lastTop > 0 ? Math.min(full, lastTop) : full);
    }
    function paint() {
      raf = 0;
      if (!mq.matches) return;
      var p = Math.min(1, Math.max(0, window.pageYOffset / max));
      fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(paint); }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', function () { measure(); schedule(); }, { passive: true });
    window.addEventListener('load', function () { measure(); schedule(); });
    measure(); paint();
  })();

  /* ===================== FX-5. спотлайт баннеров ===================== */
  if (FINE && mq.matches && !REDUCED && !NO_SPOT && !isLite()) {
    Array.prototype.forEach.call(document.querySelectorAll('.project-banner'), function (ban) {
      var spot = document.createElement('span');
      spot.className = 'fx-spot';
      spot.setAttribute('aria-hidden', 'true');
      ban.appendChild(spot);
      ban.addEventListener('pointermove', function (e) {
        if (isLite()) return;
        var r = ban.getBoundingClientRect();
        // 2D translate (не translate3d): статический 3D-transform промотирует слой в покое
        spot.style.transform = 'translate(' + (e.clientX - r.left).toFixed(0) + 'px,' +
          (e.clientY - r.top).toFixed(0) + 'px)';
      }, { passive: true });
    });
  }

  /* ===================== FX-6. тилт аватара (±2° + 4px) ===================== */
  if (FINE && mq.matches && !REDUCED && !NO_TILT) {
    var box = document.querySelector('#hero .hero-avatar-col');
    var av = document.querySelector('#hero .avatar-container');
    if (box && av) {
      var rafT = 0, nxT = 0, nyT = 0, insideT = false, MAX = 2, PULL = 4;
      var paintTilt = function () {
        rafT = 0;
        av.style.setProperty('--fx-tx', (nxT * PULL).toFixed(1) + 'px');
        av.style.setProperty('--fx-ty', (nyT * PULL).toFixed(1) + 'px');
        av.style.setProperty('--fx-rx', (-nyT * MAX).toFixed(2) + 'deg');
        av.style.setProperty('--fx-ry', (nxT * MAX).toFixed(2) + 'deg');
      };
      box.addEventListener('pointermove', function (e) {
        if (isLite() || root.classList.contains('avatar-open')) return;
        var r = av.getBoundingClientRect();
        nxT = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 0.6)));
        nyT = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 0.6)));
        insideT = true; av.classList.add('is-tilting');
        if (!rafT) rafT = requestAnimationFrame(paintTilt);
      }, { passive: true });
      box.addEventListener('pointerleave', function () {
        insideT = false;
        av.style.setProperty('--fx-tx', '0px'); av.style.setProperty('--fx-ty', '0px');
        av.style.setProperty('--fx-rx', '0deg'); av.style.setProperty('--fx-ry', '0deg');
        setTimeout(function () { if (!insideT) av.classList.remove('is-tilting'); }, 220);
      }, { passive: true });
      // при открытии оверлея аватара тилт сбрасываем и не копим
      new MutationObserver(function () {
        if (!root.classList.contains('avatar-open')) return;
        insideT = false;
        av.style.setProperty('--fx-tx', '0px'); av.style.setProperty('--fx-ty', '0px');
        av.style.setProperty('--fx-rx', '0deg'); av.style.setProperty('--fx-ry', '0deg');
        av.classList.remove('is-tilting');
      }).observe(root, { attributes: true, attributeFilter: ['class'] });
    }
  }

  /* ===================== FX-3. стаггер загрузки героя ===================== */
  (function () {
    var hero = document.getElementById('hero');
    if (!hero || REDUCED || !mq.matches) return;
    function alreadyPainted() {
      // Если первый кадр уже есть (critical CSS / медленная сеть) — не прячем видимый герой.
      try { return performance.getEntriesByType('paint').length > 0; } catch (e) { return false; }
    }
    function run() {
      if (alreadyPainted()) return;
      root.classList.add('fx-hero');           // начальное состояние — до первой отрисовки
      var started = false;
      function start() { if (started) return; started = true; root.classList.add('fx-entered'); }
      function whenFonts() {
        if (document.fonts && document.fonts.ready) {
          Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 350); })])
            .then(function () { requestAnimationFrame(function () { requestAnimationFrame(start); }); });
        } else { requestAnimationFrame(start); }
      }
      if (root.classList.contains('i18n-ready')) whenFonts();
      else {
        var mo = new MutationObserver(function () {
          if (root.classList.contains('i18n-ready')) { mo.disconnect(); whenFonts(); }
        });
        mo.observe(root, { attributes: true, attributeFilter: ['class'] });
      }
      setTimeout(start, 1600);                 // страховка
    }
    if (root.classList.contains('css-loading')) {
      // Ждём style.css не дольше 450 мс: на быстрой сети успеваем до первого кадра и делаем стаггер;
      // на медленной — страница уже видна по critical CSS, стаггер пропускаем (без мигания).
      var decided = false;
      var mo3 = new MutationObserver(function () {
        if (decided || root.classList.contains('css-loading')) return;
        decided = true; mo3.disconnect(); clearTimeout(to3); run();
      });
      mo3.observe(root, { attributes: true, attributeFilter: ['class'] });
      var to3 = setTimeout(function () { if (decided) return; decided = true; mo3.disconnect(); }, 450);
      return;
    }
    run();
  })();

  /* ===================== FX-2. появление секций ===================== */
  (function () {
    if (REDUCED || !mq.matches || isLite() || !('IntersectionObserver' in window)) return;
    var secs = Array.prototype.slice.call(document.querySelectorAll('.landing-section:not(#hero)'));
    if (!secs.length) return;
    secs.forEach(function (s) { s.classList.add('fx-reveal'); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('is-revealed');
        io.unobserve(en.target);
      });
    }, { threshold: 0.3 });
    secs.forEach(function (s) { io.observe(s); });
    setTimeout(function () { secs.forEach(function (s) { s.classList.add('is-revealed'); }); }, 4000);
    window.addEventListener('beforeprint', function () {
      secs.forEach(function (s) { s.classList.add('is-revealed'); });
    });
  })();
})();
