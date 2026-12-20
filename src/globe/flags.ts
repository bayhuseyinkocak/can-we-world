const base = import.meta.env.BASE_URL;
const cache = new Map<string, Promise<HTMLImageElement>>();

/** Loads a flag SVG as an image with an explicit 640×480 size, so canvas drawing scales it crisply. */
export function getFlag(code: string): Promise<HTMLImageElement> {
  let p = cache.get(code);
  if (!p) {
    p = fetch(`${base}flags/${code}.svg`)
      .then((r) => r.text())
      .then((svg) => {
        const sized = /<svg[^>]*\swidth=/.test(svg) ? svg : svg.replace('<svg', '<svg width="640" height="480"');
        const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        return img.decode().then(() => img);
      });
    cache.set(code, p);
  }
  return p;
}
