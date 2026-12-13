// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// The Turbo Blog's few live parts, on pages tools/build-blog.mjs writes as plain
// HTML: NEW badges for a week, the countdown to the next stage, the TURBO short
// version, Copy on type-in listings and the car that drives as you scroll.
// The pages read fully without it.
{
  const DAY = 864e5;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

  // A post is NEW for seven days from its date, counted in the reader's own time.
  const now = Date.now();
  for (const el of document.querySelectorAll('[data-date]')) {
    const age = now - parse(el.dataset.date).getTime();
    if (age >= 0 && age < 7 * DAY) el.classList.add('is-new');
  }

  const timer = document.getElementById('timer');
  if (timer) {
    const next = parse(timer.dataset.next).getTime();
    let id;
    const tick = () => {
      const left = next - Date.now();
      if (left <= 0) {
        timer.innerHTML = '<span class="soon">Any minute now</span>';
        return;
      }
      const parts = [[Math.floor(left / DAY), 'days'], [Math.floor(left / 36e5) % 24, 'hours'], [Math.floor(left / 6e4) % 60, 'min'], [Math.floor(left / 1e3) % 60, 'sec']];
      timer.innerHTML = parts.map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><span>${l}</span></div>`).join('');
      id = setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    tick();
    addEventListener('pagehide', () => clearTimeout(id));
  }

  const turbo = document.getElementById('turbo');
  if (turbo) {
    const short = document.getElementById('short'), long = document.getElementById('long');
    const hasSharedContent = long.querySelector(':scope > [data-turbo]') !== null;
    turbo.addEventListener('click', () => {
      const on = turbo.getAttribute('aria-pressed') !== 'true';
      turbo.setAttribute('aria-pressed', String(on));
      short.hidden = !on;
      long.hidden = on && !hasSharedContent;
    });
  }

  for (const pre of document.querySelectorAll('pre.listing')) {
    const b = document.createElement('button');
    b.className = 'copy';
    b.type = 'button';
    b.textContent = 'Copy the listing';
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(pre.textContent); b.textContent = 'Copied'; }
      catch { b.textContent = 'Select it and copy'; }
    });
    pre.before(b);
  }

  // A YouTube link with data-yt is a still with a play button: nothing loads from
  // YouTube until it is clicked. The site's cross-origin isolation blocks a plain
  // YouTube frame, so the video plays in place, from the no-cookie address, only
  // where the browser offers credentialless frames; elsewhere the link opens YouTube.
  const credentialless = 'credentialless' in HTMLIFrameElement.prototype;
  for (const a of document.querySelectorAll('a.yt[data-yt]')) {
    if (!credentialless) continue;
    a.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
      e.preventDefault();
      const f = document.createElement('iframe');
      f.credentialless = true;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      f.title = a.querySelector('img')?.alt || 'Video';
      f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(a.dataset.yt)}?autoplay=1&rel=0`;
      const box = document.createElement('div');
      box.className = 'yt';
      box.append(f);
      a.replaceWith(box);
      f.focus();
    });
  }

  const track = document.querySelector('.track');
  if (track) {
    let queued = false;
    const place = () => {
      queued = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      track.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max) : 0);
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(place); } }, { passive: true });
    place();
  }
}
