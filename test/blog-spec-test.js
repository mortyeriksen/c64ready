// The rules behind the blog build (tools/build-blog.mjs):
//
//   1. A post needs a front matter block with a title, a real YYYY-MM-DD date
//      and a summary. Lists are "- " lines, and an image comes with its alt text.
//   2. The file name gives the URL: a leading date is dropped, and anything but
//      letters, digits and hyphens is refused. Two posts never share a URL.
//   3. Stages count from the oldest post. The index leads with the newest, and
//      the next stage is due the first Sunday after it.
//   4. Drafts stay out unless asked for.
//   5. Reading time is the words at 200 a minute, at least one, code left out.
//   6. Text from a post is escaped on every page and in the feed.
//   7. A ```basic block is a type-in listing; other code stays plain.
//   8. NEW is decided in the reader's browser: pages carry the post's date.
//   9. With no posts, the index says the first stage is coming and the feed is
//      an empty, valid channel.
//  10. The feed lists every post newest first with a permanent link and an
//      RFC 822 date.
//  11. The dev server answers /blog, /blog/ and /blog/<slug> like the host.
//  12. The service worker leaves /blog to the network, and the precache skips it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseFrontMatter, parsePost, collectPosts, slugFor, readingMinutes, nextStageDate,
  renderIndex, renderPost, renderFeed, renderBody, parseDay, blogAssets,
} from '../tools/build-blog.mjs';
import { blogPaths } from '../tools/docs-paths.mjs';

const post = (fields, body = 'Some words here.') => `---\n${fields}\n---\n${body}\n`;
const basic = 'title: A stage\ndate: 2027-01-03\nsummary: What happened.';
const throws = (fn, re, msg) => assert.throws(fn, re, msg);

// ── 1. Front matter ──────────────────────────────────────────────────────────
{
  const { data, body } = parseFrontMatter(post('title: "Quoted: yes"\ndate: 2027-01-03\nturbo:\n  - one\n  - two\ndraft: true\n# a comment', 'Body'));
  assert.equal(data.title, 'Quoted: yes', 'a quoted value keeps its colon');
  assert.deepEqual(data.turbo, ['one', 'two'], '"- " lines make a list');
  assert.equal(data.draft, true, 'true reads as a flag');
  assert.equal(body.trim(), 'Body', 'the body starts after the block');
  assert.equal(parseFrontMatter('<!-- SPDX-License-Identifier: GPL-3.0-or-later -->\n' + post(basic)).data.title, 'A stage', 'a licence comment may come first');
  throws(() => parsePost('a.md', 'No block'), /front matter/, 'a post without front matter is refused');
  throws(() => parsePost('a.md', post('date: 2027-01-03\nsummary: x')), /needs a title/, 'a title is required');
  throws(() => parsePost('a.md', post('title: x\ndate: 2027-02-30\nsummary: x')), /YYYY-MM-DD/, 'an impossible date is refused');
  throws(() => parsePost('a.md', post('title: x\ndate: 3 Jan\nsummary: x')), /YYYY-MM-DD/, 'a date in another form is refused');
  throws(() => parsePost('a.md', post(basic + '\nimage: images/a.webp')), /image_alt/, 'an image without alt text is refused');
  throws(() => parsePost('a.md', post(basic + '\nturbo: one line')), /list/, 'turbo must be a list');
  throws(() => parsePost('a.md', post(basic + '\ntools: one tool')), /list/, 'tools must be a list');
  throws(() => parsePost('a.md', post(basic + '\nnot a field')), /not understood/, 'a stray line is refused, not dropped');
  console.log('ok  - test 1: a post needs a title, a real date and a summary');
}

// ── 2. URLs ──────────────────────────────────────────────────────────────────
{
  assert.equal(slugFor('2027-01-03-hello-world.md'), 'hello-world', 'a leading date only sorts the folder');
  assert.equal(slugFor('Hello.md'), 'hello', 'the URL is lower case');
  throws(() => parsePost('hello world.md', post(basic)), /letters, digits and hyphens/, 'a space in the file name is refused');
  throws(() => collectPosts([['2027-01-03-a.md', post(basic)], ['2027-01-10-a.md', post(basic)]]), /two posts/, 'two posts with one URL are refused');
  console.log('ok  - test 2: the file name gives the URL');
}

// ── 3 and 4. Order, stages and drafts ────────────────────────────────────────
const files = [
  ['2027-01-10-second.md', post('title: Second\ndate: 2027-01-10\nsummary: Two.')],
  ['2027-01-03-first.md', post('title: First\ndate: 2027-01-03\nsummary: One.')],
  ['2027-01-17-third.md', post('title: Third\ndate: 2027-01-17\nsummary: Three.\ndraft: true')],
];
{
  const posts = collectPosts(files);
  assert.deepEqual(posts.map((p) => p.slug), ['second', 'first'], 'newest first, drafts left out');
  assert.deepEqual(posts.map((p) => p.stage), [2, 1], 'stages count from the oldest');
  assert.equal(nextStageDate(posts).toISOString().slice(0, 10), '2027-01-17', 'after a Sunday post the next stage is due a week later');
  const monday = collectPosts([['m.md', post('title: M\ndate: 2027-01-11\nsummary: x')]]);
  assert.equal(nextStageDate(monday).toISOString().slice(0, 10), '2027-01-17', 'after a Monday post it is due that Sunday');
  const saturday = collectPosts([['s.md', post('title: S\ndate: 2027-01-16\nsummary: x')]]);
  assert.equal(nextStageDate(saturday).toISOString().slice(0, 10), '2027-01-17', 'after a Saturday post it is due the next day');
  const withDrafts = collectPosts(files, { drafts: true });
  assert.deepEqual(withDrafts.map((p) => p.stage), [3, 2, 1], 'a draft asked for takes its stage');
  const html = renderIndex(posts);
  assert.ok(html.indexOf('>Second<') < html.indexOf('>First<'), 'the index leads with the newest');
  const headline = page => page.match(/class="c64 hud">(.+?)<\/div>/)[1].replace(/<[^>]*>/g, '');
  assert.equal(headline(html), 'STAGE THREE NEXT SUNDAY...', 'the headline announces the next published stage, excluding drafts');
  const fifth = renderIndex([{ ...posts[0], stage: 5 }]);
  assert.equal(headline(fifth), 'STAGE SIX NEXT SUNDAY...', 'stage five announces stage six');
  assert.match(fifth, /class="st">STAGE 5\b/, 'the featured story keeps its current stage');
  assert.match(html, /data-next="2027-01-17"/, 'the countdown runs to the next stage');
  assert.match(html, /NEXT CHECKPOINT · SUNDAY, JANUARY 17/, 'the checkpoint names its day');
  const page = renderPost(posts[1], posts);
  assert.match(page, /href="second"><small>STAGE 2 ▶/, 'an older post links on to the newer one');
  assert.match(renderPost(posts[0], posts), /NEXT CHECKPOINT ▶/, 'the newest post points at the next checkpoint');
  console.log('ok  - test 3 and 4: stages count from the oldest, newest first, drafts kept out');
}

// ── 5. Reading time ──────────────────────────────────────────────────────────
{
  assert.equal(readingMinutes('word '.repeat(1190)), 5, '1190 words take five minutes at 238 a minute');
  assert.equal(readingMinutes('short'), 1, 'never less than a minute');
  assert.equal(readingMinutes('word '.repeat(238) + '```\n' + 'code '.repeat(2000) + '\n```'), 1, 'code is not counted');
  assert.equal(readingMinutes('word '.repeat(238) + '![a long picture caption](media/a.webp) '.repeat(200) + '[x](https://example.com/a/b) - # ** '.repeat(238)), 2,
    'pictures, link targets and bare markup are not counted, a link\'s text is');
  console.log('ok  - test 5: reading time is 238 words a minute');
}

// ── 6. Escaping ──────────────────────────────────────────────────────────────
{
  const evil = collectPosts([['x.md', post('title: <b>Bold</b> & "quotes"\ndate: 2027-01-03\nsummary: <script>x</script>\nturbo:\n  - <i>one</i>')]]);
  for (const [name, out] of [['index', renderIndex(evil)], ['post', renderPost(evil[0], evil)], ['feed', renderFeed(evil)]]) {
    assert.ok(!out.includes('<b>Bold</b>') && !out.includes('<script>x'), `the ${name} escapes text from the front matter`);
  }
  assert.match(renderPost(evil[0], evil), /<li>&lt;i&gt;one&lt;\/i&gt;<\/li>/, 'turbo lines are escaped');
  const made = collectPosts([['t.md', post(basic + '\ntools:\n  - <b>Tool</b> 1.0')]]);
  assert.match(renderPost(made[0], made), /Tools used<\/h2><ul><li>&lt;b&gt;Tool&lt;\/b&gt; 1.0<\/li>/, 'the tools used are listed under the post, escaped');
  assert.ok(!renderPost(evil[0], evil).includes('Tools used'), 'a post without tools shows no list');
  const split = collectPosts([['s.md', post(basic + '\ntools:\n  - Tool', 'Story text.\n\n<!-- tools -->\n\nPlay text.')]])[0];
  const page = renderPost(split, [split]);
  assert.ok(page.indexOf('Story text') < page.indexOf('Tools used') && page.indexOf('Tools used') < page.indexOf('Play text'), 'a <!-- tools --> line places the tools list there in the body');
  assert.ok(!/id="long"[^]*Play text[^]*<\/article>/.test(page), 'the body after the tools line sits outside the TURBO-toggled article');
  const teaser = collectPosts([['c.md', post(basic + '\ncoming:\n  - <b>Next</b>')]]);
  assert.match(renderPost(teaser[0], teaser), /Coming up on the Turbo Blog<\/h2><ul><li>&lt;b&gt;Next&lt;\/b&gt;<\/li>/, 'what is coming is listed under the post, escaped');
  throws(() => parsePost('a.md', post(basic + '\ncoming: soon')), /list/, 'coming must be a list');
  const card = collectPosts([['c.md', post(basic + '\nimage: media/pair.webp\nimage_alt: Both\ncard_image: media/left.webp\ncard_image_alt: Left & close')]]);
  assert.match(renderIndex(card), /src="media\/left.webp" alt="Left &amp; close"/, 'the index uses its own picture and description');
  assert.match(renderPost(card[0], card), /src="media\/pair.webp" alt="Both"/, 'the article keeps its full cover');
  throws(() => parsePost('a.md', post(basic + '\ncard_image: media/a.webp')), /card_image_alt/, 'a separate card requires alt text');
  const focused = collectPosts([['f.md', post(basic + '\nimage: media/a.webp\nimage_alt: A\nimage_focus: 20% top')]]);
  assert.match(renderIndex(focused), /alt="A" style="--focus:20% top;--zoom:1"/, 'the card crops around the image focus');
  assert.match(renderIndex(collectPosts([['z.md', post(basic + '\nimage: media/a.webp\nimage_alt: A\nimage_zoom: 1.5')]])), /--zoom:1.5"/, 'the card zooms by image_zoom');
  for (const bad of ['0.5', '4', 'big;}']) throws(() => parsePost('a.md', post(basic + `\nimage: media/a.webp\nimage_alt: A\nimage_zoom: ${bad}`)), /image_zoom/, `zoom ${bad} is refused: it is a number from 1 to 3`);
  assert.match(renderIndex(collectPosts([['g.md', post(basic + '\nimage: media/a.webp\nimage_alt: A')]])), /--focus:center;--zoom:1/, 'without a focus it crops around the centre, unzoomed');
  throws(() => parsePost('a.md', post(basic + '\nimage: media/a.webp\nimage_alt: A\nimage_focus: red;}')), /image_focus/, 'a focus is only positions');
  console.log('ok  - test 6: front matter text is escaped everywhere');
}

assert.equal(renderBody('*Last Light* is a game.').trim(), '<p><em>Last Light</em> is a game.</p>', 'an italic title stays inline with its sentence');
assert.equal(renderBody('*A screenshot caption.*').trim(), '<p class="caption"><em>A screenshot caption.</em></p>', 'a standalone italic paragraph gets the caption style');

// ── 7. Listings ──────────────────────────────────────────────────────────────
{
  const html = renderBody('```basic\n10 PRINT "<HI>"\n```\n\n```js\nlet a = 1;\n```');
  assert.match(html, /<pre class="listing"><code>10 PRINT &quot;&lt;HI&gt;&quot;\n?<\/code><\/pre>/, 'a basic block is an escaped listing');
  assert.equal((html.match(/class="listing"/g) || []).length, 1, 'other code is not a listing');
  console.log('ok  - test 7: a basic block is a type-in listing');
}

// ── 8. NEW ───────────────────────────────────────────────────────────────────
{
  const posts = collectPosts(files);
  assert.match(renderIndex(posts), /data-date="2027-01-10"[^>]*>[\s\S]*?data-new>NEW STAGE!/, 'the stage card carries its date for the NEW flag');
  assert.match(renderPost(posts[0], posts), /data-date="2027-01-10">STAGE 2[\s\S]*?data-new>NEW/, 'a post page carries its date for NEW');
  const hidden = collectPosts([['a.md', post(basic + '\nnew_badge: false')]]);
  assert.doesNotMatch(renderIndex(hidden), /data-new/, 'a post can omit both the featured flag and list badge');
  assert.doesNotMatch(renderPost(hidden[0], hidden), /data-new/, 'the same post omits the badge on its own page');
  assert.match(renderPost(hidden[0], hidden), /datetime="2027-01-03"/, 'the date remains visible');
  throws(() => parsePost('a.md', post(basic + '\nnew_badge: no')), /new_badge/, 'badge settings must be boolean');
  console.log('ok  - test 8: pages carry the date, the browser decides NEW');
}

// ── 9 and 10. Empty blog and the feed ────────────────────────────────────────
{
  const empty = renderIndex([]);
  assert.match(empty, /The first stage is on its way/, 'an empty blog says the first stage is coming');
  assert.ok(!empty.includes('data-next'), 'with no posts there is no countdown');
  const none = renderFeed([]);
  assert.match(none, /<channel>[\s\S]*<\/channel>/, 'an empty feed is still a channel');
  assert.ok(!none.includes('<item>'), 'with no items');
  const feed = renderFeed(collectPosts(files));
  assert.ok(feed.indexOf('<title>Second</title>') < feed.indexOf('<title>First</title>'), 'the feed lists the newest first');
  assert.match(feed, /<guid isPermaLink="true">https:\/\/c64ready\.com\/blog\/second<\/guid>/, 'each item has a permanent link');
  assert.match(feed, /<pubDate>Sun, 10 Jan 2027 12:00:00 GMT<\/pubDate>/, 'dates are RFC 822');
  assert.equal(parseDay('2027-01-10').getUTCDate(), 10, 'a day stays the same day in every time zone');
  console.log('ok  - test 9 and 10: an empty blog and the feed');
}

// ── 11. Dev server paths ─────────────────────────────────────────────────────
{
  const request = (url) => {
    const req = { url }, out = { next: false };
    blogPaths(req, { writeHead(status, h) { Object.assign(out, { status, ...h }); }, end() {} }, () => { out.next = true; });
    return { ...out, url: req.url };
  };
  assert.equal(request('/blog?x=1').location, '/blog/?x=1', '/blog moves to /blog/');
  assert.equal(request('/blog/').url, '/blog/index.html', '/blog/ is the index');
  assert.equal(request('/blog/first-stage').url, '/blog/first-stage.html', 'a post is reached without .html');
  assert.equal(request('/blog/feed.xml').url, '/blog/feed.xml', 'files pass as they are');
  assert.equal(request('/docs/').next, true, 'other paths pass through');
  console.log('ok  - test 11: the dev server answers blog paths like the host');
}

// ── 12. Service worker ───────────────────────────────────────────────────────
{
  const sw = readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8');
  const vite = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  const handler = sw.slice(sw.indexOf("addEventListener('fetch'"));
  const bypass = handler.indexOf("url.pathname.startsWith('/blog/')) return;");
  assert.ok(bypass > 0 && bypass < handler.indexOf('isDocument'), 'the service worker leaves /blog to the network before the app shell can answer it');
  assert.match(vite, /'\*\*\/blog\/\*\*'/, 'the precache skips the blog');
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const rule = (path) => (headers.match(new RegExp(`^${path.replace(/[.*]/g, '\\$&')}\\n\\s+Cache-Control: ([^\\n]+)`, 'm')) || [])[1] || '';
  for (const path of ['/blog/blog.css', '/blog/blog.js', '/blog/fonts/*']) assert.match(rule(path), /immutable/, `${path} is cached for good (hashed or renamed on change)`);
  for (const path of ['/blog/media/*', '/blog/share/*']) assert.match(rule(path), /max-age=\d+/, `${path} is cached`);
  assert.ok(!/^\/blog\/\*\s*$|^\/blog\/\s*$/m.test(headers), 'the pages keep revalidating: no rule covers them');
  const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const spec = JSON.parse((shell.match(/<script type="speculationrules">([^<]+)<\/script>/) || [])[1] || '{}');
  assert.ok((spec.prefetch || []).some((r) => r.where?.href_matches === '/blog/'), 'the emulator page asks the browser to prefetch the blog');
  console.log('ok  - test 12: the blog is never the app shell and never precached');
}

// ── 13. The docs advertise the blog ──────────────────────────────────────────
{
  const { renderBlogAd, renderDocPage, setBlogNewest } = await import('../tools/build-docs.mjs');
  const newest = collectPosts([['a.md', post(basic)], ['b.md', post('title: <i>New</i>\ndate: 2027-02-07\nsummary: S')]])[0];
  const ad = renderBlogAd(newest);
  assert.ok(ad.includes('href="/blog/"') && ad.includes('Stage 2: &lt;i&gt;New&lt;/i&gt;'), 'the ad names the newest post by its stage, escaped, and leads to the blog');
  assert.ok(renderBlogAd(null).includes('href="/blog/"'), 'with no post yet the ad still leads to the blog');
  setBlogNewest(newest);
  for (const toc of [[], [{ level: 2, id: 'a', text: 'A' }, { level: 2, id: 'b', text: 'B' }]]) {
    const page = renderDocPage({ name: 'X', href: 'x', title: 'X', desc: 'D' }, '<h1>X</h1><p>Body.</p>', toc);
    assert.ok(/<p>Body\.<\/p>\s*<a class="blog-ad" href="\/blog\/">[^]*?<\/a>\s*<\/article>/.test(page) && page.split('class="blog-ad"').length === 2, `the ad closes the article, once (${toc.length ? 'with' : 'without'} a left menu)`);
  }
  setBlogNewest(null);
  console.log('ok  - test 13: the docs advertise the blog');
}

// ── 14. Link previews ────────────────────────────────────────────────────────
{
  const [p] = collectPosts([['p.md', post(basic + '\nimage: media/a.webp\nimage_alt: The "cover"')]]);
  const meta = (html, prop) => (html.match(new RegExp(`(?:property|name)="${prop}" content="([^"]*)"`)) || [])[1];
  const bare = renderPost(p, [p]);
  assert.equal(meta(bare, 'twitter:card'), 'summary_large_image', 'a post is a large-image card');
  assert.equal(meta(bare, 'og:image'), 'https://c64ready.com/blog/media/a.webp', 'without a share image the preview shows the cover');
  assert.ok(!meta(bare, 'og:image:width'), 'and claims no size for it');
  p.share = 'share/p.jpg';
  const page = renderPost(p, [p]);
  for (const prop of ['og:image', 'twitter:image']) assert.equal(meta(page, prop), 'https://c64ready.com/blog/share/p.jpg', `${prop} is the share image`);
  assert.ok(meta(page, 'og:image:width') === '1200' && meta(page, 'og:image:height') === '630' && meta(page, 'og:image:type') === 'image/jpeg', 'the share image is a 1200 x 630 JPEG');
  for (const prop of ['og:image:alt', 'twitter:image:alt']) assert.equal(meta(page, prop), 'The &quot;cover&quot;', `${prop} is the cover's alt text, escaped`);
  assert.equal(meta(page, 'twitter:title'), meta(page, 'og:title'), 'the card has the page title');
  assert.equal(meta(page, 'article:published_time'), '2027-01-03', 'a post carries its date');
  assert.equal(meta(renderIndex([p]), 'og:image'), 'https://c64ready.com/blog/share/p.jpg', 'the front page previews with the newest post');
  console.log('ok  - test 14: link previews show the whole cover, with its alt text');
}

// ── 15. Only referenced media from included posts is shipped ──────────────────
{
  const entries = [
    ['first.md', post(basic + '\nimage: media/cover.webp\nimage_alt: Cover\ncard_image: media/card.webp\ncard_image_alt: Detail',
      `![Jump](media/jump.webp)

<video poster="media/still.png"><source src="/blog/media/movie.mp4?v=2"></video>
<audio src='media/score.mp3'></audio>
<a href="media/chart.png#start">Chart</a>
<img srcset="media/one.png 1x, media/two.png 2x">
<img src="https://example.org/blog/media/external.png">
<!-- <img src="media/unused.png"> -->`)],
    ['second.md', post('title: Later\ndate: 2027-01-10\nsummary: Draft\ndraft: true', '![Draft](media/later.png)')],
  ];
  function media(drafts) {
    const posts = collectPosts(entries, { drafts });
    return blogAssets([renderIndex(posts), ...posts.map(p => renderPost(p, posts))],
      'body{background:url("media/paper.webp")} @font-face{src:url(fonts/blog.woff2)}');
  }
  const live = media(false), preview = media(true);
  for (const name of ['cover.webp', 'jump.webp', 'still.png', 'movie.mp4', 'score.mp3', 'chart.png',
    'one.png', 'two.png', 'paper.webp', 'cassette-circuit.webp', 'cassette-circuit-ad.webp']) {
    assert.ok(live.has('media/' + name), `keep ${name}`);
  }
  assert.ok(live.has('fonts/blog.woff2') && live.has('fonts/OFL.txt'), 'keep the font and its licence');
  assert.ok(live.has('media/card.webp') && !preview.has('media/card.webp'), 'only the featured card is copied');
  assert.ok(!live.has('media/later.png') && preview.has('media/later.png'), 'draft media follows draft visibility');
  assert.ok(!live.has('media/external.png') && !live.has('media/unused.png'), 'skip external and commented references');
  console.log('ok  - test 15: the published pages determine the media to copy');
}

// ── 16. Comments cannot create asset references ──────────────────────────────
{
  const assets = blogAssets([
    '<im<!-- note -->g src="media/split.png">',
    '<!-- <img src="media/hidden.png"> --><img src="media/visible.png">',
    '<!-- unfinished comment\n<img src="media/unfinished.png">',
  ], '');
  assert.ok(!assets.has('media/split.png'), 'a comment cannot join fragments into an image tag');
  assert.ok(!assets.has('media/hidden.png'), 'ignore tags inside comments');
  assert.ok(assets.has('media/visible.png'), 'resume scanning immediately after a closed comment');
  assert.ok(!assets.has('media/unfinished.png'), 'an unclosed comment extends to the end of the page');
  console.log('ok  - test 16: comments cannot create asset references');
}

console.log('\nok - blog build: 16 rules');
