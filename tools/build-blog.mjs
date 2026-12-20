// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// Build step: compile blog/posts/*.md into RetroMorty's Turbo Blog under public/blog/.
//
// Produces:
//   public/blog/index.html    — the newest post as this week's stage, the
//                               countdown to the next one, and every stage listed
//   public/blog/<slug>.html   — one page per post
//   public/blog/feed.xml      — RSS 2.0
//   public/blog/blog.css, blog.js, fonts/, media/ — copied from blog/
//
// A post is blog/posts/<YYYY-MM-DD->slug.md. The date prefix only sorts the
// folder: the URL is /blog/<slug> and the date comes from the front matter:
//
//   ---
//   title: Putting a C64 on your real desk
//   date: 2026-12-13
//   tag: Augmented reality
//   summary: One or two sentences for the stage card and the feed.
//   image: media/desk/cover.webp     (optional: from blog/media/)
//   image_alt: The C64 on a white desk
//   card_image: media/desk/card.webp  (optional: a separate blog index picture)
//   card_image_alt: A closer view of the desk
//   image_focus: left                (optional: the part of the image the front
//                                     page card keeps when it crops: left, right,
//                                     top, bottom, center, or x% y%)
//   image_zoom: 1.4                  (optional, 1 to 3: how far the wide
//                                     desktop card zooms in on that focus)
//   turbo:                           (optional: the TURBO short version)
//     - First line
//     - Second line
//   coming:                          (optional: what later posts will cover)
//     - The full game design
//   tools:                           (optional: shown under the post, or
//     - ChatGPT Astra 6.1              where the body has a <!-- tools --> line:
//                                     the body after that line follows the
//                                     list and stays in view under TURBO)
//   new_badge: false                 (optional: omit NEW on the index and post)
//   draft: true                      (optional: left out of the build)
//   ---
//
// Pictures, video and anything else a post shows go in blog/media/<post>/ and
// are linked as media/<post>/<file>. Stages are numbered from the oldest post,
// reading time is counted from the words, and the next stage is due the first
// Sunday after the newest post. A ```basic code
// block is set as a C64 type-in listing with a Copy button.
//
// Runs from Vite (the c64:build-blog plugin in vite.config.js) and standalone
// via `npm run build:blog`. public/blog/ is git-ignored: blog/ is the source.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, existsSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Marked } from 'marked';
import { switchOn } from '../src/switches.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'blog');
const OUT = join(ROOT, 'public', 'blog');
const SITE_URL = 'https://c64ready.com';
const BLOG_URL = `${SITE_URL}/blog/`;
export const BLOG_AD_IMAGE = 'media/cassette-circuit-ad.webp';
export const BLOG_TITLE = "RetroMorty's Turbo Blog";
const BLOG_DESC = 'A new post every Sunday, about what is being built.';
// Adults read nonfiction silently at about 238 words a minute (Brysbaert,
// "How many words do we read per minute?", 2019).
const WORDS_PER_MINUTE = 238;
const DAY = 864e5;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n, w = 2) => String(n).padStart(w, '0');

// Dates are calendar days: build them at UTC noon so no time zone moves them.
export function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}
const isoDay = (d) => d.toISOString().slice(0, 10);
const fmtDay = (d, opts) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
const longDay = (d) => fmtDay(d, { weekday: 'long', month: 'long', day: 'numeric' });

// The front matter is a small YAML subset: `key: value` lines and `- item` lists.
export function parseFrontMatter(text) {
  const m = /^﻿?(?:<!--[\s\S]*?-->\s*)*---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { data: null, body: text };
  const data = {};
  let list = null;
  for (const raw of m[1].split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(raw);
    if (item && list) { list.push(unquote(item[1])); continue; }
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(raw);
    if (!kv) throw new Error(`front matter line not understood: "${raw}"`);
    const [, key, value] = kv;
    if (value === '') { list = data[key] = []; continue; }
    list = null;
    data[key] = unquote(value);
  }
  return { data, body: text.slice(m[0].length) };
}
function unquote(v) {
  v = v.trim();
  if (/^".*"$|^'.*'$/.test(v)) return v.slice(1, -1);
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}

export function slugFor(fileName) {
  return fileName.replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '').toLowerCase();
}

export function readingMinutes(markdown) {
  // Only what is read: no code, tags, image links or link targets, and no
  // markup on its own (a list dash, a heading's #).
  const text = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\]\([^)]*\)/g, ']');
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function parsePost(fileName, text) {
  const where = `blog/posts/${fileName}`;
  const { data, body } = parseFrontMatter(text);
  if (!data) throw new Error(`${where}: starts without a --- front matter block`);
  for (const key of ['title', 'date', 'summary']) {
    if (typeof data[key] !== 'string' || !data[key].trim()) throw new Error(`${where}: needs a ${key}`);
  }
  const date = parseDay(data.date);
  if (!date) throw new Error(`${where}: date must be YYYY-MM-DD, not "${data.date}"`);
  const slug = slugFor(fileName);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`${where}: the file name gives the URL, so keep it to letters, digits and hyphens`);
  if (data.turbo !== undefined && !Array.isArray(data.turbo)) throw new Error(`${where}: turbo is a list of "- " lines`);
  if (data.coming !== undefined && !Array.isArray(data.coming)) throw new Error(`${where}: coming is a list of "- " lines`);
  if (data.tools !== undefined && !Array.isArray(data.tools)) throw new Error(`${where}: tools is a list of "- " lines`);
  if (data.new_badge !== undefined && typeof data.new_badge !== 'boolean') throw new Error(`${where}: new_badge must be true or false`);
  if (data.image && !data.image_alt) throw new Error(`${where}: an image needs an image_alt`);
  if (data.card_image && !data.card_image_alt) throw new Error(`${where}: a card_image needs a card_image_alt`);
  const zoom = data.image_zoom === undefined ? 1 : Number(data.image_zoom);
  if (!(zoom >= 1 && zoom <= 3)) throw new Error(`${where}: image_zoom is a number from 1 to 3`);
  if (data.image_focus !== undefined && !/^(?:(?:left|right|top|bottom|center|\d{1,3}%)(?:\s+|$)){1,2}$/.test(String(data.image_focus).trim())) throw new Error(`${where}: image_focus is left, right, top, bottom, center, or x% y%`);
  return {
    file: fileName, slug, date, title: data.title, summary: data.summary, tag: data.tag || '',
    cardImage: data.card_image || '', cardImageAlt: data.card_image_alt || '',
    image: data.image || '', imageAlt: data.image_alt || '', imageFocus: data.image_focus ? String(data.image_focus).trim() : 'center', imageZoom: zoom,
    turbo: data.turbo || [], tools: data.tools || [], coming: data.coming || [], draft: data.draft === true, newBadge: data.new_badge !== false,
    body, minutes: readingMinutes(body),
  };
}

// Newest first, numbered from the oldest. Drafts stay out unless asked for.
export function collectPosts(files, { drafts = false } = {}) {
  const posts = files.map(([name, text]) => parsePost(name, text)).filter((p) => drafts || !p.draft);
  const seen = new Set();
  for (const p of posts) {
    if (seen.has(p.slug)) throw new Error(`two posts give the URL /blog/${p.slug}`);
    seen.add(p.slug);
  }
  posts.sort((a, b) => a.date - b.date || a.slug.localeCompare(b.slug));
  posts.forEach((p, i) => { p.stage = i + 1; });
  return posts.reverse();
}

// The first Sunday after the newest post: a week on when it came out on a Sunday.
export const nextStageDate = (posts) => posts.length ? new Date(posts[0].date.getTime() + (7 - posts[0].date.getUTCDay()) * DAY) : null;

const md = new Marked({
  renderer: {
    paragraph({ tokens }) {
      if (tokens.length === 1 && tokens[0].type === 'em') {
        return `<p class="caption">${this.parser.parseInline(tokens)}</p>\n`;
      }
      return false;
    },
    code({ text, lang }) {
      if ((lang || '').toLowerCase() === 'basic') return `<pre class="listing"><code>${esc(text)}</code></pre>\n`;
      return false;
    },
  },
});
export const renderBody = (markdown) => md.parse(markdown);

const CAR = (() => {
  const spokes = [26.1, 62.9].map((cx) => Array.from({ length: 5 }, (_, k) => {
    const a = -Math.PI / 2 + k * 2 * Math.PI / 5;
    return `M${cx} 25.4L${(cx + 3.9 * Math.cos(a)).toFixed(2)} ${(25.4 + 3.9 * Math.sin(a)).toFixed(2)}`;
  }).join('')).join('');
  return `<svg class="car" viewBox="0 0 84 33" aria-hidden="true"><path d="M0 17h10M2 21h8M4 25h6" stroke="#ffd23f" stroke-width="1.6" stroke-linecap="round"/><path d="M12 18l1.8-5.6 34.2-.9 21 1.2 9.6 2.7 2 3.4-.6 4.5h-7a7 7 0 0 0-13.8 0H33a7 7 0 0 0-13.8 0H13z" fill="#e3121f" stroke="#2a0710" stroke-width="1.2" stroke-linejoin="round"/><path d="M15 15.6l15-1.3 46 1.6" stroke="#ff8a8a" stroke-width="1.1" fill="none"/><path d="M34 18.6h22M34.5 20.6h21M35 22.6h20" stroke="#2a0710" stroke-width="1.1"/><circle cx="41" cy="8.6" r="2.6" fill="#2a0710"/><path d="M39 7.4c-3.5-1.6-6.5-.6-8.6 1.6" stroke="#2a0710" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M45.6 5.8l4.6 5.8" stroke="#bfe3ff" stroke-width="1.8" stroke-linecap="round"/><path d="M12.4 14.4l3.4-.3v2.4l-3.9.4z" fill="#ffb020"/><path d="M78.6 16.6l2.6.9.4 1.6-3.2-.3z" fill="#fff6c8"/><g fill="#141018" stroke="#d9d9e6" stroke-width="1"><circle cx="26.1" cy="25.4" r="5.6"/><circle cx="62.9" cy="25.4" r="5.6"/></g><path d="${spokes}" stroke="#d9d9e6" stroke-width="1.3" stroke-linecap="round"/><circle cx="26.1" cy="25.4" r="1.1" fill="#ffd23f"/><circle cx="62.9" cy="25.4" r="1.1" fill="#ffd23f"/></svg>`;
})();

function gauge(minutes) {
  const angle = -90 + Math.min(minutes, 15) / 15 * 180;
  return `<div class="gauge"><svg viewBox="0 0 112 72" aria-hidden="true"><defs><linearGradient id="gg"><stop offset="0" stop-color="#4ff0c4"/><stop offset=".6" stop-color="#ffd23f"/><stop offset="1" stop-color="#ff3d7f"/></linearGradient></defs><path d="M10 60a46 46 0 0 1 92 0" fill="none" stroke="url(#gg)" stroke-width="12" stroke-linecap="round"/><path d="M56 60L56 22" stroke="#fff" stroke-width="4" stroke-linecap="round" transform="rotate(${angle.toFixed(1)} 56 60)"/><circle cx="56" cy="60" r="7" fill="#fff"/></svg><div class="l">Reading time<b>${minutes} MIN</b></div></div>`;
}

// A link preview (Open Graph, and X's large-image card) shows a post's share
// image: its cover fitted whole into 1200 x 630 (shareImage()), or the cover
// itself where that could not be made. The front page shows the newest post's.
function head({ title, desc, canonical, post = null, type = 'website', assets }) {
  const shared = post && post.share;
  const img = shared ? `${BLOG_URL}${post.share}` : post && post.image ? `${BLOG_URL}${post.image}` : `${SITE_URL}/c64rdy-3d-vibes-sm-v5.png`;
  const alt = post && post.image ? post.imageAlt : 'The C64 READY. Commodore 64 in 3D';
  const preview = [
    `<meta property="og:image" content="${esc(img)}">`,
    ...(shared ? [`<meta property="og:image:type" content="image/jpeg">`, `<meta property="og:image:width" content="${SHARE_W}">`, `<meta property="og:image:height" content="${SHARE_H}">`] : []),
    `<meta property="og:image:alt" content="${esc(alt)}">`,
    ...(type === 'article' ? [`<meta property="article:published_time" content="${isoDay(post.date)}">`] : []),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    `<meta name="twitter:image:alt" content="${esc(alt)}">`,
  ].join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
<link rel="alternate" type="application/rss+xml" title="${esc(BLOG_TITLE)}" href="${BLOG_URL}feed.xml">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(BLOG_TITLE)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
${preview}
<meta name="theme-color" content="#140a2e">
<link rel="icon" type="image/svg+xml" href="/icons/favicon.svg?v=3">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png?v=3">
<link rel="apple-touch-icon" href="/icons/favicon-180.png?v=3">
<link rel="preload" href="/blog/fonts/bungee-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/blog/blog.css?v=${assets.css}">
<script src="/blog/blog.js?v=${assets.js}" defer></script>
</head>`;
}

const navHtml = `<nav class="main" aria-label="Blog"><a href="/blog/#stages">Stages</a><a href="/">C64 READY.</a></nav>`;
const footHtml = (line) => `<footer class="foot"><div class="c64">${line}</div><a class="home" href="/">C64 READY. runs in your browser ▶</a><a class="go" href="/blog/feed.xml">Follow by RSS ▶</a></footer>`;

function newBadge(post, featured = false) {
  if (!post.newBadge) return '';
  return featured ? '<span class="flag" data-new>NEW STAGE!</span>' : '<span class="pill" data-new>NEW</span>';
}

const stageNames = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

export function renderIndex(posts, assets = { css: '0', js: '0' }) {
  const p = posts[0];
  const next = nextStageDate(posts);
  const upcoming = (p?.stage ?? 0) + 1;
  const hud = p
    ? `<span>STAGE <b>${stageNames[upcoming - 1] ?? upcoming}</b></span> <span>NEXT <b>SUNDAY...</b></span>`
    : '<span>STAGE <b>01</b></span><span><b>COMING SOON</b></span>';
  const picture = p?.cardImage || p?.image;
  const pictureAlt = p?.cardImage ? p.cardImageAlt : p?.imageAlt;
  const stage = p ? `<section class="stage" aria-label="This week's post">
  <div class="card" data-date="${isoDay(p.date)}">
    <div class="pic">${picture ? `<img src="${esc(picture)}" alt="${esc(pictureAlt)}" style="--focus:${esc(p.imageFocus)};--zoom:${p.imageZoom}">` : ''}</div>
    <div class="txt">
      ${newBadge(p, true)}
      <div class="st">STAGE ${p.stage}${p.tag ? ` · ${esc(p.tag.toUpperCase())}` : ''}</div>
      <h2>${esc(p.title)}</h2>
      <p>${esc(p.summary)}</p>
      <div class="row2">${gauge(p.minutes)}<a class="go" href="${p.slug}">START ▶</a></div>
    </div>
  </div>
</section>` : `<section class="stage" aria-label="This week's post"><div class="card"><div class="pic"></div><div class="txt"><div class="st">STAGE 1</div><h2>Warming up the engine</h2><p>The first stage is on its way. Follow by RSS to see it the moment it lands.</p><div class="row2"><a class="go" href="/blog/feed.xml">RSS ▶</a></div></div></div></section>`;
  const check = next ? `<div class="band" id="checkpoint">
  <div class="check">
    <div><div class="k">NEXT CHECKPOINT · ${esc(longDay(next).toUpperCase())}</div><div class="timer" id="timer" data-next="${isoDay(next)}"><span class="soon">${esc(longDay(next))}</span></div></div>
    <p>A new stage every Sunday, about what is being built.</p>
  </div>
</div>` : '';
  const rows = posts.length
    ? posts.map((q) => `<a href="${q.slug}" data-date="${isoDay(q.date)}"><span class="n">${pad(q.stage)}</span><span class="t">${esc(q.title)}${newBadge(q)}</span><span class="d">${esc(fmtDay(q.date, { month: 'short', day: 'numeric', year: 'numeric' }))}</span><span class="m">${q.minutes} min</span></a>`).join('\n')
    : '<div class="empty"><b>No stages yet</b>The results table fills up one Sunday at a time.</div>';
  return `${head({ title: BLOG_TITLE, desc: BLOG_DESC, canonical: BLOG_URL, post: p, assets })}
<body>
<a class="skip" href="#main">Skip to the posts</a>
<div class="sky">
  <img class="scene" src="media/cassette-circuit.webp" width="2172" height="724" alt="">
  <div class="hero">
    <div class="top"><div class="c64 hud">${hud}</div>${navHtml}</div>
    <a class="logo" href="/blog/" aria-label="${esc(BLOG_TITLE)}, home"><small>RETROMORTY'S</small><span class="chrome">TURBO</span><span class="sub">BLOG</span></a>
  </div>
</div>
<main id="main">
${stage}
${check}
<div class="band" id="stages">
  <h2 class="res-h">Stage results</h2>
  <div class="res">
    <div class="hd"><span>STAGE</span><span>TITLE</span><span>DATE</span><span>TIME</span></div>
${rows}
  </div>
</div>
</main>
${footHtml('INSERT COIN TO CONTINUE')}
</body>
</html>
`;
}

export function renderPost(p, posts, assets = { css: '0', js: '0' }) {
  const i = posts.indexOf(p);
  const newer = posts[i - 1], older = posts[i + 1];
  const next = nextStageDate(posts);
  const canonical = `${BLOG_URL}${p.slug}`;
  const turbo = p.turbo.length
    ? `<div class="tb"><button class="big" type="button" id="turbo" aria-pressed="false" aria-controls="short long">TURBO</button><p><b>In a hurry?</b> Press turbo for the short version. Press again for the full story.</p></div>
  <ul class="short" id="short" hidden>${p.turbo.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
    : '';
  const olderLink = older ? `<a href="${older.slug}"><small>◀ STAGE ${older.stage}</small><b>${esc(older.title)}</b></a>` : '<span></span>';
  const newerLink = newer
    ? `<a class="next" href="${newer.slug}"><small>STAGE ${newer.stage} ▶</small><b>${esc(newer.title)}</b></a>`
    : `<a class="next" href="/blog/#checkpoint"><small>NEXT CHECKPOINT ▶</small><b>${esc(longDay(next))}</b></a>`;
  const [story, after = ''] = p.body.split(/^<!-- tools -->[ \t]*$/m);
  const tools = p.tools.length ? `<aside class="tools" aria-labelledby="tools-h"><h2 id="tools-h">Tools used</h2><ul>${p.tools.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></aside>` : '';
  return `${head({ title: `${p.title} · ${BLOG_TITLE}`, desc: p.summary, canonical, post: p, type: 'article', assets })}
<body>
<a class="skip" href="#main">Skip to the post</a>
<div class="track" aria-hidden="true">${CAR}</div>
<header class="post-top"><div class="in">
  <div class="bar"><a class="back" href="/blog/">◀ All stages</a>${navHtml}</div>
  <div class="st" data-date="${isoDay(p.date)}">STAGE ${p.stage}${p.tag ? ` · ${esc(p.tag.toUpperCase())}` : ''} ${newBadge(p)}</div>
  <h1>${esc(p.title)}</h1>
  <div class="meta"><time datetime="${isoDay(p.date)}">${esc(fmtDay(p.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))}</time> · ${p.minutes} minute read</div>
</div></header>
<main class="sheet" id="main">
  ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.imageAlt)}">` : ''}
  ${turbo}
  <article class="prose" id="long">${renderBody(story)}</article>
  ${tools}
  ${after ? `<div class="prose">${renderBody(after)}</div>` : ''}
  ${p.coming.length ? `<aside class="coming" aria-labelledby="coming-h"><h2 id="coming-h">Coming up on the Turbo Blog</h2><ul>${p.coming.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></aside>` : ''}
</main>
<nav class="pn" aria-label="More stages">${olderLink}${newerLink}</nav>
${footHtml('STAGE CLEAR!')}
</body>
</html>
`;
}

export function renderFeed(posts) {
  const items = posts.map((p) => `  <item>
    <title>${esc(p.title)}</title>
    <link>${BLOG_URL}${p.slug}</link>
    <guid isPermaLink="true">${BLOG_URL}${p.slug}</guid>
    <pubDate>${p.date.toUTCString()}</pubDate>
    <description>${esc(p.summary)}</description>
  </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${esc(BLOG_TITLE)}</title>
  <link>${BLOG_URL}</link>
  <description>${esc(BLOG_DESC)}</description>
  <language>en</language>
  <atom:link href="${BLOG_URL}feed.xml" rel="self" type="application/rss+xml"/>
${posts.length ? `  <lastBuildDate>${posts[0].date.toUTCString()}</lastBuildDate>\n` : ''}${items}
</channel>
</rss>
`;
}

const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8);

// The posts in blog/posts, newest first (the docs' blog ad reads the newest).
export function readPosts({ drafts = switchOn('blogDrafts') } = {}) {
  const postDir = join(SRC, 'posts');
  const files = existsSync(postDir)
    ? readdirSync(postDir).filter((f) => f.endsWith('.md')).sort().map((f) => [f, readFileSync(join(postDir, f), 'utf8')])
    : [];
  return collectPosts(files, { drafts });
}

// The share image for link previews: share/<slug>.jpg, 1200 x 630, the cover
// whole in the middle over a blurred, darkened copy of itself, so a preview
// crops nothing (a 4:3 cover cropped to 1.91:1 would lose its top and bottom).
// JPEG, which every preview reader takes. Made with sharp, a dev dependency:
// without it the pages fall back to the cover.
const SHARE_W = 1200, SHARE_H = 630;
async function shareImage(p) {
  let sharp;
  try { sharp = (await import('sharp')).default; } catch { return ''; }
  const src = join(SRC, p.image), rel = `share/${p.slug}.jpg`;
  const back = await sharp(src).resize(SHARE_W, SHARE_H, { fit: 'cover' }).blur(28).modulate({ brightness: 0.55 }).toBuffer();
  const front = await sharp(src).resize(SHARE_W, SHARE_H, { fit: 'inside' }).toBuffer();
  mkdirSync(join(OUT, 'share'), { recursive: true });
  await sharp(back).composite([{ input: front, gravity: 'center' }]).jpeg({ quality: 84, mozjpeg: true }).toFile(join(OUT, rel));
  return rel;
}

// Follow references in the rendered pages so drafts, unused artwork and
// alternate card images for older posts stay out of the published files.
export function blogAssets(pages, css) {
  const assets = new Set([BLOG_AD_IMAGE, 'fonts/OFL.txt']);
  function include(value) {
    const url = new URL(value.replaceAll('&amp;', '&'), BLOG_URL);
    if (url.origin !== SITE_URL) return;
    const path = decodeURIComponent(url.pathname);
    if (!/^\/blog\/(media|fonts)\//.test(path)) return;
    if (path.includes('\\') || path.split('/').includes('..')) throw new Error(`Invalid blog asset: ${value}`);
    assets.add(path.slice('/blog/'.length));
  }
  // Consume comments in place so removing one cannot join two tag fragments.
  const commentOrTag = /<!--[\s\S]*?(?:-->|$)|<(?:img|video|source|audio|track|a|link)(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
  for (const html of pages) {
    for (const [tag] of html.matchAll(commentOrTag)) {
      if (tag.startsWith('<!--')) continue;
      for (const [, attr, quoted, single, bare] of tag.matchAll(/\s(src|poster|href|srcset)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
        const value = quoted ?? single ?? bare;
        if (attr.toLowerCase() === 'srcset') {
          for (const entry of value.split(',')) include(entry.trim().split(/\s+/)[0]);
        } else include(value);
      }
    }
  }
  for (const [, url] of css.matchAll(/url\(\s*['"]?([^'")]+?)['"]?\s*\)/gi)) include(url);
  return assets;
}

export async function buildBlog({ drafts = switchOn('blogDrafts') } = {}) {
  if (!existsSync(SRC)) return 0;
  const posts = readPosts({ drafts });
  const assets = { css: hash(join(SRC, 'blog.css')), js: hash(join(SRC, 'blog.js')) };
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const p of posts) if (p.image) p.share = await shareImage(p);
  const pages = new Map([['index.html', renderIndex(posts, assets)]]);
  for (const p of posts) pages.set(`${p.slug}.html`, renderPost(p, posts, assets));
  const files = blogAssets(pages.values(), readFileSync(join(SRC, 'blog.css'), 'utf8'));
  for (const file of files) {
    const src = join(SRC, file);
    if (!existsSync(src)) throw new Error(`Missing blog asset: ${file}`);
    mkdirSync(dirname(join(OUT, file)), { recursive: true });
    cpSync(src, join(OUT, file));
  }
  cpSync(join(SRC, 'blog.css'), join(OUT, 'blog.css'));
  cpSync(join(SRC, 'blog.js'), join(OUT, 'blog.js'));
  for (const [name, html] of pages) writeFileSync(join(OUT, name), html);
  writeFileSync(join(OUT, 'feed.xml'), renderFeed(posts));
  return posts.length;
}

// Run standalone: `node tools/build-blog.mjs`
if (import.meta.url === `file://${process.argv[1]}`) {
  buildBlog().then((n) => console.log(`Built ${n} blog post(s) → public/blog/`));
}
