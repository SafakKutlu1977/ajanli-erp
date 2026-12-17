/** Tan Hoca'nın ekran tanıtımları. `hedef` verilen adımda o öğe vurgulanır. */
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
      { metin: 'Üstteki arama kutusuyla unvan, kod ya da vergi numarasına göre arayın.', hedef: '.filtre' },
      { metin: 'Yeni cari düğmesiyle kart açarsınız. Cari e-Fatura mükellefiyse kartta işaretleyin; faturayı ona göre keserim.', hedef: '.baslik .dugmeler' },
      { metin: 'Bir satıra tıklayınca cari ekstresi açılır: tüm borç, alacak ve yürüyen bakiye orada.' },
    ],
  },
  cariDetay: {
    baslik: 'Cari ekstresi',
    adimlar: [
      { metin: 'Bu ekran carinin ekstresidir. Faturalar, ödemeler ve tahsilatlar tarih sırasıyla, yürüyen bakiyeyle listelenir.' },
      { metin: 'Hareket ekle ile tahsilat, ödeme ya da açılış kaydı girersiniz. Satış faturaları buraya kendiliğinden düşer.', hedef: '.baslik .dugmeler' },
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
      { metin: 'Önce Onayla, sonra Sevk et (satışta) ya da Mal kabul (satınalmada). Teslim edilen miktar stoğa işlenir; kısmi teslim de yapılabilir.', hedef: '.baslik .dugmeler' },
      { metin: 'Teslim edilen ama faturalanmamış miktarlar için Faturala düğmesi çıkar. Fatura cari hesaba kendiliğinden işlenir.' },
    ],
  },
  faturalar: {
    baslik: 'Faturalar',
    adimlar: [
      { metin: 'Faturalar ekranında siparişlerden kesilen satış ve alış faturalarını görürsünüz.' },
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
    baslik: 'Stok kartları',
    adimlar: [
      { metin: 'Stok ekranındasınız. Burada tüm stok kartlarınız, yani ürün, hammadde, menü ve hizmetleriniz listelenir.' },
      { metin: 'Bu sekmelerle stok kartları ile stok durumu ve hareketler arasında geçersiniz.', hedef: '.secmeli.sekme' },
      { metin: 'Ad, kod, marka ya da barkodla arayın; kategoriye göre süzün. Barkod okuyucuyla da arayabilirsiniz.', hedef: '.filtre' },
      { metin: 'Yeni stok kartı ile kart açarsınız. Bir satıra tıklayınca sekmeli kart açılır.', hedef: '.baslik .dugmeler' },
    ],
  },
  urunKarti: {
    baslik: 'Stok kartı',
    adimlar: [
      { metin: 'Bu bir stok kartı. Kod, ad, ana birim ve barkod üstte; ayrıntılar sekmelerde.', hedef: '.kart-ust' },
      { metin: 'Soldaki İşlemler menüsü: Kaydet (F2), Vazgeç (Esc), Kopyala, Barkod üret ve Stok hareketleri.', hedef: '.islemler' },
      { metin: 'Sekmeler: genel bilgiler, birim ve barkodlar, fiyatlar, depolar, boyutlu malzeme, karma koli, e-ticaret, tedarikçiler ve dökümanlar. Alt + 1…9 ile geçebilirsiniz.', hedef: '.kart-sekmeler' },
      { metin: 'Merkezin ortak kartında franchise yalnızca kendi fiyat, depo ve tedarikçisini düzenler. Değişiklik yapınca altta kaydet çubuğu çıkar.' },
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
  if (rota.startsWith('fatura-')) return 'faturaDetay';
  if (rota.startsWith('cari-')) return 'cariDetay';
  if (rota === 'urunler' || rota === 'stokkartlari') return 'stokkartlari';
  if (rota.startsWith('stok')) return 'stok';
  return EKRANLAR[rota] ? rota : 'panel';
}
