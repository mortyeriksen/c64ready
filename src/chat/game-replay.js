// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
// A viewer-local window of received frames. Freeze the window while inspecting
// a jump. The live video keeps decoding behind the still, muted during replay.
export function gameReplay({ video, still, slider, previous, next, play, live, sound, counter, status }) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 272;
  const ctx = canvas.getContext('2d', { alpha: false });
  const frames = [];
  let bytes = 0, pending = 0, generation = 0, serial = 0;
  let frameId, disposed = false, index = -1, timer = null, objectUrl = null, audible = false;
  const supported = !!video.requestVideoFrameCallback && !!ctx;
  const label = (b, text) => { b.title = text; b.setAttribute('aria-label', text); };

  function controls() {
    const paused = index >= 0;
    const canStep = frames.length > 0;
    previous.disabled = !canStep || index === 0;
    next.disabled = !paused || index >= frames.length - 1;
    play.disabled = !canStep;
    play.textContent = paused && !timer ? '▶' : 'Ⅱ';
    label(play, paused && !timer ? 'Play replay' : 'Pause stream');
    slider.disabled = frames.length < 2;
    slider.max = String(Math.max(0, frames.length - 1));
    slider.value = paused ? String(index) : slider.max;
    live.disabled = !paused;
    live.textContent = paused ? 'GO LIVE' : 'LIVE';
    still.hidden = !paused;
    video.muted = paused || !audible;
    sound.disabled = paused;
    label(sound, audible ? 'Mute stream' : 'Unmute stream');
    sound.textContent = audible && !paused ? '♫' : '♫×';
    status.textContent = paused ? timer ? 'REPLAY' : 'PAUSED' : 'LIVE';
    counter.textContent = paused ? 'Frame ' + frames[index].number : supported ? 'Live picture' : 'Live only';
  }

  function capture(now) {
    if (disposed) return;
    frameId = video.requestVideoFrameCallback(capture);
    if (index >= 0 || pending >= 3 || document.hidden) return;
    const token = generation, number = ++serial;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    pending++;
    canvas.toBlob(blob => {
      pending--;
      if (!blob || disposed || token !== generation || number <= (frames.at(-1)?.number ?? 0)) return;
      bytes += blob.size;
      frames.push({ number, now, blob });
      while (frames.length > 1 && (now - frames[0].now > 15_000 || bytes > 16 * 1024 * 1024 || frames.length > 900)) {
        bytes -= frames.shift().blob.size;
      }
      if (frames.length < 3 || number % 10 === 0) {
        slider.max = String(frames.length - 1);
        slider.value = slider.max;
        slider.disabled = frames.length < 2;
        previous.disabled = play.disabled = false;
      }
    }, 'image/jpeg', 0.9);
  }

  function clearStill() {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    still.removeAttribute('src');
  }
  function seek(i, playing = false) {
    if (!frames.length) return;
    generation++;
    clearTimeout(timer);
    timer = null;
    index = Math.max(0, Math.min(i, frames.length - 1));
    clearStill();
    still.src = objectUrl = URL.createObjectURL(frames[index].blob);
    if (playing && index < frames.length - 1) {
      timer = setTimeout(() => seek(index + 1, true), frames[index + 1].now - frames[index].now);
    }
    controls();
  }
  function goLive() {
    clearTimeout(timer);
    timer = null;
    clearStill();
    index = -1;
    frames.length = bytes = 0;
    controls();
    video.play().catch(() => {});
  }
  previous.onclick = () => seek(index < 0 ? frames.length - 2 : index - 1);
  next.onclick = () => seek(index + 1);
  slider.oninput = () => seek(Number(slider.value));
  play.onclick = () => {
    if (index < 0) seek(frames.length - 1);
    else if (timer) seek(index);
    else if (index === frames.length - 1) goLive();
    else seek(index, true);
  };
  live.onclick = goLive;
  sound.onclick = () => {
    audible = !audible;
    controls();
    video.play().catch(() => {});
  };
  controls();
  if (supported) frameId = video.requestVideoFrameCallback(capture);
  return () => {
    disposed = true;
    clearTimeout(timer);
    if (supported) video.cancelVideoFrameCallback(frameId);
    clearStill();
    frames.length = 0;
    video.pause();
    video.srcObject = null;
  };
}
