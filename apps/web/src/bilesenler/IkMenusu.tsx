/**
 * İnsan kaynakları modülünün şerit menüsü (Desen'deki İnsan Kaynakları sekmesi): listeler, İK evrakları,
 * izinler, tanımlar, raporlar ve eğitim.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

const t = (tur: string) => `iktanim-${tur}`;
export const IK_MENUSU: Grup[] = [
  { baslik: 'Listeler', sutunlar: [
    [{ yazi: 'Personel listesi', rota: 'ik-personel', ikon: 'cariler' }, { yazi: 'Şube çalışanları listesi', rota: 'ik-subecalisanlari', ikon: 'firma' }, { yazi: 'Departman listesi', rota: t('departman'), ikon: 'etiket' }],
    [{ yazi: 'Organizasyon şeması', rota: 'ik-organizasyon', ikon: 'yonetim' }, { yazi: 'Ünvan listesi', rota: t('unvan'), ikon: 'etiket' }, { yazi: 'Bölüm listesi', rota: t('bolum'), ikon: 'etiket' }],
    [{ yazi: 'Personel izin listesi', rota: 'ik-izinler', ikon: 'not' }, { yazi: 'Personel izin kullanım durumları', rota: 'ik-izindurum', ikon: 'onay' }, { yazi: 'Personel izin kullanım raporu', rota: 'ik-izinraporu', ikon: 'rapor' }],
    [{ yazi: 'Resmi tatil günleri listesi', rota: 'ik-tatiller', ikon: 'not' }, { yazi: 'PDKS giriş çıkış listesi', rota: 'ik-pdks', ikon: 'hareket' }, { yazi: 'Vardiya listesi', rota: t('vardiya'), ikon: 'yenile' }],
  ] },
  { baslik: 'İK evraklar', sutunlar: [
    [{ yazi: 'Bordro listesi', rota: 'ik-bordrolar', ikon: 'fatura' }, { yazi: 'Tahakkuk fişi listesi', rota: 'ik-fisler-tahakkuk', ikon: 'muhasebe' }, { yazi: 'Ödeme fişi listesi', rota: 'ik-fisler-odeme', ikon: 'para' }],
    [{ yazi: 'Bordro aktarımı (başka programdan)', rota: 'ik-bordroaktar', ikon: 'aktarim' }],
  ] },
  { baslik: 'İK izinler', sutunlar: [
    [{ yazi: 'Yıllık izin tanımı', rota: 'ik-yillikizin', ikon: 'ayarlar' }, { yazi: 'İzin türü listesi', rota: t('izin_turu'), ikon: 'etiket' }],
  ] },
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'İK ödeme anahtarı listesi', rota: t('odeme_anahtari'), ikon: 'para' }],
  ] },
  { baslik: 'İK raporlar', sutunlar: [
    [{ yazi: 'Brüt maaş tablosu', rota: 'ik-rapor-brut', ikon: 'rapor' }, { yazi: 'Brüt maaş tablosu (genel)', rota: 'ik-rapor-genel', ikon: 'raporlar' }, { yazi: 'Net maaş yıllık tablosu', rota: 'ik-rapor-net', ikon: 'rapor' }],
    [{ yazi: 'Personel liste raporu', rota: 'ik-rapor-personel', ikon: 'cariler' }, { yazi: 'Personel maaş listesi', rota: 'ik-rapor-maas', ikon: 'para' }],
  ] },
  { baslik: 'Eğitim', sutunlar: [
    [{ yazi: 'Eğitim listesi', rota: 'ik-egitimler', ikon: 'not' }, { yazi: 'Eğitim grupları', rota: t('egitim_grubu'), ikon: 'cariler' }, { yazi: 'Eğitim kategori listesi', rota: t('egitim_kategori'), ikon: 'etiket' }],
    [{ yazi: 'Sınav listesi', rota: 'ik-sinavlar', ikon: 'onay' }, { yazi: 'Soru kategori formu', rota: t('soru_kategori'), ikon: 'etiket' }],
  ] },
];

export const ikRotasiMi = (rota: string) => rota === 'ik' || rota.startsWith('ik-') || rota.startsWith('iktanim-');

function aktifMi(o: Oge, rota: string) {
  if (o.rota === rota) return true;
  if (o.rota === 'ik-personel' && (rota === 'ik' || rota.startsWith('ik-personelkart-'))) return true;
  if (o.rota === 'ik-bordrolar' && rota.startsWith('ik-bordro-')) return true;
  return false;
}

export function IkMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="İnsan Kaynakları" ikon="cariler" anahtar="erp.ikmenu.acik" menu={IK_MENUSU} rota={rota} aktifMi={aktifMi} />;
}
