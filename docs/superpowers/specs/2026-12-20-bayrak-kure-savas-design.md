# Can We World? — Tasarım (1. sürüm)

Uygulama adı: **Can We World?** (alt başlık: *Flags & Wars*)

Tarih: 2026-12-20
Durum: Son onay bekliyor

## 1. Amaç

Android tablette tarayıcıdan kurulan (PWA) bir uygulama:

1. **Seyahat küresi:** Dönen bir 3D dünya küresi. Gidilen ülkeye dokununca ülke kendi
   bayrağıyla dolar. "Flagfill: Travel Map & Globe" (Estes Labs) uygulamasındaki fikirden
   esinlenilmiştir ama kod, görsel, isim ve marka bize aittir. Hiçbir şey o uygulamadan
   kopyalanmaz (APK açılmaz, görseli kullanılmaz).
2. **Savaş modu:** Oyuncu iki ülke seçer ve **sadece izler**. İki ülkenin toprakları altıgen
   hücrelere bölünür, cephe hücre hücre ilerler. El değiştiren toprak kazananın bayrağıyla
   boyanır. Ülkeler büyüyüp küçülür, sonunda biri kazanır. Savaş bitince video olarak
   kaydedilip paylaşılabilir.

Neden: Eğlenceli, paylaşılabilir bir "dünya haritası oyuncağı". En ayırt edici özellik savaş modu.

## 2. Hedefler / Kapsam dışı / Başarısızlık sayılacaklar

**Hedefler (1. sürüm)**
- 3D küre: döndürme, yakınlaştırma (pinch), dokunarak ülke işaretleme/kaldırma
- İşaretli ülke bayrakla dolu, diğerleri nötr renkte
- Arama listesi: küçük ülkeleri listeden işaretleme
- İstatistik: toplam (x/195) ve kıta bazında ilerleme
- Savaş modu: iki ülke seç → izle → sonuç ekranı
- Savaş videosunu kaydet, indir, paylaş
- İnternetsiz çalışma, ana ekrana kurulum (PWA)

**Kapsam dışı (sonraki sürümler)**
- Şehirler, ünlü yerler, milli parklar, ABD eyaletleri
- Fotoğraflı seyahatler, yaşanan yerler, zaman çizelgesi
- Paylaşım kartı (görsel), ödeme/Pro
- Oyuncunun savaşa müdahalesi, güç ayar kaydırıcıları
- Hesap, sunucu, bulut yedekleme
- iOS/telefon için özel optimizasyon (çalışabilir ama hedef değil)

**Başarısızlık sayılacaklar (teknik olarak çalışsa bile)**
- Tablette küre takılıyorsa (hedef: döndürürken ≥ 45 fps, savaşta ≥ 30 fps)
- Bayrak ülkeye "oturmuyorsa" (taşma, kayma, yanlış ülke)
- Savaş sonucu saçma hissettiriyorsa (zayıf ülke sık sık güçlüyü yeniyorsa)
- Video ekrandakinden farklı bir savaşı gösteriyorsa
- Herhangi bir şey Flagfill'in kopyası gibi görünüyorsa

## 3. Kısıtlar

- Hedef cihaz: Android tablet, güncel Chrome. Yatay ve dikey kullanım.
- Dağıtım: HTTPS üzerinden statik site, PWA olarak kurulur. Sunucu tarafı kod yok.
- Tüm veri cihazda kalır (IndexedDB). Hesap ve takip yok.
- Veri kaynakları açık lisanslı olmalı:
  - Ülke sınırları: Natural Earth Admin-0, 1:50m (kamu malı)
  - Bayraklar: `flag-icons` SVG (MIT)
  - Güç verileri: Dünya Bankası (CC BY 4.0), derleme sırasında statik JSON'a çevrilir

## 4. Değerlendirilen yaklaşımlar

| Yaklaşım | Artı | Eksi |
|---|---|---|
| **three.js küre + 2D canvas dokusu** (seçildi) | Bayrağı ülke şekline tam oturtmak ve savaş hücrelerini boyamak aynı mekanizma. Görünüm tamamen bizde. | Çok küçük ülkeler dokuda bulanık. Doku çözünürlüğü cihaz sınırına bağlı. |
| globe.gl | Küre, etkileşim hazır, en hızlı başlangıç | Bayrağı poligona oturtmak zahmetli. Hücreleri akıcı güncellemek zor. |
| MapLibre küre modu | Yakınlaştırmada keskin vektör | Bayrak yalnızca tekrar eden desen olur (tek büyük bayrak olmaz). Asıl fikri bozar. |

Platform: Capacitor ile yerel uygulama da konuşuldu. Kullanıcı tarayıcıdan kurulum istediği
için PWA seçildi.

## 5. Kararlaştırılanlar (kullanıcı)

- Hedef: Android tablet, tarayıcıdan kurulan uygulama (PWA)
- Çizim: three.js küre + canvas dokusu
- Savaşta oyuncu yalnızca izler
- Kazananı gerçek veriler belirler, **çok az** şans eklenir
- Video kaydı 1. sürümde var
- Uygulama adı: Can We World? (Play Store'da aynı isimde uygulama yok, 2026-12-20)
- Arayüz dilleri: İngilizce, Almanca, Türkçe
- 1. sürüm kapsamı bölüm 2'deki gibi

## 6. Teknik tasarım

### 6.1 Yığın
- Vite + TypeScript (vanilla, framework yok. Arayüz az, performans kritik)
- three.js (küre, kamera, dokunma ile döndürme ve yakınlaştırma)
- d3-geo (eşdikdörtgen izdüşümle canvas'a çizim, `geoContains` ile dokunulan ülkeyi bulma)
- h3-js (savaş hücreleri)
- vite-plugin-pwa (service worker, manifest, çevrimdışı önbellek)
- Vitest (birim testleri)

### 6.2 Veri hazırlama (derleme zamanı script'i)
- Natural Earth'ten 195 ülke (BM üyeleri + Vatikan + Filistin), sadeleştirilmiş TopoJSON.
  Ülke kodu: ISO 3166-1 alpha-2/alpha-3.
- Her ülke: ad (EN + DE + TR), kıta, başkent koordinatı, bayrak dosyası.
- `strength.json`: nüfus (SP.POP.TOTL), GSYH (NY.GDP.MKTP.CD), askeri harcama
  (MS.MIL.XPND.CD), her biri için en son mevcut yıl.
- Eksik askeri harcama: kendi kıtasının "askeri harcama / GSYH" medyanıyla tahmin edilir.
  Eksik GSYH/nüfus: elle girilmiş değer tablosu. Script hangi ülkelerin tahmin edildiğini raporlar.
- Tartışmalı bölgeler: Natural Earth'ün varsayılan görünümü izlenir. *(benim kararım)*

### 6.3 Küre ve doku
- Küre: `SphereGeometry`, üstüne `CanvasTexture`.
- Doku boyutu: `gl.MAX_TEXTURE_SIZE`'a göre 8192×4096, desteklenmezse 4096×2048.
- Katmanlar (canvas'a bu sırayla çizilir): okyanus → nötr kara rengi → işaretli ülkelerin
  bayrakları → ülke sınır çizgileri.
- Bayrak yerleşimi: bayrak, ülkenin (izdüşümdeki) sınırlayıcı kutusunu "cover" mantığıyla
  doldurur, ülke yoluyla kırpılır. Birden çok parçalı ülkelerde (adalar, dış topraklar)
  her parça ayrı ayrı doldurulur. Antimeridyeni kesen ülkeler (Rusya, Fiji) parçalara bölünerek
  çizilir. *(benim kararım)*
- Kutuplara yakın ülkelerdeki gerilme (Kanada, Rusya) eşdikdörtgen dokunun doğası gereği
  kabul edilir.
- Çok küçük ülkeler (dokuda < ~6 piksel): kürede tıklanabilir bir nokta işareti çizilir,
  ayrıca listeden işaretlenebilir. Yakınlaşınca yüksek çözünürlüklü yerel doku 1. sürümde
  yok. *(benim kararım)*
- Değişiklikte yalnızca etkilenen bölge yeniden çizilir, `texture.needsUpdate` ile yüklenir.

### 6.4 Dokunma
- Tek parmak: küreyi döndürme (atalet ile). İki parmak: yakınlaştırma.
- Kısa dokunuş (hareket < 10 px): ışın küreyle kesiştirilir, enlem/boylama çevrilir,
  sınırlayıcı kutu ön filtresi + `d3.geoContains` ile ülke bulunur.
  İşaret açılır/kapanır, kısa bir dolma animasyonu oynar.

### 6.5 Ekranlar
1. **Küre (ana ekran):** üstte "34 / 195 ülke" sayacı. Altta sekmeler: Küre · Liste · İstatistik · Savaş.
2. **Liste:** arama kutusu, kıtaya göre gruplu, işaret kutuları ve bayraklar.
3. **İstatistik:** toplam yüzde ve her kıta için ilerleme çubuğu.
4. **Savaş:**
   - Seçim: iki ülke (arama ile ya da küreden dokunarak). Her ülkenin güç puanı ve
     "kazanma şansı ≈ %X" gösterilir. "Başlat" düğmesi.
   - İzleme: kamera iki ülkeyi kadraja alır. Üstte iki bayrak, isimler ve canlı toprak yüzdesi
     çubuğu. Hız düğmesi (1× / 2× / 4×), duraklat.
   - Sonuç: kazanan bayrağı, süre, alınan toprak. Düğmeler: "Videoyu kaydet", "Tekrar izle",
     "Yeni savaş".

Savaş haritası geçicidir. Seyahat işaretlerini etkilemez.

### 6.6 Savaş simülasyonu

**Güç puanı** *(ağırlıklar benim kararım, ayarlanabilir sabitler)*:

```
S = 0.5 · askeri_harcama^0.5 + 0.3 · GSYH^0.5 + 0.2 · nüfus^0.5   (her biri dünya maksimumuna normalize)
pA = S_A / (S_A + S_B)
```
Karekök, uçurumu yumuşatır: dev ülke yine baskın ama orta güçler arası savaş çekişmeli olur.

**Hücreler**
- İki ülkenin poligonları H3 hücrelerine çevrilir. Çözünürlük, iki ülkenin toplam hücre sayısı
  1.500–3.000 olacak şekilde otomatik seçilir. Küçük ülke çok az hücre tutarsa (< 30) bir alt
  çözünürlüğe inilir.
- **Boyut farkı çok büyükse** (ör. Rusya–Vatikan, alan oranı > 50): büyük ülkenin tamamı
  hücrelenmez. Yalnızca küçük ülkeye en yakın bölgesi "cephe sahası" olur. Bu saha, alanı küçük
  ülkenin ~20 katı olacak şekilde, en yakın noktadan itibaren mesafeye göre seçilir. Büyük ülkenin
  geri kalanı düz bayrak olarak kalır ve çatışmaya girmez. Toprak yüzdesi yalnızca saha + küçük
  ülke üzerinden hesaplanır. *(benim kararım)*
- Antimeridyeni kesen poligonlar (Rusya, Fiji, ABD-Alaska) hücrelemeden önce iki parçaya bölünür.
- Her hücrenin sahibi (A/B) vardır, hücre sahibinin bayrağıyla çizilir. Bayrak deseni hücreye
  göre değil, savaş başındaki ülke kutusuna göre konumlanır. Böylece işgal edilen bölge
  kazananın bayrağının "devamı" gibi görünür.

**Komşu olmayan ülkeler** *(benim kararım)*: iki ülke arasındaki en yakın kıyı/sınır
noktalarına birer "çıkarma hücresi" atanır. Saldırı oradan başlar. Kamera iki ülkeyi birlikte
kadrajlar. Çok uzaksa (açı > 90°) kamera iki cephe arasında gidip gelir.

**Tur kuralı** (sabit adımlı, ör. saniyede 10 tur)
- Cephe = komşusu karşı tarafa ait olan hücreler.
- Her turda cephede rastgele seçilen k hücre çifti "çatışır". k, savaşın ~45 saniyede (1× hızda)
  bitmesini hedefleyecek şekilde toplam hücre sayısına göre ayarlanır.
- Çatışmayı A'nın kazanma olasılığı: `p = pA · (1 + ε)`, burada ε her turda
  [−0.10, +0.10] aralığından düzgün seçilir ("çok az şans"). Sonuç [0.02, 0.98] aralığına kırpılır.
- Kaybeden hücre karşı tarafa geçer.

**Bitiş**: bir tarafın başkent hücresi düşerse ve toprak payı < %50 ise, ya da toprak payı
%3'ün altına inerse savaş biter. Üst sınır 120 saniye: dolarsa toprağı fazla olan kazanır.

**Belirlenimcilik**: tüm rastgelelik tohumlanmış bir üreteçten (ör. mulberry32) gelir.
Aynı (ülke A, ülke B, tohum) her zaman aynı savaşı üretir. Simülasyon çizimden bağımsız
sabit adımlarla ilerler. Hız düğmesi sadece adım/saniye oranını değiştirir.

**Kabul ölçütü (test)**: 1.000 tohumlu benzetimde
- pA ≈ 0.5 olan çiftte A %35–65 arası kazanır
- pA ≥ 0.75 olan çiftte A ≥ %97 kazanır

### 6.7 Video kaydı
- Sonuç ekranında "Videoyu kaydet": aynı tohumla savaş baştan, 1× hızda oynatılır.
- Kayıt, bir birleştirme canvas'ından alınır: her karede WebGL canvas'ı + üst bilgi
  (bayraklar, isimler, yüzde çubuğu, kazanan ekranı) 2D olarak bu canvas'a çizilir.
  HTML arayüzü videoya girmez.
- `canvas.captureStream(30)` + `MediaRecorder`. 1920×1080, `video/mp4` destekleniyorsa o,
  değilse `video/webm`. Hedef bit hızı ~6 Mbps.
- Bitince: `navigator.share({ files })` ile paylaşım menüsü. Desteklenmezse dosya indirilir.
- Kayıt sırasında ekranda tekrar görünür, "Kaydediliyor ●" göstergesi ve iptal düğmesi olur.

### 6.8 Saklama ve PWA
- IndexedDB: işaretli ülkeler (kod + işaret tarihi), ayarlar.
- Service worker tüm varlıkları (TopoJSON, bayraklar, strength.json) önbelleğe alır.
  İlk açılıştan sonra internetsiz çalışır.
- Manifest: yatay/dikey serbest, tam ekran (`display: standalone`), uygulama ikonu.

### 6.8b Diller
- Arayüz metinleri `en`, `de`, `tr` sözlük dosyalarında. Ülke adları da üç dilde.
- İlk açılışta tarayıcı dili seçilir (eşleşmezse İngilizce). Ayarlardan değiştirilebilir. *(benim kararım)*
- Aramada büyük/küçük harf ve aksan (ü/u, ş/s, ö/o, ä/a, ß/ss) duyarsız eşleşme.
- Videodaki ülke adları o anki dilde çizilir.

### 6.9 Test ve doğrulama
- Birim: güç puanı, tohumlu üreteç, hücreleme, tur kuralı, bitiş koşulu, 6.6 kabul ölçütü.
- Görsel: tarayıcıda tablet boyutunda (1280×800 ve 800×1280) ekran görüntüsüyle kontrol.
  Bayrak yerleşimi için örnek ülkeler: Türkiye, Şili, Endonezya, Rusya, Fiji, Vatikan, Fransa.
- Performans: gerçek Android tablette fps ölçümü (kullanıcının cihazı).

## 7. Uygulayıcıya bırakılanlar
- Dosya ve modül yapısı, arayüz stili (koyu tema önerilir), animasyon ayrıntıları
- Sınır çizgisi kalınlığı, okyanus/kara renkleri
- H3 çözünürlük seçimi ve k ayarının tam formülü (6.6'daki hedeflere uyduğu sürece)

## 8. Açık sorular (kullanıcıya)
- Yayın yeri (HTTPS statik barındırma): GitHub Pages, Netlify, Cloudflare Pages. Geliştirme
  bitince karar verilebilir.
