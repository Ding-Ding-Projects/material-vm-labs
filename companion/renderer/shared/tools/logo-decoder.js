'use strict';
// Only local Blobs are sent by the logo editor. Transfer the decoded pixels once.
self.onmessage = async ({ data }) => {
  try {
    const bitmap = await createImageBitmap(data);
    self.postMessage(bitmap, [bitmap]);
  } catch {
    self.postMessage(null);
  }
};
