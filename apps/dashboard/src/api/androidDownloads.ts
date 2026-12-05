import { IS_ANDROID_WORKSPACE } from './client';

const maxBytes = 64 * 1024 * 1024;

if (IS_ANDROID_WORKSPACE) {
  window.addEventListener('message', event => {
    const {data, ports} = event;
    const prefix = `javo-save:blob:${location.origin}/`;
    if (typeof data !== 'string' || !data.startsWith(prefix) || ports.length !== 1) return;
    void transfer(data.slice('javo-save:'.length), ports[0]);
  });
}

async function transfer(url: string, port: MessagePort) {
  try {
    const response = await fetch(url);
    const file = await response.blob();
    if (!response.ok || file.size > maxBytes) throw new Error('Export exceeds the supported size.');
    for (let offset = 0; offset < file.size; offset += 32768) {
      const bytes = new Uint8Array(await file.slice(offset, offset + 32768).arrayBuffer());
      const ack = new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(reject, 5000);
        port.onmessage = event => {
          window.clearTimeout(timer);
          if (event.data === 'ok') resolve();
          else reject();
        };
      });
      port.postMessage('data:' + btoa(String.fromCharCode(...bytes)));
      await ack;
    }
    port.postMessage('done');
  } catch {
    port.postMessage('failed');
  }
}
