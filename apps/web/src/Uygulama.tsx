import { FiyatGruplari } from './sayfalar/FiyatGruplari';
import { EvrakSayfasi, StokEvraklari } from './sayfalar/StokEvraklari';
import { CariEkstresiSayfasi, CariHareketleri, StokEkstresiSayfasi } from './sayfalar/Ekstreler';
import { StokEnvanteri } from './sayfalar/Envanter';
import { Yonetim } from './sayfalar/Yonetim';
import { useEffect, useMemo, useState } from 'react';
import type { Api, Ben } from './api/tipler';
import { DEMO_GUNCELLENDI } from './api/olaylarDemo';
import { Baglam } from './baglam';
import { Durum, hataMesaji } from './bilesenler/ortak';
import { Giris } from './sayfalar/Giris';
import { Panel } from './sayfalar/Panel';
import { CariDetay, Cariler } from './sayfalar/Cariler';
import { CariKartiSayfasi } from './sayfalar/CariKarti';
import { MusteriMerkezi } from './sayfalar/MusteriMerkezi';
import { Uyarilar, UyariRozeti } from './sayfalar/Uyarilar';
import { SirketBilgileriSayfasi } from './sayfalar/SirketBilgileri';
import { DevreyeAlma } from './sayfalar/DevreyeAlma';
import { SistemMenusu, sistemRotasiMi } from './bilesenler/SistemMenusu';
import { EDevletMenusu, edevletRotasiMi } from './bilesenler/EDevletMenusu';
import { EBelgeAyarlari, EBelgeEslestirme, EBelgeKutusu, EBelgeSeriTanimlari, EvrakNumaralari, type Kutu } from './sayfalar/EDevlet';
import { Urunler } from './sayfalar/Urunler';
import { UrunKartiSayfasi } from './sayfalar/UrunKarti';
import { Depolar } from './sayfalar/Depolar';
import { Stok } from './sayfalar/Stok';
import { Aktarim } from './sayfalar/Aktarim';
import { Raporlar } from './sayfalar/Raporlar';
import { Asistan } from './sayfalar/Asistan';
import { SiparisDetaySayfasi, Siparisler } from './sayfalar/Siparisler';
import { FaturaDetaySayfasi } from './sayfalar/Faturalar';
import { IrsaliyeDetaySayfasi, Irsaliyeler } from './sayfalar/Irsaliyeler';
import { IrsaliyeFormu } from './sayfalar/IrsaliyeFormu';
import { irsaliyeTuru } from '@erp/ortak';
import { TeklifDetaySayfasi, Teklifler } from './sayfalar/Teklifler';
import { SevkiyatDetaySayfasi, Sevkiyatlar } from './sayfalar/Sevkiyat';
import { WmsSayfasi } from './sayfalar/Wms';
import { TmsSayfasi } from './sayfalar/Tms';
import { UretimSayfasi } from './sayfalar/Uretim';
import { UretimMenusu, uretimRotasiMi } from './bilesenler/UretimMenusu';
import { TmsMenusu, tmsRotasiMi, WmsMenusu, wmsRotasiMi } from './bilesenler/LojistikMenusu';
import { Ikon, Logo, type IkonAdi } from './bilesenler/Ikon';
import { Maskot, DawnKarakter, useMaskotAyari } from './bilesenler/Maskot';
import { OnayKutusu } from './bilesenler/Onay';
import { StokMenusu } from './bilesenler/StokSekmeleri';
import { BirimTanimlari, FiyatListesi, HizliStok, PartiListesi, StokEslestirmeSayfasi, StokHareketListesi, TanimListesi, TopluGuncelleme } from './sayfalar/StokTanimlari';
import { stokTanimTuruMu, type StokTanimTuru } from '@erp/ortak';
import { ekranAnahtari } from './bilesenler/ekranBilgileri';
import { MaliAnalizRaporu, MaliKalemler } from './sayfalar/Analiz';
import { MaliyetAnaliziRaporu, MaliyetAyarlari } from './sayfalar/MaliyetAnalizi';
import { FinansMenusu, finansRotasiMi } from './bilesenler/FinansMenusu';
import { BabsIzleme, CariVadeliHareketler, CekSenetListesi, FinansEkstresiSayfasi, FinansEvrakDetaySayfasi, FinansEvrakFormu, FinansEvrakListesi, FinansHareketListesi, FinansHesaplari, HizliCari } from './sayfalar/Finans';
import { finansEvrakTuruMu, finansHesapTuruMu, MUH_FIS_TURLERI, type MuhFisTuru } from '@erp/ortak';
import { MuhasebeMenusu, muhasebeRotasiMi } from './bilesenler/MuhasebeMenusu';
import { SatisMenusu, satisRotasiMi } from './bilesenler/SatisMenusu';
import { SatinalmaMenusu, satinalmaRotasiMi } from './bilesenler/SatinalmaMenusu';
import { SatisFaturaFormu, SatisFaturaListesi, SatisRaporu, SatisTanimlari } from './sayfalar/Satis';
import { SATINALMA_TANIM_TURLERI, SATIS_TANIM_TURLERI, type SatisTanimTuru } from '@erp/ortak';
import { IkMenusu, ikRotasiMi } from './bilesenler/IkMenusu';
import { EgitimListesi, IkTanimlari, IzinDurumlari, IzinListesi, IzinRaporu, OrganizasyonSemasi, PdksListesi, PersonelKarti, PersonelListesi, ResmiTatiller, YillikIzinTanimi } from './sayfalar/InsanKaynaklari';
import { BordroAktarimi, BordroDetaySayfasi, BordroListesi, IkFisListesi, MaasTablosu, MaasTablosuGenel, PersonelMaasListesi } from './sayfalar/Bordro';
import { ikTanimTuruMu, type IkTanimTuru } from '@erp/ortak';
import { EvrakMuhasebelestirme, Mizan, MuhasebeBaglantilari, MuhasebeFisDetay, MuhasebeFisFormu, MuhasebeFisleri, MuhasebeGenelBaglantilar, MuhasebeHareketleri, MuhasebeHesaplari } from './sayfalar/Muhasebe';

const MENU: { rota: string; ad: string; izin: string; ikon: IkonAdi; hedef?: string }[] = [
  { rota: 'panel', ad: 'Özet', izin: '', ikon: 'ozet' },
  { rota: 'finans', ad: 'Finans', izin: 'cari.oku', ikon: 'finans', hedef: 'cariler' },
  { rota: 'muhasebe', ad: 'Muhasebe', izin: 'muhasebe.oku', ikon: 'muhasebe', hedef: 'muhhesaplar' },
  { rota: 'stok', ad: 'Stok', izin: 'stok.oku', ikon: 'stok', hedef: 'stokkartlari' },
  { rota: 'uretim', ad: 'Üretim', izin: 'stok.oku', ikon: 'uretim', hedef: 'uretim-fisler' },
  { rota: 'teklifler', ad: 'Teklifler', izin: 'siparis.oku', ikon: 'teklif' },
  { rota: 'siparisler', ad: 'Siparişler', izin: 'siparis.oku', ikon: 'siparisler' },
  { rota: 'satis', ad: 'Satış', izin: 'fatura.oku|siparis.oku', ikon: 'satis', hedef: 'satisfaturalari' },
  { rota: 'satinalma', ad: 'Satınalma', izin: 'fatura.oku|siparis.oku', ikon: 'satinalma', hedef: 'alisfaturalari' },
  { rota: 'edevlet', ad: 'E-Devlet', izin: 'fatura.oku|siparis.oku', ikon: 'gonder', hedef: 'efatura' },
  { rota: 'ik', ad: 'İnsan Kaynakları', izin: 'ik.oku', ikon: 'cariler', hedef: 'ik-personel' },
  { rota: 'sevkiyat', ad: 'Sevkiyat', izin: 'siparis.oku', ikon: 'kamyon' },
  { rota: 'depolar', ad: 'Depolar', izin: 'stok.oku', ikon: 'depolar' },
  { rota: 'wms', ad: 'Depo Yönetimi', izin: 'stok.oku', ikon: 'raf' },
  { rota: 'tms', ad: 'Taşıma Yönetimi', izin: 'siparis.oku', ikon: 'rota' },
  { rota: 'musterimerkezi', ad: 'Müşteri Merkezi', izin: 'cari.oku', ikon: 'cariler' },
  { rota: 'yonetim', ad: 'Yönetim', izin: 'cari.oku', ikon: 'yonetim' },
  { rota: 'analiz', ad: 'Analiz', izin: 'cari.oku', ikon: 'analiz' },
  { rota: 'raporlar', ad: 'Raporlar', izin: 'cari.oku|stok.oku', ikon: 'raporlar' },
  { rota: 'asistan', ad: 'Asistan', izin: 'cari.oku|stok.oku', ikon: 'asistan' },
  { rota: 'aktarim', ad: 'Veri aktarımı', izin: 'cari.yaz|stok.yaz|muhasebe.yaz', ikon: 'aktarim' },
  { rota: 'sistem', ad: 'Sistem', izin: 'firma.oku', ikon: 'ayarlar', hedef: 'devreyealma' },
];

const hashOku = () => location.hash.slice(1) || 'panel';
const sakla = (k: string, v?: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* yok say */ } };
const getir = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

export function Uygulama({ api, demo, sifirla }: { api: Api; demo: boolean; sifirla?: () => void }) {
  const [oturum, setOturum] = useState(api.oturumVar());
  const [ben, setBen] = useState<Ben>();
  const [hata, setHata] = useState<string>();
  const [firmaId, setFirmaId] = useState<string>();
  const [rota, setRota] = useState(hashOku);
  // Demo verisi başka sekmede değişince açık ekran yeniden yüklenir (form doldururken ya da pencere açıkken beklenir).
  const [tazele, setTazele] = useState(0);
  useEffect(() => {
    if (!demo) return;
    let bekleyen = false;
    const dene = () => {
      const a = document.activeElement;
      const mesgul = !!document.querySelector('dialog[open]') || (a instanceof HTMLElement && a.matches('input, textarea, select'));
      if (mesgul) { if (!bekleyen) { bekleyen = true; setTimeout(() => { bekleyen = false; dene(); }, 3000); } return; }
      setTazele((x) => x + 1);
    };
    addEventListener(DEMO_GUNCELLENDI, dene);
    return () => removeEventListener(DEMO_GUNCELLENDI, dene);
  }, [demo]);
  const [maskot, maskotAyarla] = useMaskotAyari();

  useEffect(() => {
    const dinle = () => setRota(hashOku());
    addEventListener('hashchange', dinle);
    return () => removeEventListener('hashchange', dinle);
  }, []);

  useEffect(() => {
    if (!oturum) return;
    api.ben().then((b) => {
      setBen(b);
      const kayitli = getir('erp.firma');
      setFirmaId(b.firmalar.some((f) => f.id === kayitli) ? kayitli! : b.firmalar[0]?.id);
    }, (e) => { setHata(hataMesaji(e)); api.cikis(); setOturum(false); });
  }, [oturum, api]);

  const baglam = useMemo(() => ben && firmaId ? {
    api, ben, firmaId,
    git: (r: string) => { location.hash = r; },
    izin: (i: string) => {
      const iz = ben.firmalar.find((f) => f.id === firmaId)?.izinler ?? [];
      return iz.includes('*') || iz.includes(i);
    },
  } : undefined, [api, ben, firmaId]);

  if (!oturum) return <Giris api={api} demo={demo} girildi={() => { setHata(undefined); setOturum(true); }} />;
  if (!baglam) return <main><Durum hata={hata} yukleniyor /></main>;

  const anaRota = ikRotasiMi(rota) ? 'ik' : uretimRotasiMi(rota) ? 'uretim' : rota.startsWith('urun') || rota.startsWith('evrak') || rota.startsWith('stok') || rota === 'fiyatgruplari' || rota.startsWith('fiyatlistesi') || rota === 'birimtanimlari' ? 'stok'
    : rota.startsWith('rapor') ? 'raporlar' : rota.startsWith('analiz') ? 'analiz' : rota.startsWith('fatura-') ? 'satis' : rota.startsWith('irsaliye-') || rota === 'irsaliyeler' ? 'satis' : rota.startsWith('siparis-') ? 'siparisler' : rota.startsWith('teklif-') ? 'teklifler'
    : satinalmaRotasiMi(rota) ? 'satinalma' : satisRotasiMi(rota) ? 'satis' : edevletRotasiMi(rota) ? 'edevlet' : muhasebeRotasiMi(rota) ? 'muhasebe' : finansRotasiMi(rota) ? 'finans' : wmsRotasiMi(rota) ? 'wms' : tmsRotasiMi(rota) ? 'tms' : rota.startsWith('sevk') ? 'sevkiyat' : sistemRotasiMi(rota) ? 'sistem' : rota;
  const ek = (onEk: string) => (rota.startsWith(`${onEk}-`) ? rota.slice(onEk.length + 1) : undefined);
  let sayfa;
  if (rota.startsWith('urun-')) sayfa = <UrunKartiSayfasi key={rota} id={rota.slice(5)} />;
  else if (rota.startsWith('fatura-')) sayfa = <FaturaDetaySayfasi key={rota} id={rota.slice(7)} />;
  else if (rota.startsWith('siparis-')) sayfa = <SiparisDetaySayfasi key={rota} id={rota.slice(8)} />;
  else if (rota.startsWith('carikart-')) {
    const [x, s] = rota.slice(9).split('~');
    sayfa = x === 'yeni' ? <CariKartiSayfasi key={rota} sinif={s === 'aday' || s === 'perakende' ? s : undefined} /> : <CariKartiSayfasi key={rota} id={x} />;
  }
  else if (rota.startsWith('cari-')) sayfa = <CariDetay key={rota} cariId={rota.slice(5)} />;
  else if (rota.startsWith('stoktanim-') && stokTanimTuruMu(rota.slice(10))) sayfa = <TanimListesi key={rota} tur={rota.slice(10) as StokTanimTuru} />;
  else if (rota === 'stokpartiler' || rota === 'stokpartiler-liste' || rota === 'stokpartiler-toplu') sayfa = <PartiListesi key={rota} mod={rota === 'stokpartiler' ? 'takip' : rota === 'stokpartiler-liste' ? 'liste' : 'toplu'} />;
  else if (rota === 'stokhareketleri' || rota === 'stokhareketleri-parti') sayfa = <StokHareketListesi key={rota} parti={rota.endsWith('-parti')} />;
  else if (rota === 'fiyatlistesi-satis' || rota === 'fiyatlistesi-alis') sayfa = <FiyatListesi key={rota} tur={rota.endsWith('alis') ? 'alis' : 'satis'} />;
  else if (rota === 'stokeslestirme' || rota === 'stokeslestirme-analiz') sayfa = <StokEslestirmeSayfasi key={rota} analiz={rota.endsWith('analiz')} />;
  else if (rota === 'birimtanimlari') sayfa = <BirimTanimlari />;
  else if (rota === 'stoktoplu') sayfa = <TopluGuncelleme />;
  else if (rota === 'stokhizli') sayfa = <HizliStok />;
  else if (rota === 'stokkartlari-hizmet' || rota === 'stokkartlari-serili') sayfa = <Urunler key={rota} gorunum={rota.endsWith('hizmet') ? 'hizmet' : 'serili'} />;
  else if (rota.startsWith('stok-')) sayfa = <Stok key={rota} depoId={rota.slice(5)} />;
  else if (rota.startsWith('evrak-')) sayfa = <EvrakSayfasi key={rota} id={rota.slice(6)} />;
  else if (rota === 'stokevraklari') sayfa = <StokEvraklari />;
  else if (rota === 'stokekstre' || rota.startsWith('stokekstre-')) sayfa = <StokEkstresiSayfasi key={rota} urunId={ek('stokekstre')} bolum="stok" />;
  else if (rota === 'rapor-envanter') sayfa = <StokEnvanteri />;
  else if (rota === 'rapor-stokekstre' || rota.startsWith('rapor-stokekstre-')) sayfa = <StokEkstresiSayfasi key={rota} urunId={ek('rapor-stokekstre')} bolum="rapor" />;
  else if (rota === 'cariekstre' || rota.startsWith('cariekstre-')) sayfa = <CariEkstresiSayfasi key={rota} cariId={ek('cariekstre')} bolum="cari" />;
  else if (rota === 'rapor-cariekstre' || rota.startsWith('rapor-cariekstre-')) sayfa = <CariEkstresiSayfasi key={rota} cariId={ek('rapor-cariekstre')} bolum="rapor" />;
  else if (rota === 'carihareketler') sayfa = <CariHareketleri />;
  else if (rota === 'cariler') sayfa = <Cariler key="normal" />;
  else if (rota === 'cariler-perakende') sayfa = <Cariler key="perakende" sinif="perakende" />;
  else if (rota === 'cariler-aday') sayfa = <Cariler key="aday" sinif="aday" />;
  else if (rota === 'carihizli') sayfa = <HizliCari />;
  else if (rota === 'carivadeli') sayfa = <CariVadeliHareketler />;
  else if (rota.startsWith('finanshesap-') && finansHesapTuruMu(rota.slice(12))) sayfa = <FinansHesaplari key={rota} tur={rota.slice(12) as 'kasa'} />;
  else if (rota === 'finansekstre' || rota.startsWith('finansekstre-')) sayfa = <FinansEkstresiSayfasi key={rota} hesapId={ek('finansekstre')} />;
  else if (rota === 'finanshareket' || rota.startsWith('finanshareket-')) sayfa = <FinansHareketListesi key={rota} tur={finansHesapTuruMu(ek('finanshareket') ?? '') ? ek('finanshareket') as 'kasa' : undefined} />;
  else if (rota.startsWith('finansevrakdetay-')) sayfa = <FinansEvrakDetaySayfasi key={rota} id={rota.slice(17)} />;
  else if (rota === 'finansevrak' || rota.startsWith('finansevrak-')) {
    const [g, cariId] = (ek('finansevrak') ?? '').split('~');
    sayfa = <FinansEvrakListesi key={rota} grup={['kasa', 'banka', 'bordro', 'mahsup', 'cari'].includes(g) ? g as 'kasa' : undefined} cariId={cariId || undefined} />;
  }
  else if (rota.startsWith('finansyeni-')) {
    const [t, cariId, hesapId] = rota.slice(11).split('~');
    sayfa = finansEvrakTuruMu(t) ? <FinansEvrakFormu key={rota} tur={t} cariId={cariId || undefined} hesapId={hesapId || undefined} /> : <Panel />;
  }
  else if (rota === 'ceksenet' || rota === 'ceksenet-acik') sayfa = <CekSenetListesi key={rota} acik={rota.endsWith('acik')} />;
  else if (rota === 'babs') sayfa = <BabsIzleme />;
  else if (rota === 'musterimerkezi') sayfa = <MusteriMerkezi />;
  else if (rota === 'uyarilar') sayfa = <Uyarilar />;
  else if (rota.startsWith('iktanim-') && ikTanimTuruMu(rota.slice(8))) sayfa = <IkTanimlari key={rota} tur={rota.slice(8) as IkTanimTuru} />;
  else if (rota === 'ik' || rota === 'ik-personel') sayfa = <PersonelListesi key="personel" />;
  else if (rota === 'ik-subecalisanlari') sayfa = <PersonelListesi key="sube" gorunum="sube" />;
  else if (rota === 'ik-rapor-personel') sayfa = <PersonelListesi key="rapor" gorunum="rapor" />;
  else if (rota.startsWith('ik-personelkart-')) sayfa = <PersonelKarti key={rota} id={rota.slice(16) === 'yeni' ? undefined : rota.slice(16)} />;
  else if (rota === 'ik-organizasyon') sayfa = <OrganizasyonSemasi />;
  else if (rota === 'ik-izinler') sayfa = <IzinListesi />;
  else if (rota === 'ik-izindurum') sayfa = <IzinDurumlari />;
  else if (rota === 'ik-izinraporu') sayfa = <IzinRaporu />;
  else if (rota === 'ik-tatiller') sayfa = <ResmiTatiller />;
  else if (rota === 'ik-pdks') sayfa = <PdksListesi />;
  else if (rota === 'ik-yillikizin') sayfa = <YillikIzinTanimi />;
  else if (rota === 'ik-bordrolar') sayfa = <BordroListesi />;
  else if (rota.startsWith('ik-bordro-')) sayfa = <BordroDetaySayfasi key={rota} id={rota.slice(10)} />;
  else if (rota === 'ik-bordroaktar') sayfa = <BordroAktarimi />;
  else if (rota === 'ik-fisler-tahakkuk' || rota === 'ik-fisler-odeme') sayfa = <IkFisListesi key={rota} tur={rota.endsWith('odeme') ? 'odeme' : 'tahakkuk'} />;
  else if (rota === 'ik-rapor-brut' || rota === 'ik-rapor-net') sayfa = <MaasTablosu key={rota} alan={rota.endsWith('net') ? 'net' : 'brut'} />;
  else if (rota === 'ik-rapor-genel') sayfa = <MaasTablosuGenel />;
  else if (rota === 'ik-rapor-maas') sayfa = <PersonelMaasListesi />;
  else if (rota === 'ik-egitimler' || rota === 'ik-sinavlar') sayfa = <EgitimListesi key={rota} sinav={rota === 'ik-sinavlar'} />;
  else if (rota === 'sirketbilgileri') sayfa = <SirketBilgileriSayfasi />;
  else if (rota === 'sistem' || rota === 'devreyealma') sayfa = <DevreyeAlma />;
  else if (rota === 'muhhesaplar') sayfa = <MuhasebeHesaplari />;
  else if (rota === 'muhhareket' || rota.startsWith('muhhareket-')) sayfa = <MuhasebeHareketleri key={rota} kod={ek('muhhareket')} />;
  else if (rota === 'muhfisler') sayfa = <MuhasebeFisleri />;
  else if (rota.startsWith('muhfis-')) sayfa = <MuhasebeFisDetay key={rota} id={rota.slice(7)} />;
  else if (rota.startsWith('muhfisyeni-') && rota.slice(11) in MUH_FIS_TURLERI) sayfa = <MuhasebeFisFormu key={rota} tur={rota.slice(11) as MuhFisTuru} />;
  else if (rota === 'muhbekleyen') sayfa = <EvrakMuhasebelestirme />;
  else if (rota === 'muhbaglanti-stok' || rota === 'muhbaglanti-cari') sayfa = <MuhasebeBaglantilari key={rota} tur={rota.slice(12) as 'stok'} />;
  else if (rota === 'muhayar') sayfa = <MuhasebeGenelBaglantilar />;
  else if (rota === 'mizan') sayfa = <Mizan />;
  else if (rota === 'siparisler') sayfa = <Siparisler />;
  else if (rota === 'siparisler-guncel' || rota === 'siparisler-kismi') sayfa = <Siparisler key={rota} gorunum={rota.endsWith('kismi') ? 'kismi' : 'guncel'} />;
  else if (rota === 'satisfaturalari' || rota === 'satis') sayfa = <SatisFaturaListesi key="satis" />;
  else if (rota === 'satisiadeleri') sayfa = <SatisFaturaListesi key="iade" iade />;
  else if (rota === 'satisfaturayeni' || rota.startsWith('satisfaturayeni-')) sayfa = <SatisFaturaFormu key={rota} tur={ek('satisfaturayeni')} />;
  else if (rota === 'alisfaturalari' || rota === 'satinalma') sayfa = <SatisFaturaListesi key="alis" yon="alis" />;
  else if (rota === 'alisiadeleri') sayfa = <SatisFaturaListesi key="alisiade" yon="alis" iade />;
  else if (rota === 'alisfaturayeni' || rota.startsWith('alisfaturayeni-')) sayfa = <SatisFaturaFormu key={rota} yon="alis" tur={ek('alisfaturayeni')} />;
  else if (rota === 'alisraporu') sayfa = <SatisRaporu key="alis" yon="alis" />;
  else if (rota === 'irsaliyeler-alis' || rota === 'irsaliyeler-satis') sayfa = <Irsaliyeler key={rota} sabitYon={rota.endsWith('alis') ? 'alis' : 'satis'} />;
  else if (rota === 'irsaliyeler-satisiade' || rota === 'irsaliyeler-alisiade') sayfa = <Irsaliyeler key={rota} sabitYon={rota.startsWith('irsaliyeler-alis') ? 'alis' : 'satis'} ilkTur={rota.endsWith('alisiade') ? 'alis_iade' : 'satis_iade'} />;
  else if (rota.startsWith('irsaliyeyeni-')) sayfa = <IrsaliyeFormu key={rota} tur={rota.slice(13)} yon={irsaliyeTuru(rota.slice(13)).yon} />;
  else if (rota === 'siparisler-satinalma') sayfa = <Siparisler key={rota} gorunum="satinalma" />;
  else if (rota.startsWith('satistanim-') && [...SATIS_TANIM_TURLERI, ...SATINALMA_TANIM_TURLERI].some((t) => t.tur === rota.slice(11))) sayfa = <SatisTanimlari key={rota} tur={rota.slice(11) as SatisTanimTuru} />;
  else if (rota === 'satisraporu') sayfa = <SatisRaporu key="satis" />;
  else if (rota === 'teklifler') sayfa = <Teklifler />;
  else if (rota.startsWith('teklif-')) sayfa = <TeklifDetaySayfasi key={rota} id={rota.slice(7)} />;
  else if (rota === 'faturalar') sayfa = <SatisFaturaListesi key="satis" />;
  else if (rota === 'efatura' || rota === 'earsiv' || rota === 'eirsaliye' || rota === 'edevlet') sayfa = <EBelgeKutusu key={rota} kutu={(rota === 'edevlet' ? 'efatura' : rota) as Kutu} />;
  else if (rota === 'efatura-gelen' || rota === 'eirsaliye-gelen') sayfa = <EBelgeKutusu key={rota} kutu={rota.slice(0, -6) as Kutu} gelen />;
  else if (rota === 'ebelgeeslestirme') sayfa = <EBelgeEslestirme />;
  else if (rota === 'ebelgeayarlari') sayfa = <EBelgeAyarlari />;
  else if (rota === 'ebelgeseriler') sayfa = <EBelgeSeriTanimlari />;
  else if (rota === 'numaralandirma') sayfa = <EvrakNumaralari />;
  else if (rota === 'irsaliyeler') sayfa = <Irsaliyeler />;
  else if (rota.startsWith('irsaliye-')) sayfa = <IrsaliyeDetaySayfasi key={rota} id={rota.slice(9)} />;
  else if (wmsRotasiMi(rota)) sayfa = <WmsSayfasi rota={rota} />;
  else if (tmsRotasiMi(rota)) sayfa = <TmsSayfasi rota={rota} />;
  else if (uretimRotasiMi(rota)) sayfa = <UretimSayfasi rota={rota} />;
  else if (rota.startsWith('sevk-')) sayfa = <SevkiyatDetaySayfasi key={rota} id={rota.slice(5)} />;
  else if (rota === 'sevkiyat' || rota === 'sevkiyat-toplama' || rota === 'sevkiyat-araclar') {
    sayfa = <Sevkiyatlar sekme={rota === 'sevkiyat' ? 'pano' : rota === 'sevkiyat-toplama' ? 'toplama' : 'araclar'} />;
  }
  else if (rota === 'stokkartlari' || rota === 'urunler') sayfa = <Urunler />;
  else if (rota === 'fiyatgruplari') sayfa = <FiyatGruplari />;
  else if (rota === 'depolar') sayfa = <Depolar />;
  else if (rota === 'stok') sayfa = <Stok key="stok" />;
  else if (rota === 'aktarim') sayfa = <Aktarim />;
  else if (rota === 'raporlar') sayfa = <Raporlar />;
  else if (rota === 'yonetim') sayfa = <Yonetim />;
  else if (rota === 'analiz') sayfa = <MaliAnalizRaporu />;
  else if (rota === 'analiz-kalemler') sayfa = <MaliKalemler />;
  else if (rota === 'analiz-maliyet') sayfa = <MaliyetAnaliziRaporu />;
  else if (rota === 'analiz-maliyetayar') sayfa = <MaliyetAyarlari />;
  else if (rota === 'asistan') sayfa = <Asistan />;
  else sayfa = <Panel />;

  return (
    <Baglam.Provider value={baglam}>
      <div className="duzen">
        <aside className="yan">
          <Logo />
          {ben!.firmalar.length > 1 && (
            <select aria-label="Firma" id="firma-secici" value={firmaId} onChange={(e) => {
              setFirmaId(e.target.value); sakla('erp.firma', e.target.value);
              if (rota.includes('-')) location.hash = anaRota;
            }}>
              {ben!.firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}
            </select>
          )}
          <nav>
            {MENU.filter((m) => (!m.izin || m.izin.split('|').some(baglam.izin)) && (m.rota !== 'sistem' || ben!.firmalar.find((f) => f.id === firmaId)?.tur !== 'franchise')).map((m) => (
              <a key={m.rota} href={`#${m.hedef ?? m.rota}`} className={anaRota === m.rota ? 'aktif' : ''}><Ikon ad={m.ikon} />{m.ad}{m.rota === 'sistem' && <UyariRozeti />}</a>
            ))}
          </nav>
          <div className="alt">
            {maskot.gizli && (
              <button className="maskot-goster" onClick={() => maskotAyarla({ gizli: false })}>
                <span className="mini-tan"><DawnKarakter ifade="mutlu" kirp={false} bak={{ x: 0, y: 0 }} /></span>Dawn'ı göster
              </button>
            )}
            <span>{ben!.adSoyad}</span>
            <button onClick={() => { api.cikis(); sakla('erp.firma'); setBen(undefined); setOturum(false); }}><Ikon ad="cikis" boyut={18} />Çıkış</button>
            {demo && sifirla && <button onClick={() => { sifirla(); location.reload(); }}><Ikon ad="yenile" boyut={18} />Örnek veriyi sıfırla</button>}
          </div>
        </aside>
        <main key={`${firmaId}-${tazele}`}>{anaRota === 'stok' && <StokMenusu rota={rota} />}{anaRota === 'finans' && <FinansMenusu rota={rota} />}{anaRota === 'muhasebe' && <MuhasebeMenusu rota={rota} />}{anaRota === 'sistem' && <SistemMenusu rota={rota} />}{anaRota === 'edevlet' && <EDevletMenusu rota={rota} />}{anaRota === 'satis' && <SatisMenusu rota={rota} />}{anaRota === 'satinalma' && <SatinalmaMenusu rota={rota} />}{anaRota === 'ik' && <IkMenusu rota={rota} />}{anaRota === 'wms' && <WmsMenusu rota={rota} />}{anaRota === 'tms' && <TmsMenusu rota={rota} />}{anaRota === 'uretim' && <UretimMenusu rota={rota} />}{sayfa}</main>
      </div>
      <OnayKutusu />
      <Maskot sayfa={anaRota} ekran={ekranAnahtari(rota)} asistanaGit={() => { location.hash = 'asistan'; }} />
    </Baglam.Provider>
  );
}
