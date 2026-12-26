// SPDX-License-Identifier: AGPL-3.0-only
// Fetches are limited to immutable paths chosen by the dedicated worker.
// Accept a compressed resource, but cap the decoded size before every copy.
export async function verified(url, pin, progress, load = fetch) {
  const response = await load(url, {
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  const reader = response.body?.getReader();
  if (!reader) throw Error('Missing model file.');
  try {
    const length = response.headers.get('content-length');
    if (
      !response.ok ||
      response.status !== 200 ||
      response.redirected ||
      (length !== null && !response.headers.get('content-encoding') && Number(length) !== pin.bytes)
    )
      throw Error('Invalid asset headers.');
    let offset = 0;
    const data = new Uint8Array(pin.bytes);
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.length > pin.bytes - offset) throw Error('Incorrect asset size.');
      data.set(value, offset);
      offset += value.length;
      progress(offset);
    }
    if (offset !== pin.bytes) throw Error('Incomplete file.');
    const hash = await crypto.subtle.digest('SHA-256', data);
    const digest = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
    if (digest !== pin.sha256) throw Error('Incorrect asset digest.');
    return data;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export function compare(table, output) {
  if (
    table.length !== 4096 ||
    output.length !== 4096 ||
    !table.every((n, i) => Math.abs(output[i] - n / 255) <= 0.002)
  )
    throw Error('Incorrect model output.');
}
