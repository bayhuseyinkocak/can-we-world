# Can We World? — İttifak savaşı (v1.3) tasarımı

## Amaç ve neden
Tek savaş iki ülkeyi karşılaştırıyor. İttifak savaşında her tarafta 1–3 ülke olur (örneğin Türkiye + Azerbaycan, İran + Irak'a karşı). Böylece daha büyük ve daha heyecanlı senaryolar, paylaşılacak videolar çıkar. Yol haritasında turnuvadan sonraki madde bu (turnuva tablette denendi, 2026-12-21).

## Hedefler
- **Mod:** Savaş sekmesindeki mod seçicisine üçüncü seçenek: Tek savaş / Turnuva / İttifak.
- **Seçim:**
  - İki tarafın her birine 1–3 ülke eklenir; taraflar eşit olmak zorunda değil (örneğin 3'e 1). Kullanıcı kararı.
  - En az bir tarafta birden fazla ülke olmalı. Bir ülke iki tarafta birden ya da aynı tarafta iki kez olamaz.
  - Tek savaştaki gibi tahmini kazanma şansı gösterilir.
- **Savaş yalnızca izlenir.** Güç gerçek verilerden gelir; şans payı (±%10) aynı kalır.
- **Üyeler tek tek düşer** (kullanıcı kararı, seçenek A):
  - Bir üye, bugünkü tek savaş kuralıyla düşer: başkenti alınmış ve elindeki altıgen sayısı başlangıçtakinin yarısından azsa, ya da %3'ünden azsa. Elindeki altıgenlere ele geçirdikleri de dahildir, bugünkü gibi (benim kararım: 1'e 1 sonuçlarını aynı tutar).
  - Düşen üyenin elinde kalan altıgenler karşı ittifaka geçer. İttifak kalan üyelerle savaşır.
  - Bir tarafın bütün üyeleri düşünce savaş biter.
  - Bir üyenin başkenti savaş alanının dışındaysa (dev ülkede yalnızca yakın bölge savaşıyorsa), o üye ancak %3 kuralıyla düşer. Bu, bugünkü tek savaşla aynı.
- **Güç:** Bir tarafın gücü, ayakta kalan üyelerinin güç skorlarının toplamı. Bir üye düşünce o taraf zayıflar. (Benim önerim; kullanıcı itiraz etmedi.)
- **Cepheye yakın bölgeler savaşır** (kullanıcı kararı, seçenek B):
  - Bir üye karşı taraftaki ülkelerden çok daha büyükse, yalnızca karşı tarafa yakın bölgesi savaş alanına girer (örneğin Türkiye + Azerbaycan ile İran + Irak savaşında İran'ın batısı). Böylece küçük üyeler tek savaştaki kadar büyük görünür.
  - Büyüklükleri yakın ülkelerde (örneğin Almanya + Fransa ile Polonya) bütün ülkeler tamamen haritadadır.
  - Hedef: en küçük üye, kendisine benzer büyüklükte bir rakiple yaptığı tek savaştakine yakın sayıda altıgen alır. 6.000 altıgen sınırına sığmazsa büyük üyeler daha da kırpılır; yine sığmazsa (örneğin üç dev ile üç minik ülke) küçük ülke bugünkü gibi en az 30 altıgenlik bir alanla temsil edilir.
- **Harita:**
  - Her altıgen, elinde tutan ülkenin bayrağıyla boyanır. İttifak iki renk değil, ülke ülke görünür.
  - Bir altıgen ele geçirilince, onu alan taraftaki komşu altıgenin sahibi olan üyeye geçer.
- **Ekran ve video:**
  - Üstteki şeritte her tarafın üye bayrakları görünür; düşen üyenin bayrağı grileşir.
  - Bir üye düşünce ekranda kısa bir duyuru çıkar ("Azerbaycan düştü!").
  - Sonuçta kazanan ittifak ve üyeleri gösterilir. Kazanan tarafta ayakta kalan en güçlü üyenin marşı çalar.
  - Kayıt, paylaşma, hız ve duraklatma tek savaştaki gibi çalışır.
- **Aynı sonuç:** Aynı ülkeler ve aynı tohumla savaş her zaman aynı biter (tekrar ve video kaydı buna dayanıyor).

## Hedef olmayanlar
- Taraf başına 3'ten fazla ülke yok.
- Hazır ittifak listeleri ("Türk Devletleri" gibi) yok.
- İttifak savaşı turnuvaya karışmaz.
- Üç ya da daha fazla tarafın birbirine karşı savaştığı "herkes herkese karşı" modu yok.
- Müttefiklerin birbirine saldırması ya da ittifak değiştirmesi yok.
- Savaş geçmişi ve istatistikler yok; "Savaş geçmişi" sürümüne kalır.
- İttifak savaşını kaldığı yerden devam ettirme yok; tek savaş gibi sekme değişince seçim ekranına dönülür.

## Kaçınılacaklar (çalışsa bile başarısızlık sayılır)
- **Tek savaşın ya da turnuvanın değişmesi:** Aynı iki ülke ve aynı tohumla 1'e 1 savaşın sonucu (kazanan, süre, bitiş nedeni, her adımda değişen altıgenler) bugünküyle birebir aynı kalmalı. Yoksa yarım kalmış turnuvalarda maç tekrarları farklı biter. Bunu testler sabitler.
- **Ekranın donması:** 6 ülkelik bir savaş alanının hazırlığı ve tahmini şans hesabı arayüzü uzun süre bekletmemeli (tek savaştaki gibi "Hazırlanıyor" gösterilir).
- **Haritanın okunmaz olması:** Küçük bir üye birkaç altıgene inip görünmez olmamalı (bkz. "Cepheye yakın bölgeler savaşır").
- **Savaşın çok uzaması:** İttifak savaşı da yaklaşık tek savaş süresinde (~45 sn) bitmeli.

## Kısıtlar
- Android tablet, Chrome, PWA; internetsiz çalışmalı (marş hariç).
- Arayüz dilleri: İngilizce, Almanca, Türkçe.
- Savaş alanı bütün altıgen sınırları geçerli: hedef 1.500–3.000, en fazla 6.000 altıgen; en küçük ülke en az 30 altıgen.
- Video 1920×1080, tek savaştaki kayıt düzeni.

## Yaklaşımlar
1. **Mevcut savaş motorunu genişletmek (seçilen).** Motor iki tarafla çalışmaya devam eder; her altıgene "hangi üyenin elinde" bilgisi ve üye düşme kuralı eklenir. Tek savaş "1'e 1 ittifak" olur; ekran, kayıt ve ses aynı yoldan geçer. Artısı tek motor ve sonraki özelliklerin tek yerden beslenmesi; riski tek savaşa dokunması, birebir aynı sonuç kuralı ve testlerle sınırlanır.
2. **Ayrı ittifak motoru.** Tek savaşa hiç dokunmaz ama motor, ekran ve kayıt kısmen iki kez yazılır.
3. **Her ülkenin ayrı taraf olduğu genel motor.** İleride "herkes herkese karşı" mümkün olur ama istenmeyen bir genellik için en çok iş.

Kullanıcı 1. yolu seçti ("önerdiginiz gibi 1. yol").

## Kararlaştırılan yapı
- **Savaş alanı:** Bugünkü kurucu iki ülke yerine iki taraf alır; her taraf 1–3 ülke. Her altıgen bir başlangıç tarafı ve bir başlangıç üyesi taşır; her üyenin kendi başkent altıgeni vardır (alan dışındaysa yok).
- **Motor:** Taraf hâlâ iki değerli (A/B); cephe, çatışma sayısı ve şans aynı işler. Üye bilgisi bunun üstüne eklenir. Bir üye tarafken (1'e 1) motor bugünküyle aynı rastgele sayı dizisini kullanmalı.
- **Kazanma olasılığı:** Bir çatışmada A'nın kazanma olasılığı, iki tarafın ayakta kalan üyelerinin güç toplamlarından gelir. Bir üye düşünce yeniden hesaplanır.

## Yapana kalanlar
- Cepheye yakın bölge kesiminin ayrıntısı (hangi üyenin ne kadar kırpılacağı, "karşı tarafa yakınlık" ölçüsü), yukarıdaki hedef ve sınırlar içinde kalmak şartıyla.
- Bayrakların altıgenlere nasıl yerleştirileceği (bugün her tarafın bayrağı bütün savaş alanına yayılıyor; ittifakta her üyenin bayrağı kendi bölgesine).
- Düşen üyenin altıgenlerinin karşı taraftaki hangi üyeye geçeceği (örneğin ona en çok toprak kaybettiği üye).
- Seçim ekranının ve üst şeridin ayrıntılı düzeni; 6 bayrağın şeride sığması.
- Video dosya adı (tek savaş ve turnuva adlandırmasıyla uyumlu).
