#!/usr/bin/env node
// Одноразовый (идемпотентный) кодмод: заменяет <i class="fas/fab/fa-solid/fa-brands fa-*">
// в index.html на инлайн SVG-иконки (<i class="icon"><svg><use href="#i-*"/></svg></i>),
// вставляет инлайн-спрайт и базовые стили иконок.
//
// Обёртка <i class="icon"> оставлена намеренно: в base.css/layer.css ~100 селекторов
// завязаны на тег i (.nav-link i, .tag i, .tool-pill i, display:none на мобилке,
// transform/order/flex, .copy-btn.is-copied i::before). Она сохраняет их работу
// без правок style.css/base.css/layer.css. Внутри — <svg><use href="#i-имя">.
//
// Запуск: node scripts/replace-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    loadIcons, buildSprite, iconMarkup, copyIconMarkup,
    SPRITE_START, SPRITE_END,
} from './build-icons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Путь к index.html можно переопределить первым аргументом (для проверки на копии).
const ARG = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
const INDEX = ARG ? path.resolve(ARG) : path.join(ROOT, 'index.html');

const ICON_STYLE_LINES = [
    '    <!-- Иконки: инлайн SVG-спрайт Font Awesome Free 6.5.0 (CC BY 4.0) вместо шрифтового набора.',
    '         Базовые стили стоят ДО style.css,',
    '         чтобы правила style.css по тегу i (.nav-link i, .tag i, display:none на мобилке и т.д.)',
    '         продолжали перекрывать их. Обёртка <i class="icon"> сохраняет эти селекторы. -->',
    '    <style id="icon-base">',
    '        i.icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;font-style:normal;line-height:1;vertical-align:-.125em}',
    '        i.icon>svg{display:block;fill:currentColor;flex:none}',
    '        .icon-sprite{position:absolute;width:0;height:0;overflow:hidden}',
    '        .copy-btn .icon-check{display:none}',
    '        .copy-btn.is-copied i.icon::before{content:none!important}',
    '        .copy-btn.is-copied .icon-copy{display:none}',
    '        .copy-btn.is-copied .icon-check{display:block}',
    '        /* FA-глиф наследовал letter-spacing контейнера (добавлял ширину справа от глифа), SVG — нет;',
    '           компенсируем, чтобы ширина/отступы в тегах проектов и строке локации совпали с прежними. */',
    '        #projects .project-tags .tag i.icon{margin-right:.17em}',
    '        #experience .exp-location i.icon{margin-right:calc(4px + .08em)}',
    '    </style>',
    '',
];
const OLD_HEAD_COMMENT_LINES = [
    '    <!-- Шрифты и стили.',
    '         Иконки и шрифты — те же, что были на CDN: Font Awesome 6.5.0 и Google Fonts',
    '         (Jost + Manrope), просто подключены напрямую, без цепочки @import. -->',
];
const NEW_HEAD_COMMENT_LINES = [
    '    <!-- Шрифты и стили.',
    '         Шрифты — Google Fonts (Jost + Manrope) напрямую, без цепочки @import.',
    '         Иконки — инлайн SVG-спрайт (Font Awesome Free 6.5.0, ниже в body), базовые стили —',
    '         в блоке <style> над style.css; без внешних CSS и шрифтовых файлов. -->',
];

const FA_NON_ICON = new Set(['fa-solid', 'fa-brands', 'fa-regular', 'fa-light', 'fa-thin', 'fa-duotone', 'fa-fw', 'fa-spin', 'fa-pulse', 'fa-border', 'fa-rotate-90', 'fa-rotate-180', 'fa-rotate-270', 'fa-flip-horizontal', 'fa-flip-vertical']);

function faIconFromClasses(cls) {
    for (const tok of cls.split(/\s+/)) {
        if (/^fa-[a-z0-9-]+$/.test(tok) && !FA_NON_ICON.has(tok)) return tok.slice(3);
    }
    return null;
}

async function main() {
    const icons = await loadIcons();
    const { svg } = buildSprite(icons);
    let html = fs.readFileSync(INDEX, 'utf8');
    const EOL = html.includes('\r\n') ? '\r\n' : '\n';
    const ICON_STYLE = ICON_STYLE_LINES.join(EOL) + EOL;
    const OLD_HEAD_COMMENT = OLD_HEAD_COMMENT_LINES.join(EOL);
    const NEW_HEAD_COMMENT = NEW_HEAD_COMMENT_LINES.join(EOL);
    const counts = {};
    const unknown = [];

    // 0) базовые стили иконок — один раз, перед style.css
    if (!/id="icon-base"/.test(html)) {
        const anchor = '    <link rel="stylesheet" href="style.css">';
        if (!html.includes(anchor)) throw new Error('Не найден якорь для <style id="icon-base">: ' + anchor);
        html = html.replace(anchor, ICON_STYLE + anchor);
        console.log('+ <style id="icon-base"> вставлен перед style.css');
    }

    // 0b) убрать cdnjs preconnect + Font Awesome CSS + поправить комментарий в head
    let cdnRemoved = 0;
    const cdnRe = [
        /^[ \t]*<link rel="preconnect" href="https:\/\/cdnjs\.cloudflare\.com">\r?\n/m,
        /^[ \t]*<link rel="stylesheet" href="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/[^"]*">\r?\n/m,
    ];
    for (const re of cdnRe) { if (re.test(html)) { html = html.replace(re, ''); cdnRemoved++; } }
    if (html.includes(OLD_HEAD_COMMENT)) html = html.replace(OLD_HEAD_COMMENT, NEW_HEAD_COMMENT);
    console.log('+ cdnjs/Font Awesome ссылок удалено: ' + cdnRemoved);

    // 1) кнопки копирования: внутри .copy-btn иконка copy заменяется на пару copy+check
    let copyButtons = 0;
    html = html.replace(/(<button\b[^>]*\bclass="copy-btn"[^>]*>)([\s\S]*?)(<\/button>)/g, (m, open, inner, close) => {
        if (inner.includes('icon-check')) return m;
        const replaced = inner.replace(/<i class="([^"]*)" aria-hidden="true"><\/i>/g, (im, cls) => {
            const name = faIconFromClasses(cls);
            if (name !== 'copy') return im;
            copyButtons++;
            return copyIconMarkup(icons);
        });
        return open + replaced + close;
    });
    console.log('+ кнопок копирования (copy→copy+check): ' + copyButtons);

    // 2) все остальные FA-иконки
    let replaced = 0;
    html = html.replace(/<i class="([^"]*)" aria-hidden="true"><\/i>/g, (m, cls) => {
        if (!/\bfa-/.test(cls)) return m; // не FA-иконка — не трогаем
        const name = faIconFromClasses(cls);
        if (!name || !icons[name]) { unknown.push(cls); return m; }
        replaced++;
        counts[name] = (counts[name] || 0) + 1;
        return iconMarkup(icons, name);
    });
    console.log('+ заменено иконок: ' + replaced + ' (уникальных: ' + Object.keys(counts).length + ')');
    if (unknown.length) console.log('! не распознаны (оставлены как есть): ' + [...new Set(unknown)].join(' | '));

    // 3) инлайн-спрайт сразу после <body ...>
    const spriteInner = svg.split('\n').map((l) => '    ' + l).join(EOL);
    const spriteBlock = '    ' + SPRITE_START + EOL + spriteInner + EOL + '    ' + SPRITE_END;
    if (html.includes(SPRITE_START) && html.includes(SPRITE_END)) {
        const a = html.indexOf(SPRITE_START);
        const b = html.indexOf(SPRITE_END);
        html = html.slice(0, a + SPRITE_START.length) + EOL + spriteInner + EOL + '    ' + html.slice(b);
        console.log('~ спрайт обновлён между маркерами');
    } else {
        const m = html.match(/<body[^>]*>\r?\n/);
        if (!m) throw new Error('Не найден <body>');
        const block = '    <!-- Инлайн SVG-спрайт иконок (Font Awesome Free 6.5.0, CC BY 4.0): собран scripts/build-icons.mjs -->' + EOL + spriteBlock + EOL;
        html = html.replace(m[0], m[0] + EOL + block);
        console.log('+ инлайн-спрайт вставлен в начало body');
    }

    fs.writeFileSync(INDEX, html);
    if (unknown.length) process.exitCode = 1;
    console.log('Готово: ' + path.relative(ROOT, INDEX) + ' (' + Buffer.byteLength(html) + ' байт)');
}

main().catch((e) => { console.error('ERR: ' + e.message); process.exit(1); });
