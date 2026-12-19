/** Dawn'ın ekran tanıtımları. `hedef` verilen adımda o öğe vurgulanır. */
export interface TanitimAdimi { metin: string; hedef?: string }
export interface EkranBilgisi { baslik: string; adimlar: TanitimAdimi[] }

export const EKRANLAR: Record<string, EkranBilgisi> = {
  panel: {
    baslik: 'Özet',
    adimlar: [
      { metin: 'Burası Özet ekranı. Güne buradan başlarsınız: firmanızın para ve stok durumunu tek bakışta görürsünüz.', hedef: '.karsilama' },
      { metin: 'Bu kutular müşterilerden alacağınızı, tedarikçilere borcunuzu, kritik stok sayısını ve depo sayısını gösterir.', hedef: '.rakamlar' },
      { metin: 'Kısayollarla en sık yaptığınız işlere tek tıkla gidersiniz: asistana soru, stok hareketi, siparişler ve rapor.', hedef: '.kisayollar' },
      { metin: 'Aşağıda kritik seviyedeki stoklar ve son stok hareketleri listelenir. Bir satıra tıklarsanız Stok ekranı açılır.' },
    ],
  },
  asistan: {
    baslik: 'Asistan',
    adimlar: [
      { metin: 'Asistan ekranında ERP\'ye Türkçe soru sorarsınız. Arka planda raporlama ve stok ajanları çalışır.' },
      { metin: 'Sorunuzu buraya yazın: "Bu ay en çok hangi ürün çıktı?" ya da "Kadıköy\'de kritik stoklar neler?" gibi.', hedef: '.soru-kutusu' },
      { metin: 'Asistan cevapla birlikte tablo ya da rapor önerisi verir; öneriyi tek tıkla rapor tasarımcısında açabilirsiniz. Asistan kayıt değiştirmez, yalnızca okur.' },
    ],
  },
  cariler: {
    baslik: 'Cari listesi',
    adimlar: [
      { metin: 'Cari listesinde müşteri ve tedarikçileriniz bakiyeleriyle birlikte. (B) borçlu, (A) alacaklı bakiye.' },
      { metin: 'Soldaki panel üç gruptur, başlığa tıklayınca açılır kapanır: İşlemler, Silme işlemleri ve Yardımcı işlemler. Önce listeden satırı seçin, sonra işlemi seçin. Yeni cari Ins, Aç F4, Pasife al Shift+A.', hedef: '.islemler' },
      { metin: 'Başlıkların altındaki kutuya yazarak süzersiniz; huniden aynı sütunda birden çok değer seçebilirsiniz. Sütunlar düğmesiyle sütun ekleyip çıkarırsınız. Ok tuşlarıyla gezinir, çift tık ya da Enter ile açarsınız.', hedef: 'tr.suzgec' },
      { metin: 'Alttaki panel seçili carinin iletişim bilgilerini ve son hareketlerini gösterir. En alttaki kutularla pasifleri listeye katarsınız.', hedef: '.depo-alt' },
    ],
  },
  finansHesap: {
    baslik: 'Kasa, banka ve POS hesapları',
    adimlar: [
      { metin: 'Kasa, banka ve POS hesaplarınız bakiyeleriyle burada. Üstteki şerit toplam giriş, çıkış ve bakiyeyi gösterir.', hedef: '.ozet-serit' },
      { metin: 'Yeni hesap Ins ile açılır. Banka hesabına IBAN, POS hesabına komisyon oranı ve bağlı banka hesabı girilir.', hedef: '.islemler' },
      { metin: 'Evrak işlemleri grubundan seçili hesaba tahsilat, ödeme, havale ya da virman girersiniz. Kasa eksiye düşmez; yetersizse kayıt durdurulur.' },
      { metin: 'Çift tık ya da F4 hesabın ekstresini yürüyen bakiyeyle açar.' },
    ],
  },
  finansEvrak: {
    baslik: 'Finans evrakları',
    adimlar: [
      { metin: 'Kasa, banka, çek-senet bordroları ve toplu fişler burada listelenir. Her evrak çift taraflıdır: toplam borç toplam alacağa eşittir.' },
      { metin: 'Yeni evrak grubundan evrak türünü seçin. Cari satırları cari hesaba, kasa ve banka satırları hesap hareketlerine kendiliğinden yazılır.', hedef: '.islemler' },
      { metin: 'Evrak silinmez: İptal et, ters kayıtlı bir iptal evrakı oluşturur. Çek/senet bordroları ters bordroyla düzeltilir.' },
    ],
  },
  finansYeni: {
    baslik: 'Finans evrakı girişi',
    adimlar: [
      { metin: 'Üstteki sekmelerden evrak türünü değiştirebilirsiniz. Cari ve hesabı seçince bakiyeleri altta görünür.' },
      { metin: 'Çek girişinde her çek ve senet ayrı satırdır; vade ve seri numarasıyla portföye girer. Çıkış, tahsil ve ödeme bordrolarında portföyden işaretleyerek seçersiniz.' },
      { metin: 'F2 kaydeder; kayıttan sonra evrak numarası verilir ve makbuz ekranı açılır.' },
    ],
  },
  ceksenet: {
    baslik: 'Çek ve senetler',
    adimlar: [
      { metin: 'Müşterilerden aldığınız ve tedarikçilere verdiğiniz çek ve senetler vade sırasıyla listelenir.', hedef: '.ozet-serit' },
      { metin: 'Portföydeki çeki tahsil bordrosuyla bankaya, çıkış bordrosuyla tedarikçiye ciro edersiniz. Firma çekleri ödeme bordrosuyla kapanır.', hedef: '.islemler' },
    ],
  },
  carivadeli: {
    baslik: 'Cari vadeli hareketler',
    adimlar: [
      { metin: 'Üstteki yaşlandırma tablosu açık alacak ve borçları vade dilimlerine böler.', hedef: '.yaslandirma' },
      { metin: 'Listede her açık belge, açık kalan tutarı ve gecikme günüyle var. Ödemeler en eski vadeli belgeyi önce kapatır.' },
    ],
  },
  babs: {
    baslik: 'Ba-Bs izleme',
    adimlar: [
      { metin: 'Faturalarınızdan aylık Ba (alış) ve Bs (satış) toplamları cari bazında çıkarılır. Eşiği değiştirerek listeyi daraltabilirsiniz.', hedef: '.filtre' },
      { metin: 'Ba-Bs formlarının GİB\'e verilmesi kaldırıldı; bu liste karşı firmalarla mutabakat içindir.' },
    ],
  },
  carihizli: {
    baslik: 'Hızlı cari',
    adimlar: [{ metin: 'Unvanı yazıp Enter\'a basın; kod otomatik verilir ve form yeni kayda hazırlanır. Cari adayı ve perakende cariyi de buradan açarsınız.' }],
  },
  cariDetay: {
    baslik: 'Cari ekstresi',
    adimlar: [
      { metin: 'Üstteki künyede carinin kodu, vergi bilgileri, iletişimi ve fiyat grubu; altındaki şeritte bakiye, toplam borç, alacak ve risk limiti var.', hedef: '.form-kunye' },
      { metin: 'Hesap hareketleri faturaları, ödemeleri ve tahsilatları tarih sırasıyla, yürüyen bakiyeyle listeler.' },
      { metin: 'Soldaki İşlemler grubunda Hareket ekle (Ins) ile tahsilat, ödeme ya da açılış kaydı girersiniz; Cari ekstresi Alt+H, listeye dönüş Esc. Satış faturaları buraya kendiliğinden düşer.', hedef: '.islemler' },
      { metin: 'Pasife al, bakiyesi sıfır ve açık siparişi olmayan cariyi kullanımdan kaldırır. Bakiye varsa önce tahsilat, ödeme ya da düzeltme fişiyle sıfıra çekin.' },
    ],
  },
  teklifler: {
    baslik: 'Satış teklifleri',
    adimlar: [
      { metin: 'Teklifler ekranında müşterilerinize verdiğiniz fiyat tekliflerini izlersiniz. Üstteki özet açık tutarı ve kazanma oranını gösterir.', hedef: '.ozet-serit' },
      { metin: 'Açık, siparişe dönen ve reddedilen teklifler arasında üstteki sekmelerle geçin.', hedef: '.serit-sag' },
      { metin: 'Soldaki panel üç gruptur, başlığa tıklayınca açılır kapanır: İşlemler, Silme işlemleri ve Yardımcı işlemler. Önce listeden satırı seçin, sonra işlemi seçin. Siparişe dönüştür aynı fiyatlarla onaylı satış siparişi açar.', hedef: '.islemler' },
      { metin: 'Alttaki panel seçili teklifin satırlarını gösterir; e-postayla göndermek için teklifi açın.', hedef: '.depo-alt' },
    ],
  },
  teklifDetay: {
    baslik: 'Teklif detayı',
    adimlar: [
      { metin: 'Teklifin hangi aşamada olduğunu bu çizgi gösterir: hazırlandı, gönderildi, siparişe döndü ya da reddedildi.', hedef: '.akis' },
      { metin: 'E-postayla gönder, teklifi carinin kayıtlı e-posta adresine yollar; mesajı düzenleyip önizleyebilirsiniz. Müşteri yanıtlayınca e-posta size gelir.', hedef: '.islemler' },
      { metin: 'Müşteri kabul edince Siparişe dönüştür deyin: aynı fiyatlarla onaylı satış siparişi açılır ve sevkiyat oradan devam eder.' },
    ],
  },
  siparisler: {
    baslik: 'Siparişler',
    adimlar: [
      { metin: 'Siparişler ekranında satış ve satınalma siparişlerinizi yönetirsiniz; üstteki sekmelerle türler arasında geçin.', hedef: '.serit-sag' },
      { metin: 'Soldaki panel üç gruptur, başlığa tıklayınca açılır kapanır: İşlemler, Silme işlemleri ve Yardımcı işlemler. Önce listeden satırı seçin, sonra işlemi seçin. Yeni sipariş Ins, Aç F4; Onayla ve İptal et doğrudan listeden yapılır.', hedef: '.islemler' },
      { metin: 'Başlıkların altındaki kutuya yazarak süzersiniz; huniden aynı sütunda birden çok değer seçebilirsiniz. Sütunlar düğmesiyle sütun ekleyip çıkarırsınız. Ok tuşlarıyla gezinir, çift tık ya da Enter ile açarsınız.', hedef: 'tr.suzgec' },
      { metin: 'Alttaki panel seçili siparişin satırlarını, teslim edilen ve kalan miktarlarla gösterir.', hedef: '.depo-alt' },
    ],
  },
  siparisDetay: {
    baslik: 'Sipariş detayı',
    adimlar: [
      { metin: 'Siparişin hangi aşamada olduğunu bu çizgi gösterir: taslak, onaylandı, kısmi teslim, tamamlandı.', hedef: '.akis' },
      { metin: 'Önce Onayla. Satışta Sevkiyat planla ile depoya toplama işi açılır; İrsaliye oluştur ise toplama ve araç adımı olmadan irsaliye keser ve stoktan düşer. Satınalmada Mal kabul irsaliyesi ile stoğa girer.', hedef: '.islemler' },
      { metin: 'Siparişi parça parça teslim edebilirsiniz; her teslimat ayrı bir irsaliye olur ve aşağıdaki İrsaliyeler listesinde görünür.' },
      { metin: 'İrsaliyesi kesilmiş ama faturalanmamış miktarlar için Faturala düğmesi çıkar. Fatura açık irsaliyeleri kapatır ve cari hesaba kendiliğinden işlenir.' },
    ],
  },
  wms: {
    baslik: 'Depo yönetimi (WMS)',
    adimlar: [
      { metin: 'Depo yönetimi stoğu raf gözü seviyesinde izler. Üstten çalıştığınız depoyu seçin; menüdeki Lokasyonlar ekranında koridor, raf ve gözleri tanımlarsınız.' },
      { metin: 'Mal kabul ürünleri lot ve son kullanma tarihiyle kabul alanına alır ve yerleştirme görevi açar. Görevler el terminali gibi barkod okutarak tamamlanır.' },
      { metin: 'Sevkiyatlar toplama dalgasıyla FEFO kuralına göre gözlerden toplanır ve sevk alanına konur; araç yola çıkınca sevk alanından düşer.' },
      { metin: 'Sayım görevindeki farklar onaylanınca stok sayım evrakı ve muhasebe kaydı kendiliğinden oluşur.' },
    ],
  },
  tms: {
    baslik: 'Taşıma yönetimi (TMS)',
    adimlar: [
      { metin: 'Takip panosu yoldaki seferleri, bugünün planını ve belgesi yaklaşan araç ile şoförleri gösterir.' },
      { metin: 'Sefer planla ekranında toplanmış sevkiyatları seçip araca atarsınız; kapasite, rota ve tahmini navlun anında hesaplanır.' },
      { metin: 'Sefer yola çıkınca tüm sevkiyatlar yola çıkar ve irsaliyeleri kesilir. Her durakta teslim kaydedilir, sefer kapanınca maliyet sevkiyatlara dağıtılır.' },
    ],
  },
  uretim: {
    baslik: 'Üretim',
    adimlar: [
      { metin: 'Üretim reçetesi, bir mamulün hangi malzemelerden ne kadar tüketilerek üretildiğini tanımlar. Tolerans yüzdesi ve sabit tüketim satır bazında girilir.' },
      { metin: 'Üretim fişi reçeteden açılır: miktarı, depoları, parti numarasını ve son kullanma tarihini belirlersiniz. İhtiyaç listesi eksik malzemeyi önceden gösterir.', hedef: '.islemler' },
      { metin: 'Üretim kaydı girişinde her tartım ya da adet bir kayıttır ve GS1 karekodlu etiketi basılır. Palet için taşıyıcı açarsanız SSCC etiketi de çıkar.' },
      { metin: 'Fiş tamamlanınca malzemeler FEFO ile stoktan düşer, mamul üretim maliyetiyle lot ve SKT bilgisiyle stoğa girer, muhasebe fişi kendiliğinden kesilir.' },
    ],
  },
  uretimKayit: {
    baslik: 'Üretim kaydı girişi',
    adimlar: [
      { metin: 'Üstten üretim fişini seçin. Planlanan, üretilen ve kalan miktar sayaçlarda görünür.' },
      { metin: 'Kg bazlı reçetede brüt tartımı ve darayı girin, net ağırlık etikete (310n) yazılır. Adetli üründe kayıt başına miktar ve etiket adedini girin.' },
      { metin: 'F2 ya da Enter kaydı alır ve etiketi yazdırır. Etiket GTIN, üretim tarihi, son kullanma, parti ve seri numarasını GS1 DataMatrix karekodla taşır.' },
    ],
  },
  sevkiyat: {
    baslik: 'Sevkiyat panosu',
    adimlar: [
      { metin: 'Sevkiyat panosu depodan çıkan her işi dört aşamada gösterir: Planlandı, Toplandı, Yolda ve Teslim edildi.', hedef: '.pano' },
      { metin: 'Bu kutular bugünün planını, toplanmayı bekleyenleri, yoldaki araçları ve gönderilecek e-İrsaliyeleri sayar.', hedef: '.rakamlar' },
      { metin: 'Bir karta tıklayınca sevkiyat açılır: orada toplar, araca yükleyip yola çıkarır, irsaliyeyi gönderir ve teslimi kaydedersiniz.', hedef: '.sevk-kart' },
      { metin: 'Üstteki sekmelerden depo için birleşik Toplama listesine ve Araçlar\'a geçebilirsiniz. Yeni sevkiyat satış siparişinden planlanır.', hedef: '.secmeli.sekme' },
    ],
  },
  sevkiyatToplama: {
    baslik: 'Toplama listesi',
    adimlar: [
      { metin: 'Toplama listesi bekleyen tüm sevkiyatların ürünlerini birleştirir; depocu her rafa bir kez gider.', hedef: '.toplama' },
      { metin: 'Satırlar raf/reyon koduna göre yürüme sırasıyla dizilir. Raf kodunu stok kartındaki Raf/reyon alanından alırım.', hedef: '.raf' },
      { metin: 'Dağılım sütunu hangi sevkiyata kaç adet ayıracağınızı gösterir. Yazdır düğmesiyle kâğıda da dökebilirsiniz.' },
    ],
  },
  sevkiyatAraclar: {
    baslik: 'Araçlar',
    adimlar: [
      { metin: 'Dağıtım araçlarınızı ve şoförlerini burada tutarsınız. Plaka ve şoför bilgisi irsaliyeye yazılır.' },
      { metin: 'e-İrsaliye için şoförün T.C. kimlik numarası zorunludur; eksikse yola çıkışta sizi uyarırım.', hedef: '.baslik' },
    ],
  },
  sevkiyatDetay: {
    baslik: 'Sevkiyat',
    adimlar: [
      { metin: 'Sevkiyatın aşamasını bu çizgi gösterir. Stok yalnızca araç yola çıktığında düşer.', hedef: '.akis' },
      { metin: 'Toplarken barkodu buraya okutun; her okutma ilgili satırı bir artırır. Yanlış ürünü okutursanız hemen söylerim.', hedef: '.barkod-okut' },
      { metin: 'Toplamayı bitirince Yola çıkar ile araç ve şoförü seçin. O an irsaliye numarası verilir ve stoktan düşülür.', hedef: '.islemler' },
      { metin: 'Alıcı e-İrsaliye kullanıyorsa irsaliyeyi buradan entegratöre (EDM ya da İzibiz) gönderirsiniz. Teslimde teslim alan kişiyi yazıp sevkiyatı kapatın.' },
    ],
  },
  irsaliyeler: {
    baslik: 'İrsaliyeler',
    adimlar: [
      { metin: 'İrsaliyeler ekranında siparişlerden kesilen sevk ve mal kabul irsaliyelerinin hepsini görürsünüz. Sekmeler satış/alış ve fatura durumunu seçer.', hedef: '.serit-sag' },
      { metin: 'Özet, faturalanmayı bekleyen irsaliye sayısını ve tutarını gösterir. Ay sonunda boş kalmasına dikkat edin.', hedef: '.ozet-serit' },
      { metin: 'Aynı carinin birden çok irsaliyesini Seç sütunundan işaretleyip Seçilenleri faturala ile tek faturada birleştirebilirsiniz.', hedef: '.islemler' },
      { metin: 'Alttaki panel seçili irsaliyenin satırlarını ve faturalanan miktarı gösterir; en altta tarih aralığı verirsiniz.', hedef: '.depo-alt' },
    ],
  },
  irsaliyeDetay: {
    baslik: 'İrsaliye',
    adimlar: [
      { metin: 'Bu bant irsaliyenin fatura durumunu gösterir: faturalanmadı, kısmen faturalandı ya da faturalandı.', hedef: '.durum-bandi' },
      { metin: 'Faturala ile irsaliyeyi faturaya çevirin. Yazdır kâğıt irsaliye çıkarır, XML e-İrsaliye dosyasını indirir.', hedef: '.islemler' },
      { metin: 'Faturalanmamış ve sevkiyattan gelmeyen irsaliyeyi iptal edebilirsiniz; stok hareketleri geri alınır, sipariş yeniden teslim bekler.' },
      { metin: 'Aşağıda sipariş, depo, araç bilgileri, satırlar ve bu irsaliyeden kesilen faturalar yer alır.', hedef: '.irs-taraflar' },
    ],
  },
  faturalar: {
    baslik: 'Faturalar',
    adimlar: [
      { metin: "Faturalar ekranında satış ve alış faturalarınızı görürsünüz. Özet bu ayın tutarını, KDV'sini ve gönderim bekleyenleri sayar.", hedef: '.ozet-serit' },
      { metin: "Soldaki panel üç gruptur, başlığa tıklayınca açılır kapanır: İşlemler, Silme işlemleri ve Yardımcı işlemler. Önce listeden satırı seçin, sonra işlemi seçin. Entegratöre gönder seçili e-Fatura ya da e-Arşivi EDM / İzibiz'e yollar; Fatura ayarları Yardımcı işlemlerde.", hedef: '.islemler' },
      { metin: 'Başlıkların altındaki kutuya yazarak süzersiniz; huniden aynı sütunda birden çok değer seçebilirsiniz. Sütunlar düğmesiyle sütun ekleyip çıkarırsınız. Ok tuşlarıyla gezinir, çift tık ya da Enter ile açarsınız.', hedef: 'tr.suzgec' },
      { metin: 'Alttaki panel seçili faturanın satırlarını ve entegratör mesajını gösterir.', hedef: '.depo-alt' },
    ],
  },
  faturaDetay: {
    baslik: 'Fatura detayı',
    adimlar: [
      { metin: 'Bu bant faturanın entegratördeki durumunu gösterir: kesildi, gönderildi, kabul, red ya da hata.', hedef: '.durum-bandi' },
      { metin: 'Entegratöre gönder, Durumu sorgula ve XML indir düğmeleri burada.', hedef: '.islemler' },
      { metin: 'Alıcı e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv olarak gider. Satırlar ve KDV dökümü aşağıdadır.' },
    ],
  },
  stokkartlari: {
    baslik: 'Stok listesi',
    adimlar: [
      { metin: 'Stok listesindesiniz. Tüm stok kartlarınız miktar, birim, KDV ve fiyatlarıyla tek ızgarada.' },
      { metin: 'Sekmelerle stok listesi, stok durumu, stok evrakları, stok ekstresi ve fiyat grupları arasında geçersiniz.', hedef: '.secmeli.sekme' },
      { metin: 'Soldaki panel üç gruptur, başlığa tıklayınca açılıp kapanır. İşlemler: Yeni (Ins), Aç (F4), Kopyala (F6), Stok hareketleri (Alt+H), Giriş/Çıkış evrakı, Tazele (F5). Silme işlemleri: Pasife al / Aktifleştir (Shift+A) ve Sil (Ctrl+Del); hareketi olmayan stok silinir, sıfıra çekilmiş stok pasife alınır. Yardımcı işlemler: fiyat grupları, depo stok durumu, evraklar ve envanter.', hedef: '.islemler' },
      { metin: 'Sütunlar düğmesiyle istemediğiniz sütunu (ör. Marka) gizler, Barkod, Alt kategori, Raf/reyon gibi sütunları ekler ve sırasını değiştirirsiniz. Seçiminiz hatırlanır.', hedef: '.sutun-dugme' },
      { metin: 'Başlıkların altındaki kutuya yazarak süzersiniz. Yanındaki huniden aynı sütunda birden çok değer seçebilirsiniz; ör. Hesap türünde hem Ticari mal hem Mamul. Etkin süzgeçler üstte görünür. Ok tuşlarıyla gezinir, Enter ya da çift tıkla kartı açarsınız.', hedef: 'tr.suzgec' },
      { metin: 'Alttaki panel seçili stoğun depo depo miktarlarını ve kritik durumunu gösterir. En alttaki kutularla pasif kartları listeye katar ya da depo panelini gizlersiniz.', hedef: '.depo-alt' },
    ],
  },
  urunKarti: {
    baslik: 'Stok kartı',
    adimlar: [
      { metin: 'Bu bir stok kartı. Kod, ad, ana birim ve barkod üstte; ayrıntılar sekmelerde.', hedef: '.kart-ust' },
      { metin: 'Soldaki İşlemler menüsü: Kaydet (F2), Vazgeç (Esc), Kopyala, Barkod üret ve Stok hareketleri.', hedef: '.islemler' },
      { metin: 'Sekmeler: genel bilgiler, birim ve barkodlar, fiyat bilgileri (satış, alış, maliyet ve fiyat grupları), depolar, boyutlu malzeme, karma koli, e-ticaret, tedarikçiler ve dökümanlar. Alt + 1…9 ile geçebilirsiniz.', hedef: '.kart-sekmeler' },
      { metin: 'Merkezin ortak kartında franchise yalnızca kendi fiyat, depo ve tedarikçisini düzenler. Değişiklik yapınca altta kaydet çubuğu çıkar.' },
    ],
  },
  fiyatgruplari: {
    baslik: 'Fiyat grupları',
    adimlar: [
      { metin: 'Fiyat grupları ekranındasınız. Bayi, toptan, personel gibi gruplar açıp her gruba ayrı fiyat verebilirsiniz.' },
      { metin: 'Satış grupları müşterilere, alış grupları tedarikçilere uygulanır. Cari ve ürün sayısı grubun ne kadar kullanıldığını gösterir.', hedef: '.panel table' },
      { metin: 'Carilere uygula ile grubu istediğiniz carilere tek seferde verirsiniz. Siparişte önce carinin grup fiyatı, yoksa genel fiyat gelir.', hedef: 'td.satir-islem' },
      { metin: 'Grubun ürün fiyatlarını stok kartındaki Fiyat bilgileri sekmesinden girersiniz; miktar kademesi ve tarih aralığı da verebilirsiniz.' },
    ],
  },
  stokevraklari: {
    baslik: 'Stok evrakları',
    adimlar: [
      { metin: 'Giriş, çıkış, fire, sayım, transfer ve açılış evrakları; sipariş ve sevkiyat hareketleri de burada listelenir.' },
      { metin: 'Soldaki panel üç gruptur, başlığa tıklayınca açılır kapanır: İşlemler, Silme işlemleri ve Yardımcı işlemler. Önce listeden satırı seçin, sonra işlemi seçin. Yeni evrak türlerinden birini seçin; Sil (Ctrl+Del) evrakı ve hareketlerini kaldırır.', hedef: '.islemler' },
      { metin: 'Başlıkların altındaki kutuya yazarak süzersiniz; huniden aynı sütunda birden çok değer seçebilirsiniz. Sütunlar düğmesiyle sütun ekleyip çıkarırsınız. Ok tuşlarıyla gezinir, çift tık ya da Enter ile açarsınız.', hedef: 'tr.suzgec' },
      { metin: 'Alttaki panel seçili evrakın satırlarını gösterir; en altta tarih aralığı verirsiniz.', hedef: '.depo-alt' },
    ],
  },
  evrak: {
    baslik: 'Stok evrakı',
    adimlar: [
      { metin: 'Bu bir stok evrakı. Üstte tür, tarih, depo ve belge numarası var.', hedef: '.form-kunye' },
      { metin: 'Satırlara stok seçip miktar yazın. Barkod ya da stok kodu okutursanız satır kendiliğinden eklenir.', hedef: '.barkod-okut' },
      { metin: 'Depoda sütunu seçili depodaki güncel miktarı gösterir. Kaydederken stok eksiye düşecekse uyarırım.' },
      { metin: 'Soldaki panelde Kaydet (F2), Satır ekle (Ins), Yazdır ve Listeye dön (Esc) var. Evrakı sil (Ctrl+Del) evrakı ve tüm hareketlerini kaldırır. Kaydetmeden çıkarsanız sayfada onay sorulur.', hedef: '.islemler' },
    ],
  },
  yonetim: {
    baslik: 'Yönetim',
    adimlar: [
      { metin: 'Yönetim ekranı firmanın finansal resmini tek sayfada verir: alacak, borç, fark, stok değeri ve net durum.', hedef: '.yonetim-kpi' },
      { metin: 'USD kuru yazarsanız tüm tutarların dolar karşılığı da görünür; kur bu tarayıcıda hatırlanır.', hedef: '.yonetim-ust' },
      { metin: 'Alacaklarımız ve Borçlarımız tabloları müşteri, tedarikçi ve avansları ayrı gösterir. Ayrıntılar bölümünde her cari tek tek listelenir; tıklayınca ekstresi açılır.', hedef: '.ab-tablolar' },
      { metin: 'Dönem karşılaştırması bu ayı geçen ayla kıyaslar; vade yaşlandırması açık bakiyelerin kaç gündür beklediğini gösterir.', hedef: '.yonetim-iki' },
      { metin: 'Bekleyen işler: açık ve geciken siparişler, sevkiyatlar, e-Fatura sorunları, kritik ve eksi stoklar. Kutuya tıklayınca ilgili ekrana gidersiniz.', hedef: '.is-kutulari' },
    ],
  },
  envanter: {
    baslik: 'Stok envanter raporu',
    adimlar: [
      { metin: 'Stok envanter raporu seçtiğiniz tarihteki stok miktarını ve değerini verir. Rapor menüsünde stok, cari ve kendi raporlarınız ayrı gruplarda.', hedef: '.rapor-menu' },
      { metin: 'Soldan envanter tarihini, depoyu, maliyet yöntemini ve süzgeçleri seçin. Ortalama maliyet seçtiğiniz dönemdeki alışların ağırlıklı ortalamasıdır.', hedef: '.rapor-parametre' },
      { metin: 'Çalıştır ya da F5 ile rapor yenilenir; seçimleriniz bir sonraki açılışta hatırlanır.', hedef: '.islemler' },
      { metin: 'Değişim sütunu son alışın ortalamaya göre ne kadar arttığını gösterir. Satıra tıklayınca stoğun ekstresi açılır; Yazdır ile çıktı alırsınız.', hedef: '.rapor-kagit' },
    ],
  },
  stokekstre: {
    baslik: 'Stok ekstresi',
    adimlar: [
      { metin: 'Stok ekstresi bir stoğun tüm hareketlerini tarih sırasıyla, yürüyen bakiyesiyle gösterir.' },
      { metin: 'Stok, depo ve tarih aralığı seçin. Bu ay, Bu yıl, Tümü düğmeleri hızlı seçim yapar.', hedef: '.filtre' },
      { metin: 'Üstte devir, toplam giriş, çıkış ve son bakiye var. Evrak sütunundaki bağlantı hareketin belgesini açar.', hedef: '.ekstre-baslik' },
    ],
  },
  cariekstre: {
    baslik: 'Cari ekstresi',
    adimlar: [
      { metin: 'Cari ekstresi bir carinin borç, alacak ve yürüyen bakiyesini dönem dönem gösterir.' },
      { metin: 'Cariyi ve tarih aralığını seçin; devreden bakiye ilk satırda gelir.', hedef: '.filtre' },
      { metin: 'B borçlu, A alacaklı demek. Yazdır ile ekstreyi müşterinize gönderebilirsiniz.', hedef: '.ekstre-baslik' },
    ],
  },
  carihareketler: {
    baslik: 'Cari hareketleri',
    adimlar: [
      { metin: 'Tüm carilerin hareketleri tek listede: fatura, tahsilat, ödeme ve açılış kayıtları.' },
      { metin: 'Cari, belge türü, tarih ya da açıklamayla süzün.', hedef: '.filtre' },
      { metin: 'Bir satıra tıklayınca o carinin ekstresi açılır.' },
    ],
  },
  stok: {
    baslik: 'Stok durumu ve hareketler',
    adimlar: [
      { metin: 'Bu sekme depo bazında anlık stok miktarlarını ve son hareketleri gösterir. Çubuk, kritik seviyeye ne kadar yakın olduğunuzu anlatır.' },
      { metin: 'Stok hareketi ile giriş, çıkış, fire ya da sayım farkı girersiniz; transfer ile depolar arası aktarım yaparsınız.', hedef: '.islemler' },
      { metin: 'Depo seçerek listeyi süzün.', hedef: '.filtre' },
    ],
  },
  depolar: {
    baslik: 'Depolar',
    adimlar: [
      { metin: 'Merkez depo, şube mutfakları ve soğuk odalar.' },
      { metin: 'Soldaki panel üç gruptur, başlığa tıklayınca açılır kapanır: İşlemler, Silme işlemleri ve Yardımcı işlemler. Önce listeden satırı seçin, sonra işlemi seçin. Yeni depo Ins; Depo stoğu F4 o deponun stok durumunu açar.', hedef: '.islemler' },
      { metin: 'Alttaki panel seçili depodaki ürünleri ve kritik durumunu gösterir.', hedef: '.depo-alt' },
    ],
  },
  raporlar: {
    baslik: 'Raporlar',
    adimlar: [
      { metin: 'Rapor tasarımcısına hoş geldiniz. Kendi raporunuzu sürükle bırakla kurarsınız.' },
      { metin: 'Önce veri setini seçin, sonra soldaki alanları sürükleyin.', hedef: '.alanlar' },
      { metin: 'Alanları Satırlar, Sütunlar ve Değerler kutularına bırakın; rapor anında oluşur.', hedef: '.bolgeler' },
      { metin: 'Sonuç tablo, çubuk ya da çizgi grafik olarak burada görünür.', hedef: '.sonuc' },
      { metin: 'Kayıtlı ve hazır raporlar kitaplıkta durur. Raporunuzu kaydedip ağ genelinde paylaşabilirsiniz.', hedef: '.kitaplik' },
    ],
  },
  aktarim: {
    baslik: 'Veri aktarımı',
    adimlar: [
      { metin: 'Logo, Mikro, Netsis ya da başka bir programdan aldığınız Excel/CSV dosyasıyla cari ve stok kartlarını içeri alırsınız.' },
      { metin: 'Önce neyi aktaracağınızı seçin, sonra dosyayı yükleyin. Sütunları ben eşleştiririm; siz kontrol edersiniz.', hedef: '.adim' },
      { metin: 'Kaydetmeden önce hangi satırların ekleneceğini ve hangilerinin hatalı olduğunu gösteririm. Eşleştirmeyi şablon olarak saklayabilirsiniz.' },
    ],
  },
  stokTanim: {
    baslik: 'Stok tanım listeleri',
    adimlar: [
      { metin: 'Üstteki şerit Desen\'deki Stok menüsüdür: Tanımlar, Hesaplar ve Evrak listesi grupları. Sağdaki okla küçültebilirsiniz.', hedef: '.serit-menu' },
      { metin: 'Marka, sezon, kategori, ÖTV ve indirim grupları, boyut, asorti, sevkiyat rutları gibi listeler hep bu düzendedir: Yeni Ins, Düzenle F4, Pasife al Shift+A, Sil Ctrl+Del.', hedef: '.islemler' },
      { metin: 'Marka ve kategorilerde Kart sayısı sütunu kaç stokta kullanıldığını gösterir. Kullanılan tanım silinmez; adını değiştirirseniz kartlarınız da yeni ada geçer.', hedef: '.izgara-panel' },
    ],
  },
  stokParti: {
    baslik: 'Parti takibi',
    adimlar: [
      { metin: 'Lot numarasıyla giren her parti depo depo ve son kullanma tarihiyle burada izlenir. Özet SKT\'si yaklaşan ve geçen partileri sayar.', hedef: '.ozet-serit' },
      { metin: 'Parti toplu işlemde partileri işaretleyip tek tıkla fire, çıkış ya da transfer evrakı açarsınız; lot ve SKT satıra kendiliğinden gelir.', hedef: '.islemler' },
    ],
  },
  analiz: {
    baslik: 'Mali analiz raporu',
    adimlar: [
      { metin: 'Soldaki parametrelerle son hareket tarihini, maliyet yöntemini, döviz türünü ve kurları seçip Çalıştır (F5) ile raporu alırsınız.', hedef: '.rapor-parametre' },
      { metin: 'Üstte toplam varlık, toplam borç ve net durum var. Net durum varlıklardan borçların düşülmesiyle bulunur.', hedef: '.mali-ozet' },
      { metin: '"oto" işaretli kalemler cari, fatura ve stok kayıtlarından hesaplanır. Kasa, banka, çek gibi kalemlere satıra tıklayıp tutar girersiniz.', hedef: '.mali-tablolar' },
    ],
  },
  analizKalem: {
    baslik: 'Elle girilen değerler',
    adimlar: [
      { metin: 'Kayıtlardan hesaplanamayan kalemlerin güncel tutarlarını buraya yazıp F2 ile kaydedersiniz. Otomatik kalemlere yazılan tutar düzeltme olarak eklenir.', hedef: '.mali-tablolar' },
    ],
  },
  maliyet: {
    baslik: 'Maliyet analizi',
    adimlar: [
      { metin: 'Dönemi ve gerekirse maliyet yöntemini seçip Çalıştır (F5) ile satılan malın maliyetini, brüt kârı ve marjı alırsınız.', hedef: '.rapor-parametre' },
      { metin: 'Yöntem karşılaştırması aynı satışların her yöntemle kârını gösterir; bir satıra tıklayınca rapor o yöntemle yeniden çalışır.', hedef: '.maliyet-yontemler' },
      { metin: 'Bir ürüne tıklayınca maliyetin hangi alışlardan, reçeteden, fire ve gider payından oluştuğu açılır.', hedef: '.maliyet-tablo' },
    ],
  },
  maliyetAyar: {
    baslik: 'Maliyet hesaplama ayarları',
    adimlar: [
      { metin: 'Maliyet yöntemini, reçete kullanımını, fire ve gider paylarını burada belirleyip F2 ile kaydedersiniz.', hedef: '.maliyet-ayar' },
    ],
  },
  stokListeEk: {
    baslik: 'Stok listeleri',
    adimlar: [
      { metin: 'Bu ekran stok menüsünün listelerinden biridir. Başlık altındaki kutularla süzer, Sütunlar düğmesiyle sütun seçersiniz.', hedef: '.izgara-panel' },
      { metin: 'Soldaki panelde ekrana özgü işlemler ve ilgili ekranlara kısayollar var.', hedef: '.islemler' },
    ],
  },
};

/** Adres (hash) değerinden tanıtım anahtarı. */
export function ekranAnahtari(rota: string): string {
  if (rota.startsWith('urun-')) return 'urunKarti';
  if (rota.startsWith('siparis-')) return 'siparisDetay';
  if (rota.startsWith('teklif-')) return 'teklifDetay';
  if (rota.startsWith('fatura-')) return 'faturaDetay';
  if (rota.startsWith('irsaliye-')) return 'irsaliyeDetay';
  if (rota.startsWith('cari-') || rota.startsWith('carikart-')) return 'cariDetay';
  if (rota.startsWith('cariler-')) return 'cariler';
  if (rota.startsWith('finanshesap-')) return 'finansHesap';
  if (rota.startsWith('finansevrak') || rota.startsWith('finanshareket')) return 'finansEvrak';
  if (rota.startsWith('finansyeni-')) return 'finansYeni';
  if (rota.startsWith('finansekstre')) return 'finansHesap';
  if (rota.startsWith('ceksenet')) return 'ceksenet';
  if (rota.startsWith('sevk-')) return 'sevkiyatDetay';
  if (rota === 'sevkiyat-toplama') return 'sevkiyatToplama';
  if (rota === 'sevkiyat-araclar') return 'sevkiyatAraclar';
  if (rota === 'urunler' || rota.startsWith('stokkartlari')) return 'stokkartlari';
  if (rota.startsWith('stoktanim-')) return 'stokTanim';
  if (rota.startsWith('stokpartiler')) return 'stokParti';
  if (['stokhareketleri', 'stokhareketleri-parti', 'fiyatlistesi-satis', 'fiyatlistesi-alis', 'stokeslestirme', 'stokeslestirme-analiz', 'birimtanimlari', 'stoktoplu', 'stokhizli'].includes(rota)) return 'stokListeEk';
  if (rota.startsWith('evrak-')) return 'evrak';
  if (rota === 'stokevraklari') return 'stokevraklari';
  if (rota === 'rapor-envanter') return 'envanter';
  if (rota.startsWith('stokekstre') || rota.startsWith('rapor-stokekstre')) return 'stokekstre';
  if (rota.startsWith('cariekstre') || rota.startsWith('rapor-cariekstre')) return 'cariekstre';
  if (rota.startsWith('stok')) return 'stok';
  if (rota === 'wms' || rota.startsWith('wms-')) return 'wms';
  if (rota === 'tms' || rota.startsWith('tms-')) return 'tms';
  if (rota === 'uretim-kayit' || rota.startsWith('uretim-kayit-')) return 'uretimKayit';
  if (rota === 'uretim' || rota.startsWith('uretim-')) return 'uretim';
  if (rota === 'analiz-kalemler') return 'analizKalem';
  if (rota === 'analiz-maliyet') return 'maliyet';
  if (rota === 'analiz-maliyetayar') return 'maliyetAyar';
  return EKRANLAR[rota] ? rota : 'panel';
}
