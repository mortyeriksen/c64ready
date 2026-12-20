// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen
import { MAX_DOWNLOAD_BYTES, mediaTypeOf, safeFilename } from './formats.js';

const types = ['d64', 'crt', 'tap', 'prg'];

// Ask for C64 media only. In particular, .crt is also used for certificates.
export const fileHandlers = [{
  action: '/',
  launch_type: 'multiple-clients',
  accept: Object.fromEntries(types.map(type => ['application/x-c64-' + type, ['.' + type]])),
}];

export function registerFileLaunch(queue, { startup, prepare, openMedia, report }) {
  if (!queue?.setConsumer) return;

  async function launch(files) {
    await startup;
    if (files.length !== 1) throw new Error('Open one C64 file at a time.');
    const handle = files[0];
    if (handle.kind !== 'file') throw new Error('Choose a C64 file.');
    const file = await handle.getFile();
    const mediaType = mediaTypeOf(file.name);
    if (!file.name.includes('.') || !types.includes(mediaType)) throw new Error('Choose a D64, CRT, TAP or PRG file.');
    if (file.size > MAX_DOWNLOAD_BYTES) throw new Error('Media exceeds the 32 MiB limit.');
    const name = safeFilename(file.name);
    if (!await prepare(name)) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await openMedia({ name, bytes, mediaType, reset: mediaType === 'prg' });
    if (!result.saved) report(result.message);
  }

  // A browser may reuse the same window while Setup or a disk prompt is open.
  let pending = Promise.resolve();
  queue.setConsumer(({ files }) => {
    if (!files?.length) return;
    pending = pending.then(() => launch(files)).catch(error => {
      report(error instanceof DOMException ? 'Cannot read this file. Open it again from your computer.' : error.message);
    });
    return pending;
  });
}
