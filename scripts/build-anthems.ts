/**
 * Builds public/data/anthems.json and public/anthems/<code>.m4a (≤ 12.5 s, mono AAC 96k, faded, loudness-normalised).
 * Sources: Wikidata (country → anthem → audio) plus scripts/anthem-overrides.ts; every file's Commons license is checked.
 * Run: npm run anthems [-- --force]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANTHEM_OVERRIDES } from './anthem-overrides';

const UA = 'CanWeWorld-build/1.0 (https://can-we-world.netlify.app; anthem catalog)';
const FORCE = process.argv.includes('--force');
const OUT_DIR = 'public/anthems';
const CATALOG = 'public/data/anthems.json';

type Entry = { file: string; title: string; source: string; license: string; artist: string };
// Only public domain / CC0: clips are mixed into shared videos, where CC BY(-SA) attribution and share-alike can't be honoured.
const allowed = (l: string) => l === 'Public domain' || l === 'CC0';
const rank = (_l: string) => 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stripHtml = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

async function get(url: string, tries = 6): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.ok) return r;
    if (i >= tries || (r.status !== 429 && r.status < 500)) throw new Error(`${r.status} ${url}`);
    await sleep(2000 * 2 ** i);
  }
}

async function wikidata(): Promise<Map<string, { title: string; files: string[] }>> {
  const q = `SELECT ?iso ?anthemLabel ?audio WHERE { ?c wdt:P297 ?iso; wdt:P85 ?anthem. ?anthem wdt:P51 ?audio.
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
  const r = await get(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`);
  const rows = (await r.json()).results.bindings as { iso: { value: string }; anthemLabel: { value: string }; audio: { value: string } }[];
  const m = new Map<string, { title: string; files: string[] }>();
  for (const b of rows) {
    const code = b.iso.value.toLowerCase();
    const file = decodeURIComponent(b.audio.value.split('/').pop()!).replace(/_/g, ' ');
    const e = m.get(code) ?? { title: b.anthemLabel.value, files: [] };
    e.files.push(file);
    m.set(code, e);
  }
  return m;
}

async function commonsInfo(files: string[]) {
  const info = new Map<string, { license: string; artist: string; url: string }>();
  for (let i = 0; i < files.length; i += 40) {
    const titles = files.slice(i, i + 40).map((f) => `File:${f}`).join('|');
    const r = await get(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=extmetadata|url&titles=${encodeURIComponent(titles)}`,
    );
    const j = await r.json();
    const norm = new Map<string, string>((j.query.normalized ?? []).map((n: { from: string; to: string }) => [n.to, n.from]));
    for (const p of Object.values(j.query.pages) as { title: string; imageinfo?: { url: string; extmetadata: Record<string, { value: string }> }[] }[]) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const name = (norm.get(p.title) ?? p.title).replace(/^File:/, '');
      info.set(name, { license: ii.extmetadata.LicenseShortName?.value ?? '', artist: stripHtml(ii.extmetadata.Artist?.value ?? ''), url: ii.url });
    }
    await sleep(1000);
  }
  return info;
}

async function main() {
  const un: string[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8')).map((c: { code: string }) => c.code);
  const wd = await wikidata();
  const want = new Map<string, { title: string; files: string[] }>();
  for (const code of un) {
    const o = ANTHEM_OVERRIDES[code];
    const fromWd = wd.get(code);
    // Overrides go first, then Wikidata's files; MIDI is not a recording.
    const files = [...(o ? [o.file] : []), ...(fromWd?.files ?? [])].filter((f) => !/\.midi?$/i.test(f));
    if (files.length) want.set(code, { title: fromWd?.title ?? o!.title, files: [...new Set(files)] });
  }
  const info = await commonsInfo([...new Set([...want.values()].flatMap((w) => w.files))]);
  mkdirSync(OUT_DIR, { recursive: true });
  const tmp = join(tmpdir(), 'cww-anthems');
  mkdirSync(tmp, { recursive: true });
  const old: Record<string, Entry> = existsSync(CATALOG) ? JSON.parse(readFileSync(CATALOG, 'utf8')) : {};
  const catalog: Record<string, Entry> = {};
  const skipped: string[] = [];

  for (const code of un) {
    const w = want.get(code);
    const pick = w?.files
      .map((f) => ({ f, i: info.get(f) }))
      .filter((x): x is { f: string; i: { license: string; artist: string; url: string } } => !!x.i && allowed(x.i.license))
      .sort((a, b) => rank(a.i.license) - rank(b.i.license))[0]; // stable: override first
    if (!w || !pick) {
      skipped.push(`${code} (${w ? 'no allowed license' : 'no audio'})`);
      continue;
    }
    const out = `${OUT_DIR}/${code}.m4a`;
    const entry: Entry = {
      file: `anthems/${code}.m4a`,
      title: w.title,
      source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(pick.f.replace(/ /g, '_'))}`,
      license: pick.i.license,
      artist: pick.i.artist,
    };
    if (!FORCE && existsSync(out) && old[code]?.source === entry.source) {
      catalog[code] = entry;
      continue;
    }
    try {
      const src = join(tmp, `${code}${pick.f.slice(pick.f.lastIndexOf('.'))}`);
      writeFileSync(src, Buffer.from(await (await get(pick.i.url)).arrayBuffer()));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-t', '12.5', '-af', 'silenceremove=start_periods=1:start_threshold=-40dB:start_silence=0.05,loudnorm=I=-16,afade=t=out:st=11.5:d=1', '-ac', '1', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', out]);
      rmSync(src);
      catalog[code] = entry;
      console.log(`✓ ${code} ${entry.license} — ${pick.f}`);
      await sleep(800);
    } catch (e) {
      skipped.push(`${code} (${(e as Error).message.split('\n')[0]})`);
    }
  }
  for (const f of readdirSync(OUT_DIR)) if (f.endsWith('.m4a') && !catalog[f.slice(0, -4)]) rmSync(join(OUT_DIR, f));
  writeFileSync(CATALOG, JSON.stringify(catalog, null, 1) + '\n');
  console.log(`\n${Object.keys(catalog).length}/${un.length} anthems. Skipped: ${skipped.join(', ') || 'none'}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
