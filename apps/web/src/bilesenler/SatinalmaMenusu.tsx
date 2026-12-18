/**
 * Satınalma modülünün şerit menüsü (Desen'deki Satınalma sekmesi): evrak listeleri, yeni evrak, tanımlar,
 * tedarikçi kaydı ve raporlar.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const SATINALMA_MENUSU: Grup[] = [
  { baslik: 'Evrak listesi', sutunlar: [
    [{ yazi: 'Satınalma fatura listesi', rota: 'alisfaturalari', ikon: 'fatura' }, { yazi: 'Satınalma iade fişi listesi', rota: 'alisiadeleri', ikon: 'transfer' }],
    [{ yazi: 'Satınalma irsaliye listesi', rota: 'irsaliyeler-alis', ikon: 'irsaliye' }, { yazi: 'Satınalma sipariş listesi', rota: 'siparisler-satinalma', ikon: 'siparisler' }],
    [{ yazi: 'Satınalma iade irsaliye listesi', rota: 'irsaliyeler-alisiade', ikon: 'transfer' }],
  ] },
  { baslik: 'Yeni evrak', sutunlar: [
    [{ yazi: 'Toptan alış faturası', rota: 'alisfaturayeni-alis', ikon: 'fatura' }, { yazi: 'Alınan hizmet faturası', rota: 'alisfaturayeni-alis_hizmet', ikon: 'fatura' }],
    [{ yazi: 'İthalat faturası', rota: 'alisfaturayeni-ithalat', ikon: 'fatura' }, { yazi: 'Tevkifatlı alış faturası', rota: 'alisfaturayeni-alis_tevkifatli', ikon: 'fatura' }],
    [{ yazi: 'Satınalma iade fişi', rota: 'alisfaturayeni-alis_iade', ikon: 'transfer' }, { yazi: 'Diğer fatura türleri', rota: 'alisfaturayeni', ikon: 'arti' }],
    [{ yazi: 'Toptan alış irsaliyesi', rota: 'irsaliyeyeni-toptan_alis', ikon: 'irsaliye' }, { yazi: 'Satınalma iade irsaliyesi', rota: 'irsaliyeyeni-alis_iade', ikon: 'transfer' }],
  ] },
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'Satınalma personel listesi', rota: 'satistanim-sa_personel', ikon: 'cariler' }, { yazi: 'Tedarikçi türleri listesi', rota: 'satistanim-tedarikci_turu', ikon: 'etiket' }],
    [{ yazi: 'Tedarikçi dosya tür listesi', rota: 'satistanim-tedarikci_dosya_turu', ikon: 'not' }, { yazi: 'Satınalma iade nedeni listesi', rota: 'satistanim-sa_iade_nedeni', ikon: 'not' }],
    [{ yazi: 'Satınalma iade kesinti nedeni listesi', rota: 'satistanim-sa_iade_kesinti_nedeni', ikon: 'not' }],
  ] },
  { baslik: 'Tedarikçi kayıt', sutunlar: [
    [{ yazi: 'Tedarikçi adayı listesi', rota: 'cariler-aday', ikon: 'cariler' }, { yazi: 'Yeni tedarikçi adayı', rota: 'carikart-yeni~aday', ikon: 'arti' }],
  ] },
  { baslik: 'Raporlar', sutunlar: [
    [{ yazi: 'Satınalma faturaları raporu', rota: 'alisraporu', ikon: 'rapor' }],
  ] },
];

const ROTALAR = new Set(['alisfaturalari', 'alisiadeleri', 'alisraporu', 'alisfaturayeni', 'irsaliyeler-alis', 'irsaliyeler-alisiade', 'siparisler-satinalma', 'irsaliyeyeni-toptan_alis', 'irsaliyeyeni-alis_iade']);
export const satinalmaRotasiMi = (rota: string) => ROTALAR.has(rota) || rota.startsWith('alisfaturayeni-')
  || ['sa_personel', 'sa_iade_nedeni', 'sa_iade_kesinti_nedeni', 'tedarikci_turu', 'tedarikci_dosya_turu'].some((t) => rota === `satistanim-${t}`);

function aktifMi(o: Oge, rota: string) {
  return o.rota === rota || (o.rota === 'alisfaturayeni' && rota.startsWith('alisfaturayeni-') && !SATINALMA_MENUSU[1].sutunlar.flat().some((x) => x.rota === rota));
}

export function SatinalmaMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Satınalma" ikon="satinalma" anahtar="erp.satinalmamenu.acik" menu={SATINALMA_MENUSU} rota={rota} aktifMi={aktifMi} />;
}
