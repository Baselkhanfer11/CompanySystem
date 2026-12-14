import { useEffect, useState } from 'react';
import { api } from '../api/http';

// ---- Showing a photo ----
//
// Photos are behind the sign-in, so an <img src="/api/..."> can't load them
// (it can't send the token). Each one is fetched once with the token and kept
// in memory as an object URL. The photo's link changes whenever the photo does
// (…/photo?v=<name>), so a kept copy is never out of date.

const loaded = new Map<string, Promise<string>>();

function load(url: string): Promise<string> {
  let p = loaded.get(url);
  if (!p) {
    p = api.blob(url).then((b) => URL.createObjectURL(b));
    p.catch(() => loaded.delete(url)); // try again next time
    loaded.set(url, p);
  }
  return p;
}

/** The photo as something an <img> can show, or null (none, or still loading, or failed). */
export function usePhoto(url: string | null | undefined): string | null {
  const [shown, setShown] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    load(url).then((src) => { if (live) setShown({ url, src }); }, () => { /* the placeholder stays */ });
    return () => { live = false; };
  }, [url]);
  return url && shown?.url === url ? shown.src : null;
}

// ---- Choosing a photo ----

/** Largest side, in pixels, of a photo as it's uploaded. Plenty for a card. */
const MAX_SIDE = 800;

/**
 * Shrinks a chosen picture to at most 800 px on its longest side and saves it as
 * a JPEG, so a 5 MB phone photo uploads as ~100 KB. Returns null when the file
 * isn't a picture the browser can read.
 */
export async function shrinkPhoto(file: File): Promise<Blob | null> {
  if (!file.type.startsWith('image/')) return null;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { return null; }

  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff'; // transparent parts of a PNG become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85));
}
