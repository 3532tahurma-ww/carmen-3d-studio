# 3D Studio

Tarayıcıda çalışan 3D karakter uygulaması. Saf HTML + JS (ES modülleri): derleme, paket yöneticisi ve bağımlılık kurulumu yok. Arayüz Türkçe; kod, identifier ve yorumlar İngilizce.

## Sahiplik ve bağlam
- Bu uygulamanın geliştiricisi ve sahibi benim; `vendor/` dışındaki dosyaları düzenlemek serbest.
- Üçüncü taraf kod yalnızca `vendor/` içinde (three.js r170, meshoptimizer; lisansları yanlarında). Değiştirme.
- `outside/rig.js` ve `outside/springs.js`, Pacifica Studio'daki dosyalardan uyarlandı.
- Amaç: karakter oluşturmak (Studio), hazır karakterleri izlemek (Carmen) ve kendi GLB/VRM modellerimi aynı görünüm, hareket ve fizikle açmak (Dışarıdan).
- Karakter fiziklememiz ve animasyonlarımız gerçekçi olacak.
- Kullanım: uygulamayı yalnızca ben, kendi bilgisayarımda kullanıyorum. Yayınlanmayacak, paylaşılmayacak; başka kullanıcısı yok ve olmayacak.

## Çalışma sınırı
- Geliştirirken bu klasörün (`C:\Users\3225t\Desktop\3D Studio`) dışına çıkma: dışarıdaki dosyaları okuma, değiştirme, oraya dosya yazma. Gerekirse önce sor.
- Tek istisna: geçici test dosyaları oturumun geçici klasörüne yazılır, buraya konmaz.
- Hiçbir şeyi dışarı gönderme: yayınlama, yükleme, uzak depoya push, dış servise kod veya model gönderme yok. Sunucu yalnızca `127.0.0.1`'i dinler, öyle kalsın.
- Sınırlar bu dosyada belirlendi. Bana sormadan uygulamaya yeni kısıtlama ekleme, gereksiz onay ve uyarılarla işi aksatma.

## Çalıştırma
- `3D Studio.bat` → `node server.js 8140 --open` → `http://localhost:8140/`. `file://` ile çalışmaz (modüller ve worker'lar).
- Portu değiştirme: tarayıcı kayıtları adrese bağlı, başka portta karakterler ve modeller görünmez.
- `server.js` yalnızca `.html .js .json .png` sunar. Yeni bir dosya türü eklenirse `TYPES` listesine de ekle.

## Dosya haritası
**Carmen karakterleri** (kendi WebGL2 çizicimiz, three.js yok)
- `index.html`: iskelet ve bütün CSS. `viewer.js`: ana ekran, sekmeler, döner sahne, kare döngüsü.
- `studio.js`: düzenleme paneli. `spec.js`: karakterin seçim listesi ("spec"). `cast.js`: hazır karakterler.
- `person.js`: spec'ten model yontar; `builder.js` bunu worker'da çalıştırır.
- `clothes.js`, `outfits.js`, `hair.js`: giysiler ve saçlar. `soft.js`: yumuşak bölgeler.
- `glb.js`: GLB dışa aktarma ve kendi dosyamızı tanıma (`pack`, `recipe`).
- `engine/`: `math`, `sculpt` (uzaklık fonksiyonlarıyla yontma), `body`, `face`, `wardrobe`, `actor` (duruş, IK, yaylar), `moves` (hareketler), `gl`, `shaders`.

**Dışarıdan gelen modeller** (`outside/`, three.js; yalnızca sekme açılınca yüklenir)
- `store.js`: IndexedDB kaydı. `stage.js`: yükleme ve sahne. `cel.js`: Carmen görünümü (malzeme türü `kindOf` ile).
- `rig.js`: iskeleti tanır. Sıra: ad tabloları → VRM'in kendi kemik listesi → `guess` ile tahmin.
- `puppet.js`: `engine/actor.js`'in duruşunu başka iskelete taşır. `springs.js`: saç, kumaş ve aksesuar yayları.
- `physics.js` + `tune.js`: Fizik paneli (Carmen tarafı `chains.js` üzerinden aynı paneli kullanır).
- `bones.js` (iş) + `bonepanel.js` (arayüz): kemik gösterme, taşıma, ekleme.

## Bozulmaması gerekenler
- Dosya değişince `sw.js` içindeki `VERSION`'ı bir artır (sormadan). Yeni dosyayı `FILES` listesine ekle.
- Kayıt adlarını değiştirme, yoksa kayıtlar kaybolur: localStorage `carmen3d:characters`, `carmen3d:physics`, `carmen3d:bones`; IndexedDB `carmen3d` / `models`.
- Carmen'den dışa aktarılan GLB, Dışarıdan bölümünde birebir aynı görünmeli. Dosya karakterin tarifini `asset.extras.carmen3d` içinde taşır; `glb.js` veya `spec.js` değişirse bunu yeniden dene.
- `bonepanel.js`, `physics.js` ve `tune.js` açılışta yüklenir; içlerine three.js import etme.
- `Springs`, `cel.js`'teki `drawn()` malzemeleri değiştirmeden önce kurulmalı (malzeme adlarını okur).
- Yönler: +x karakterin solu, +y yukarı, +z ön. Motor metre, Kemikler paneli santimetre kullanır.

## Bilinen eksikler
- Uzun eteklerin kalçaya yakın kısmı gövde sayılabiliyor; oraya yeni kemik eklemek reddediliyor (`Bones.allowed`).
- Gerçek telefonda ve gerçek Biped / Daz / MMD dosyalarıyla denenmedi.

## Doğrulama
- Hazır test veya linter yok; bunu raporda belirt. Söz dizimi: dosyayı geçici bir `.mjs` olarak kopyalayıp `node --check` çalıştır.
- Davranış: sunucuyu başka bir portta aç, headless Edge ile dene. Konsoldan erişim `window.room` üzerinden (`stage`, `physics`, `guests`, `figures`, `meet`, `welcome`, `chooseStyle`, `toGlb`…).
- Fizik veya iskelet değişince: birkaç farklı modelde yürü, koş, dans et ve otur; kare başına sıçramaya ve ekran görüntüsüne bak.
- Deneme için model gerekirse benden iste. Yalnızca kendi başlattığın süreçleri kapat.

## Çalışma şekli
- Satırlar uzun: önce Grep ile bul, sonra ilgili aralığı oku. `vendor/` klasörünü okuma (`three.module.js` 1,3 MB).
- Mevcut sıkı stile uy, en küçük değişikliği yap. İlgisiz refactor ve yeni bağımlılık yok.
- Türkçe ve kısa yanıt ver; tam dosya değil, değişen satırları göster.
- Dosya silmeden önce sor. Klasör git deposu değil, silinen geri gelmez.
