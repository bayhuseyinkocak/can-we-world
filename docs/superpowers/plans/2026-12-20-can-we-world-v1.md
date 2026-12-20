# Can We World? v1 — Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Hedef:** Android tablette tarayıcıdan kurulan (PWA) bir 3D bayrak küresi. Gidilen ülkeler bayrakla dolar. İki ülke seçilince izlenebilir bir savaş simülasyonu oynar, sonucu video olarak kaydedilebilir.

**Mimari:** three.js küresine sarılan eşdikdörtgen bir 2D canvas dokusu. Bayraklar ve sınırlar d3-geo ile bu canvas'a çizilir. Savaş, H3 altıgen hücreleri üzerinde tohumlu ve belirlenimci bir simülasyondur. Savaş bölgesi, kürenin üstünde ayrı bir "kapak" mesh'inde, kendi küçük dokusuyla çizilir. Video, aynı tohumla tekrar oynatılan savaşın 1920×1080 canvas'ından `MediaRecorder` ile alınır.

**Teknoloji yığını:** Node 24, npm, Vite, TypeScript (strict), three.js, d3-geo, topojson-client, h3-js, idb-keyval, flag-icons, vite-plugin-pwa, Vitest (+ jsdom, fake-indexeddb).

**Tasarım belgesi:** `docs/superpowers/specs/2026-12-20-bayrak-kure-savas-design.md`. Uygulayıcı planla birlikte bunu da okur.

## Genel Kısıtlar

- Hedef cihaz Android tablet, güncel Chrome. Yatay ve dikey kullanımı test etmek için 1280×800 ve 800×1280 görünüm boyutları kullanılır.
- Sunucu kodu yok. Statik site, PWA, ilk açılıştan sonra internetsiz çalışır.
- Veri cihazda kalır: işaretler IndexedDB'de, ayarlar localStorage'da. Hesap, analitik ya da takip yok.
- 195 ülke: 193 BM üyesi + Vatikan (VA) + Filistin (PS).
- Diller: `en`, `de`, `tr`. Tarayıcı dili bu üçünden biri değilse `en` kullanılır.
- Performans hedefi: küre dönerken ≥ 45 fps, savaş sırasında ≥ 30 fps.
- Hiçbir isim, görsel, ikon ya da metin Flagfill'den alınmaz. Uygulama adı **Can We World?**, alt başlık *Flags & Wars*.
- Lisanslar: Natural Earth (kamu malı), flag-icons (MIT), Dünya Bankası (CC BY 4.0). Atıflar Ayarlar ekranındaki "Hakkında" bölümüne yazılır.
- Savaş sabitleri `src/war/config.ts` içinde tutulur:
  - Ağırlıklar: `W_MIL=0.5`, `W_GDP=0.3`, `W_POP=0.2`
  - Şans: `LUCK=0.10`
  - Olasılık sınırları: `P_MIN=0.02`, `P_MAX=0.98`
  - Zamanlama: `TICKS_PER_SEC=10`, `TARGET_SECONDS=45`, `MAX_TICKS=1200`
  - Hücre sayısı: `CELL_MIN=1500`, `CELL_MAX=3000`, küçük ülke için en az `SMALL_MIN_CELLS=30`
  - Cephe sahası: alan oranı eşiği `THEATER_RATIO=50`, saha büyüklüğü `THEATER_FACTOR=20`
  - Bitiş: `LOSE_SHARE=0.03`, başkent kuralı için `CAPITAL_SHARE=0.5`
- Video ayarları: 1920×1080, 30 fps, ~6 Mbps. MP4 destekleniyorsa MP4, değilse WebM.

## İnceleme Odağı

Tasarım belgesinin ima ettiği ama hiçbir görevin ana testinin denemediği, kullanıcıyı en çok etkileyebilecek beş durum:

1. **Adalardan oluşan ya da parçalı ülkeler** (Endonezya, Filipinler, ABD–Alaska): kara bağlantısı olmayan bir parçada cephe hiç oluşmazsa savaş takılır. Her parça "çıkarma" bağlantısıyla düşmana bağlanmalı. Test: Görev 9.
2. **Veri eksik ülkeler** (Kuzey Kore, Somali, Vatikan): güç puanı NaN ya da 0 olmamalı. Test: Görev 2 ve 8.
3. **Aynı ülkenin iki kez seçilmesi** ya da ikinci ülkenin hiç seçilmemesi: "Başlat" düğmesi pasif kalmalı. Test: Görev 11.
4. **Kayıt sırasında tabletin döndürülmesi**: kayıt canvas'ı 1920×1080'de sabit kalmalı, video bozulmamalı. Test: Görev 12.
5. **Aksansız ya da Almanca yazılan aramalar** ("turkiye", "Turkei", "osterreich", "Elfenbeinkuste"): doğru ülke bulunmalı. Test: Görev 3.

---

## Dosya Yapısı

```
package.json, tsconfig.json, vite.config.ts, index.html
scripts/
  build-data.ts        # Natural Earth + Dünya Bankası → public/data/*, bayrakları kopyalar
  un-members.ts        # 195 ISO alpha-2 kodu
  manual-values.ts     # eksik nüfus/GSYH için elle girilen değerler
public/data/           # üretilir ve repoya eklenir: countries.json, borders.topo.json, strength.json
public/flags/          # flag-icons 4x3 SVG kopyaları (195 adet)
src/
  main.ts              # açılış, sekme yönlendirme
  types.ts             # CountryMeta, Strength, LonLat
  data/load.ts         # veri yükleme ve önbellek
  i18n/en.ts, de.ts, tr.ts, i18n.ts, normalize.ts
  store/visited.ts     # IndexedDB
  store/stats.ts       # kıta istatistikleri
  globe/project.ts     # eşdikdörtgen izdüşüm, cover-fit, antimeridyen
  globe/flags.ts       # bayrak Image önbelleği
  globe/worldTexture.ts
  globe/globe.ts       # sahne, kamera, kontroller, render döngüsü
  globe/pick.ts        # dokunulan noktadaki ülke
  globe/overlay.ts     # savaş kapak mesh'i + yerel doku
  ui/shell.ts, ui/list.ts, ui/stats.ts, ui/settings.ts, ui/styles.css
  war/config.ts, war/rng.ts, war/strength.ts, war/cells.ts, war/sim.ts
  war/hud.ts, war/warScreen.ts, war/estimate.ts
  record/recorder.ts
tests/                 # Vitest, src yapısını izler
```

---

### Görev 1: Proje iskeleti

**Dosyalar:**
- Oluştur: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `src/ui/styles.css`, `.gitignore`, `tests/smoke.test.ts`

**Arayüzler:**
- Üretir: `npm run dev`, `npm run build`, `npm test`, `npm run data`

- [ ] **Adım 1:** `git init`, ardından `.gitignore` ekle (`node_modules`, `dist`, `.cache`).
- [ ] **Adım 2:** Vite vanilla-ts şablonunu kur. Bağımlılıklar:
  - Çalışma zamanı: `three d3-geo topojson-client h3-js idb-keyval`
  - Geliştirme: `@types/three @types/d3-geo @types/topojson-client vitest jsdom fake-indexeddb vite-plugin-pwa tsx flag-icons`
- [ ] **Adım 3:** `tsconfig` içinde `strict: true` olsun. `vitest` ortamı `jsdom` olsun.
- [ ] **Adım 4:** Duman testini yaz: `tests/smoke.test.ts` içinde `expect(1+1).toBe(2)`. `npm test` → PASS.
- [ ] **Adım 5:** `index.html` başlığı "Can We World?" olsun. Viewport şöyle: `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`. Koyu arka plan, tam ekran `<canvas id="globe">` ve altta sekme çubuğu yeri olsun.
- [ ] **Adım 6:** `npm run dev` çalıştır, tarayıcı panelinde 1280×800 görünümde boş koyu sayfayı doğrula.
- [ ] **Adım 7:** Commit: `chore: project scaffold`

### Görev 2: Veri hazırlama script'i

**Dosyalar:**
- Oluştur: `scripts/build-data.ts`, `scripts/un-members.ts`, `scripts/manual-values.ts`, `src/types.ts`
- Üretir: `public/data/countries.json`, `public/data/borders.topo.json`, `public/data/strength.json`, `public/flags/*.svg`
- Test: `tests/data.test.ts`

**Arayüzler:**
- Üretir (`src/types.ts`):
  ```ts
  type Lang = 'en' | 'de' | 'tr';
  type Continent = 'Africa' | 'Asia' | 'Europe' | 'North America' | 'South America' | 'Oceania';
  interface CountryMeta { code: string /*ISO a2, küçük harf*/; names: Record<Lang,string>; continent: Continent; capital: [number, number] /*lon,lat*/; }
  interface Strength { pop: number; gdp: number; mil: number; estimated: ('pop'|'gdp'|'mil')[]; }
  ```
- `countries.json`: `CountryMeta[]` (195 adet, `code`'a göre sıralı)
- `strength.json`: `Record<code, Strength>`
- `borders.topo.json`: TopoJSON, nesne adı `countries`, her geometri `id = code`

- [ ] **Adım 1: Başarısız testi yaz** (`tests/data.test.ts`, `public/data` dosyalarını okur):
  - `countries.json` uzunluğu 195; içinde `tr`, `de`, `va`, `ps`, `ru`, `fj`, `id` var; Tayvan (`tw`) yok
  - Her ülkenin üç dilde boş olmayan adı var; `names.tr` için `tr` → "Türkiye", `names.de` için `de` → "Deutschland"
  - Her `capital` geçerli bir lon/lat aralığında
  - `strength.json`: 195 anahtar; her değer sonlu ve > 0; `kp` için `estimated` içinde `mil` var
  - TopoJSON'da 195 geometri var
  - Hiçbir poligon halkası 180°'den geniş boylam aralığı kaplamıyor (Natural Earth ±180'de önceden kesik)
  - `public/flags` altında 195 SVG var
- [ ] **Adım 2:** `npm test -- data` çalıştır → FAIL (dosyalar yok).
- [ ] **Adım 3:** `scripts/build-data.ts` (`npm run data` = `tsx scripts/build-data.ts`):
  - Natural Earth 50m `admin_0_countries` ve `populated_places` GeoJSON'larını `.cache/` altına indir (nvkelso/natural-earth-vector GitHub raw).
  - Ülke kodu olarak `ISO_A2_EH` alanını kullan (`ISO_A2`, Fransa ve Norveç için `-99` döner). `un-members.ts` listesiyle filtrele.
  - Adlar: `NAME_EN`, `NAME_DE`, `NAME_TR`.
  - Başkent: `FEATURECLA == "Admin-0 capital"` ve `ADM0_A3` eşleşmesi. Bulunamazsa `d3.geoCentroid`.
  - Kıta: `CONTINENT`. "Seven seas" gibi değerleri, ülkenin bulunduğu en yakın kıtaya eşle (Maldivler, Seyşeller, Mauritius → Asia/Africa).
  - Sadeleştirme: `topojson-server` + `topojson-simplify` ile, dosya ≤ 1.5 MB olacak şekilde. Bu iki paketi dev bağımlılığı olarak ekle.
  - Dünya Bankası: `https://api.worldbank.org/v2/country/all/indicator/{SP.POP.TOTL|NY.GDP.MKTP.CD|MS.MIL.XPND.CD}?format=json&per_page=20000&mrnev=1`
  - Eksik `mil`: kıtanın `mil/gdp` medyanı × `gdp`. Eksik `pop`/`gdp`: `manual-values.ts`. Tahmin edilen her alan `estimated`'a eklenir ve konsola raporlanır.
  - `node_modules/flag-icons/flags/4x3/{code}.svg` dosyalarını `public/flags/` altına kopyala.
- [ ] **Adım 4:** `npm run data && npm test -- data` → PASS.
- [ ] **Adım 5:** Commit (üretilen veriler dahil): `feat: country, border and strength data`

### Görev 3: Diller ve arama normalleştirme

**Dosyalar:**
- Oluştur: `src/i18n/en.ts`, `src/i18n/de.ts`, `src/i18n/tr.ts`, `src/i18n/i18n.ts`, `src/i18n/normalize.ts`
- Test: `tests/i18n.test.ts`

**Arayüzler:**
- Üretir:
  - `type Dict = typeof en` (de ve tr `Dict` tipinde olmalı, eksik anahtar derleme hatası verir)
  - `detectLang(navLangs: readonly string[]): Lang`
  - `getLang(): Lang`, `setLang(l: Lang): void` (localStorage anahtarı `cww.lang`)
  - `t(key: keyof Dict, vars?: Record<string,string|number>): string` (`{n}` biçiminde yer tutucu)
  - `countryName(c: CountryMeta): string`
  - `normalize(s: string): string`
  - `searchCountries(q: string, list: CountryMeta[]): CountryMeta[]`

- [ ] **Adım 1: Başarısız testleri yaz:**
  - `detectLang(['de-AT','en'])` → `'de'`, `detectLang(['fr-FR'])` → `'en'`, `detectLang(['tr'])` → `'tr'`
  - `normalize('Türkiye')` → `'turkiye'`, `normalize('İSTANBUL')` → `'istanbul'`, `normalize('Straße')` → `'strasse'`, `normalize('Côte d’Ivoire')` → `'cote d\'ivoire'`
  - `searchCountries` (her dilde, dilden bağımsız): `'turkei'` → TR, `'osterreich'` → AT, `'elfenbeinkuste'` → CI, `'almanya'` → DE
  - Arama sonucu; ada göre başta eşleşenler önce, sonra içinde geçenler
  - `t('countersVisited', {n: 3, total: 195})` en dilinde `'3 / 195 countries'`
- [ ] **Adım 2:** `npm test -- i18n` → FAIL.
- [ ] **Adım 3:** Uygula. Arama, üç dildeki adların hepsinde yapılır. `normalize` şunları yapar:
  - NFKD'ye çevirip birleşik işaretleri siler
  - `ß` → `ss`, `ı`/`İ` → `i`, tipografik kesme işaretini `'` yapar
  - Küçük harfe çevirir, kenar boşluklarını kırpar
  Metin anahtarlarının tamamı Görev 7, 11 ve 12'de kullanılanlardır. Her görev kendi anahtarlarını üç dile birden ekler.
- [ ] **Adım 4:** `npm test -- i18n` → PASS.
- [ ] **Adım 5:** Commit: `feat: i18n en/de/tr and diacritic-insensitive search`

### Görev 4: Ziyaret deposu ve istatistik

**Dosyalar:**
- Oluştur: `src/store/visited.ts`, `src/store/stats.ts`
- Test: `tests/store.test.ts` (`fake-indexeddb/auto` ile)

**Arayüzler:**
- Üretir:
  - `loadVisited(): Promise<Set<string>>`
  - `toggleVisited(code: string): Promise<boolean>` (yeni durumu döner)
  - `onVisitedChange(cb: (codes: Set<string>) => void): () => void`
  - `continentStats(countries: CountryMeta[], visited: Set<string>): { total: {done:number; all:number}; byContinent: Record<Continent,{done:number; all:number}> }`
- idb-keyval anahtarı `visited`, değeri `{ code: string; at: string /*ISO tarih*/ }[]`

- [ ] **Adım 1: Başarısız testleri yaz:**
  - toggle → load içinde var; tekrar toggle → yok
  - Dinleyici her değişiklikte güncel kümeyle çağrılır
  - `continentStats`: `{tr, de, fr}` işaretliyken Europe.done 2, Asia.done 1 (Natural Earth Türkiye'yi Asia'ya koyar), total.all 195
- [ ] **Adım 2:** `npm test -- store` → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** `npm test -- store` → PASS.
- [ ] **Adım 5:** Commit: `feat: visited store and continent stats`

### Görev 5: Dünya dokusu (bayrakla doldurma)

**Dosyalar:**
- Oluştur: `src/globe/project.ts`, `src/globe/flags.ts`, `src/globe/worldTexture.ts`, `src/data/load.ts`
- Test: `tests/project.test.ts`

**Arayüzler:**
- Tüketir: `CountryMeta`, `borders.topo.json` (Görev 2)
- Üretir:
  - `loadData(): Promise<{ countries: CountryMeta[]; features: Map<string, GeoJSON.Feature>; strength: Record<string,Strength> }>`
  - `makeProjection(w: number, h: number): GeoProjection` (eşdikdörtgen; `scale = w/(2π)`, `translate = [w/2, h/2]`)
  - `lonLatBoxToPx(b: [[number,number],[number,number]], w: number, h: number): { x: number; y: number; width: number; height: number }`. Antimeridyeni kesen kutuda (west > east) genişlik `(east − west + 360) % 360` üzerinden hesaplanır.
  - `coverFit(img: {w:number;h:number}, box: {x;y;width;height}): {x;y;width;height}` (en-boy oranını koruyarak kutuyu tamamen kaplar, ortalanır)
  - `isTiny(pxArea: number): boolean` (eşik 36 px²)
  - `getFlag(code: string): Promise<HTMLImageElement>`
  - `class WorldTexture`:
    - `constructor(size: 4096 | 8192)`
    - `canvas: HTMLCanvasElement`, `texture: THREE.CanvasTexture`
    - `redrawAll(visited: Set<string>): Promise<void>`
    - `redrawCountry(code: string, visited: boolean): Promise<void>`
    - `tinyMarkers(): { code: string; lonLat: [number,number] }[]`

- [ ] **Adım 1: Başarısız testleri yaz:**
  - `coverFit({w:4,h:3}, {x:0,y:0,width:100,height:100})` → `{x:-16.67, y:0, width:133.33, height:100}` (yaklaşık)
  - `lonLatBoxToPx([[170,-20],[-170,-10]], 3600, 1800)` → genişlik 200, x 3500
  - `isTiny(30)` true, `isTiny(40)` false
- [ ] **Adım 2:** `npm test -- project` → FAIL.
- [ ] **Adım 3:** Uygula. Her ülke çiziminde:
  1. Ülkenin `Feature`'ı poligonlara ayrılır.
  2. Her poligon için `d3.geoBounds` → `lonLatBoxToPx` → `coverFit` uygulanır.
  3. `ctx.save()`, `path(poligon)`, `clip()`, `drawImage(bayrak)` çalışır. Kutu antimeridyeni kesiyorsa bayrak bir kez de `x − w` konumuna çizilir. Sonra `ctx.restore()`.
  - Katman sırası: okyanus `#0b1e33`, kara `#2a3440`, bayraklar, sınır `rgba(255,255,255,.35)` 1 px.
  - `redrawCountry`: sadece o ülkenin kutusunu (+2 px) temizleyip komşularla birlikte yeniden çizer, sonra `texture.needsUpdate = true`.
  - Doku boyutu: `renderer.capabilities.maxTextureSize >= 8192` ise 8192, değilse 4096.
  - Projeksiyon her ülkede doğru kırpılsın diye `geoEquirectangular` kullanılır (antimeridyen kırpması d3'te hazır).
- [ ] **Adım 4:** `npm test -- project` → PASS.
- [ ] **Adım 5:** Görsel kontrol için geçici bir `?debug=texture` sayfası yap: TR, CL, ID, RU, FJ, VA, FR işaretli dokuyu düz 2D olarak gösterir. Ekran görüntüsü al. Bayraklar şekle oturmalı, Rusya ve Fiji'de kesik olmamalı, Fransa'nın Guyana parçası ayrı doldurulmalı.
- [ ] **Adım 6:** Commit: `feat: world texture with flag-filled countries`

### Görev 6: 3D küre, dokunma ve ülke seçimi

**Dosyalar:**
- Oluştur: `src/globe/globe.ts`, `src/globe/pick.ts`
- Test: `tests/pick.test.ts`

**Arayüzler:**
- Tüketir: `WorldTexture`, `loadData` (Görev 5)
- Üretir:
  - `uvToLonLat(u: number, v: number): [number, number]` (`lon = u·360 − 180`, `lat = v·180 − 90`)
  - `countryAt(lonLat: [number,number], index: PickIndex): string | null`
  - `buildPickIndex(features: Map<string, Feature>, tiny: {code; lonLat}[]): PickIndex` (kutu ön filtresi + `d3.geoContains`; içeride değilse 1.5° içindeki en yakın küçük ülke işareti)
  - `class Globe`:
    - `constructor(canvas: HTMLCanvasElement, tex: WorldTexture)`
    - `onTap(cb: (code: string | null) => void)`
    - `flyTo(lonLat: [number,number], distance: number, ms: number): Promise<void>`
    - `fitBox(box: [[number,number],[number,number]], ms: number): Promise<void>`
    - `scene`, `camera`, `renderer`
    - `onFrame(cb: (dt: number) => void)`, `setRecordingAspect(on: boolean)` (Görev 12'de kullanılır)

- [ ] **Adım 1: Başarısız testleri yaz:** `countryAt`
  - Ankara (32.85, 39.93) → `tr`
  - Paris (2.35, 48.86) → `fr`
  - Vatikan (12.4534, 41.9029) → `va`
  - Atlantik ortası (-30, 30) → `null`
  - Fiji, antimeridyen tarafı (179.9, -16.6) → `fj`
- [ ] **Adım 2:** `npm test -- pick` → FAIL.
- [ ] **Adım 3:** Uygula.
  - `SphereGeometry(1, 128, 64)`, `MeshBasicMaterial({ map })` ve hafif atmosfer halkası (sprite ya da arka yüzlü sphere).
  - `OrbitControls`: kaydırma kapalı, damping açık, mesafe 1.15–4 arası.
  - Dokunuş: `pointerdown`/`pointerup` arası < 10 px ve < 300 ms ise raycast yapılır. Seçim için kesişimin `uv`'si kullanılır.
  - Küçük ülke işaretleri, kürede 3 px'lik noktalar olarak çizilir (Görev 5'teki `tinyMarkers`).
  - Render döngüsü `requestAnimationFrame` ile döner. Sekme görünmezken durur.
- [ ] **Adım 4:** `npm test -- pick` → PASS.
- [ ] **Adım 5:** Tarayıcı panelinde 1280×800 görünümde aç. Küre dönmeli, Türkiye'ye tıklayınca bayrağı dolmalı (geçici olarak doğrudan `toggleVisited`'a bağla). Ekran görüntüsü al.
- [ ] **Adım 6:** Commit: `feat: interactive 3D globe with tap-to-mark`

### Görev 7: Uygulama kabuğu: sekmeler, liste, istatistik, ayarlar

**Dosyalar:**
- Oluştur: `src/ui/shell.ts`, `src/ui/list.ts`, `src/ui/stats.ts`, `src/ui/settings.ts`
- Değiştir: `src/main.ts`, `src/ui/styles.css`, `src/i18n/*.ts`
- Test: `tests/ui.test.ts` (jsdom)

**Arayüzler:**
- Tüketir: Görev 3, 4, 6
- Üretir:
  - `type Tab = 'globe' | 'list' | 'stats' | 'war' | 'settings'`
  - `mountShell(root: HTMLElement, deps): { show(tab: Tab): void }`
  - `renderList(el, countries, visited, onToggle)`, `renderStats(el, stats)`, `renderSettings(el)`

- [ ] **Adım 1: Başarısız testleri yaz:**
  - Liste kıtaya göre gruplanır. Arama kutusuna "turkei" yazınca yalnız Türkiye satırı kalır.
  - Satırdaki kutuya tıklayınca `onToggle('tr')` çağrılır.
  - İstatistik, `{tr}` işaretliyken "1 / 195" ve Asia satırında `1 / N` gösterir.
  - Ayarlarda dil `de` seçilince sekme etiketleri Almancaya döner.
- [ ] **Adım 2:** `npm test -- ui` → FAIL.
- [ ] **Adım 3:** Uygula.
  - Üstte sayaç (`countersVisited`).
  - Alt sekme çubuğunda Küre · Liste · İstatistik · Savaş · Ayarlar.
  - Liste ve istatistik, kürenin üstünde yarı saydam panel olarak açılır.
  - Ayarlarda dil seçimi ve "Hakkında" bölümü (lisans atıfları) yer alır.
  - Dokunma hedefleri ≥ 44 px. Koyu tema.
  - Küre ve liste aynı `onVisitedChange` kaynağından beslenir.
- [ ] **Adım 4:** `npm test -- ui` → PASS.
- [ ] **Adım 5:** Tarayıcı panelinde 1280×800 ve 800×1280 görünümde üç ekranı gez, ekran görüntüsü al.
- [ ] **Adım 6:** Commit: `feat: app shell with list, stats and settings`

### Görev 8: Savaş: rastgele üreteç ve güç puanı

**Dosyalar:**
- Oluştur: `src/war/config.ts`, `src/war/rng.ts`, `src/war/strength.ts`
- Test: `tests/war-strength.test.ts`

**Arayüzler:**
- Üretir:
  - `mulberry32(seed: number): () => number` ([0,1) aralığında)
  - `strengthScore(s: Strength, worldMax: {pop; gdp; mil}): number`
    ```
    S = W_MIL·√(mil/maxMil) + W_GDP·√(gdp/maxGdp) + W_POP·√(pop/maxPop)
    ```
  - `pairShare(a: Strength, b: Strength, worldMax): number` (= `S_a / (S_a + S_b)`)

- [ ] **Adım 1: Başarısız testleri yaz:**
  - Aynı tohum aynı 5 sayıyı üretir. Farklı tohum farklı sayılar üretir.
  - Gerçek verilerle (`strength.json`): `pairShare(us, lu) > 0.9`, `0.3 < pairShare(tr, gr) < 0.8`, `pairShare(x, x) === 0.5`
  - 195 ülkenin her biri için `strengthScore` sonlu ve > 0 (Kuzey Kore ve Vatikan dahil)
- [ ] **Adım 2:** `npm test -- war-strength` → FAIL.
- [ ] **Adım 3:** Uygula.
- [ ] **Adım 4:** `npm test -- war-strength` → PASS.
- [ ] **Adım 5:** Commit: `feat: seeded rng and strength score`

### Görev 9: Savaş: hücreler, cephe sahası ve çıkarma bağlantıları

**Dosyalar:**
- Oluştur: `src/war/cells.ts`
- Test: `tests/war-cells.test.ts`

**Arayüzler:**
- Tüketir: `features` (Görev 5)
- Üretir:
  ```ts
  interface Battlefield {
    res: number;
    cells: string[];                 // H3 indeksleri, sıralı (belirlenimcilik için)
    initialOwner: Uint8Array;        // 0 = A, 1 = B
    neighbors: Int32Array[];         // komşu hücre indeksleri (H3 komşuları + çıkarma bağlantıları)
    capitalIdx: [number | -1, number | -1]; // başkent hücresi; sahanın dışındaysa -1
    theater: { side: 0 | 1 } | null; // kısıtlanan büyük ülke
    box: [[number,number],[number,number]]; // tüm hücrelerin lon/lat kutusu
  }
  buildBattlefield(a: Feature, b: Feature, capA: LonLat, capB: LonLat): Battlefield
  ```

- [ ] **Adım 1: Başarısız testleri yaz:**
  - TR–GR: hücre sayısı 1500–3000 arası; her iki tarafta da hücre var; iki taraf arasında en az bir H3 komşuluğu var.
  - RU–VA: `theater.side === 0`; VA hücre sayısı ≥ 30; toplam ≤ 3000; RU hücrelerinin kapladığı alan VA alanının yaklaşık 15–25 katı.
  - TR–BR (komşu değil): iki taraf arasında en az bir çıkarma bağlantısı var.
  - ID–PH (adalar): A ve B'nin her bağlı bileşeninden düşman tarafa giden bir yol var (BFS, iki tarafın hücre grafiği tek bileşen).
  - Aynı girdiyle iki kez çağrı birebir aynı `cells` ve `neighbors` üretir.
  - US–CA (Alaska dahil): hata yok, Alaska hücreleri var.
- [ ] **Adım 2:** `npm test -- war-cells` → FAIL.
- [ ] **Adım 3:** Uygula:
  1. `d3.geoArea` ile alanları hesapla. Oran > `THEATER_RATIO` ise büyük ülke, saha olarak kesilecek.
  2. Çözünürlük: hedef alan `A_target = alanKüçük + min(alanBüyük, THEATER_FACTOR·alanKüçük)` (saha yoksa iki alanın toplamı). `getHexagonAreaAvg(res, 'km2')` ile hücre sayısı 1500–3000 arası olan çözünürlüğü seç. Küçük ülke < `SMALL_MIN_CELLS` hücre alırsa `res+1`'e geç, en fazla res 12'ye kadar.
  3. Her poligon `polygonToCells(coords, res, true)` ile hücrelenir. Boş dönen küçük poligonlar için temsil noktası `latLngToCell` ile eklenir.
  4. Saha: büyük ülkenin hücreleri, küçük ülkenin en yakın hücresine olan büyük daire mesafesine göre sıralanır. İlk `THEATER_FACTOR × küçükHücreSayısı` hücre tutulur.
  5. Komşuluk `gridDisk(c, 1)` ile, yalnızca kümedeki hücreler arasında kurulur.
  6. Çıkarma bağlantıları: iki tarafın hücre grafiğinin bağlı bileşenleri bulunur. Düşmana komşuluğu olmayan her bileşen, en yakın hücre çiftiyle (mesafe kaba kuvvetle hesaplanır) en yakın düşman hücresine bağlanır.
  7. Başkent: `latLngToCell(capital)` kümedeyse o hücre, değilse kendi tarafındaki en yakın hücre. Saha dışında kaldıysa −1.
- [ ] **Adım 4:** `npm test -- war-cells` → PASS. Her testin < 2 s sürdüğünü kontrol et.
- [ ] **Adım 5:** Commit: `feat: battlefield cells with theater and landing links`

### Görev 10: Savaş: simülasyon kuralları ve kabul testi

**Dosyalar:**
- Oluştur: `src/war/sim.ts`, `src/war/estimate.ts`
- Test: `tests/war-sim.test.ts`

**Arayüzler:**
- Tüketir: `Battlefield` (Görev 9), `mulberry32`, `pairShare` (Görev 8)
- Üretir:
  ```ts
  interface SimState { tick: number; owner: Uint8Array; share: [number, number]; changed: number[]; winner: 0 | 1 | null; reason: 'capital' | 'wipeout' | 'timeout' | null; }
  createSim(bf: Battlefield, pA: number, seed: number): { state: SimState; step(): SimState }
  runToEnd(bf: Battlefield, pA: number, seed: number): SimState
  estimateWinChance(bf: Battlefield, pA: number, runs = 200): number // A'nın kazanma oranı
  ```

- [ ] **Adım 1: Başarısız testleri yaz:**
  - Belirlenimcilik: aynı (bf, pA, seed) ile iki `runToEnd` aynı `owner`, `tick` ve `winner`'ı üretir.
  - `step()` sonrası `changed` yalnız sahibi değişen hücreleri içerir. `share` toplamı 1.
  - Bitiş kuralları:
    - Başkenti düşen ve payı < 0.5 olan taraf kaybeder (`reason 'capital'`).
    - Payı < 0.03 olan taraf kaybeder (`'wipeout'`).
    - `MAX_TICKS` dolarsa payı büyük olan kazanır (`'timeout'`).
  - Süre: TR–GR, pA ≈ gerçek, 20 tohum. Medyan bitiş turu 300–600 (≈ 30–60 s).
  - **Kabul** (TR–GR battlefield'ı, pA zorla verilir):
    - pA = 0.5 iken 1000 tohumda A'nın kazanma oranı 0.35–0.65
    - pA = 0.75 iken ≥ 0.97
  - Cephe boşalırsa (iki taraf da var ama komşu çift yok) simülasyon takılmaz. Bu durum Görev 9'daki bağlantılar sayesinde oluşmamalı; test bunu 50 tohumda `MAX_TICKS`'a kadar doğrular.
- [ ] **Adım 2:** `npm test -- war-sim` → FAIL.
- [ ] **Adım 3:** Uygula:
  - Her tur önce `ε = (rng()·2 − 1)·LUCK` ve `p = clamp(pA·(1+ε), P_MIN, P_MAX)` hesaplanır.
  - `k = max(1, ceil(cells.length / (TARGET_SECONDS·TICKS_PER_SEC) · 1.5))` çatışma yapılır.
  - Her çatışmada cephe kenarlarından biri rastgele seçilir (`(i,j)`, `owner[i] ≠ owner[j]`). `rng() < p` ise B'deki hücre A'ya geçer, değilse A'daki hücre B'ye geçer.
  - Cephe kenar listesi artımlı tutulur. Kenarlar her zaman sıralı indekslerle saklanır (belirlenimcilik için).
  - Kabul aralıkları tutmazsa yalnızca `k`'nin katsayısı ayarlanır. `LUCK` değiştirilmez.
- [ ] **Adım 4:** `npm test -- war-sim` → PASS. Kabul testinin süresi < 20 s olmalı.
- [ ] **Adım 5:** Commit: `feat: deterministic war simulation`

### Görev 11: Savaş ekranı: seçim, izleme, sonuç

**Dosyalar:**
- Oluştur: `src/globe/overlay.ts`, `src/war/hud.ts`, `src/war/warScreen.ts`
- Değiştir: `src/ui/shell.ts`, `src/i18n/*.ts`
- Test: `tests/war-screen.test.ts` (jsdom; seçim ve durum makinesi)

**Arayüzler:**
- Tüketir: Görev 6, 9, 10
- Üretir:
  - `class WarOverlay` (`attach(globe, bf: Battlefield)`, `paint(owner, changed)`, `detach()`):
    - Kürenin üstünde, `bf.box` aralığını kaplayan, yarıçapı 1.002 olan kısmi bir `SphereGeometry` (`phiStart`/`phiLength`/`thetaStart`/`thetaLength`).
    - Kendi 2048×2048 canvas dokusu vardır.
    - Her iki tarafın bayrağı `bf.box`'a cover-fit yerleştirilir. Böylece işgal edilen hücre, kazananın bayrağının devamı gibi görünür. Bu, tasarım belgesindeki "savaş başındaki ülke kutusu" ifadesinin somut karşılığıdır.
    - Her karede yalnızca `changed` hücreler yeniden çizilir. Hücre sınırları ince koyu çizgiyle çizilir, cephe hattı parlak çizgiyle vurgulanır.
  - `drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, hud: HudState)`:
    - `HudState = { flags: [img, img]; names: [string, string]; share: [number, number]; phase: 'fight' | 'result'; winner?: 0 | 1; seconds: number }`
    - Ekrandaki HUD ve videodaki HUD aynı fonksiyonla çizilir.
  - `type WarPhase = 'select' | 'loading' | 'fight' | 'result'`
  - `mountWarScreen(el, deps): { phase(): WarPhase }`

- [ ] **Adım 1: Başarısız testleri yaz:**
  - Seçim: ülke seçilmeden ya da iki seçim aynıyken "Başlat" pasif. Farklı iki ülke seçilince aktif.
  - Seçimden sonra iki ülkenin güç puanı ve `estimateWinChance` sonucu "≈ %X" olarak görünür (`estimateWinChance` sahte değerle mock'lanır).
  - Akış: select → loading → fight → result. Sonuç ekranında "Videoyu kaydet", "Tekrar izle", "Yeni savaş" düğmeleri var.
  - Hız düğmesi 1×/2×/4× arasında döner. Duraklat düğmesi `step` çağrısını durdurur.
  - Savaş, ziyaret deposunu değiştirmez (`toggleVisited` çağrılmaz).
- [ ] **Adım 2:** `npm test -- war-screen` → FAIL.
- [ ] **Adım 3:** Uygula:
  - Seçim ekranı, arama kutusu (Görev 3'teki `searchCountries`) + küreden dokunuşla seçim yapar.
  - "Başlat"a basınca:
    1. `buildBattlefield` ve `estimateWinChance` çalışır, bu sırada yükleniyor göstergesi görünür.
    2. `seed = Date.now() >>> 0` atanır.
    3. `globe.fitBox(bf.box)` çağrılır. Kutu 90°'den genişse kamera iki başkent arasında her 4 saniyede bir gidip gelir.
    4. Simülasyon sabit adımla ilerler (`TICKS_PER_SEC × hız`).
  - HUD ekranda ayrı bir 2D canvas'ta `drawHud` ile çizilir.
  - Sonuç ekranı 3 saniye kazanan animasyonu gösterir, ardından düğmeler çıkar.
- [ ] **Adım 4:** `npm test -- war-screen` → PASS.
- [ ] **Adım 5:** Tarayıcı panelinde TR–GR, RU–VA ve TR–BR savaşlarını izle, her birinden ekran görüntüsü al. Sınır ilerlemeli, bayraklar hücrelere oturmalı. Fps ölç (`renderer.info` + rAF sayacı) ve sonucu not et.
- [ ] **Adım 6:** Commit: `feat: war screen with live battlefield`

### Görev 12: Video kaydı ve paylaşım

**Dosyalar:**
- Oluştur: `src/record/recorder.ts`
- Değiştir: `src/war/warScreen.ts`, `src/globe/globe.ts`, `src/i18n/*.ts`
- Test: `tests/recorder.test.ts`

**Arayüzler:**
- Tüketir: `createSim`, `drawHud`, `Globe.setRecordingAspect`, `Globe.onFrame`
- Üretir:
  - `pickMime(isSupported: (t: string) => boolean): { mime: string; ext: 'mp4' | 'webm' } | null`. Sıra:
    1. `video/mp4;codecs=avc1.640028`
    2. `video/mp4`
    3. `video/webm;codecs=vp9`
    4. `video/webm`
  - `recordWar(opts: { globe; bf; pA; seed; names; flags; onProgress(p: number) }, signal: AbortSignal): Promise<Blob>`
  - `deliver(blob: Blob, filename: string): Promise<'shared' | 'downloaded'>` (`navigator.canShare({files})` varsa `share`, yoksa `<a download>`)
  - Dosya adı: `can-we-world_{a}-vs-{b}_{yyyymmdd}.{ext}`

- [ ] **Adım 1: Başarısız testleri yaz:**
  - `pickMime`: yalnız webm destekleniyorsa `{ mime: 'video/webm;codecs=vp9', ext: 'webm' }`; hiçbiri desteklenmiyorsa `null`
  - `deliver`: `canShare` false iken `'downloaded'` döner ve `<a download>` tıklanır
  - Dosya adı TR–GR, 2026-12-20 için `can-we-world_tr-vs-gr_20261220.mp4`
  - Kayıt sırasında `resize` olayı tetiklenirse kayıt canvas'ı 1920×1080'de kalır (`setRecordingAspect(true)` iken `renderer` boyutu değişmez)
- [ ] **Adım 2:** `npm test -- recorder` → FAIL.
- [ ] **Adım 3:** Uygula:
  - `setRecordingAspect(true)` çağrısı şunları yapar:
    - Renderer çizim tamponunu 1920×1080'e sabitler, kamera en-boy oranını 16:9 yapar.
    - Canvas, ekranda CSS `object-fit: contain` ile sığdırılır (ekranda görünen = videodaki görüntü).
    - `resize` dinleyicisi kayıt bitene kadar boyutu değiştirmez.
  - Kayıt canvas'ı 1920×1080'dir. Her karede `renderer.render`'ın hemen ardından (aynı rAF içinde) önce `drawImage(webglCanvas)`, sonra `drawHud` çağrılır.
  - `captureStream(30)` ile `MediaRecorder` başlatılır (`videoBitsPerSecond: 6_000_000`).
  - Savaş aynı tohumla 1× hızda baştan oynatılır. Sonuç ekranı 3 saniye kayda dahildir.
  - Kayıt sırasında ekranda (videoya girmeyen HTML katmanında) "Kaydediliyor ●" göstergesi, ilerleme yüzdesi ve iptal düğmesi görünür. İptal, `AbortSignal` ile yapılır.
  - `pickMime` null dönerse düğme yerine "Bu tarayıcı video kaydını desteklemiyor" mesajı görünür (üç dilde).
- [ ] **Adım 4:** `npm test -- recorder` → PASS.
- [ ] **Adım 5:** Tarayıcı panelinde bir TR–GR kaydı al. İndirilen dosyanın süresini ve çözünürlüğünü `ffprobe` ile doğrula (1920×1080, süre ≈ savaş süresi + 3 s). Videodaki kazanan, ekrandakiyle aynı olmalı.
- [ ] **Adım 6:** Commit: `feat: record and share war video`

### Görev 13: PWA, çevrimdışı çalışma ve son doğrulama

**Dosyalar:**
- Değiştir: `vite.config.ts`, `index.html`
- Oluştur: `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/maskable-512.png` (kendi tasarımımız: stilize küre + bayrak şeridi)
- Test: `tests/pwa.test.ts`

**Arayüzler:**
- Üretir: `npm run build` → `dist/` (statik, HTTPS'te yayına hazır)

- [ ] **Adım 1: Başarısız testi yaz:** `npm run build` sonrası
  - `dist/manifest.webmanifest` içinde `name` = "Can We World?", `display` = "standalone", `orientation` = "any" ve 192/512 ikonları var
  - Service worker önbellek listesi `data/*.json` ve 195 bayrak SVG'sini içeriyor
- [ ] **Adım 2:** `npm run build && npm test -- pwa` → FAIL.
- [ ] **Adım 3:** `vite-plugin-pwa`'yı `registerType: 'autoUpdate'` ile yapılandır. Workbox `globPatterns` şunları içersin: `**/*.{js,css,html,svg,json,png,woff2}`. `maximumFileSizeToCacheInBytes` en az 4 MB olsun.
- [ ] **Adım 4:** `npm run build && npm test -- pwa` → PASS.
- [ ] **Adım 5:** Son doğrulama:
  - `npm test` (tümü) → PASS
  - `npm run build` çıktısında hata ve uyarı yok
  - `npx vite preview` açıkken tarayıcı panelinde: ağı kes (DevTools offline) → yeniden yükle → uygulama açılıyor, bir ülke işaretlenebiliyor, bir savaş izlenebiliyor
  - Üç dilde ekran görüntüsü al (en/de/tr)
- [ ] **Adım 6:** Commit: `feat: installable offline PWA`
- [ ] **Adım 7:** Kullanıcıya gerçek tablette yapılacak kontrol listesini ver:
  - Chrome'da aç
  - "Ana ekrana ekle"
  - Uçak modunda aç
  - Fps'i not et
  - Bir video kaydedip paylaş
  - Ayrıca yayın yeri kararını sor (tasarım belgesi §8)
