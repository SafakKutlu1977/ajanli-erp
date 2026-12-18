/**
 * Uyarılar (alert) merkezi: girilmemiş kayıtları, yapılmamış tanımları ve bunların neye yol açacağını
 * firmanın verisinden çıkarır. Saf fonksiyon; ekran gereken listeleri API'den toplayıp buraya verir.
 */
import { tcknGecerli } from './irsaliye.js';
import { vknGecerli } from './cariKart.js';

export type UyariSeviyesi = 'kritik' | 'uyari' | 'bilgi';
export type UyariAlani = 'Firma ve belge' | 'Muhasebe' | 'Cari' | 'Stok' | 'Finans' | 'Satış ve satınalma';

export interface Uyari {
  kod: string; seviye: UyariSeviyesi; alan: UyariAlani; baslik: string;
  /** Kaç kayıt etkileniyor (tanım eksikliğinde 1). */
  adet: number;
  /** Yapılmazsa ne olur. */
  sonuc: string;
  /** Nasıl düzeltilir. */
  cozum: string;
  /** Düzeltme ekranı. */
  rota: string;
  /** Etkilenen ilk kayıtlar: ad ve varsa kendi ekranı. */
  ornekler: { ad: string; rota?: string }[];
}

export interface UyariGirdisi {
  bugun: string;
  firma?: { unvan: string; vergiNo: string | null; vergiDairesi: string | null; adres: string | null; il: string | null; faturaOnEki: string | null; entegrator: boolean } | null;
  muhasebe?: {
    hesapSayisi: number; otomatik: boolean;
    eksikBaglantilar: { baslik: string; kod: string }[];
    eksikKdv: { oran: number; alan: string }[];
    bekleyenler: { no: string; hata: boolean }[];
    mizanFarki: number;
  } | null;
  cariler: {
    id: string; kod: string; unvan: string; aktif: boolean; sinif?: string; tur: string; vergiNo?: string | null; vergiDairesi?: string | null;
    adres?: string | null; il?: string | null; efaturaMukellefi?: boolean; efaturaEtiket?: string | null; riskLimiti: number | null; bakiye: number;
    eposta?: string | null; telefon?: string | null;
  }[];
  urunler: {
    id: string; kod: string; ad: string; aktif: boolean; hesapTuru?: string; barkod: string | null; kritikStok: number; toplamStok: number;
    satisFiyati?: number | null; alisFiyati?: number | null;
  }[];
  depolar: { aktif: boolean }[];
  finansHesaplari: { tur: string; aktif: boolean; ad: string; muhasebeKodu?: string | null; bakiye: number }[];
  cekler: { no: string; vade: string; tutar: number; yon: string; cariUnvan: string | null }[];
  siparisler: { id: string; no: string; tur: string; durum: string; teslimTarihi: string | null; cariUnvan: string }[];
  vadeliler: { cariId: string; cariUnvan: string; yon: string; kalan: number; vade: string }[];
}

const ORNEK = 6;
const tl = (n: number) => `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} TL`;

export function uyarilarHesapla(g: UyariGirdisi): Uyari[] {
  const u: Uyari[] = [];
  const ekle = (x: Omit<Uyari, 'adet' | 'ornekler'> & { adet?: number; ornekler?: { ad: string; rota?: string }[] }) => {
    const adet = x.adet ?? x.ornekler?.length ?? 1;
    if (adet > 0) u.push({ ...x, adet, ornekler: (x.ornekler ?? []).slice(0, ORNEK) });
  };

  // ---------------------------------------------------------------- Firma ve belge
  const f = g.firma;
  if (f) {
    const eksik = [!f.vergiNo && 'vergi no', !f.vergiDairesi && 'vergi dairesi', !f.adres && 'adres', !f.il && 'il'].filter(Boolean) as string[];
    if (eksik.length) ekle({ kod: 'firma-bilgi', seviye: 'kritik', alan: 'Firma ve belge', baslik: `Firma bilgileri eksik: ${eksik.join(', ')}`,
      sonuc: 'e-Fatura ve e-İrsaliye XML\'i eksik satıcı bilgisiyle oluşur, GİB belgeyi reddeder; teklif ve fatura çıktılarında firma bilgisi boş görünür.',
      cozum: 'Faturalar › Ayarlar\'dan firma bilgilerini tamamlayın.', rota: 'faturalar' });
    if (!f.faturaOnEki) ekle({ kod: 'fatura-onek', seviye: 'uyari', alan: 'Firma ve belge', baslik: 'Fatura seri ön eki tanımlanmamış',
      sonuc: 'Fatura numaraları GİB\'in istediği 3 harfli seri ile üretilemez.', cozum: 'Faturalar › Ayarlar\'dan 3 harfli ön ek girin.', rota: 'faturalar' });
    if (!f.entegrator) ekle({ kod: 'entegrator', seviye: 'uyari', alan: 'Firma ve belge', baslik: 'e-Belge entegratörü bağlanmamış',
      sonuc: 'Faturalar ve irsaliyeler GİB\'e gönderilemez; yalnızca taslak ve çıktı olarak kalır.', cozum: 'Faturalar › Ayarlar\'dan entegratör bilgilerini girin.', rota: 'faturalar' });
  }

  // ---------------------------------------------------------------- Muhasebe
  const m = g.muhasebe;
  if (m) {
    if (m.hesapSayisi === 0) {
      ekle({ kod: 'hesap-plani', seviye: 'kritik', alan: 'Muhasebe', baslik: 'Hesap planı yüklenmemiş',
        sonuc: 'Hiçbir evrak muhasebeleşmez; mizan, bilanço ve resmi defterler boş kalır.',
        cozum: 'Muhasebe › Muhasebe hesapları\'ndan standart planı yükleyin ya da Excel\'den aktarın.', rota: 'muhhesaplar' });
    } else {
      if (!m.otomatik) ekle({ kod: 'otomatik-kapali', seviye: 'bilgi', alan: 'Muhasebe', baslik: 'Otomatik muhasebeleştirme kapalı',
        sonuc: 'Evraklar fişe dönüşmez; her ay Evrak muhasebeleştirme ekranından elle aktarmanız gerekir.', cozum: 'Genel ve KDV bağlantılarından açın.', rota: 'muhayar' });
      ekle({ kod: 'genel-baglanti', seviye: 'kritik', alan: 'Muhasebe', baslik: 'Genel muhasebe bağlantıları planda yok',
        sonuc: 'Bu hesaplara düşecek faturalar, tahsilatlar ve stok fişleri muhasebeleşmez, Evrak muhasebeleştirme ekranında bekler.',
        cozum: 'Hesapları açın ya da Genel ve KDV bağlantılarından planınızdaki hesapları seçin.', rota: 'muhayar',
        ornekler: m.eksikBaglantilar.map((b) => ({ ad: `${b.baslik}: ${b.kod || 'boş'}` })) });
      ekle({ kod: 'kdv-baglanti', seviye: 'kritik', alan: 'Muhasebe', baslik: 'KDV bağlantıları eksik',
        sonuc: 'Bu KDV oranlı fatura satırları muhasebeleşmez; KDV beyannamesi (391/191) eksik çıkar.',
        cozum: 'Genel ve KDV bağlantılarında her oran için satış, hesaplanan ve indirilecek KDV hesabını seçin.', rota: 'muhayar',
        ornekler: m.eksikKdv.map((k) => ({ ad: `%${k.oran} ${k.alan}` })) });
      const hatali = m.bekleyenler.filter((b) => b.hata);
      ekle({ kod: 'muh-hatali', seviye: 'kritik', alan: 'Muhasebe', baslik: 'Hesabı bulunamadığı için muhasebeleşmeyen evraklar',
        sonuc: 'Mizan ve cari/stok hesap bakiyeleri gerçeği yansıtmaz; dönem kapanışı ve beyanname hatalı olur.',
        cozum: 'Evrak muhasebeleştirme ekranında hatayı görün, kart ya da bağlantı hesabını tanımlayıp yeniden muhasebeleştirin.', rota: 'muhbekleyen',
        ornekler: hatali.map((b) => ({ ad: b.no })), adet: hatali.length });
      const hazir = m.bekleyenler.filter((b) => !b.hata);
      ekle({ kod: 'muh-bekleyen', seviye: 'uyari', alan: 'Muhasebe', baslik: 'Muhasebeleştirilmeyi bekleyen evraklar',
        sonuc: 'Fişleri oluşmadığı için muhasebe raporlarında görünmezler.', cozum: 'Evrak muhasebeleştirme ekranından toplu muhasebeleştirin.', rota: 'muhbekleyen',
        ornekler: hazir.map((b) => ({ ad: b.no })), adet: hazir.length });
      if (Math.round(m.mizanFarki * 100) !== 0) ekle({ kod: 'mizan', seviye: 'kritik', alan: 'Muhasebe', baslik: `Mizan denk değil (fark ${tl(Math.abs(m.mizanFarki))})`,
        sonuc: 'Bilanço tutmaz, resmi defterler alınamaz.', cozum: 'Muhasebe fişlerini kontrol edin.', rota: 'mizan' });
    }
  }

  // ---------------------------------------------------------------- Cari
  const cariler = g.cariler.filter((c) => c.aktif && c.sinif !== 'aday');
  const cr = (c: { id: string; kod: string; unvan: string }) => ({ ad: `${c.kod} · ${c.unvan}`, rota: `carikart-${c.id}` });
  const kurumsal = cariler.filter((c) => c.sinif !== 'perakende');
  ekle({ kod: 'cari-vergi', seviye: 'kritik', alan: 'Cari', baslik: 'Vergi no / TC kimlik no girilmemiş cariler',
    sonuc: 'Bu carilere e-Fatura ya da e-Arşiv fatura kesilemez; Ba-Bs formları eksik verilir.',
    cozum: 'Cari kartının Ayarlar sekmesinden vergi no veya TC kimlik no girin.', rota: 'cariler', ornekler: kurumsal.filter((c) => !c.vergiNo).map(cr) });
  const gecersiz = kurumsal.filter((c) => c.vergiNo && (c.vergiNo.length === 11 ? !tcknGecerli(c.vergiNo) : !vknGecerli(c.vergiNo)));
  ekle({ kod: 'cari-vergi-gecersiz', seviye: 'uyari', alan: 'Cari', baslik: 'Vergi no / TC kimlik no kontrol hanesi tutmayan cariler',
    sonuc: 'GİB numarayı tanımaz, e-Fatura reddedilir ya da yanlış kişiye kesilir.', cozum: 'Numarayı cari kartında düzeltin.', rota: 'cariler', ornekler: gecersiz.map(cr) });
  ekle({ kod: 'cari-vd', seviye: 'uyari', alan: 'Cari', baslik: 'Vergi dairesi girilmemiş cariler',
    sonuc: 'Fatura ve irsaliyede alıcı vergi dairesi boş çıkar; bazı entegratörler belgeyi reddeder.', cozum: 'Cari kartında vergi dairesini girin.', rota: 'cariler',
    ornekler: kurumsal.filter((c) => c.vergiNo?.length === 10 && !c.vergiDairesi).map(cr) });
  ekle({ kod: 'cari-adres', seviye: 'uyari', alan: 'Cari', baslik: 'Adresi ya da ili girilmemiş cariler',
    sonuc: 'e-Fatura/e-İrsaliye\'de alıcı adresi eksik olur, sevkiyat planlanamaz.', cozum: 'Cari kartının Adres defteri sekmesini doldurun.', rota: 'cariler',
    ornekler: kurumsal.filter((c) => !c.adres || !c.il).map(cr) });
  ekle({ kod: 'cari-etiket', seviye: 'kritik', alan: 'Cari', baslik: 'e-Fatura mükellefi ama posta kutusu etiketi yok',
    sonuc: 'Fatura GİB\'e gönderilemez (alıcı posta kutusu bilinmiyor).', cozum: 'Cari kartının E-Devlet sekmesinden etiketi girin.', rota: 'cariler',
    ornekler: kurumsal.filter((c) => c.efaturaMukellefi && !c.efaturaEtiket).map(cr) });
  ekle({ kod: 'cari-iletisim', seviye: 'bilgi', alan: 'Cari', baslik: 'Telefonu ve e-postası olmayan cariler',
    sonuc: 'Teklif, ekstre ve mutabakat e-postayla gönderilemez; tahsilat hatırlatması yapılamaz.', cozum: 'Cari kartının Telefon rehberine ekleyin.', rota: 'cariler',
    ornekler: kurumsal.filter((c) => !c.eposta && !c.telefon).map(cr) });
  ekle({ kod: 'cari-risk', seviye: 'uyari', alan: 'Cari', baslik: 'Risk limitini aşan cariler',
    sonuc: 'Tahsil edilemeyecek alacak riski artar; bakiye kontrolü "Engelle" ise yeni sipariş açılamaz.', cozum: 'Tahsilat yapın ya da risk limitini gözden geçirin.', rota: 'cariler',
    ornekler: cariler.filter((c) => c.riskLimiti != null && c.bakiye > c.riskLimiti).map((c) => ({ ...cr(c), ad: `${c.kod} · ${c.unvan} (${tl(c.bakiye)} / ${tl(c.riskLimiti!)})` })) });
  const gecikmis = g.vadeliler.filter((v) => v.yon === 'borc' && v.kalan > 0 && v.vade < g.bugun);
  ekle({ kod: 'vade-gecmis', seviye: 'uyari', alan: 'Cari', baslik: 'Vadesi geçmiş alacaklar',
    sonuc: 'Nakit akışı bozulur; gecikme uzadıkça tahsilat riski artar.', cozum: 'Cari vadeli hareketler ekranından takip edin, tahsilat girin.', rota: 'carivadeli',
    ornekler: gecikmis.map((v) => ({ ad: `${v.cariUnvan}: ${tl(v.kalan)} (vade ${v.vade.split('-').reverse().join('.')})`, rota: `cari-${v.cariId}` })), adet: gecikmis.length });

  // ---------------------------------------------------------------- Stok
  if (!g.depolar.some((d) => d.aktif)) ekle({ kod: 'depo-yok', seviye: 'kritik', alan: 'Stok', baslik: 'Aktif depo tanımlanmamış',
    sonuc: 'Stok girişi, sipariş ve sevkiyat yapılamaz.', cozum: 'Depolar ekranından en az bir depo açın.', rota: 'depolar' });
  const urunler = g.urunler.filter((x) => x.aktif);
  const ur = (x: { id: string; kod: string; ad: string }) => ({ ad: `${x.kod} · ${x.ad}`, rota: `urun-${x.id}` });
  const satilan = urunler.filter((x) => x.hesapTuru !== 'hammadde' && x.hesapTuru !== 'sarf' && x.hesapTuru !== 'demirbas');
  ekle({ kod: 'urun-satis-fiyat', seviye: 'uyari', alan: 'Stok', baslik: 'Satış fiyatı tanımlanmamış ürünler',
    sonuc: 'Teklif ve siparişte fiyat otomatik gelmez, elle girilmezse sıfır fiyatla satılır.', cozum: 'Stok kartının Fiyat bilgileri sekmesinden satış fiyatı girin.', rota: 'fiyatlistesi-satis',
    ornekler: satilan.filter((x) => !x.satisFiyati).map(ur) });
  ekle({ kod: 'urun-alis-fiyat', seviye: 'bilgi', alan: 'Stok', baslik: 'Alış fiyatı tanımlanmamış ürünler',
    sonuc: 'Satınalma siparişinde fiyat gelmez; hareketi yoksa maliyet ve kârlılık hesaplanamaz.', cozum: 'Stok kartının Fiyat bilgileri sekmesinden alış fiyatı girin.', rota: 'fiyatlistesi-alis',
    ornekler: urunler.filter((x) => x.hesapTuru !== 'hizmet' && !x.alisFiyati).map(ur) });
  ekle({ kod: 'urun-barkod', seviye: 'bilgi', alan: 'Stok', baslik: 'Barkodu olmayan ürünler',
    sonuc: 'Kasada ve depoda okutulamaz; sayım ve toplama elle yapılır.', cozum: 'Stok kartında "Barkod üret" ile barkod verin.', rota: 'stokkartlari',
    ornekler: urunler.filter((x) => x.hesapTuru !== 'hizmet' && !x.barkod).map(ur) });
  ekle({ kod: 'urun-kritik', seviye: 'uyari', alan: 'Stok', baslik: 'Asgari stoğun altına inen ürünler',
    sonuc: 'Ürün tükenir, satış ve üretim aksar.', cozum: 'Satınalma siparişi verin; stok ajanı öneri hazırlar.', rota: 'stokkartlari',
    ornekler: urunler.filter((x) => x.kritikStok > 0 && x.toplamStok < x.kritikStok).map(ur) });
  ekle({ kod: 'urun-eksi', seviye: 'kritik', alan: 'Stok', baslik: 'Eksi stoklu ürünler',
    sonuc: 'Maliyet ve envanter değeri yanlış hesaplanır; sayım farkları büyür.', cozum: 'Eksik giriş evraklarını girin ya da sayım fişi yapın.', rota: 'stokkartlari',
    ornekler: urunler.filter((x) => x.toplamStok < 0).map(ur) });
  ekle({ kod: 'urun-asgari', seviye: 'bilgi', alan: 'Stok', baslik: 'Asgari stok seviyesi tanımlanmamış ürünler',
    sonuc: 'Ürün azaldığında uyarı ve otomatik sipariş önerisi oluşmaz.', cozum: 'Stok kartının Genel sekmesinde asgari stoğu girin.', rota: 'stokkartlari',
    ornekler: urunler.filter((x) => x.hesapTuru !== 'hizmet' && x.hesapTuru !== 'demirbas' && !x.kritikStok).map(ur) });

  // ---------------------------------------------------------------- Finans
  const fh = g.finansHesaplari.filter((h) => h.aktif);
  for (const [tur, ad, sonuc] of [
    ['kasa', 'Kasa hesabı', 'Nakit tahsilat ve ödeme girilemez.'],
    ['banka', 'Banka hesabı', 'Havale/EFT girilemez, POS blokeleri aktarılamaz.'],
  ] as const) {
    if (!fh.some((h) => h.tur === tur)) ekle({ kod: `${tur}-yok`, seviye: 'uyari', alan: 'Finans', baslik: `${ad} tanımlanmamış`, sonuc, cozum: `Finans › ${ad.replace(' hesabı', '')} hesaplarından ekleyin.`, rota: `finanshesap-${tur}` });
  }
  if (g.muhasebe && g.muhasebe.hesapSayisi > 0) ekle({ kod: 'finans-muh', seviye: 'bilgi', alan: 'Finans', baslik: 'Muhasebe hesabı seçilmemiş kasa/banka/POS hesapları',
    sonuc: 'Hareketleri genel kasa/banka hesabına yazılır; hesap bazında mutabakat yapılamaz.', cozum: 'Hesap kartında muhasebe hesabını seçin.', rota: 'finanshesap-kasa',
    ornekler: fh.filter((h) => !h.muhasebeKodu).map((h) => ({ ad: h.ad, rota: `finanshesap-${h.tur}` })) });
  ekle({ kod: 'kasa-eksi', seviye: 'kritik', alan: 'Finans', baslik: 'Eksi bakiyeli kasa', sonuc: 'Kasa fiziken eksi olamaz; girilmemiş tahsilat ya da fazla girilmiş ödeme var.',
    cozum: 'Kasa ekstresini kontrol edin.', rota: 'finanshesap-kasa', ornekler: fh.filter((h) => h.tur === 'kasa' && h.bakiye < 0).map((h) => ({ ad: `${h.ad} (${tl(h.bakiye)})` })) });
  const cekGec = g.cekler.filter((c) => c.vade < g.bugun);
  ekle({ kod: 'cek-vade', seviye: 'uyari', alan: 'Finans', baslik: 'Vadesi geçmiş, işlem görmemiş çek/senetler',
    sonuc: 'Portföydeki çek tahsil edilmemiş ya da verilen çek ödenmemiş görünür; banka ve cari bakiyeleri yanlış kalır.', cozum: 'Çek tahsil veya ödeme bordrosu girin.', rota: 'ceksenet-acik',
    ornekler: cekGec.map((c) => ({ ad: `${c.no} · ${c.cariUnvan ?? ''} ${tl(c.tutar)}` })), adet: cekGec.length });

  // ---------------------------------------------------------------- Satış ve satınalma
  const acik = g.siparisler.filter((s) => ['onaylandi', 'kismi'].includes(s.durum) && s.teslimTarihi && s.teslimTarihi < g.bugun);
  ekle({ kod: 'siparis-gecikme', seviye: 'uyari', alan: 'Satış ve satınalma', baslik: 'Teslim tarihi geçmiş açık siparişler',
    sonuc: 'Müşteri memnuniyetsizliği ve ceza riski; satınalmada stok eksiği.', cozum: 'Sevkiyatı planlayın ya da teslim tarihini güncelleyin.', rota: 'siparisler',
    ornekler: acik.map((s) => ({ ad: `${s.no} · ${s.cariUnvan}`, rota: `siparis-${s.id}` })) });
  const taslak = g.siparisler.filter((s) => s.durum === 'taslak');
  ekle({ kod: 'siparis-taslak', seviye: 'bilgi', alan: 'Satış ve satınalma', baslik: 'Onaylanmamış taslak siparişler',
    sonuc: 'Taslak sipariş stok ayırmaz, sevk ve faturaya dönüşmez.', cozum: 'Siparişi onaylayın ya da iptal edin.', rota: 'siparisler',
    ornekler: taslak.map((s) => ({ ad: `${s.no} · ${s.cariUnvan}`, rota: `siparis-${s.id}` })) });

  const sira: Record<UyariSeviyesi, number> = { kritik: 0, uyari: 1, bilgi: 2 };
  return u.sort((a, b) => sira[a.seviye] - sira[b.seviye]);
}
