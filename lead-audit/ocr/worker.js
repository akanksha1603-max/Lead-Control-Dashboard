// Serves eng.traineddata.gz from a base64 .txt file, then starts the Tesseract worker.
const _fetch = self.fetch.bind(self);
self.fetch = async (url, opts) => {
  if (String(url).endsWith('eng.traineddata.gz')) {
    const b64 = await (await _fetch(new URL('eng-traineddata.txt', self.location.href))).text();
    const bin = atob(b64.trim()); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Response(u);
  }
  return _fetch(url, opts);
};
importScripts('worker.min.js');
