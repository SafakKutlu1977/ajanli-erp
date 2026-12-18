/**
 * Muhasebe modülünün Desen tarzı şerit menüsü: Hesaplar, Evraklar, Tanımlar, Raporlar.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const MUHASEBE_MENUSU: Grup[] = [
  { baslik: 'Hesaplar', sutunlar: [
    [{ yazi: 'Muhasebe hesapları', rota: 'muhhesaplar', ikon: 'muhasebe' }, { yazi: 'Muhasebe hareketleri', rota: 'muhhareket', ikon: 'hareket' }],
  ] },
  { baslik: 'Evraklar', sutunlar: [
    [{ yazi: 'Muhasebe fişleri', rota: 'muhfisler', ikon: 'not' }, { yazi: 'Yeni mahsup fişi', rota: 'muhfisyeni-mahsup', ikon: 'arti' }],
    [{ yazi: 'Yeni tahsil fişi', rota: 'muhfisyeni-tahsil', ikon: 'kasa' }, { yazi: 'Yeni tediye fişi', rota: 'muhfisyeni-tediye', ikon: 'kasa' }],
    [{ yazi: 'Açılış fişi', rota: 'muhfisyeni-acilis', ikon: 'not' }],
  ] },
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'Evrak muhasebeleştirme', rota: 'muhbekleyen', ikon: 'onay' }, { yazi: 'Stok muhasebe bağlantıları', rota: 'muhbaglanti-stok', ikon: 'stok' }],
    [{ yazi: 'Cari muhasebe bağlantıları', rota: 'muhbaglanti-cari', ikon: 'cariler' }, { yazi: 'Genel ve KDV bağlantıları', rota: 'muhayar', ikon: 'ayarlar' }],
    [{ yazi: 'Hesap planı aktar', rota: 'aktarim-hesap', ikon: 'aktarim' }],
  ] },
  { baslik: 'Raporlar', sutunlar: [
    [{ yazi: 'Mizan', rota: 'mizan', ikon: 'rapor' }, { yazi: 'Muavin defter', rota: 'muhhareket', ikon: 'raporlar' }],
  ] },
];

function aktifMi(o: Oge, rota: string) {
  if (rota === o.rota) return true;
  if (o.rota === 'muhfisler' && rota.startsWith('muhfis-')) return true;
  if (o.rota === 'muhhareket' && o.ikon === 'hareket' && rota.startsWith('muhhareket-')) return true;
  return false;
}

export function MuhasebeMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Muhasebe" ikon="muhasebe" anahtar="erp.muhasebemenu.acik" menu={MUHASEBE_MENUSU} rota={rota} aktifMi={aktifMi} />;
}

/** Bir rotanın Muhasebe modülüne ait olup olmadığı. */
export const muhasebeRotasiMi = (rota: string) => /^(muh|mizan)/.test(rota);
