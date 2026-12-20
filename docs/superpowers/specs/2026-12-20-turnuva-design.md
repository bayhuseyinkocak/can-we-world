# Can We World? — Turnuva modu (v1.2) tasarımı

## Amaç ve neden
Tek savaş, yalnızca iki ülkenin karşılaştığı kısa bir gösteri. Turnuva aynı savaş motoruyla 8 ya da 16 ülkelik bir eleme ağacı kuruyor, sonunda bir şampiyon çıkıyor. Böylece izleme süresi ve paylaşılacak bir "şampiyon" anı oluşuyor. Kullanıcının istediği yol haritasında sıradaki madde bu (ses tamamlandı ve tablette denendi).

## Hedefler
- **Katılımcılar:** 8 ya da 16 ülke.
  - Seçim yolları: elle seçmek, "Rastgele", "Bir kıtanın ülkeleri" (o kıtadan rastgele 8/16) ya da "En güçlü 16" (güç skoruna göre).
  - Elle seçerken liste eksik kalırsa "Kalanı rastgele doldur" seçilebilir.
- **Eşleşmeler:** Kura rastgele çekilir. Kura sonucu görünür ve "Yeniden kura" ile değiştirilebilir.
- **Eleme ağacı ekranı:** Bayraklı klasik eleme ağacı. Biten maçın kazananının bayrağı bir sonraki tura kayarak geçer.
- **Hızlı maçlar** (kullanıcı kararı: "Big matches only"):
  - Yarı finale kadarki turlar izlenmeden, birkaç saniyede sonuçlanır.
  - 16 ülkede bunlar son 16 ve çeyrek final turları; 8 ülkede çeyrek final turu.
  - Sonuçlar ağaçta tek tek animasyonla belirir.
- **İzlenen maçlar:** Yarı finaller ve final küre üzerinde tam izlenir; sesler ve marş da çalar. Bu maçlarda hız ve duraklatma düğmeleri de vardır.
- **Hızlı maçları sonradan izleme:** Her maç kendi seed'iyle saklanır. Ağaçta herhangi bir maça dokunup "İzle" denince maç aynı sonuçla tam oynatılır.
- **Şampiyon:** Final bitince şampiyonun marşı çalar. Ağacın ortasında kupa ve şampiyon bayrağı görünür.
- **Video:** Final bittikten sonra "Videoyu kaydet". Video final savaşını ve ardından tamamlanmış ağacı birkaç saniye gösterir. Paylaşma, tek savaştaki gibi düğmeye dokunarak yapılır.
- **Kaldığı yerden devam:** Turnuva durumu cihazda saklanır. Uygulama kapanınca ya da başka sekmeye geçince kalınan yerden devam edilir. Yeni turnuva başlatmak onay ister.

## Hedef olmayanlar
- Grup aşaması ve puan tablosu yok; yalnızca eleme var.
- 4, 32 ya da başka sayıda ülke yok.
- Kullanıcının maç sonucunu etkilemesi yok; kullanıcı yalnızca izler.
- Turnuva geçmişi ve istatistikleri yok; bunlar "Savaş geçmişi" sürümüne kalır.
- Bütün turnuvanın tek video olarak kaydı yok.

## Kaçınılacaklar (çalışsa bile başarısızlık sayılır)
- Hızlı maçlar sırasında ekranın donması: maç hazırlığı ve simülasyon arayüzü bekletmemeli.
- Aynı maçı izleyince farklı sonuç çıkması: sonuç her zaman seed'le aynı olmalı.
- 16 ülkelik turnuvanın uzaması: kullanıcı yalnızca yarı finaller ve finali izlemeli (toplam ~3 dk).
- Tek savaş modunun bozulması: mevcut savaş ekranı aynen çalışmaya devam etmeli.

## Kısıtlar
- Android tablet, Chrome, PWA. Turnuva internetsiz çalışmalı (marş hariç).
- Mevcut güç verisi ve şans payı (±%10) aynen kullanılır.
- Arayüz dilleri: İngilizce, Almanca, Türkçe.
- Bir maçın hazırlığı küçük–büyük ülke eşleşmesinde 1–2 sn sürebiliyor.
  - Hızlı maçlar sırayla, aralarda arayüze nefes aldırarak hesaplanır.
  - İzlenen maçlar önceki maç oynarken önceden hazırlanır.

## Yaklaşımlar
1. **Ortak "savaş oynatıcısı" çıkarmak (seçilen).** Savaş ekranındaki oynatma kısmı (maçı başlatma, kare döngüsü, ses, HUD, kayıt) ayrı bir modüle taşınır. Tek savaş ekranı ve turnuva ekranı ikisi de bu oynatıcıyı kullanır.
   - Artısı: savaş ekranı (şu an 462 satır) büyümez, iki mod aynı davranır.
   - Eksisi: önce bir yeniden düzenleme gerekir; mevcut testler bunu korur.
2. **Turnuvayı mevcut savaş ekranının içine eklemek.** Değişiklik en az olur, ama tek dosya karmaşıklaşır ve iki modun durumları birbirine karışır.
3. **Turnuva ekranının savaş ekranını dışarıdan yönetmesi** (eşleşmeyi verip "başlat" demesi). Hızlı olur, ama seçim ekranı ve sonuç düğmeleri turnuvaya uymaz; arayüz iki yerden kontrol edilir.

## Kullanıcının verdiği kararlar
- Yol haritasında ses sürümünden sonra Turnuva modu geliyor.
- Yalnızca büyük maçlar (yarı finaller ve final) izlenir, öncekiler hızlı sonuçlanır.

## Benim kararlarım (kullanıcı düzeltebilir)
- Turnuvaya giriş: Savaş sekmesinin üstünde "Tek savaş / Turnuva" seçimi. Ayrı bir sekme eklemedim, çünkü sekme çubuğu tablette zaten dolu.
- Kura tamamen rastgele; güçlü ülkeler ayrılmaz (seri başı yok). Sürpriz eşleşmeler izlemeyi eğlenceli kılar.
- Hızlı maç animasyonu: maç başına ~0,6 sn. 16 ülkede 12 hızlı maç ~7 sn sürer.
- Video yalnızca finali ve tamamlanmış ağacı kapsar (5 sn).

## Okuyucu kontrolünden sonra verdiğim kararlar
- **Yarıda kalan izlenen maç:** Sekme değişir, dil değişir ya da uygulama kapanırsa maç yeniden başlar (aynı seed, aynı sonuç). Kaldığı saniyeden devam etmez. Saklanan durum yalnızca kura, biten maçların sonucu ve seed'leridir.
- **Hazırlık:** Kura onaylanınca bütün hızlı maçlar önce hesaplanır. Bu sırada ilerleme çubuklu bir "Hazırlanıyor…" ekranı görünür. Hesaplama maçtan maça `setTimeout` ile arayüze nefes aldırır. Tek bir maçın hazırlığı 1–2 sn engelleyebilir; bu ekranda kabul edilebilir. Web Worker kullanılmaz. Hesaplama bitince ~0,6 sn/maç hızındaki ağaç animasyonu oynar.
- **Kazanma şansı:** Turnuvada gösterilmez; 200 simülasyonluk tahmin turnuvada hiç çalışmaz.
- **İzlenen maçlar arası:** Her izlenen maç bitince ağaca dönülür, kazanan bayrak ilerler. "Sonraki maç" düğmesine basılınca sıradaki maç başlar; kendiliğinden başlamaz. Sıradaki eşleşmenin savaş alanı, önceki maç oynarken arka planda hazırlanır. İzlenen maçların sonucu önceden hesaplanmaz; seed sabit olduğu için sonuç zaten aynıdır.
- **Video:** "Videoyu kaydet" finali seed'iyle baştan 1× oynatır (tek savaştaki gibi), marş bitince 5 sn tamamlanmış ağaç ve kupa gösterilir. Marş ağaç bölümünde de bitene kadar çalar. Dosya adı: `can-we-world-turnuva-<şampiyon>-<tarih>.mp4`.
- **Maçı tekrar izleme:** Biten herhangi bir maç turnuvanın her anında izlenebilir. Tekrar izleme turnuvayı ilerletmez ve saklanan durumu değiştirmez; bitince aynı ağaç durumuna dönülür.
- **Kıta seçimi:** Güney Amerika (12) ve Okyanusya (14) 16 ülkelik turnuva için yetersiz; bu kıtalar 16'da devre dışı görünür, 8'de seçilebilir. Diğer kıtalar 16'ya yeter.
- **Katılımcı havuzu:** Tek savaşta seçilebilen 195 ülkenin hepsi katılabilir (hepsinin güç verisi var).
- **Küçük konular:** "En güçlü 16" 8 ülkede "En güçlü 8" olur. "Yeniden kura" yalnızca ilk maçtan önce kullanılabilir.

## Uygulayıcıya bırakılanlar
- Oynatıcı modülünün tam arayüzü ve savaş ekranından nasıl ayrılacağı.
- Eleme ağacının çizimi (DOM ya da canvas). Tablette dikey ve yatay ekrana sığmalı; 16 ülkede yatay kaydırma kabul edilir.
- Ağacın videoda nasıl gösterileceği (1920×1080 kayıt kanvasına çizim).
- Turnuva durumunun saklanma biçimi: localStorage ya da IndexedDB, anahtar `cww.tournament`.
- Hızlı maç hesaplarının sırası ve arayüzü bekletmeme yöntemi.
