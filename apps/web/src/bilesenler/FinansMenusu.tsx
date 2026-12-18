/**
 * Finans modülünün Desen tarzı şerit menüsü: Hesaplar, Evraklar, Hareketler, Raporlar, İşlemler.
 * Cari hesaplar, kasa, banka, POS ve çek/senet ekranları bu menünün altındadır.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const FINANS_MENUSU: Grup[] = [
  { baslik: 'Hesaplar', sutunlar: [
    [{ yazi: 'Müşteri Merkezi', rota: 'musterimerkezi', ikon: 'cariler' }, { yazi: 'Banka hesapları', rota: 'finanshesap-banka', ikon: 'banka' }, { yazi: 'Cari adayları', rota: 'cariler-aday', ikon: 'cariler' }, { yazi: 'Cari hesaplar', rota: 'cariler', ikon: 'cariler' }],
    [{ yazi: 'Perakende cari hesaplar', rota: 'cariler-perakende', ikon: 'cariler' }, { yazi: 'Hızlı cari', rota: 'carihizli', ikon: 'arti' }, { yazi: 'Kasa hesapları', rota: 'finanshesap-kasa', ikon: 'kasa' }],
    [{ yazi: 'POS hesapları', rota: 'finanshesap-pos', ikon: 'kart' }, { yazi: 'Çek-senetler (ödenmemiş)', rota: 'ceksenet-acik', ikon: 'cek' }, { yazi: 'Çek-senet listesi', rota: 'ceksenet', ikon: 'cek' }],
  ] },
  { baslik: 'Evraklar', sutunlar: [
    [{ yazi: 'Toplu fiş listesi', rota: 'finansevrak-mahsup', ikon: 'not' }, { yazi: 'Banka evrak listesi', rota: 'finansevrak-banka', ikon: 'banka' }, { yazi: 'Kasa evrak listesi', rota: 'finansevrak-kasa', ikon: 'kasa' }],
    [{ yazi: 'Cari evrak listesi', rota: 'finansevrak-cari', ikon: 'cariler' }, { yazi: 'Çek senet bordro listesi', rota: 'finansevrak-bordro', ikon: 'cek' }, { yazi: 'Genel evrak listesi', rota: 'finansevrak', ikon: 'not' }],
    [{ yazi: 'Online cari Ba-Bs izleme', rota: 'babs', ikon: 'rapor' }],
  ] },
  { baslik: 'Hareketler', sutunlar: [
    [{ yazi: 'Banka hareket listesi', rota: 'finanshareket-banka', ikon: 'banka' }, { yazi: 'Cari hareket listesi', rota: 'carihareketler', ikon: 'hareket' }, { yazi: 'Cari vadeli hareketler', rota: 'carivadeli', ikon: 'hareket' }],
    [{ yazi: 'Kasa hareket listesi', rota: 'finanshareket-kasa', ikon: 'kasa' }, { yazi: 'POS hareket listesi', rota: 'finanshareket-pos', ikon: 'kart' }, { yazi: 'Tüm hesap hareketleri', rota: 'finanshareket', ikon: 'hareket' }],
  ] },
  { baslik: 'Raporlar', sutunlar: [
    [{ yazi: 'Cari ekstresi', rota: 'cariekstre', ikon: 'rapor' }, { yazi: 'Kasa / banka ekstresi', rota: 'finansekstre', ikon: 'rapor' }, { yazi: 'Vade ve yaşlandırma', rota: 'carivadeli', ikon: 'raporlar' }],
  ] },
  { baslik: 'Tanımlar ve işlemler', sutunlar: [
    [{ yazi: 'Kasa tahsilat', rota: 'finansyeni-kasa_tahsilat', ikon: 'kasa' }, { yazi: 'Kasa ödeme', rota: 'finansyeni-kasa_odeme', ikon: 'kasa' }, { yazi: 'Gelen havale / EFT', rota: 'finansyeni-banka_gelen', ikon: 'banka' }],
    [{ yazi: 'Gönderilen havale / EFT', rota: 'finansyeni-banka_giden', ikon: 'banka' }, { yazi: 'POS tahsilatı', rota: 'finansyeni-pos_tahsilat', ikon: 'kart' }, { yazi: 'Virman', rota: 'finansyeni-virman', ikon: 'transfer' }],
    [{ yazi: 'Çek/senet girişi', rota: 'finansyeni-cek_giris', ikon: 'cek' }, { yazi: 'Çek/senet çıkışı', rota: 'finansyeni-cek_cikis', ikon: 'cek' }, { yazi: 'Toplu fiş (mahsup)', rota: 'finansyeni-mahsup', ikon: 'not' }],
  ] },
];

function aktifMi(o: Oge, rota: string) {
  if (rota === o.rota) return true;
  if (o.rota === 'cariler' && (rota.startsWith('cari-') || rota.startsWith('carikart-'))) return true;
  if (o.rota === 'cariekstre' && rota.startsWith('cariekstre-')) return true;
  if (o.rota === 'finansekstre' && rota.startsWith('finansekstre-')) return true;
  if (o.rota === 'finansevrak' && rota.startsWith('finansevrakdetay-')) return true;
  return false;
}

export function FinansMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Finans" ikon="finans" anahtar="erp.finansmenu.acik" menu={FINANS_MENUSU} rota={rota} aktifMi={aktifMi} />;
}

/** Bir rotanın Finans modülüne ait olup olmadığı (yan menüde Finans'ı işaretlemek için). */
export const finansRotasiMi = (rota: string) => /^(cari|finans|ceksenet|babs)/.test(rota);
