# Can We World? — Ses (v1.1) tasarımı

## Amaç ve neden
Savaş şu an sessiz. Ses eklenince izlemek daha heyecanlı olur, kaydedilen video da canlanır. Kullanıcı isteği: savaş efektleri, hafif müzik, videoda arka plan müziği ve sonda kazanan ülkenin milli marşından kısa bir bölüm.

## Hedefler
- Savaş sırasında efektler: hücre alma tıkları, cepheden gelen top gümbürtüsü, başkent düşünce boru sesi, bitişte zafer sesi.
- Savaş boyunca alçak sesle arka plan müziği.
- Kazanan belli olunca o ülkenin marşından ~12 sn'lik bölüm. Sonuç ekranı açık kalır.
- Duyulan her şey kaydedilen videoya da girer.
- Ayarlarda ses açık/kapalı ve ses seviyesi; savaş ekranında hızlı bir 🔇 düğmesi.

## Hedef olmayanlar
- Küre, liste ve istatistik ekranlarında ses yok (yalnızca savaş).
- Ülkeye özel efekt yok.
- Kullanıcının kendi müziğini yüklemesi yok.

## Kaçınılacaklar (çalışsa bile başarısızlık sayılır)
- Telifli kayıt kullanmak: her ses dosyasının lisansı belgelenmeli.
- 2× ve 4× hızda kulak yoran yoğun ses.
- Sessiz modda açılınca birden yüksek ses: ilk dokunuştan önce ses çalmaz (tarayıcı kuralı da bunu ister).
- Ses yüzünden savaşın veya videonun takılması.

## Kısıtlar
- Android tablette Chrome, PWA olarak kurulu.
- Efektler ve müzik internetsiz çalışmalı.
- Marşlar yalnızca internet varken yüklenir; bir kez çalınan marş cihazda saklanır (kullanıcı kararı: "Online is fine"). İnternet yoksa marş yerine zafer sesi çalar.
- Video kaydı aynı seed'le 1× hızda tekrar oynatılarak yapılıyor; sesler de bu tekrarla aynı anda çalmalı.

## Yaklaşımlar
1. **Efektler ve müzik uygulama içinde üretilir (Web Audio sentezi), marşlar kamu malı kayıtlardan gelir. Seçilen yaklaşım.** Dosya yok, telif yok, internetsiz çalışır. Gerçek kayıt kadar zengin olmaz, ama savaş efektleri için yeterli. Kullanıcı lisansı uygun müzik verirse sentez müziğin yerine o parçalar çalar.
2. **Her şey hazır ses dosyalarından.** Daha gerçekçi olur. Ama her dosyanın lisansını tek tek kontrol etmek gerekir ve uygulamanın boyutu büyür. Müzik için kullanıcıdan gelecek parçalarla bu yola kısmen geçilebilir.
3. **Marşlar uygulamada notalardan çalınır.** Telif sorunu tamamen kalkar. Ama 195 marşın nota verisi için güvenilir bir kaynak yok; bu yüzden reddedildi.

## Kullanıcının verdiği kararlar
- Ses özelliği, sıradaki sürümlerden önce gelir.
- Marş: kazanan ülkenin marşı savaş sonunda kısaca çalar. Yalnızca internet varken; çalındıktan sonra cihazda kalır.
- Şans faktörü olduğu gibi kalır.
- Kullanıcı istenirse telifsiz müzik dosyaları sağlayabilir.

## Uygulayıcıya bırakılanlar
- **Marş kaynağı:** ABD Deniz Kuvvetleri Bandosu kayıtları ABD devlet eseri olduğu için kamu malı ve Wikimedia Commons'ta bulunuyor.
  - Her dosyanın lisans etiketi tek tek kontrol edilir; telif durumu belirsiz olan kullanılmaz.
  - Bulunamayan ülke için zafer sesi çalar.
  - Kaynak, lisans ve dosya adı bir katalog dosyasında tutulur ve Ayarlar → Hakkında'da gösterilir.
  - Dosyalar ~12 sn'ye kırpılır, Opus/AAC biçiminde ~100–150 KB olur ve sitede barındırılır.
- **Sesin videoya karışması:** Web Audio çıkışı bir MediaStreamDestination ile video akışına eklenir. MP4/WebM ses kodlayıcısı tarayıcıya göre seçilir.
- **Hıza göre efektler:** Tık sesleri tick başına değil zamana göre sınırlanır (saniyede en fazla birkaç ses).
- **Kalıcı ayarlar:** localStorage `cww.sound` (açık/kapalı, seviye).
- **Önbellek:** Marşlar Workbox çalışma zamanı önbelleğinde "cache-first" ile saklanır; önceden indirilmez.
- **Ses düğmesinin yeri:** Netlify rozetiyle çakışmamalı.
