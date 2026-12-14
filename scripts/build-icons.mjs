#!/usr/bin/env node
// Сборка инлайн SVG-спрайта иконок из Font Awesome Free 6.5.0 (solid + brands).
//
// Зачем: сайт раньше подключал Font Awesome с cdnjs (CSS 19 КБ + 2 шрифта woff2
// 154 КБ + 117 КБ, 2 preconnect) — на 4G это блокирующий сторонний CSS и ~270 КБ
// шрифтов ради 53 иконок. Теперь иконки — <symbol> в инлайн-спрайте index.html,
// на странице используются как <svg><use href="#i-имя"/></svg>; цвет — currentColor.
//
// Источник: https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.0/svgs/<set>/<file>.svg
// (та же версия 6.5.0, что была в cdnjs). Скачанные исходники кешируются в
// perf/out/icons/fa-src/ (gitignored), поэтому повторная сборка работает офлайн.
//
// Лицензия: Font Awesome Free 6.5.0 — иконки CC BY 4.0, шрифты SIL OFL 1.1, код MIT.
// https://fontawesome.com/license/free — атрибуция продублирована в спрайте и docs/refactor/icons.md.
//
// Использование:
//   node scripts/build-icons.mjs            — собрать спрайт, показать статистику (без записи)
//   node scripts/build-icons.mjs --write    — обновить блок спрайта в index.html
//   node scripts/build-icons.mjs --check    — проверить index.html/JS: нет fa-, все <use> резолвятся
//   node scripts/build-icons.mjs --refresh  — перекачать исходники FA в кеш и собрать

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FA_VERSION = '6.5.0';
const FA_CDN = 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@' + FA_VERSION + '/svgs';
const CACHE = path.join(ROOT, 'perf', 'out', 'icons', 'fa-src');
const INDEX = path.join(ROOT, 'index.html');

export const SPRITE_START = '<!-- ICON_SPRITE:START -->';
export const SPRITE_END = '<!-- ICON_SPRITE:END -->';

// alias (имя класса fa-<alias> в исходной разметке) → [набор, каноническое имя файла FA 6.5.0]
// Часть алиасов FA 6 переименовал (calendar-alt → calendar-days и т.п.).
export const ICON_TABLE = {
    // ---- solid (40 в разметке) ----
    'arrow-up-right-from-square': ['solid', 'arrow-up-right-from-square'],
    'binoculars': ['solid', 'binoculars'],
    'brain': ['solid', 'brain'],
    'briefcase': ['solid', 'briefcase'],
    'bug': ['solid', 'bug'],
    'building': ['solid', 'building'],
    'calendar-alt': ['solid', 'calendar-days'],
    'chart-line': ['solid', 'chart-line'],
    'chart-pie': ['solid', 'chart-pie'],
    'clock': ['solid', 'clock'],
    'code': ['solid', 'code'],
    'code-branch': ['solid', 'code-branch'],
    'compass-drafting': ['solid', 'compass-drafting'],
    'copy': ['solid', 'copy'],
    'cube': ['solid', 'cube'],
    'desktop': ['solid', 'desktop'],
    'download': ['solid', 'download'],
    'envelope': ['solid', 'envelope'],
    'fire': ['solid', 'fire'],
    'gamepad': ['solid', 'gamepad'],
    'gears': ['solid', 'gears'],
    'globe-americas': ['solid', 'earth-americas'],
    'globe-europe': ['solid', 'earth-europe'],
    'graduation-cap': ['solid', 'graduation-cap'],
    'hammer': ['solid', 'hammer'],
    'laptop-code': ['solid', 'laptop-code'],
    'map-marker-alt': ['solid', 'location-dot'],
    'mobile-alt': ['solid', 'mobile-screen-button'],
    'paper-plane': ['solid', 'paper-plane'],
    'puzzle-piece': ['solid', 'puzzle-piece'],
    'satellite': ['solid', 'satellite'],
    'star': ['solid', 'star'],
    'tasks': ['solid', 'list-check'],
    'terminal': ['solid', 'terminal'],
    'times': ['solid', 'xmark'],
    'tools': ['solid', 'screwdriver-wrench'],
    'tv': ['solid', 'tv'],
    'university': ['solid', 'building-columns'],
    'user-astronaut': ['solid', 'user-astronaut'],
    'users': ['solid', 'users'],
    // ---- brands (13) ----
    'android': ['brands', 'android'],
    'apple': ['brands', 'apple'],
    'atlassian': ['brands', 'atlassian'],
    'confluence': ['brands', 'confluence'],
    'google-play': ['brands', 'google-play'],
    'jenkins': ['brands', 'jenkins'],
    'jira': ['brands', 'jira'],
    'linkedin': ['brands', 'linkedin'],
    'playstation': ['brands', 'playstation'],
    'telegram': ['brands', 'telegram'],
    'unity': ['brands', 'unity'],
    'windows': ['brands', 'windows'],
    'xbox': ['brands', 'xbox'],
    // ---- служебная: галочка для состояния .copy-btn.is-copied (замена ::before "00c") ----
    'check': ['solid', 'check'],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchSvg(set, file, refresh) {
    const dir = path.join(CACHE, set);
    const cached = path.join(dir, file + '.svg');
    if (!refresh && fs.existsSync(cached)) return fs.readFileSync(cached, 'utf8');
    const url = FA_CDN + '/' + set + '/' + file + '.svg';
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
            if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
            const text = await res.text();
            if (!/<svg[\s>]/.test(text)) throw new Error('not an SVG: ' + url);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(cached, text);
            return text;
        } catch (e) {
            lastErr = e;
            await sleep(400 * attempt);
        }
    }
    throw new Error('Не удалось получить ' + url + ' — ' + (lastErr && lastErr.message));
}

export function parseSvg(raw, label) {
    const clean = raw.replace(/<!--[\s\S]*?-->/g, '');
    const vb = clean.match(/viewBox="([^"]+)"/);
    if (!vb) throw new Error('viewBox не найден: ' + label);
    const vbParts = vb[1].trim().split(/[\s,]+/).map(Number);
    if (vbParts.length !== 4 || vbParts.some((n) => !Number.isFinite(n)) || vbParts[2] <= 0 || vbParts[3] <= 0) {
        throw new Error('Некорректный viewBox у ' + label + ': ' + vb[1]);
    }
    const m = clean.match(/<svg[^>]*>([\s\S]*)<\/svg>/);
    if (!m) throw new Error('Не разобран SVG: ' + label);
    const inner = m[1].trim().replace(/>\s+</g, '><');
    if (!inner || !/<(path|circle|rect|polygon|g)\b/.test(inner)) throw new Error('Пустой SVG: ' + label);
    return { viewBox: vbParts.join(' '), inner };
}

export async function loadIcons({ refresh = false } = {}) {
    const out = {};
    for (const [alias, [set, file]] of Object.entries(ICON_TABLE)) {
        const raw = await fetchSvg(set, file, refresh);
        const parsed = parseSvg(raw, set + '/' + file);
        const ratio = parsed.viewBox.split(' ')[2] / parsed.viewBox.split(' ')[3];
        out[alias] = {
            alias,
            set,
            file,
            viewBox: parsed.viewBox,
            inner: parsed.inner,
            widthEm: Number(ratio.toFixed(4)),
            heightEm: 1,
        };
    }
    return out;
}

// Ширина в em с сохранением пропорций глифа FA (высота всегда 1em).
export function emWidth(icons, alias) {
    const w = icons[alias].widthEm;
    return (Math.round(w * 10000) / 10000).toString().replace(/\.?0+$/, '') + 'em';
}

export function buildSprite(icons) {
    const aliases = Object.keys(icons).sort();
    const symbols = aliases.map(
        (a) => '  <symbol id="i-' + a + '" viewBox="' + icons[a].viewBox + '">' + icons[a].inner + '</symbol>'
    );
    const svg = [
        '<svg class="icon-sprite" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">',
        '  <!-- Font Awesome Free ' + FA_VERSION + ' (solid + brands). Иконки CC BY 4.0, шрифты SIL OFL 1.1, код MIT. https://fontawesome.com/license/free -->',
        ...symbols,
        '</svg>',
    ].join('\n');
    return { svg, count: aliases.length, symbols };
}

// Разметка одной иконки: <i>-обёртка сохраняет ~100 CSS-селекторов по тегу i
// (.nav-link i, .tag i, .tool-pill i, display:none на мобилке и т.д.), внутри — SVG.
export function iconMarkup(icons, alias, opts = {}) {
    const ic = icons[alias];
    if (!ic) throw new Error('Нет иконки в спрайте: ' + alias);
    const cls = 'icon-svg' + (opts.extraClass ? ' ' + opts.extraClass : '');
    const w = emWidth(icons, alias);
    return (
        '<i class="icon" aria-hidden="true">' +
        '<svg class="' + cls + '" width="' + w + '" height="1em" aria-hidden="true">' +
        '<use href="#i-' + alias + '"></use>' +
        '</svg></i>'
    );
}

// Пара иконок для кнопки копирования: copy / check (переключаются по .is-copied).
export function copyIconMarkup(icons) {
    const copy = iconMarkup(icons, 'copy', { extraClass: 'icon-copy' });
    const check = iconMarkup(icons, 'check', { extraClass: 'icon-check' });
    // обе иконки внутри одной <i class="icon"> (селекторы .copy-btn i продолжают работать)
    const inner =
        '<svg class="icon-svg icon-copy" width="' + emWidth(icons, 'copy') + '" height="1em" aria-hidden="true"><use href="#i-copy"></use></svg>' +
        '<svg class="icon-svg icon-check" width="' + emWidth(icons, 'check') + '" height="1em" aria-hidden="true"><use href="#i-check"></use></svg>';
    return '<i class="icon" aria-hidden="true">' + inner + '</i>';
}

function gz(buf) {
    return zlib.gzipSync(Buffer.isBuffer(buf) ? buf : Buffer.from(buf), { level: 9 }).length;
}

function kb(n) {
    return (n / 1024).toFixed(1) + ' КБ';
}

function check(icons) {
    const errors = [];
    const warns = [];
    const html = fs.readFileSync(INDEX, 'utf8');
    const spriteAliases = new Set(Object.keys(icons));

    // 1) остатки Font Awesome / cdnjs
    for (const pat of [/cdnjs/i, /font-awesome\/\d/i, /font-awesome\/ajax/i, /fontawesome\.com\/.*\.css/i]) {
        if (pat.test(html)) errors.push('index.html: осталось подключение/упоминание CDN: ' + pat);
    }
    const faClasses = html.match(/class="[^"]*\bfa-[a-z0-9-]+/g) || [];
    if (faClasses.length) errors.push('index.html: остались fa-классы: ' + [...new Set(faClasses)].join(', '));
    if (/<i\s+class="[^"]*\b(fas|fab|far|fa-solid|fa-brands)\b/.test(html)) errors.push('index.html: остались <i class="fas/fab/...">');

    // 2) <use> и спрайт
    const uses = [...html.matchAll(/<use\s+href="#i-([a-z0-9-]+)"\s*>/g)].map((m) => m[1]);
    if (!uses.length) errors.push('index.html: не найдено ни одного <use href="#i-...">');
    for (const u of new Set(uses)) if (!spriteAliases.has(u)) errors.push('index.html: <use href="#i-' + u + '"> нет в спрайте');
    const symbolsInHtml = [...html.matchAll(/<symbol\s+id="i-([a-z0-9-]+)"/g)].map((m) => m[1]);
    if (symbolsInHtml.length !== spriteAliases.size) errors.push('Спрайт в index.html не совпадает с ICON_TABLE: ' + symbolsInHtml.length + ' vs ' + spriteAliases.size);
    const usedSet = new Set(uses);
    for (const a of spriteAliases) if (!usedSet.has(a)) warns.push('symbol #i-' + a + ' не используется в index.html');
    const starts = (html.match(new RegExp(SPRITE_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    if (starts !== 1) errors.push('Маркеров ICON_SPRITE:START должно быть ровно 1, найдено ' + starts);

    // 3) JS: динамические вставки fa-классов
    const jsFiles = [];
    const walk = (dir) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'perf' || ent.name === 'docs' || ent.name === 'concepts' || ent.name === 'scripts') continue;
            const p = path.join(dir, ent.name);
            if (ent.isDirectory()) walk(p);
            else if (/\.(js|mjs|html)$/.test(ent.name) && p !== INDEX) jsFiles.push(p);
        }
    };
    walk(ROOT);
    for (const f of jsFiles) {
        const txt = fs.readFileSync(f, 'utf8');
        const m = txt.match(/(?:class|className)\s*=\s*["'][^"']*\bfa-[a-z0-9-]+/g) || [];
        const m2 = txt.match(/<i\s+class="[^"]*\b(?:fas|fab|fa-solid|fa-brands)\b[^"]*"/g) || [];
        if (m.length || m2.length) {
            errors.push(path.relative(ROOT, f) + ': остались fa-классы в разметке: ' + [...new Set([...m, ...m2])].slice(0, 4).join(' | '));
        }
    }

    // 4) размеры
    const spriteBlock = html.slice(html.indexOf(SPRITE_START), html.indexOf(SPRITE_END));
    const stats = {
        symbols: spriteAliases.size,
        uses: uses.length,
        useAliases: usedSet.size,
        spriteRaw: Buffer.byteLength(spriteBlock),
        spriteGzip: gz(spriteBlock),
        htmlRaw: Buffer.byteLength(html),
        htmlGzip: gz(html),
    };
    return { errors, warns, stats, jsFiles: jsFiles.length };
}

async function main() {
    const args = new Set(process.argv.slice(2));
    const refresh = args.has('--refresh');
    const icons = await loadIcons({ refresh });
    const { svg } = buildSprite(icons);

    if (args.has('--check')) {
        const r = check(icons);
        console.log('Проверка иконок:');
        console.log('  символов в спрайте: ' + r.stats.symbols + ', <use> в index.html: ' + r.stats.uses + ' (' + r.stats.useAliases + ' уник.)');
        console.log('  спрайт: ' + kb(r.stats.spriteRaw) + ' raw / ' + kb(r.stats.spriteGzip) + ' gzip');
        console.log('  index.html: ' + kb(r.stats.htmlRaw) + ' raw / ' + kb(r.stats.htmlGzip) + ' gzip');
        console.log('  JS/HTML-файлов просканировано: ' + r.jsFiles);
        for (const w of r.warns) console.log('  WARN: ' + w);
        if (r.errors.length) {
            for (const e of r.errors) console.error('  FAIL: ' + e);
            process.exit(1);
        }
        console.log('OK: fa-классов и cdnjs нет, все <use> резолвятся в спрайт.');
        return;
    }

    if (args.has('--write')) {
        const html = fs.readFileSync(INDEX, 'utf8');
        const EOL = html.includes('\r\n') ? '\r\n' : '\n';
        const a = html.indexOf(SPRITE_START);
        const b = html.indexOf(SPRITE_END);
        if (a < 0 || b < 0 || b < a) throw new Error('В index.html нет маркеров ' + SPRITE_START + ' / ' + SPRITE_END);
        const body = svg.split('\n').map((l) => '    ' + l).join(EOL);
        const next = html.slice(0, a + SPRITE_START.length) + EOL + body + EOL + '    ' + html.slice(b);
        fs.writeFileSync(INDEX, next);
        console.log('Спрайт записан в index.html: ' + Object.keys(icons).length + ' символов, ' + kb(Buffer.byteLength(svg)) + ' raw / ' + kb(gz(svg)) + ' gzip');
        return;
    }

    console.log('Спрайт иконок FA ' + FA_VERSION + ': ' + Object.keys(icons).length + ' символов');
    console.log('  raw: ' + kb(Buffer.byteLength(svg)) + ', gzip: ' + kb(gz(svg)));
    console.log('  (--write — записать в index.html, --check — проверить, --refresh — обновить кеш исходников)');
    const outDir = path.join(ROOT, 'perf', 'out', 'icons');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'sprite.html'), svg + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((e) => { console.error('ERR: ' + e.message); process.exit(1); });
}
