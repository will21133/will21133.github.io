// Builds the site from the README files and the latest releases of the projects. No dependencies: node build.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CHECKED, CHECKS, checksMain } from './checks.mjs';

const OWNER = 'will21133';
const SITE = `https://${OWNER}.github.io`;
const OUT = 'public';
const token = process.env.GITHUB_TOKEN;
const H = { 'User-Agent': 'site-build', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
const get = async (url, o = {}) => {
  for (let k = 0; ; k++) {
    const r = await fetch(url, { ...o, headers: { ...H, ...o.headers } });
    if (r.ok) return r;
    if (r.status === 404) return null;
    if (k === 3) throw new Error(`${r.status} ${url}`);
    await new Promise((f) => setTimeout(f, 2000 * (k + 1)));
  }
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const write = (path, text) => { const f = join(OUT, path); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text); };
const raw = (id, path) => `https://raw.githubusercontent.com/${OWNER}/${id}/main/${path}`;

const T = {
  en: { lang: 'en', home: 'Free research software', all: 'All tools', download: 'Download', source: 'Source code on GitHub', star: 'Useful? A star on GitHub helps others find it', other: '中文', mac1: 'Mac, Apple silicon', mac2: 'Mac, Intel', mac: 'Mac, Apple silicon and Intel', win: 'Windows 10 / 11', deb: 'Ubuntu 22.04+ (.deb)', appimage: 'Linux (AppImage)', arm: 'Files for Windows and Linux on ARM are on the releases page.', version: 'Version', more: 'Other tools', free: 'Free, open source, works offline.', unsigned: 'The apps are not signed with a paid certificate. Mac: the first time, open System Settings → Privacy & Security and choose Open Anyway. Windows: More info → Run anyway.', issues: 'Report a problem', none: 'Installers will follow.', play: 'Try it in the browser', online: 'Use it in the browser' },
  zh: { lang: 'zh-CN', home: '免费科研软件', all: '全部工具', download: '下载', source: 'GitHub 源代码', star: '觉得有用？在 GitHub 点个星，能让更多人看到', other: 'English', mac1: 'Mac，Apple 芯片', mac2: 'Mac，Intel 芯片', mac: 'Mac，Apple 和 Intel 芯片通用', win: 'Windows 10 / 11', deb: 'Ubuntu 22.04+ (.deb)', appimage: 'Linux (AppImage)', arm: 'ARM 芯片的 Windows 和 Linux 版在 GitHub 发布页。', version: '版本', more: '其他工具', free: '免费、开源、离线使用。', unsigned: '安装包没有付费签名。Mac 第一次打开时，请到“系统设置 → 隐私与安全性”点“仍要打开”；Windows 请点“更多信息 → 仍要运行”。', issues: '反馈问题', none: '安装包即将发布。', play: '在线试玩', online: '在线使用' },
};

/** README without its own heading, badges and links to the other projects: the page has these itself. */
function body(md) {
  let s = md.replace(/\r/g, '');
  const first = s.search(/^## /m);
  const shot = s.slice(0, first).match(/!\[([^\]]*)\]\(([^)]+)\)/);
  // What the README says before its first heading, after the picture and the badges are gone
  const intro = s.slice(0, first).replace(/<(p|h1)[\s\S]*?<\/\1>/g, '').replace(/^# .*$/m, '').replace(/!\[[^\]]*\]\([^)]+\)/g, '').split(/\n{2,}/).map((x) => x.trim()).filter((x) => x && !/^\*\*(English|简体中文)\*\* · |^\[[^\]]+\]\([^)]+\) · \*\*/.test(x) && !/^\[[^\]]+\]\([^)]+\)( · \[[^\]]+\]\([^)]+\))*$/.test(x) && !/^> /.test(x)).join('\n\n');
  s = s.slice(first);
  s = s.replace(/^## (Related|Related tools|相关工具|相关项目|其他工具)\n[\s\S]*?(?=^## |$(?![\s\S]))/gm, '');
  return { shot: shot ? { alt: shot[1], src: shot[2] } : null, md: `${intro}\n\n${s}` };
}
/** Questions and answers of the FAQ part, for search engines. */
function faq(md) {
  const part = md.match(/^## (?:FAQ|常见问题)[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m)?.[1] ?? '';
  const plain = (x) => x.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`\\]/g, '').replace(/\s+/g, ' ').trim();
  return [...part.matchAll(/\*\*([^*\n]+[?？])\*\*\s*([\s\S]*?)(?=\n\s*\*\*[^*\n]+[?？]\*\*|$(?![\s\S]))/g)].map((m) => ({ q: plain(m[1]), a: plain(m[2]) })).filter((x) => x.a);
}
async function html(md, id, dir) {
  const r = await get('https://api.github.com/markdown', { method: 'POST', body: JSON.stringify({ text: md, mode: 'gfm', context: `${OWNER}/${id}` }) });
  let h = await r.text();
  const abs = (u) => (/^(https?:|#|mailto:)/.test(u) ? u : new URL(u, `https://x/${dir}`).pathname.slice(1));
  const imgs = [];
  // Links to recordings become players
  const sounds = [];
  h = h.replace(/<a [^>]*href="([^"]+\.m4a)"[^>]*>[^<]*<\/a>/g, (m, u) => { const p = abs(u.replace(/^https:\/\/github\.com\/[^/]+\/[^/]+\/(?:blob|raw)\/main\//, '/')); sounds.push(p); return `<audio controls preload="none" src="/audio/${id}/${p.split('/').pop()}"></audio>`; });
  h = h.replace(/<a [^>]*href="([^"]+)"[^>]*>(<img [^>]*>)<\/a>/g, (m, u, img) => (/camo|raw\.githubusercontent|^[^h]/.test(u) || u.includes('/blob/') ? img : m));
  h = h.replace(/(<img [^>]*?)src="([^"]+)"/g, (m, a, u) => { const k = u.replace(new RegExp(`^https://(github\\.com/${OWNER}/${id}/(raw|blob)/main|raw\\.githubusercontent\\.com/${OWNER}/${id}/main)/`), ''); if (/^https?:/.test(k)) return m; const p = abs(k); imgs.push(p); return `${a}loading="lazy" src="/img/${id}/${p.split('/').pop()}"`; });
  h = h.replace(/href="([^"]+)"/g, (m, u) => (/^(https?:|#|mailto:|\/img)/.test(u) ? m : `href="https://github.com/${OWNER}/${id}/blob/main/${abs(u)}"`));
  const seen = new Set();
  h = h.replace(/<h([1-4])([^>]*)>([\s\S]*?)<\/h\1>/g, (m, n, a, t) => { let s = t.replace(/<[^>]+>/g, '').toLowerCase().replace(/&[a-z]+;/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s/g, '-'); while (seen.has(s)) s += '-1'; seen.add(s); return `<h${n} id="${s}">${t}</h${n}>`; });
  h = h.replace(/<table/g, '<div class="scroll"><table').replace(/<\/table>/g, '</table></div>');
  return { h, imgs, sounds };
}

const CSS = readFileSync('style.css', 'utf8');
function page(l, { path, title, desc, kw, ld, main, alt, image }) {
  const t = T[l];
  return `<!DOCTYPE html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${kw ? `<meta name="keywords" content="${esc(kw)}">\n` : ''}<link rel="canonical" href="${SITE}${path}">
<link rel="alternate" hreflang="en" href="${SITE}${alt.en}">
<link rel="alternate" hreflang="zh" href="${SITE}${alt.zh}">
<link rel="alternate" hreflang="x-default" href="${SITE}${alt.en}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${path}">
${image ? `<meta property="og:image" content="${SITE}${image}">\n<meta name="twitter:card" content="summary_large_image">\n` : ''}<link rel="icon" href="/img/plotsmith/icon.png">
<style>${CSS}</style>
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header class="bar"><a href="${l === 'zh' ? '/zh/' : '/'}">${t.home}</a><nav><a href="https://github.com/${OWNER}">GitHub</a><a href="${l === 'zh' ? alt.en : alt.zh}" hreflang="${l === 'zh' ? 'en' : 'zh'}">${t.other}</a></nav></header>
<main>
${main}
</main>
</body>
</html>
`;
}

const tools = JSON.parse(readFileSync('tools.json', 'utf8'));
rmSync(OUT, { recursive: true, force: true });
for (const x of tools) {
  const rel = await (await get(`https://api.github.com/repos/${OWNER}/${x.id}/releases/latest`))?.json();
  x.version = rel?.tag_name?.replace(/^v/, '') ?? null;
  x.date = rel?.published_at?.slice(0, 10) ?? null;
  const find = (re) => rel?.assets?.find((a) => re.test(a.name))?.browser_download_url;
  // Files for the common processors; those for Windows and Linux on ARM are on the releases page
  x.files = { mac: find(/universal.*\.dmg$/), mac1: find(/arm64.*\.dmg$/), mac2: find(/(x86_64|x64|intel).*\.dmg$/i), win: find(/x64.*\.exe$/i) ?? find(/\.exe$/), deb: find(/amd64\.deb$/), appimage: find(/amd64\.AppImage$/) };
  x.arm = !!find(/arm64.*\.exe$/);
  const icon = await get(raw(x.id, x.icon ?? 'src-tauri/icons/128x128.png'));
  mkdirSync(join(OUT, 'img', x.id), { recursive: true });
  if (icon) writeFileSync(join(OUT, 'img', x.id, (x.iconFile = `icon.${(x.icon ?? '.png').split('.').pop()}`)), Buffer.from(await icon.arrayBuffer()));
  for (const l of ['en', 'zh']) {
    const file = l === 'en' ? 'README.md' : (x.readmeZh ?? 'docs/README.zh-CN.md');
    const r = await get(raw(x.id, file));
    if (!r) throw new Error(`${x.id}: no ${file}`);
    const b = body(await r.text());
    const dir = file.includes('/') ? 'docs/' : '';
    const { h, imgs, sounds } = await html(b.md, x.id, dir);
    for (const p of sounds) { const a = await get(raw(x.id, p)); if (!a) throw new Error(`${x.id}: no recording ${p}`); mkdirSync(join(OUT, 'audio', x.id), { recursive: true }); writeFileSync(join(OUT, 'audio', x.id, p.split('/').pop()), Buffer.from(await a.arrayBuffer())); }
    const shot = b.shot ? new URL(b.shot.src, `https://x/${dir}`).pathname.slice(1) : null;
    for (const p of new Set([...imgs, ...(shot ? [shot] : [])])) { const i = await get(raw(x.id, p)); if (i) writeFileSync(join(OUT, 'img', x.id, p.split('/').pop()), Buffer.from(await i.arrayBuffer())); else console.warn(`${x.id}: no image ${p}`); }
    x[l] = { ...x[l], html: h, faq: faq(b.md), shot: shot ? { src: `/img/${x.id}/${shot.split('/').pop()}`, alt: b.shot.alt } : null };
  }
  console.log(x.id, x.version, Object.values(x.files).filter(Boolean).length, 'installers', x.en.faq.length, 'questions');
}

const urls = tools.filter((x) => x.play || x.online).map((x) => ({ path: x.play ?? x.online, date: x.date }));
for (const l of ['en', 'zh']) {
  const t = T[l];
  const base = l === 'zh' ? '/zh/' : '/';
  for (const x of tools) {
    const c = x[l];
    const path = `${base}${x.id}/`;
    urls.push({ path, date: x.date });
    const links = [['mac', t.mac], ['mac1', t.mac1], ['mac2', t.mac2], ['win', t.win], ['deb', t.deb], ['appimage', t.appimage]].filter(([k]) => x.files[k]);
    const app = { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: x.name, description: c.line, applicationCategory: x.category, operatingSystem: `macOS, Windows${x.files.deb ? ', Linux' : ''}`, url: `${SITE}${path}`, ...(x.version ? { softwareVersion: x.version, datePublished: x.date } : {}), ...(c.shot ? { screenshot: `${SITE}${c.shot.src}` } : {}), downloadUrl: `https://github.com/${OWNER}/${x.id}/releases/latest`, license: x.license ?? 'https://www.gnu.org/licenses/gpl-3.0.html', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, sameAs: `https://github.com/${OWNER}/${x.id}` };
    const qa = c.faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: c.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : [];
    write(`${path.slice(1)}index.html`, page(l, {
      path, title: c.title, desc: `${c.line} ${t.free}`, kw: c.kw, ld: [app, ...qa], alt: { en: `/${x.id}/`, zh: `/zh/${x.id}/` }, image: c.shot?.src,
      main: `<section class="hero"><img class="icon" src="/img/${x.id}/${x.iconFile}" width="72" height="72" alt=""><div><h1>${esc(x.name)}</h1><p class="lead">${esc(c.line)}</p></div></section>
<section class="get" id="get">${links.length ? `<div class="buttons">${x.play ? `<a class="btn play" href="${x.play}${l === 'zh' ? '?lang=zh' : ''}">${t.play}</a>` : ''}${x.online ? `<a class="btn play" href="${x.online}${l === 'zh' ? '?lang=zh' : ''}">${t.online}</a>` : ''}${links.map(([k, n]) => `<a class="btn" href="${x.files[k]}">${n}</a>`).join('')}</div><p class="small">${t.version} ${x.version} · ${x.date} · <a href="https://github.com/${OWNER}/${x.id}">${t.source}</a> · <a href="https://github.com/${OWNER}/${x.id}/issues">${t.issues}</a></p><p class="small"><a href="https://github.com/${OWNER}/${x.id}">☆ ${t.star}</a></p>${CHECKED.has(x.id) ? `<p class="small"><a href="${base}checks/">${CHECKS[l].link}</a></p>` : ''}<p class="small">${x.arm ? `${t.arm} ` : ''}${t.unsigned}</p>` : `<p>${t.none} <a href="https://github.com/${OWNER}/${x.id}">${t.source}</a></p>`}</section>
${c.shot ? `<img class="shot" src="${c.shot.src}" alt="${esc(c.shot.alt)}">` : ''}
<article>${c.html}</article>
<section class="more"><h2>${t.more}</h2><ul>${tools.filter((y) => y !== x).map((y) => `<li><a href="${base}${y.id}/">${esc(y.name)}</a> ${esc(y[l].short)}</li>`).join('')}</ul></section>`,
    }));
  }
  const list = (ts) => `<ul class="tools">${ts.map((x) => `<li><a href="${base}${x.id}/"><img src="/img/${x.id}/${x.iconFile}" width="44" height="44" alt=""><span><b>${esc(x[l].short)}</b><em>${esc(x.name)}</em>${x.online || x.play ? `<i>${x.online ? t.online : t.play}</i>` : ''}<span>${esc(x[l].line)}</span></span></a></li>`).join('')}</ul>`;
  const h1 = l === 'zh' ? '给学生和研究者的免费软件' : 'Free software for students and researchers';
  const lead = l === 'zh' ? '用来做论文配图、统计、访谈编码和数据清洗。标着“在线使用”的打开网页就能用，也可以下载 Mac、Windows、Linux 版离线使用。开源，数据不上传。桌面版还可以通过 MCP 让 Claude 等 AI 助手直接操作。' : 'Figures, statistics, interview coding and data cleaning. Those marked “Use it in the browser” need no installation; all can be installed and used offline. Open source. Your data is not uploaded. AI assistants such as Claude can use the installed versions through MCP.';
  urls.push({ path: base, date: null }, { path: `${base}checks/`, date: '2026-12-31' });
  write(`${base.slice(1)}checks/index.html`, page(l, { path: `${base}checks/`, title: CHECKS[l].title, desc: CHECKS[l].desc, ld: [], alt: { en: '/checks/', zh: '/zh/checks/' }, main: checksMain(l) }));
  write(`${base.slice(1)}index.html`, page(l, {
    path: base, title: l === 'zh' ? '免费开源的科研软件：绘图、统计、质性分析、数据清洗（Mac 和 Windows）' : 'Free, open-source research software for Mac and Windows', desc: lead, alt: { en: '/', zh: '/zh/' }, image: '/img/plotsmith/screenshot.jpg',
    ld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: h1, itemListElement: tools.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.name, url: `${SITE}${base}${x.id}/` })) }],
    main: `<section class="intro"><h1>${h1}</h1><p class="lead">${lead}</p><p><a href="${base}checks/">${CHECKS[l].link}</a></p></section>
${list(tools.filter((x) => !x.other))}
<h2 class="group">${l === 'zh' ? '其他：做游戏的工具、终端和 AI 工具占用清理' : 'Also: for making games, a terminal, and disk space back from AI tools'}</h2>
${list(tools.filter((x) => x.other))}`,
  }));
}
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE}${u.path}</loc>${u.date ? `<lastmod>${u.date}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
write('llms.txt', `# Free research software by ${OWNER}\n\n> Free, open-source programs for research. Those marked “browser” run on a web page without installing anything, and the data stay on the computer. All can be installed on macOS, Windows and Linux; the installed versions work offline and have an MCP server so that AI assistants can operate them.\n\n## Programs\n\n${tools.map((x) => `- [${x.name}](${SITE}/${x.id}/): ${x.en.line}${x.online ? ` Browser: ${SITE}${x.online}` : ''} Source and installers: https://github.com/${OWNER}/${x.id}`).join('\n')}\n`);
write('404.html', page('en', { path: '/404.html', title: 'Page not found', desc: 'Page not found', ld: [], alt: { en: '/', zh: '/zh/' }, main: '<section class="intro"><h1>There is no page here</h1><p class="lead"><a href="/">See all tools</a> · <a href="/zh/">查看全部工具</a></p></section>' }));
write('.nojekyll', '');
// Shows Google Search Console that the site is ours; must stay
write('googleb990765e1ed4d06c.html', 'google-site-verification: googleb990765e1ed4d06c.html');
// Bing, Yandex, Seznam and Naver take changed pages by IndexNow; the file proves that the site is ours. The key is public.
const INDEXNOW = '6caa3cae569f54cba7edfb19c97d4862';
write(`${INDEXNOW}.txt`, INDEXNOW);
write('indexnow.json', JSON.stringify({ host: SITE.slice(8), key: INDEXNOW, keyLocation: `${SITE}/${INDEXNOW}.txt`, urlList: urls.map((u) => SITE + u.path) }));
console.log(urls.length, 'pages');
