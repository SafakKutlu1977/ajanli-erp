/**
 * Satış modülünün şerit menüsü (Desen'deki Satış sekmesi): evrak listeleri, yeni evrak, tanımlar ve raporlar.
 * Teklif, sipariş, irsaliye ve sevkiyat ekranları da satış sürecinin parçası olduğu için buradan açılır.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const SATIS_MENUSU: Grup[] = [
  { baslik: 'Evrak listesi', sutunlar: [
    [{ yazi: 'Satış fatura listesi', rota: 'satisfaturalari', ikon: 'fatura' }, { yazi: 'Satış iade fişi listesi', rota: 'satisiadeleri', ikon: 'transfer' }],
    [{ yazi: 'Satış iade irsaliye listesi', rota: 'irsaliyeler-satisiade', ikon: 'transfer' }, { yazi: 'Tüm irsaliyeler', rota: 'irsaliyeler', ikon: 'irsaliye' }],
    [{ yazi: 'Satış irsaliye listesi', rota: 'irsaliyeler-satis', ikon: 'irsaliye' }, { yazi: 'Satış sipariş listesi', rota: 'siparisler', ikon: 'siparisler' }],
    [{ yazi: 'Güncel sipariş listesi', rota: 'siparisler-guncel', ikon: 'siparisler' }, { yazi: 'Kısmi sipariş listesi', rota: 'siparisler-kismi', ikon: 'siparisler' }],
    [{ yazi: 'Satış sevkiyat listesi', rota: 'sevkiyat', ikon: 'kamyon' }, { yazi: 'Satış teklif listesi', rota: 'teklifler', ikon: 'teklif' }],
  ] },
  { baslik: 'Yeni evrak', sutunlar: [
    [{ yazi: 'Toptan satış faturası', rota: 'satisfaturayeni-toptan', ikon: 'fatura' }, { yazi: 'Verilen hizmet faturası', rota: 'satisfaturayeni-hizmet', ikon: 'fatura' }],
    [{ yazi: 'İhracat faturası', rota: 'satisfaturayeni-ihracat', ikon: 'fatura' }, { yazi: 'Tevkifatlı fatura', rota: 'satisfaturayeni-tevkifatli', ikon: 'fatura' }],
    [{ yazi: 'Satış iade fişi', rota: 'satisfaturayeni-iade', ikon: 'transfer' }, { yazi: 'Diğer fatura türleri', rota: 'satisfaturayeni', ikon: 'arti' }],
    [{ yazi: 'Toptan satış irsaliyesi', rota: 'irsaliyeyeni-toptan_satis', ikon: 'irsaliye' }, { yazi: 'Perakende satış irsaliyesi', rota: 'irsaliyeyeni-perakende_satis', ikon: 'irsaliye' }],
    [{ yazi: 'Satış iade irsaliyesi', rota: 'irsaliyeyeni-satis_iade', ikon: 'transfer' }],
  ] },
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'Satış personel listesi', rota: 'satistanim-personel', ikon: 'cariler' }],
    [{ yazi: 'Satış iade nedeni listesi', rota: 'satistanim-iade_nedeni', ikon: 'not' }, { yazi: 'Satış iade kesinti nedeni listesi', rota: 'satistanim-iade_kesinti_nedeni', ikon: 'not' }],
  ] },
  { baslik: 'Raporlar', sutunlar: [
    [{ yazi: 'Satış faturaları raporu', rota: 'satisraporu', ikon: 'rapor' }, { yazi: 'e-Fatura posta kutusu', rota: 'efatura', ikon: 'gonder' }],
  ] },
];

const SATIS_ROTALARI = new Set(['satisfaturalari', 'satisiadeleri', 'satisraporu', 'satisfaturayeni', 'siparisler-guncel', 'siparisler-kismi', 'irsaliyeler-satis', 'irsaliyeler-satisiade', 'irsaliyeler']);
export const satisRotasiMi = (rota: string) => SATIS_ROTALARI.has(rota) || rota.startsWith('satisfaturayeni-') || rota.startsWith('satistanim-')
  || ['toptan_satis', 'perakende_satis', 'satis_iade'].some((t) => rota === `irsaliyeyeni-${t}`);

function aktifMi(o: Oge, rota: string) {
  return o.rota === rota || (o.rota === 'satisfaturayeni' && rota.startsWith('satisfaturayeni-') && !SATIS_MENUSU[1].sutunlar.flat().some((x) => x.rota === rota));
}

export function SatisMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Satış" ikon="satis" anahtar="erp.satismenu.acik" menu={SATIS_MENUSU} rota={rota} aktifMi={aktifMi} />;
}
