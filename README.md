# Dawn ERP

Franchise yapısını destekleyen, yapay zekâ ajanlarıyla çalışan bulut ERP.
Mimari taslak: proje dokümanı "Ajanlı ERP mimari taslağı" (proje sonradan Dawn ERP adını aldı).

## Durum

**Temel aşama** tamamlandı:

- Organizasyon yapısı: ağ → firma (merkez / franchise / bağımsız) → şube
- Kullanıcı, rol ve firma/şube bazlı yetki
- PostgreSQL satır düzeyi güvenlik (RLS): bir franchise firması diğerinin verisini göremez, merkez tüm ağı görür
- Her yazma işlemi için denetim kaydı ve aynı transaction'da outbox olayı (ajanların tetikleneceği yer)
- REST API (Fastify): giriş, firmalar, şubeler
- Entegrasyon testleri (gerçek PostgreSQL üzerinde)

**Faz 1 (devam ediyor)** — tamamlananlar:

- Cari kartlar ve cari hareketler, yürüyen bakiye ve risk limiti
- Merkezin tüm ağla paylaştığı ortak ürünler ve firmaya özel ürünler
- Depolar; giriş, çıkış, fire, sayım ve depolar arası transfer
- Eksi stoğu engelleyen kilitleme, kritik stok olayı (`StokKritikSeviyede`)
- Web arayüzü (React): giriş, özet, cariler, ürünler, depolar, stok
- Excel/CSV'den cari ve ürün aktarımı (Logo, Mikro vb. dışa aktarımları; otomatik sütun eşleştirme, kayıtlı şablonlar)
- Sürükle-bırak rapor tasarımcısı (pivot, çubuk/çizgi grafik, kayıtlı ve ağ genelinde paylaşılan raporlar)
- İlk ajanlar: orkestratör, raporlama ajanı ve stok ajanı (aşağıya bakın)

- Sekmeli stok kartı: genel bilgiler (asgari/optimum stok, tedarik süresi, marka, kategori, hesap türü, satış/alış/iade KDV, ÖTV, GTİP, menşei, lot/SKT/seri takibi, bakiye kontrolü, iade), alt birimler ve çarpanlar, ek barkodlar (EAN kontrol hanesi denetimi, mağaza içi barkod üretme), fiyat listeleri (tarih aralıklı, merkezden ağa tavsiye fiyat), depo bazında asgari/azami/raf, tedarikçiler, alternatif ürünler, restoran/POS ve terazi ayarları, özel alanlar, ürünün stok hareketleri. F2 kaydeder, Esc kapatır, Alt+1…9 sekme değiştirir. Merkezin ortak ürününde franchise yalnızca kendi fiyat, depo, tedarikçi ve alternatiflerini düzenler.
  Ek sekmeler: boyutlu malzeme (renk/beden gibi en fazla 3 boyut, otomatik varyant üretimi, varyant barkodu ve fiyat farkı), karma koli / reçete (bileşenler, döngü engeli, mevcut stokla kaç adet hazırlanabileceği), e-ticaret (başlık, URL, kategori, kargo ölçüleri ve desi, mağaza önizlemesi) ve dökümanlar (resim, PDF, Excel, Word; 5 MB; dosya imzası denetlenir, kapak fotoğrafı, merkezden ağa paylaşım).
- Dawn: ekranda dolaşan asistan karakteri (kel, koyu sakallı, mavi tişörtlü). Sayfaya göre ipucu verir, hata olunca gözlerini büyütür, kayıt başarılı olunca gülümser; sürüklenebilir, dolaşma ve balonlar kapatılabilir, tamamen kaldırılabilir (ayar tarayıcıda saklanır).

Faz 1'de kalanlar: raf/lokasyon bazında stok (şu an raf bilgisi kartta tutuluyor).

**Faz 2 (devam ediyor)** — tamamlananlar:

- Satış teklifleri: taslak → müşteriye e-postayla gönderildi → onaylandı (aynı satır ve fiyatlarla onaylı satış siparişi açılır) / reddedildi (nedeniyle) / iptal. Numara TKL-YYYY-NNNNN; geçerlilik tarihi geçen teklif listede işaretlenir. Teklifler ekranında açık tutar, bu ay siparişe dönen tutar ve kazanma oranı; detayda düzenleme, yazdırma ve gönderim geçmişi
- Satış ve satınalma siparişleri: taslak → onay → kısmi/tam teslim → tamamlandı, iptal
- Satış sevkiyatı stoktan düşer (`sevk`), satınalma mal kabulü stoğa ekler (`kabul`, iskontolu maliyetle); eksi stok engeli geçerlidir
- Firma ve tür başına sıralı belge numarası (SS-2026-00001, SA-2026-00001)
- Rapor tasarımcısında "Siparişler" ve "Faturalar" veri setleri, hazır "Aylık KDV özeti" raporu
- Siparişten irsaliye: satış siparişinden sevk irsaliyesi (tarih, plaka, şoför), satınalma siparişinden mal kabul irsaliyesi (tedarikçinin irsaliye no'su ile). Her kısmi teslim ayrı irsaliyedir; stok ve sipariş teslim durumu birlikte güncellenir. Sevkiyat yola çıkınca da irsaliye kendiliğinden oluşur. Faturalanmamış ve sevkiyattan gelmeyen irsaliye iptal edilebilir (stok geri alınır). Numara: e-İrsaliye ön eki varsa GİB serisi, yoksa IRS-/AIR-YYYY-NNNNN.
- İrsaliyeler ekranı: satış/alış sekmeleri, fatura durumu (faturalanmadı, kısmen, faturalandı, iptal), arama ve tarih süzgeci; aynı carinin birden çok irsaliyesi seçilip tek faturada birleştirilir. İrsaliye detayında satırlar, faturalanan miktar, bağlı sipariş/sevkiyat/faturalar, yazdırma ve XML.
- Siparişten ya da irsaliyeden fatura: irsaliyesi kesilmiş ama faturalanmamış miktarlardan satış/alış faturası; fatura açık irsaliye satırlarını tarih sırasıyla kapatır, notuna irsaliye numaralarını yazar, cari hesaba borç/alacak kaydeder
- e-Fatura / e-Arşiv: alıcı e-Fatura mükellefiyse TICARIFATURA, değilse e-Arşiv; GİB formatında fatura numarası (ön ek + yıl + 9 hane), UBL-TR 1.2 XML
- Entegratör katmanı: EDM ve İzibiz bağdaştırıcıları, deneme amaçlı test entegratörü; gönderim ve durum sorgulama

- Sevkiyat yönetimi: satış siparişinden sevkiyat planlama (kısmi ve birden çok sevkiyat), dört aşamalı pano (planlandı → toplandı → yolda → teslim edildi), bekleyen sevkiyatları ürün bazında birleştirip raf/reyon sırasına dizen toplama listesi, barkod okutarak toplama, eksik toplananın siparişte açık kalması, araç ve şoför kayıtları (plaka ve TCKN denetimi), teslim alan kaydı. Stok araç yola çıktığında düşer; açık sevkiyattaki miktar ayrıca teslim edilemez.
- e-İrsaliye: yola çıkışta irsaliye numarası (ayrı 3 karakterlik seri) ve UBL-TR 1.2.1 DespatchAdvice XML'i (TEMELIRSALIYE, SEVK; plaka ve şoför bilgisiyle). Carinin e-İrsaliye etiketi varsa entegratöre gönderilir, yoksa kâğıt irsaliye basılır. "Sevkiyatlar" rapor veri seti.
- Fiyat bilgileri ve fiyat grupları: stok kartında varsayılan satış/alış fiyatı (döviz, KDV dahil, iskonto) ve hedef kârlılık; Satış / Alış / Maliyet fiyatları sekmeleri. Fiyat satırı fiyat grubu, birim, miktar kademesi (ör. 500 ve üstü), döviz ve tarih aralığıyla girilir. Bayi, toptan gibi gruplar tanımlanıp "Carilere uygula" ile istenen carilere tek seferde atanır (cari kartından da değişir). Siparişte fiyat boş bırakılırsa sırayla carinin grup fiyatı, genel fiyat, kartın varsayılan fiyatı gelir.
- Stok listesi (Desen tarzı): açılır kapanır İşlemler (Yeni Ins, Aç F4, Kopyala F6, Stok hareketleri Alt+H, Giriş/Çıkış evrakı, Tazele F5), Silme işlemleri (Pasife al/Aktifleştir Shift+A, Sil Ctrl+Del) ve Yardımcı işlemler grupları, sık ve çizgili ızgara. Aynı düzen (ince başlık şeridi, sol işlem paneli, süzgeçli ızgara, seçili kaydın alt paneli, alt seçenek kutuları) Cariler, Teklifler, Siparişler, İrsaliyeler, Faturalar, Stok evrakları ve Depolar listelerinde de kullanılır, sütun ekleme/gizleme ve sıralama (hatırlanır), her sütunun altında metin süzgeci ve aynı sütunda birden çok değer seçilebilen huni süzgeci, klavyeyle gezinme ve seçili stoğun depo miktarları paneli. Hareketi olmayan stok kartı silinebilir; hareketi, sipariş satırı ya da reçete bağı olan kart silinmez. Kart, hareketi yoksa ya da stok fişleriyle tüm depolarda sıfıra çekildiyse pasife alınabilir (listeden "Pasife al" ya da kartta "Kart aktif"); depoda miktar varken engellenir ve kalan depolar yazılır.
- Tek kayıt ekranları da aynı düzende: sipariş, teklif, irsaliye, fatura, sevkiyat ve cari detayı ile stok evrakı formu ince başlık şeridi, solda İşlemler / Silme işlemleri / Yardımcı işlemler grupları, sık künye alanları ve sık satır ızgarasıyla açılır. Kısayollar: Kaydet F2, Satır ekle Ins, Evrakı sil Ctrl+Del, Listeye dön Esc; cari detayında Hareket ekle Ins, Cari ekstresi Alt+H.
- Stok menüsü Desen'deki gibi şerit (ribbon) halinde: Tanımlar, Hesaplar ve Evrak listesi sekmeleri stok bölümündeki her ekranın üstünde durur, küçültülebilir.
  - Tanım listeleri (tek tablo `erp.stok_tanim`, türler `@erp/ortak` STOK_TANIM_TURLERI): marka, sezon, kategori 1-3, stok gider grupları, ÖTV grupları, indirim grupları, fiyat şablonları, ek hizmetler, boyut, boyut grupları, asorti, sevkiyat rutları/grupları/firmaları, sayım şablonları, yazar ve stok nitelikleri. Marka ve kategorilerde kaç kartta kullanıldığı görünür, kartlarda olup listede olmayan değerler tek tıkla aktarılır, kullanılan tanım silinmez, adı değişince kendi kartlarınız da güncellenir.
  - Parti takibi ve parti listesi (lot + SKT bazında depo bakiyesi, yaklaşan/geçen SKT özeti), parti toplu işlem (seçili partilerden fire/çıkış/transfer evrakı taslağı), stok hareket listesi ve stok parti hareket listesi (tarih aralıklı).
  - Satış ve alış fiyat listesi (varsayılan fiyat, iskonto, KDV dahil tutar, grup/kademe fiyatları), stok eşleştirme listesi (tedarikçi stok kodları) ve eşleştirme analizi (kodu tanımsız satın alınan stoklar), birim tanımları (e-Fatura birim kodlarıyla).
  - Hizmet hesapları ve serili malzeme hesapları (stok listesinin süzülmüş görünümleri), toplu malzeme güncelleme (seçili kartlarda marka, kategori, raf, hesap türü, KDV, kritik stok, durum) ve hızlı stok (temel alanlarla art arda kart açma, F2).
- Onay soruları (silme, iptal, pasife alma, kaydedilmemiş değişiklikle çıkış, teklif ret nedeni) tarayıcının kendi kutusu yerine sayfa içi pencerede sorulur; gömülü önizlemede de çalışır.
- Stok evrakları: açılış, giriş, çıkış, fire, sayım ve transfer fişleri sıralı numarayla (GRS-2026-00001 gibi) evrak olarak tutulur. Evrak listeden açılıp tarih, depo, satır ve miktarlarıyla düzenlenebilir ya da silinebilir; kayıtta stok yeniden hesaplanır ve eksiye düşecekse engellenir. Sipariş teslimi ve sevkiyattan gelen hareketler listede görünür ama kendi belgesinden yönetilir. Eski hareketler göç sırasında evraklara bağlanır.
- Cari listesi: stok listesindeki gibi sütun ekleme/gizleme ve sıralama, sütun altı metin süzgeci, aynı sütunda birden çok değer seçilen huni süzgeci ve toplam bakiye. Cari, hareketi yoksa ya da bakiyesi fişlerle sıfıra çekildiyse ve açık siparişi kalmadıysa pasife alınabilir; pasif cariye hareket ve sipariş girilemez.
- Ekstreler: stok ekstresi (devir, giriş, çıkış, yürüyen bakiye, belgeye bağlantı; Stok ve Raporlar bölümlerinde), cari ekstresi (borç, alacak, B/A bakiye, yazdırma) ve tüm carilerin hareket listesi.
- Stok envanter raporu: seçilen tarihteki miktar; ağırlıklı ortalama maliyet (3 ay / 6 ay / 1 yıl / tümü), son alış fiyatı ve ikisi arasındaki değişim yüzdesi; isteğe bağlı fiyat grubuna göre satış değeri. Depo, hariç depo, depo bazında gösterim, kod aralığı, hesap türü, kategori, marka, bakiye durumu ve aktiflik süzgeçleri; F5 ile çalışır, seçimler hatırlanır, yazdırılabilir. Raporlar menüsü stok, cari ve kendi raporlarınız olarak gruplandı.
- Yönetim özeti (Yönetim menüsü): toplam alacak, borç, fark, stok değeri ve net durum; müşteri/tedarikçi alacak-borç ve avans kırılımı, isteğe bağlı USD karşılıkları; bu ay / geçen ay / bu yıl satış, alış, tahsilat, ödeme ve nakit akışı; vade yaşlandırması (0-30, 31-60, 61-90, 90+ gün); açık ve geciken siparişler, bekleyen sevkiyat, e-Fatura sorunları, kritik ve eksi stok, risk limitini aşan cariler; ürün bazında satış, satılan malın maliyeti, brüt kâr, marj ve kâr oranı (dönem ve depo seçimli, en kârlı ve zarar eden ürünler, stok günü); merkez için franchise ağı karşılaştırması ve cari bazında ayrıntı listeleri.
- Cariye özel fiyat: stok kartının Fiyat bilgileri sekmesinde "Fiyat grubu fiyatı ekle" ile bir gruba (gerekirse "+ Yeni fiyat grubu…" ile orada oluşturarak) normal fiyattan farklı fiyat girilir, satırda normal fiyata göre fark yüzdesi görünür. Cari kartında grup seçilince "Cariye özel fiyatlar" bölümü o carinin hangi stoğu hangi fiyattan alacağını listeler; sipariş ve teklifte fiyat bu gruptan gelir.
- Teklif PDF: teklif detayında "PDF olarak görüntüle" (Alt+P) A4 belge önizlemesini açar; "PDF olarak kaydet" yazdırma penceresinden PDF üretir. Belgede firma logosu, vurgu rengi, müşteri ve teklif bilgileri kartları, kalem tablosu (sayfalarda başlık tekrarlanır), iskonto ve KDV oranı kırılımı, yazıyla tutar, IBAN, açıklama ve standart koşullar, imza alanı ve sayfa numarası vardır. "Logo ve teklif tasarımı" penceresinden logo (PNG/JPEG/WEBP/SVG, otomatik küçültülür), renk, telefon, e-posta, web, IBAN ve standart koşullar girilir; logo e-postayla giden teklifte de görünür.
- Finans menüsü (Desen tarzı şerit): Cariler artık Finans altında. Hesaplar (cari hesaplar, perakende cari hesaplar, cari adayları, hızlı cari, kasa, banka ve POS hesapları, çek-senet listesi ve ödenmemiş çek-senetler), Evraklar (kasa, banka, cari, çek-senet bordro, toplu fiş ve genel evrak listeleri, Ba-Bs mutabakat izleme), Hareketler (kasa, banka, POS, cari hareket listeleri ve vadeli cari hareketler/yaşlandırma), Raporlar (cari ve kasa/banka ekstresi) ve İşlemler. Finans evrakları çift taraflıdır (borç = alacak): kasa tahsilat/tediye, gelen/giden havale, POS tahsilatı, virman, çek/senet giriş, çıkış (ciro), tahsil ve ödeme bordroları, toplu fiş (mahsup). Cari satırları cari hesaba, hesap satırları kasa/banka hareketlerine yazılır; kasa eksiye düşmez, evrak silinmez, ters kayıtlı iptal evrakıyla iptal edilir. Cari adayına hareket girilmez; "Cari hesaba dönüştür" ile cariye çevrilir.
- Muhasebe modülü: hesap planı (Tek Düzen standart plan ya da Excel'den aktarılan kendi planınız, çok seviyeli kodlar), muhasebe hareketleri / muavin, muhasebe fişleri (açılış, mahsup, tahsil, tediye, kapanış; borç = alacak zorunlu), evrak muhasebeleştirme, stok ve cari muhasebe bağlantı kodları, genel ve KDV bağlantıları, mizan. Faturalar, finans evrakları, stok evrakları, cari hareketler ve aktarım açılışları kaydedilirken fişleri arka planda oluşur; hesap sırası kartın kendi muhasebe hesabı, kartın bağlantı kodu, en son genel/KDV bağlantısıdır. Hesabı olmayan cariye ana hesabın altında alt hesap açılır (120.01.001). Hesabı bulunamayan evrak engellenmez, Evrak muhasebeleştirme ekranında bekler. Cari kartı, stok kartı (Muhasebe grubu) ve kasa/banka/POS kartlarında Muhasebe hesabı alanı vardır.
- Cari kartı (Desen düzeni): Kodu, adı, kısa adı, işyeri, türü, cari tipi, vergilendirme tipi ve açıklama üstte; Ayarlar sekmesinde vergi dairesi / vergi no / TC kimlik no (biri girilince diğeri kapanır, kontrol hanesi denetlenir), muhasebe hesabı ve bağlantısı, etiketler, hesap grubu, grup içi, tevkifat, BA-BS muaf, satış durumu pasif, sevk evrak türü, çalışma dövizi, bakiye kontrolü, mutabakat, bölge, sevkiyat, personel, ödeme planları, iskontolar, hesap kesim günü, yetki grubu, sektör, sezon, sadakat kartı, bağlı olduğu cari, fiyat grubu, varsayılan alım evrakı, entegrasyon kodu, vergilendirme usulü ve kategoriler. Diğer sekmeler: telefon rehberi, adres defteri, banka hesapları (IBAN denetimi), istihbarat, risk limiti ve teminat, E-Devlet (e-Fatura/e-İrsaliye etiketi, KEP, MERSİS), özel alanlar, kimlik ve kefil, açıklama, notlar, etiketler. Otomatik kod tamamlama (Ctrl+T), şablon olarak kaydetme. Satış durumu pasif cariye teklif ve satış siparişi açılmaz; BA-BS muaf cari Ba-Bs listesine girmez.
- Analiz menüsü, mali analiz raporu: borçlar (finansal kiralama, kredi kartları, çek/senet, personel, satıcılar, alınan avanslar, SGK, vergi...) ve varlıklar (kasa, banka, POS, portföy çek/senet, müşteri hesapları, devreden KDV, verilen avanslar, hammadde/mamul/ticari mal stok değeri, demirbaş...) tek raporda; toplam varlık, toplam borç, net durum ve borç/varlık oranı. Cari bakiyeleri, bu ayın KDV farkı ve stok değerleri kayıtlardan hesaplanır, modülü olmayan kalemler "Elle girilen değerler" sekmesinden ya da satıra tıklanarak girilir (otomatik kalemlere düzeltme olarak eklenir). Son hareket tarihi, maliyet yöntemi, TL/USD/EUR gösterimi ve kurlar, detaylı görünüm (cari ve kategori kırılımı), alt limit, cari kod aralığı, hariç tutulacak kalemler; yazdırma ve Excel'e (CSV) aktarma.
- İnsan Kaynakları modülü (Desen tarzı şerit: Listeler, İK evraklar, İK izinler, Tanımlar, İK raporlar, Eğitim): personel kartı (TC kimlik ve IBAN denetimi, şube, departman, ünvan, bölüm, vardiya, yönetici, SGK durumu, ücret, işten çıkış ve SGK çıkış nedeni), şube çalışanları, organizasyon şeması (yönetici hiyerarşisi ya da departmanlara göre), izin listesi ve izin kullanım durumları (kıdeme göre yıllık izin hakkı, resmi tatil ve pazar düşülür, arife yarım gün), resmi tatiller, PDKS giriş çıkış (vardiyaya göre geç kalma ve fazla mesai), eğitim ve sınav kayıtları.
  - Maaş bordrosu: 2026 parametreleriyle (asgari ücret 33.030 TL, SGK tavanı, gelir vergisi dilimleri ve kümülatif matrah, asgari ücret GV/DV istisnası, damga vergisi, SGK/işsizlik işçi ve işveren payı, 5 puan teşvik, engelli indirimi, SGDP) brütten nete ya da netten brüte hesaplar; ücretsiz izin günü ve PDKS fazla mesaisi bordroya gelir, satırlar elle düzeltilebilir. Ücret hesap pusulası, Excel'e aktarma.
  - Tahakkuk ve ödeme: bordro tahakkuk ettirilince IKT- numaralı tahakkuk fişi (770 / 335, 360, 361, 336), ödenince IKO- numaralı ödeme fişi (335 / banka ya da kasa) muhasebeye otomatik işlenir; hesaplar Muhasebe > Genel bağlantılarda değiştirilebilir. Geri alma fişleri siler.
  - Bordro aktarımı: başka programlardan (Logo, Mikro, Netsis, Luca...) alınan Excel/CSV bordro dosyası sütun eşleştirmesiyle içeri alınır, TC kimlik ya da sicil no ile personele bağlanır, istenirse eksik personel açılır; aktarılan bordro tahakkuk ve ödeme akışına aynen girer.
  - Raporlar: brüt ve net maaş yıllık tablosu, genel brüt maaş tablosu, personel liste raporu, personel maaş listesi, izin kullanım raporu.
- Üretim modülü (Desen tarzı şerit: Evrak listesi, Raporlar, Tanımlar):
  - Üretim reçetesi: mamul, reçete miktarı, üretim ve tüketim deposu, üretim grubu, birim işletme gideri, raf ömrü; malzeme satırlarında miktar, tolerans yüzdesi ve sabit tüketim. Kg bazlı üretim girişi, taşıyıcı zorunlu, üretim kaydında karekod, satılamaz (ara mamul) seçenekleri. Reçete döngüsü engellenir; tahmini maliyet, eldeki stokla üretilebilir miktar ve ihtiyaç listesi (eksik malzeme) gösterilir.
  - Üretim fişi (URT-YYYY-NNNNN): planlandı → üretimde → tamamlandı / iptal. Parti (lot) numarası üretim tarihi + sıradan, SKT raf ömründen otomatik. Tamamlanınca malzemeler tüketim deposundan FEFO ile düşer (`uretim_cikis`), mamul lot ve SKT ile üretim maliyetinden stoğa girer (`uretim_giris`; envanter ve maliyet analizinde alış gibi sayılır), muhasebe fişi kesilir (710 / tüketilen stok, mamul stok / 711 + 731). Tolerans dışı tüketim uyarılır ya da ayara göre engellenir; tamamlama geri alınabilir. Hızlı üretim tek adımda tamamlar.
  - Bağımsız üretim kaydı girişi: tartım (brüt − dara = net) ya da adet; her kayıt seri numarası alır ve etiketi basılır. Kayıt seçilen taşıyıcıya atanır (otomatik, belirli bir taşıyıcı ya da taşıyıcısız) ve sonradan başka taşıyıcıya taşınabilir.
  - Taşıyıcı tanımları: palet, kasa, koli, sepet; kod, ad, dara (kg), kapasite (kayıt sayısı ve/veya net kg). Reçetede varsayılan taşıyıcı seçilirse kayıt girişinde kendiliğinden açılır; kapasite dolunca taşıyıcı kapanır, lojistik etiketi basılır ve sonraki kayıt için yenisi açılır. Her açılan taşıyıcı SSCC numarası alır; kapalı taşıyıcı yeniden açılabilir. Kullanılmış tanım silinmez, pasife alınır.
  - Etiketler GS1 standartlarına uygun: ürün etiketi GS1 DataMatrix (varsayılan), GS1 QR ya da GS1 Digital Link QR; GTIN (01), üretim tarihi (11), SKT (17), net ağırlık (310n) ya da adet (30), parti (10), seri (21); okunur kısımda dara, brüt ağırlık ve taşıyıcı da yazılır. GTIN'i olmayan ya da satılamaz ürüne iç karekod. Taşıyıcı etiketi GS1 lojistik etiketi düzeninde SSCC (00), içerik GTIN (02), net (310n) ve taşıyıcı darasıyla brüt ağırlık (330n), adet (37) ve GS1-128 barkodlarla. Etiket ölçüleri 100×150'den 60×40 mm'ye; yazdırma etiket ölçüsünde sayfayla yapılır. Semboller tarayıcıda bwip-js ile çizilir.
  - Raporlar: üretim fişleri detaylı raporu (mamul bazında planlanan/üretilen, maliyet, etiket; malzeme tüketim sapması) ve lot / karekod izlenebilirliği (okutulan GS1 verisinden kayda, kullanılan malzeme partilerine ve partinin sonraki hareketlerine).
- Sol menü sadeleşti: Uyarılar Sistem şeridinin altına, İrsaliyeler Satış ve Satınalma şeritlerine taşındı.

Faz 2'de kalanlar: fatura iptal/iade, entegratörden gelen faturaları alma, ajanlara onaylı yazma (ör. stok ajanının satınalma taslağı hazırlaması).

## e-Fatura

Fatura ayarları (Faturalar → Ayarlar) firma başına tutulur: fatura ön eki (3 karakter), entegratör (test, EDM, İzibiz), kullanıcı adı, parola, gönderici posta kutusu etiketi ve test ortamı seçimi.

- Parolalar yalnızca AES-256-GCM ile şifreli saklanır, API yanıtlarına ve denetim kaydına yazılmaz. Bunun için sunucuda `ENTEGRATOR_ANAHTAR` tanımlı olmalıdır (`openssl rand -base64 32`).
- Entegratör çağrısı veritabanı transaction'ı dışında yapılır; durum akışı: kesildi → gönderiliyor → gönderildi / kabul / red / hata.
- **Doğrulanması gerekenler:** EDM ve İzibiz SOAP işlem adları ve adresleri resmi dokümana göre varsayıldı; canlıya almadan önce firmanın entegratör test hesabıyla denenmeli. Adresler `IZIBIZ_OTURUM_URL`, `IZIBIZ_FATURA_URL`, `EDM_URL` ile değiştirilebilir. Üretilen XML henüz GİB XSD/şematron ile doğrulanmadı.
- **e-İrsaliye:** İzibiz için `EIrsaliyeWS` adresi ve `SendDespatchAdvice` / `GetDespatchAdviceStatus` işlemleri varsayıldı (`IZIBIZ_IRSALIYE_URL`, `EDM_IRSALIYE_URL` ile değiştirilebilir). Bunlar da test hesabıyla doğrulanmalı.

## Teklif e-postası

Teklif, carinin kayıtlı e-posta adresine (gönderirken değiştirilebilir, CC eklenebilir) HTML ve düz metin olarak gider; müşteri "Yanıtla" dediğinde gönderen kullanıcıya ulaşır. Sunucuda SMTP ayarı gerekir:

- `SMTP_HOST`, `SMTP_PORT` (varsayılan 587; 465 ise SSL), `SMTP_KULLANICI`, `SMTP_PAROLA`, `SMTP_GONDEREN` (ör. `teklif@firmaniz.com`)
- SMTP tanımlı değilse gönder düğmesi anlaşılır bir hata verir; teklifin durumu değişmez. Önizleme sürümünde e-posta gerçekten gitmez, yalnızca gönderim kaydı tutulur.

## Ajanlar

Asistan ekranındaki istek önce **orkestratöre** gelir; o işi uzman ajana devreder:

- **Raporlama ajanı** Türkçe tarif edilen raporu rapor tasarımcısının tanımına çevirir, deneyip doğrular ve "Rapor tasarımcısında aç" önerisi üretir.
- **Stok ajanı** kritik stokları, ürün bazında stok durumunu ve son günlerin tüketimini inceleyip sipariş önerisi verir.

Ajanlar Claude (`claude-opus-5-5`) ile Messages API üzerinden, döngüsü API sunucusunda çalışan araç kullanımıyla çalışır. Her araç çağrısı isteyen kullanıcının yetkisiyle (RLS) kısa bir transaction içinde yürür; ajanlar serbest SQL yazamaz ve şimdilik hiçbir kaydı değiştiremez. Her çalışma, adımları ve harcanan token ile `erp.ajan_calisma` tablosuna yazılır. Güvenlik sınıflandırıcısının reddettiği istekler sunucu tarafında yedek modele yönlendirilir (`fallbacks: "default"`).

Ajanların çalışması için API sunucusunda Claude kimlik bilgisi gerekir: geliştirme makinesinde `ant auth login`, sunucuda `ANTHROPIC_API_KEY` ortam değişkeni. Kimlik bilgisi yoksa `/ajan/sor` 503 döner; ERP'nin geri kalanı etkilenmez.

## Yapı

```
apps/api        REST API (Fastify + zod + JWT)
apps/web        Web arayüzü (React + Vite)
packages/db     Migration'lar, veritabanı bağlantısı, RLS bağlamı, örnek veri
```

## Yerelde çalıştırma

Gerekenler: Node.js 22, pnpm 10, Docker.

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm build
set -a; source .env; set +a
pnpm db:migrate
pnpm db:seed          # örnek franchise ağı ve kullanıcılar
pnpm dev              # API: http://localhost:3000
pnpm --filter @erp/web dev   # Arayüz: http://localhost:5173 (API'ye proxy ile bağlanır)
```

### Sunucusuz önizleme

`pnpm --filter @erp/web build:demo` komutu, API yerine tarayıcıda çalışan örnek
veriyle tek dosyalık bir önizleme üretir (`apps/web/dist-demo/index.html`).
Önizlemede parola `demo`'dur; kayıtlar yalnızca o tarayıcıda tutulur.

Örnek kullanıcılar (parola `Gelistirme123!`):

| E-posta | Rol |
| --- | --- |
| merkez@ornek.test | Merkez yöneticisi, tüm ağı görür |
| kadikoy@ornek.test | Kadıköy franchise sahibi, yalnızca kendi firmasını görür |

```bash
TOKEN=$(curl -s localhost:3000/auth/giris -H 'content-type: application/json' \
  -d '{"eposta":"merkez@ornek.test","parola":"Gelistirme123!"}' | jq -r .token)
curl -s localhost:3000/firmalar -H "authorization: Bearer $TOKEN"
```

## Testler

Testler her çalıştırmada geçici bir veritabanı açar ve sonunda siler.

```bash
TEST_DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres pnpm test
```

## Güvenlik notları

- API veritabanına `erp_app` kullanıcısıyla bağlanır; bu kullanıcı RLS'e tabidir ve tablo sahibi değildir.
- RLS bağlamı (`app.ag_id`, `app.firma_idler`, `app.merkez_yetkili`) her istekte yalnızca o transaction için ayarlanır.
- Yetkiler her istekte veritabanından okunur; geri alınan yetki bir sonraki istekte geçerli olur.
