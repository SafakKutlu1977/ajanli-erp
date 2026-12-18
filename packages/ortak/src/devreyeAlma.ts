/**
 * Devreye alma: ERP'nin kullanıma açılması için yapılması gereken tanımlar ve girilmesi gereken bilgiler.
 * Her adım firmanın verisinden denetlenir: yapıldı, kısmen ya da eksik. Saf fonksiyon.
 */
export type DevreyeAlmaDurumu = 'tamam' | 'kismi' | 'eksik';
export type DevreyeAlmaGrubu = 'Şirket' | 'e-Belge' | 'Stok' | 'Cari' | 'Finans' | 'Muhasebe' | 'Satış ve sevkiyat';
export const DEVREYE_ALMA_GRUPLARI: DevreyeAlmaGrubu[] = ['Şirket', 'e-Belge', 'Stok', 'Cari', 'Finans', 'Muhasebe', 'Satış ve sevkiyat'];

export interface DevreyeAlmaAdimi {
  kod: string; grup: DevreyeAlmaGrubu; baslik: string;
  /** Zorunlu adımlar tamamlanmadan ERP canlıya alınmamalı; diğerleri önerilir. */
  zorunlu: boolean;
  durum: DevreyeAlmaDurumu;
  /** Neden gerekli. */
  aciklama: string;
  /** Ne yapıldı / ne eksik (ör. "12 üründen 3'ünün satış fiyatı yok"). */
  detay: string;
  /** Tanım ekranı. */
  rota: string;
}

export interface DevreyeAlmaGirdisi {
  sirket?: {
    unvan: string; vergiNo: string | null; vergiDairesi: string | null; adres: string | null; il: string | null; ilce: string | null;
    telefon: string | null; eposta: string | null; iban: string | null; logo: boolean;
    mersisNo?: string; ticaretSicilNo?: string; naceKodu?: string; efaturaPk?: string; efaturaGb?: string;
  } | null;
  fatura?: { faturaOnEki: string | null; irsaliyeOnEki: string | null; entegrator: boolean } | null;
  depoSayisi: number;
  urunler: { aktif: boolean; hesapTuru?: string; satisFiyati?: number | null; alisFiyati?: number | null; toplamStok: number; muhasebeKodu?: string | null }[];
  cariler: { aktif: boolean; sinif?: string; tur: string; vergiNo?: string | null; adres?: string | null; il?: string | null }[];
  finansHesaplari: { tur: string; aktif: boolean; muhasebeKodu?: string | null }[];
  muhasebe?: { hesapSayisi: number; otomatik: boolean; eksikBaglanti: number; eksikKdv: number } | null;
  fiyatGrubuSayisi: number;
  aracSayisi: number;
}

export function devreyeAlmaAdimlari(g: DevreyeAlmaGirdisi): DevreyeAlmaAdimi[] {
  const a: DevreyeAlmaAdimi[] = [];
  const ekle = (x: Omit<DevreyeAlmaAdimi, 'durum' | 'detay'> & { eksik: string[] | string | null; kismi?: boolean; tamamDetay: string }) => {
    const eksikMetin = Array.isArray(x.eksik) ? (x.eksik.length ? `Eksik: ${x.eksik.join(', ')}` : '') : (x.eksik ?? '');
    const durum: DevreyeAlmaDurumu = !eksikMetin ? 'tamam' : x.kismi ? 'kismi' : 'eksik';
    a.push({ kod: x.kod, grup: x.grup, baslik: x.baslik, zorunlu: x.zorunlu, aciklama: x.aciklama, rota: x.rota, durum, detay: durum === 'tamam' ? x.tamamDetay : eksikMetin });
  };
  const s = g.sirket;

  // ---------------------------------------------------------------- Şirket
  ekle({ kod: 'sirket-kimlik', grup: 'Şirket', baslik: 'Şirket kimliği (ad, vergi no, vergi dairesi)', zorunlu: true, rota: 'sirketbilgileri',
    aciklama: 'Fatura, irsaliye ve tekliflerde satıcı bilgisi olarak basılır; GİB bu bilgilerle belgeyi doğrular.',
    eksik: s ? [!s.unvan && 'şirket adı', !s.vergiNo && 'vergi no', !s.vergiDairesi && 'vergi dairesi'].filter(Boolean) as string[] : ['şirket bilgileri okunamadı'],
    tamamDetay: s ? `${s.unvan} · VKN ${s.vergiNo} · ${s.vergiDairesi}` : '' });
  const adresEksik = s ? [!s.adres && 'açık adres', !s.il && 'il', !s.ilce && 'ilçe'].filter(Boolean) as string[] : ['adres'];
  ekle({ kod: 'sirket-adres', grup: 'Şirket', baslik: 'Şirket adresi', zorunlu: true, rota: 'sirketbilgileri',
    aciklama: 'e-Fatura ve e-İrsaliye XML\'inde zorunlu; eksikse GİB belgeyi reddeder.',
    eksik: adresEksik, kismi: adresEksik.length < 3, tamamDetay: s ? `${s.adres}, ${s.ilce}/${s.il}` : '' });
  const iletisim = s ? [!s.telefon && 'telefon', !s.eposta && 'e-posta'].filter(Boolean) as string[] : ['telefon', 'e-posta'];
  ekle({ kod: 'sirket-iletisim', grup: 'Şirket', baslik: 'Telefon ve e-posta', zorunlu: false, rota: 'sirketbilgileri',
    aciklama: 'Teklif ve fatura çıktılarında, e-postayla gönderilen belgelerde iletişim bilgisi olarak görünür.',
    eksik: iletisim, kismi: iletisim.length === 1, tamamDetay: s ? `${s.telefon} · ${s.eposta}` : '' });
  const sicil = s ? [!s.mersisNo && 'MERSİS no', !s.ticaretSicilNo && 'ticaret sicil no', !s.naceKodu && 'NACE kodu'].filter(Boolean) as string[] : ['sicil bilgileri'];
  ekle({ kod: 'sirket-sicil', grup: 'Şirket', baslik: 'Sicil bilgileri (MERSİS, ticaret sicil, NACE)', zorunlu: false, rota: 'sirketbilgileri',
    aciklama: 'e-Defter beratında ve resmi yazışmalarda kullanılır; e-Defter\'e geçişte zorunlu olur.',
    eksik: sicil, kismi: sicil.length < 3, tamamDetay: 'MERSİS, ticaret sicil ve NACE girilmiş' });
  const belge = s ? [!s.logo && 'logo', !s.iban && 'IBAN'].filter(Boolean) as string[] : ['logo', 'IBAN'];
  ekle({ kod: 'sirket-belge', grup: 'Şirket', baslik: 'Logo ve banka IBAN', zorunlu: false, rota: 'sirketbilgileri',
    aciklama: 'Teklif ve faturaların üstünde logo, altında ödeme için IBAN yer alır.',
    eksik: belge, kismi: belge.length === 1, tamamDetay: 'Logo ve IBAN tanımlı' });

  // ---------------------------------------------------------------- e-Belge
  const f = g.fatura;
  ekle({ kod: 'fatura-onek', grup: 'e-Belge', baslik: 'Fatura seri ön eki', zorunlu: true, rota: 'faturalar',
    aciklama: 'GİB fatura numarası 3 harfli seri + yıl + sıra ile oluşur (ör. ORB2026000000001); ön ek olmadan fatura kesilemez.',
    eksik: f?.faturaOnEki ? null : 'Fatura ön eki tanımlanmamış', tamamDetay: `Seri: ${f?.faturaOnEki}` });
  ekle({ kod: 'irsaliye-onek', grup: 'e-Belge', baslik: 'e-İrsaliye seri ön eki', zorunlu: false, rota: 'faturalar',
    aciklama: 'Sevkiyatlarda e-İrsaliye numarası bu seriyle üretilir.',
    eksik: f?.irsaliyeOnEki ? null : 'İrsaliye ön eki tanımlanmamış', tamamDetay: `Seri: ${f?.irsaliyeOnEki}` });
  ekle({ kod: 'entegrator', grup: 'e-Belge', baslik: 'e-Fatura / e-Arşiv entegratörü', zorunlu: true, rota: 'faturalar',
    aciklama: 'Faturalar ve irsaliyeler GİB\'e entegratör (EDM, İzibiz) üzerinden gider; tanımlanmazsa belgeler yalnızca taslak kalır.',
    eksik: f?.entegrator ? null : 'Entegratör seçilmemiş', tamamDetay: 'Entegratör tanımlı' });
  const etiket = s ? [!s.efaturaPk && 'PK etiketi', !s.efaturaGb && 'GB etiketi'].filter(Boolean) as string[] : ['etiketler'];
  ekle({ kod: 'efatura-etiket', grup: 'e-Belge', baslik: 'e-Fatura PK/GB etiketleri', zorunlu: false, rota: 'sirketbilgileri',
    aciklama: 'Gelen faturaların doğru posta kutusuna düşmesi ve giden faturalarda gönderici adresi için gerekir.',
    eksik: etiket, kismi: etiket.length === 1, tamamDetay: 'PK ve GB etiketleri girilmiş' });

  // ---------------------------------------------------------------- Stok
  ekle({ kod: 'depo', grup: 'Stok', baslik: 'Depo tanımı', zorunlu: true, rota: 'depolar',
    aciklama: 'Stok girişi, sayım, sipariş ve sevkiyat bir depoya bağlı yapılır.',
    eksik: g.depoSayisi ? null : 'Aktif depo yok', tamamDetay: `${g.depoSayisi} aktif depo` });
  const urun = g.urunler.filter((u) => u.aktif);
  // Hizmet ve demirbaş kartları stok tutmaz.
  const stoklu = urun.filter((u) => !['hizmet', 'demirbas'].includes(u.hesapTuru ?? ''));
  ekle({ kod: 'urun', grup: 'Stok', baslik: 'Stok kartları', zorunlu: true, rota: 'stokkartlari',
    aciklama: 'Teklif, sipariş, fatura ve stok hareketleri ürün kartı üzerinden girilir. Excel\'den toplu aktarılabilir.',
    eksik: urun.length ? null : 'Hiç ürün kartı yok', tamamDetay: `${urun.length} aktif kart` });
  // Hammadde, sarf ve demirbaş satılmaz; satış fiyatı aranmaz.
  const satilan = urun.filter((u) => !['hammadde', 'sarf', 'demirbas'].includes(u.hesapTuru ?? ''));
  const fiyatsiz = satilan.filter((u) => !u.satisFiyati).length;
  ekle({ kod: 'urun-fiyat', grup: 'Stok', baslik: 'Satış fiyatları', zorunlu: true, rota: 'fiyatlistesi',
    aciklama: 'Teklif ve siparişte fiyat otomatik gelir; fiyatı olmayan ürün sıfır fiyatla satılabilir.',
    eksik: !satilan.length ? 'Önce stok kartı açın' : fiyatsiz ? `${satilan.length} satılan üründen ${fiyatsiz} tanesinin satış fiyatı yok` : null,
    kismi: !!satilan.length && fiyatsiz < satilan.length, tamamDetay: `${satilan.length} satılan ürünün tamamında satış fiyatı var` });
  const stoksuz = stoklu.filter((u) => u.toplamStok === 0).length;
  ekle({ kod: 'acilis-stok', grup: 'Stok', baslik: 'Açılış stokları', zorunlu: true, rota: 'evrak-yeni-acilis',
    aciklama: 'Eldeki mallar açılış fişiyle girilmezse ilk satışta stok eksiye düşer ve maliyet hesaplanamaz.',
    eksik: !stoklu.length ? 'Önce stok kartı açın' : stoksuz === stoklu.length ? 'Hiçbir ürüne açılış stoğu girilmemiş' : stoksuz ? `${stoklu.length} stoklu üründen ${stoksuz} tanesinin stoğu sıfır` : null,
    kismi: !!stoklu.length && stoksuz < stoklu.length, tamamDetay: `${stoklu.length} stoklu ürünün tamamında stok var` });
  ekle({ kod: 'fiyat-grubu', grup: 'Stok', baslik: 'Fiyat grupları (bayi, toptan…)', zorunlu: false, rota: 'fiyatgruplari',
    aciklama: 'Franchise şubelerine ve toptan müşterilere farklı fiyat uygulamak için.',
    eksik: g.fiyatGrubuSayisi ? null : 'Fiyat grubu tanımlanmamış', tamamDetay: `${g.fiyatGrubuSayisi} fiyat grubu` });

  // ---------------------------------------------------------------- Cari
  const cari = g.cariler.filter((c) => c.aktif && c.sinif !== 'aday');
  const musteri = cari.filter((c) => c.tur !== 'tedarikci').length;
  const tedarikci = cari.filter((c) => c.tur !== 'musteri').length;
  ekle({ kod: 'musteri', grup: 'Cari', baslik: 'Müşteri cari kartları (franchise şubeleri dahil)', zorunlu: true, rota: 'cariler',
    aciklama: 'Satış teklifi, sipariş ve fatura müşteri carisine kesilir; franchise şubeleri de merkezde cari kart olarak açılır.',
    eksik: musteri ? null : 'Müşteri carisi yok', tamamDetay: `${musteri} müşteri carisi` });
  ekle({ kod: 'tedarikci', grup: 'Cari', baslik: 'Tedarikçi cari kartları', zorunlu: true, rota: 'cariler',
    aciklama: 'Satınalma siparişi, mal kabul ve alış faturası tedarikçi carisine işlenir.',
    eksik: tedarikci ? null : 'Tedarikçi carisi yok', tamamDetay: `${tedarikci} tedarikçi carisi` });
  const kimliksiz = cari.filter((c) => c.sinif !== 'perakende' && (!c.vergiNo || !c.adres || !c.il)).length;
  ekle({ kod: 'cari-kimlik', grup: 'Cari', baslik: 'Carilerin vergi no ve adresleri', zorunlu: true, rota: 'cariler',
    aciklama: 'e-Fatura alıcı bilgisi için vergi no ve adres zorunlu; eksik carilere resmi fatura kesilemez.',
    eksik: !cari.length ? 'Önce cari açın' : kimliksiz ? `${cari.length} cariden ${kimliksiz} tanesinde vergi no ya da adres eksik` : null,
    kismi: !!cari.length && kimliksiz < cari.length, tamamDetay: 'Tüm carilerde vergi no ve adres var' });

  // ---------------------------------------------------------------- Finans
  const fh = g.finansHesaplari.filter((h) => h.aktif);
  const tur = (t: string) => fh.filter((h) => h.tur === t).length;
  ekle({ kod: 'kasa', grup: 'Finans', baslik: 'Kasa hesabı', zorunlu: true, rota: 'finanshesap-kasa',
    aciklama: 'Nakit tahsilat ve ödemeler kasaya işlenir.', eksik: tur('kasa') ? null : 'Kasa tanımlanmamış', tamamDetay: `${tur('kasa')} kasa` });
  ekle({ kod: 'banka', grup: 'Finans', baslik: 'Banka hesapları', zorunlu: true, rota: 'finanshesap-banka',
    aciklama: 'Havale/EFT, virman ve çek tahsilatı banka hesabına işlenir.', eksik: tur('banka') ? null : 'Banka hesabı tanımlanmamış', tamamDetay: `${tur('banka')} banka hesabı` });
  ekle({ kod: 'pos', grup: 'Finans', baslik: 'POS hesapları', zorunlu: false, rota: 'finanshesap-pos',
    aciklama: 'Kredi kartı tahsilatları ve komisyonları POS hesabında izlenir, blokesi çözülünce bankaya aktarılır.',
    eksik: tur('pos') ? null : 'POS hesabı tanımlanmamış', tamamDetay: `${tur('pos')} POS hesabı` });

  // ---------------------------------------------------------------- Muhasebe
  const m = g.muhasebe;
  ekle({ kod: 'hesap-plani', grup: 'Muhasebe', baslik: 'Hesap planı', zorunlu: true, rota: 'muhhesaplar',
    aciklama: 'Tüm evraklar arka planda muhasebe hesaplarına fişlenir; plan yoksa hiçbir kayıt muhasebeye geçmez.',
    eksik: m?.hesapSayisi ? null : 'Hesap planı yüklenmemiş', tamamDetay: `${m?.hesapSayisi ?? 0} hesap` });
  ekle({ kod: 'muh-baglanti', grup: 'Muhasebe', baslik: 'Genel ve KDV muhasebe bağlantıları', zorunlu: true, rota: 'muhayar',
    aciklama: 'Satış, alış, KDV, kasa ve banka kayıtlarının hangi hesaba gideceğini belirler.',
    eksik: !m ? 'Muhasebe ayarları okunamadı' : m.eksikBaglanti + m.eksikKdv ? `${m.eksikBaglanti} genel, ${m.eksikKdv} KDV bağlantısı eksik` : null,
    tamamDetay: 'Tüm bağlantılar tanımlı' });
  ekle({ kod: 'muh-otomatik', grup: 'Muhasebe', baslik: 'Otomatik muhasebeleştirme', zorunlu: false, rota: 'muhayar',
    aciklama: 'Açıksa her evrak kaydedildiğinde fişi kendiliğinden oluşur; kapalıysa ay sonunda toplu aktarmanız gerekir.',
    eksik: m?.otomatik ? null : 'Kapalı', tamamDetay: 'Açık' });
  const finansKodsuz = fh.filter((h) => !h.muhasebeKodu).length;
  ekle({ kod: 'finans-muh', grup: 'Muhasebe', baslik: 'Kasa/banka/POS muhasebe kodları', zorunlu: false, rota: 'finanshesap-kasa',
    aciklama: 'Her hesabın kendi muhasebe hesabına (100.01, 102.01…) işlenmesi mutabakatı kolaylaştırır.',
    eksik: !fh.length ? 'Önce kasa/banka tanımlayın' : finansKodsuz ? `${fh.length} hesaptan ${finansKodsuz} tanesinde muhasebe kodu yok` : null,
    kismi: !!fh.length && finansKodsuz < fh.length, tamamDetay: 'Tüm finans hesaplarında muhasebe kodu var' });

  // ---------------------------------------------------------------- Satış ve sevkiyat
  ekle({ kod: 'arac', grup: 'Satış ve sevkiyat', baslik: 'Araç ve şoför tanımları', zorunlu: false, rota: 'sevkiyat',
    aciklama: 'Şubelere sevkiyat planlamak ve e-İrsaliyeye plaka/şoför yazmak için.',
    eksik: g.aracSayisi ? null : 'Araç tanımlanmamış', tamamDetay: `${g.aracSayisi} araç` });

  return a;
}

/** İlerleme özeti: zorunlu ve tüm adımlarda tamamlanma oranı. */
export function devreyeAlmaOzeti(adimlar: DevreyeAlmaAdimi[]) {
  const zorunlu = adimlar.filter((a) => a.zorunlu);
  return {
    toplam: adimlar.length, tamam: adimlar.filter((a) => a.durum === 'tamam').length,
    zorunlu: zorunlu.length, zorunluTamam: zorunlu.filter((a) => a.durum === 'tamam').length,
    hazir: zorunlu.every((a) => a.durum === 'tamam'),
  };
}
