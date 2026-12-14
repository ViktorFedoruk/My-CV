// assets/bugs-loader.js
// Ленивая загрузка пасхалки «Жуки в контактах» (task-5, assets).
//
// Зачем: 8 модулей src/bugs/*.js (~80 КБ raw) + src/bugs/bugs.css (~29 КБ) больше не
// лежат в критическом пути. Жук — desktop-only (bugs.js.init() выходит при
// matchMedia('(min-width: 1024px)') === false), поэтому на мобилке/планшете (<1024px)
// модули не загружаются вообще.
//
// Когда грузим (desktop): после window.load по requestIdleCallback (timeout 2000 мс)
// или раньше — по первому взаимодействию (pointerdown/keydown), что наступит первым.
//
// Контракт с остальным кодом:
//   window.__BUGS_LAZY__   = { state: 'idle'|'loading'|'loaded'|'error', startedAt, loadedAt, failed }
//   window.__BUGS_LOADED__ = true после успешной загрузки всех 8 модулей
//   document 'bugs:loaded'  — CustomEvent после загрузки последнего модуля (bugs.js)
// Модули выполняются строго в порядке config → state → behaviors → overlay → toasts →
// popup → secret → bugs: dynamic-скрипты с async=false скачиваются параллельно, но
// исполняются в порядке вставки. bugs.js сам проверяет document.readyState и вызывает
// init() сразу, если DOMContentLoaded уже прошёл.
(function () {
  'use strict';

  var DESKTOP_MQ = '(min-width: 1024px)';
  var MODULES = [
    'src/bugs/config.js',
    'src/bugs/state.js',
    'src/bugs/behaviors.js',
    'src/bugs/overlay.js',
    'src/bugs/toasts.js',
    'src/bugs/popup.js',
    'src/bugs/secret.js',
    'src/bugs/bugs.js'
  ];
  var CSS_HREF = 'src/bugs/bugs.css';
  var IDLE_TIMEOUT = 2000;

  var state = window.__BUGS_LAZY__ = { state: 'idle', startedAt: 0, loadedAt: 0, failed: [] };
  if (window.__BUGS_LOADED__) { state.state = 'loaded'; return; }

  var started = false;
  var mq = window.matchMedia ? window.matchMedia(DESKTOP_MQ) : null;

  function setState(s) { state.state = s; }

  function load() {
    if (started || window.__BUGS_LOADED__) return;
    started = true;
    state.startedAt = Math.round(performance.now());
    setState('loading');

    // Стили жука: динамический <link> не блокирует текущий рендер; триггер появится
    // только после init() в bugs.js, к этому моменту CSS уже применяется (или догрузится
    // без видимого скачка — триггер стартует с opacity:0 и получает .show в конце).
    try {
      var css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = CSS_HREF;
      css.setAttribute('data-bugs-lazy', '1');
      css.onerror = function () { state.failed.push(CSS_HREF); };
      document.head.appendChild(css);
    } catch (e) { state.failed.push(CSS_HREF); }

    var done = 0;
    var failed = 0;
    var total = MODULES.length;
    var finished = false;

    function finish() {
      if (finished) return;
      finished = true;
      if (failed || state.failed.length) {
        setState('error');
        return;
      }
      state.loadedAt = Math.round(performance.now());
      window.__BUGS_LOADED__ = true;
      setState('loaded');
      try {
        document.dispatchEvent(new CustomEvent('bugs:loaded'));
      } catch (e) { /* очень старые браузеры — достаточно флага __BUGS_LOADED__ */ }
    }

    MODULES.forEach(function (src) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false; // скачиваются параллельно, исполняются строго в порядке вставки
      s.setAttribute('data-bugs-lazy', '1');
      s.onload = function () {
        done++;
        if (done === total) finish();
      };
      s.onerror = function () {
        failed++;
        state.failed.push(src);
        done++;
        if (done === total) finish();
      };
      document.body.appendChild(s);
    });
  }

  function schedule() {
    if (started) return;
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(function () { load(); }, { timeout: IDLE_TIMEOUT });
    } else {
      setTimeout(load, 400);
    }
  }

  function arm() {
    if (started) return;
    // Первое взаимодействие — грузим сразу (без ожидания idle).
    var onInteract = function () { load(); };
    ['pointerdown', 'keydown'].forEach(function (ev) {
      window.addEventListener(ev, onInteract, { once: true, passive: true, capture: true });
    });
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
  }

  function onMediaChange(e) {
    if (e.matches) {
      if (started) return;
      if (document.readyState === 'complete') schedule();
      else window.addEventListener('load', schedule, { once: true });
    }
  }

  if (mq && mq.matches) {
    arm();
  } else {
    // <1024px: ничего не грузим; если окно расширят до desktop — догрузим.
    if (mq && mq.addEventListener) mq.addEventListener('change', onMediaChange);
    else if (mq && mq.addListener) mq.addListener(onMediaChange);
  }
})();