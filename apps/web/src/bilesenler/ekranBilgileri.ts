/** WM'nin ekran tanıtımları. `hedef` verilen adımda o öğe vurgulanır. */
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
    baslik: 'Cariler',
    adimlar: [
      { metin: 'Cariler ekranı müşteri ve tedarikçilerinizin listesidir. Bakiye sütunu kimden alacaklı, kime borçlu olduğunuzu gösterir.' },
      { metin: 'Sütunlar düğmesiyle istemediğiniz sütunu gizler, vergi dairesi, e-posta, ilçe, risk limiti gibi sütunları ekler ve sıralarsınız. Seçiminiz hatırlanır.', hedef: '.sutun-dugme' },
      { metin: 'Sütun altındaki kutuya yazarak süzün; huniden aynı sütunda birden çok değer seçebilirsiniz, ör. İl sütununda hem İstanbul hem Ankara. Aktif kutusu pasif carileri de gösterir.', hedef: 'tr.suzgec' },
      { metin: 'Yeni cari düğmesiyle kart açarsınız. Cari e-Fatura mükellefiyse kartta işaretleyin; faturayı ona göre keserim.', hedef: '.baslik .dugmeler' },
      { metin: 'Bir satıra tıklayınca cari ekstresi açılır: tüm borç, alacak ve yürüyen bakiye orada.' },
    ],
  },
  cariDetay: {
    baslik: 'Cari ekstresi',
    adimlar: [
      { metin: 'Bu ekran carinin ekstresidir. Faturalar, ödemeler ve tahsilatlar tarih sırasıyla, yürüyen bakiyeyle listelenir.' },
      { metin: 'Hareket ekle ile tahsilat, ödeme ya da açılış kaydı girersiniz. Satış faturaları buraya kendiliğinden düşer.', hedef: '.baslik .dugmeler' },
      { metin: 'Pasife al, bakiyesi sıfır ve açık siparişi olmayan cariyi kullanımdan kaldırır. Bakiye varsa önce tahsilat, ödeme ya da düzeltme fişiyle sıfıra çekin.' },
    ],
  },
  teklifler: {
    baslik: 'Satış teklifleri',
    adimlar: [
      { metin: 'Teklifler ekranında müşterilerinize verdiğiniz fiyat tekliflerini izlersiniz.' },
      { metin: 'Yeni teklif ile müşteri, ürünler ve geçerlilik tarihini girin. Fiyat carinin fiyat grubundan kendiliğinden gelir.', hedef: '.baslik .dugmeler' },
      { metin: 'Bu kutular açık tekliflerin tutarını, bu ay siparişe dönenleri ve kazanma oranınızı gösterir.', hedef: '.rakamlar' },
      { metin: 'Açık, siparişe dönen ve reddedilen teklifler arasında geçin ya da numara ve müşteriyle arayın.', hedef: '.teklif-arac' },
    ],
  },
  teklifDetay: {
    baslik: 'Teklif detayı',
    adimlar: [
      { metin: 'Teklifin hangi aşamada olduğunu bu çizgi gösterir: hazırlandı, gönderildi, siparişe döndü ya da reddedildi.', hedef: '.akis' },
      { metin: 'E-postayla gönder, teklifi carinin kayıtlı e-posta adresine yollar; mesajı düzenleyip önizleyebilirsiniz. Müşteri yanıtlayınca e-posta size gelir.', hedef: '.baslik .dugmeler' },
      { metin: 'Müşteri kabul edince Onayla, siparişe dönüştür deyin: aynı fiyatlarla onaylı satış siparişi açılır ve sevkiyat oradan devam eder.' },
    ],
  },
  siparisler: {
    baslik: 'Siparişler',
    adimlar: [
      { metin: 'Siparişler ekranında satış ve satınalma siparişlerinizi yönetirsiniz.' },
      { metin: 'Bu sekmelerle satış ve satınalma siparişleri arasında geçin.', hedef: '.secmeli.sekme' },
      { metin: 'Yeni sipariş düğmesiyle cari, depo ve satırları girerek sipariş açarsınız. Taslak olarak kaydedilir.', hedef: '.baslik .dugmeler' },
      { metin: 'Bir siparişe tıklayınca detayı açılır: onaylama, sevk ya da mal kabul ve faturalama oradan yapılır.' },
    ],
  },
  siparisDetay: {
    baslik: 'Sipariş detayı',
    adimlar: [
      { metin: 'Siparişin hangi aşamada olduğunu bu çizgi gösterir: taslak, onaylandı, kısmi teslim, tamamlandı.', hedef: '.akis' },
      { metin: 'Önce Onayla. Satışta Sevkiyat planla ile depoya toplama işi açılır; İrsaliye oluştur ise toplama ve araç adımı olmadan irsaliye keser ve stoktan düşer. Satınalmada Mal kabul irsaliyesi ile stoğa girer.', hedef: '.baslik .dugmeler' },
      { metin: 'Siparişi parça parça teslim edebilirsiniz; her teslimat ayrı bir irsaliye olur ve aşağıdaki İrsaliyeler listesinde görünür.' },
      { metin: 'İrsaliyesi kesilmiş ama faturalanmamış miktarlar için Faturala düğmesi çıkar. Fatura açık irsaliyeleri kapatır ve cari hesaba kendiliğinden işlenir.' },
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
      { metin: 'Toplamayı bitirince Yola çıkar ile araç ve şoförü seçin. O an irsaliye numarası verilir ve stoktan düşülür.', hedef: '.baslik .dugmeler' },
      { metin: 'Alıcı e-İrsaliye kullanıyorsa irsaliyeyi buradan entegratöre (EDM ya da İzibiz) gönderirsiniz. Teslimde teslim alan kişiyi yazıp sevkiyatı kapatın.' },
    ],
  },
  irsaliyeler: {
    baslik: 'İrsaliyeler',
    adimlar: [
      { metin: 'İrsaliyeler ekranında siparişlerden kesilen sevk ve mal kabul irsaliyelerinin hepsini görürsünüz. Sevkiyat yola çıkınca da buraya düşer.' },
      { metin: 'Satış ve alış irsaliyeleri ayrı sekmelerde durur.', hedef: '.secmeli.sekme' },
      { metin: 'Bu kutular faturalanmayı bekleyen irsaliye sayısını ve tutarını gösterir. Ay sonunda boş kalmasına dikkat edin.', hedef: '.rakamlar' },
      { metin: 'Fatura durumuna göre süzün, numara, cari, sipariş ya da plaka ile arayın, tarih aralığı verin.', hedef: '.irs-filtre' },
      { metin: 'Aynı carinin birden çok irsaliyesini işaretleyip Seçilenleri faturala ile tek faturada birleştirebilirsiniz. Başka carinin irsaliyesi o an seçilemez.', hedef: '.baslik .dugmeler' },
    ],
  },
  irsaliyeDetay: {
    baslik: 'İrsaliye',
    adimlar: [
      { metin: 'Bu bant irsaliyenin fatura durumunu gösterir: faturalanmadı, kısmen faturalandı ya da faturalandı.', hedef: '.durum-bandi' },
      { metin: 'Faturala ile irsaliyeyi faturaya çevirin. Yazdır kâğıt irsaliye çıkarır, XML e-İrsaliye dosyasını indirir.', hedef: '.baslik .dugmeler' },
      { metin: 'Faturalanmamış ve sevkiyattan gelmeyen irsaliyeyi iptal edebilirsiniz; stok hareketleri geri alınır, sipariş yeniden teslim bekler.' },
      { metin: 'Aşağıda sipariş, depo, araç bilgileri, satırlar ve bu irsaliyeden kesilen faturalar yer alır.', hedef: '.irs-taraflar' },
    ],
  },
  faturalar: {
    baslik: 'Faturalar',
    adimlar: [
      { metin: 'Faturalar ekranında siparişlerden ve irsaliyelerden kesilen satış ve alış faturalarını görürsünüz.' },
      { metin: 'Bu kutular bu ayın fatura toplamını, KDV\'sini ve bekleyen gönderimleri gösterir.', hedef: '.rakamlar' },
      { metin: 'Fatura ayarlarına EDM ya da İzibiz bilgilerinizi ve fatura ön ekinizi girin. Parolanız şifreli saklanır.', hedef: '.baslik .dugmeler' },
      { metin: 'Bir faturaya tıklayıp entegratöre gönderebilir, durumunu sorgulayabilir ve XML\'ini indirebilirsiniz.' },
    ],
  },
  faturaDetay: {
    baslik: 'Fatura detayı',
    adimlar: [
      { metin: 'Bu bant faturanın entegratördeki durumunu gösterir: kesildi, gönderildi, kabul, red ya da hata.', hedef: '.durum-bandi' },
      { metin: 'Entegratöre gönder, Durumu sorgula ve XML indir düğmeleri burada.', hedef: '.baslik .dugmeler' },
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
      { metin: 'Stok evrakları listesi: açılış, giriş, çıkış, fire, sayım ve transfer fişleriniz burada numarasıyla durur.' },
      { metin: 'Tür, depo, stok, tarih ya da metinle süzün.', hedef: '.filtre' },
      { metin: 'Bir evrakı açıp satırlarını düzeltebilir ya da silebilirsiniz. Sipariş ve sevkiyattan gelen kayıtlar kendi belgesinden düzenlenir; tıklayınca oraya giderim.' },
      { metin: 'Yeni evrak düğmeleriyle giriş, çıkış, sayım ya da transfer fişi açarsınız.', hedef: '.baslik .dugmeler' },
    ],
  },
  evrak: {
    baslik: 'Stok evrakı',
    adimlar: [
      { metin: 'Bu bir stok evrakı. Üstte tür, tarih, depo ve belge numarası var.', hedef: '.evrak-ust' },
      { metin: 'Satırlara stok seçip miktar yazın. Barkod ya da stok kodu okutursanız satır kendiliğinden eklenir.', hedef: '.barkod-okut' },
      { metin: 'Depoda sütunu seçili depodaki güncel miktarı gösterir. Kaydederken stok eksiye düşecekse uyarırım.' },
      { metin: 'F2 ile kaydedersiniz. Sil evrakı ve tüm hareketlerini kaldırır; Yazdır fişi çıktı alır.', hedef: '.baslik .dugmeler' },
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
      { metin: 'Çalıştır ya da F5 ile rapor yenilenir; seçimleriniz bir sonraki açılışta hatırlanır.', hedef: '.baslik .dugmeler' },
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
      { metin: 'Stok hareketi ile giriş, çıkış, fire ya da sayım farkı girersiniz; transfer ile depolar arası aktarım yaparsınız.', hedef: '.baslik .dugmeler' },
      { metin: 'Depo seçerek listeyi süzün.', hedef: '.filtre' },
    ],
  },
  depolar: {
    baslik: 'Depolar',
    adimlar: [
      { metin: 'Depolar ekranında firmanızın depolarını ve hangi şubeye bağlı olduklarını görürsünüz.' },
      { metin: 'Yeni depo ile depo açın. Bir depoya tıklarsanız o deponun stok durumu açılır.', hedef: '.baslik .dugmeler' },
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
};

/** Adres (hash) değerinden tanıtım anahtarı. */
export function ekranAnahtari(rota: string): string {
  if (rota.startsWith('urun-')) return 'urunKarti';
  if (rota.startsWith('siparis-')) return 'siparisDetay';
  if (rota.startsWith('teklif-')) return 'teklifDetay';
  if (rota.startsWith('fatura-')) return 'faturaDetay';
  if (rota.startsWith('irsaliye-')) return 'irsaliyeDetay';
  if (rota.startsWith('cari-')) return 'cariDetay';
  if (rota.startsWith('sevk-')) return 'sevkiyatDetay';
  if (rota === 'sevkiyat-toplama') return 'sevkiyatToplama';
  if (rota === 'sevkiyat-araclar') return 'sevkiyatAraclar';
  if (rota === 'urunler' || rota === 'stokkartlari') return 'stokkartlari';
  if (rota.startsWith('evrak-')) return 'evrak';
  if (rota === 'stokevraklari') return 'stokevraklari';
  if (rota === 'rapor-envanter') return 'envanter';
  if (rota.startsWith('stokekstre') || rota.startsWith('rapor-stokekstre')) return 'stokekstre';
  if (rota.startsWith('cariekstre') || rota.startsWith('rapor-cariekstre')) return 'cariekstre';
  if (rota.startsWith('stok')) return 'stok';
  return EKRANLAR[rota] ? rota : 'panel';
}
