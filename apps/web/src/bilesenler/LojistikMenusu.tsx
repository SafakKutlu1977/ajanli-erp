/**
 * Depo yönetimi (WMS) ve taşıma yönetimi (TMS) modüllerinin şerit menüleri.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const WMS_MENUSU: Grup[] = [
  { baslik: 'Depo işlemleri', sutunlar: [
    [{ yazi: 'Depo panosu', rota: 'wms', ikon: 'ozet' }, { yazi: 'Görevler', rota: 'wms-gorevler', ikon: 'not', esdeger: ['wms-gorev-'] }],
    [{ yazi: 'Mal kabul', rota: 'wms-malkabul', ikon: 'irsaliye' }, { yazi: 'Toplama (dalga)', rota: 'wms-toplama', ikon: 'toplama' }],
    [{ yazi: 'Yerleşmemiş stok', rota: 'wms-yerlesmemis', ikon: 'depo' }, { yazi: 'İkmal', rota: 'wms-ikmal', ikon: 'yenile' }],
    [{ yazi: 'Sayım', rota: 'wms-sayim', ikon: 'barkod' }],
  ] },
  { baslik: 'Lokasyon', sutunlar: [
    [{ yazi: 'Lokasyonlar', rota: 'wms-lokasyonlar', ikon: 'konum' }, { yazi: 'Lokasyon stokları', rota: 'wms-stok', ikon: 'stok' }],
    [{ yazi: 'Lokasyon hareketleri', rota: 'wms-hareketler', ikon: 'hareket' }],
  ] },
];

export const TMS_MENUSU: Grup[] = [
  { baslik: 'Seferler', sutunlar: [
    [{ yazi: 'Takip panosu', rota: 'tms', ikon: 'konum' }, { yazi: 'Sefer listesi', rota: 'tms-seferler', ikon: 'kamyon', esdeger: ['tms-sefer-'] }],
    [{ yazi: 'Sefer planla', rota: 'tms-planla', ikon: 'arti' }],
  ] },
  { baslik: 'Filo', sutunlar: [
    [{ yazi: 'Araçlar', rota: 'tms-araclar', ikon: 'kamyon' }, { yazi: 'Şoförler', rota: 'tms-soforler', ikon: 'cariler' }],
    [{ yazi: 'Belge uyarıları', rota: 'tms-uyarilar', ikon: 'uyari' }],
  ] },
  { baslik: 'Navlun ve rapor', sutunlar: [
    [{ yazi: 'Navlun tarifeleri', rota: 'tms-tarifeler', ikon: 'para' }, { yazi: 'Navlun maliyet raporu', rota: 'tms-maliyet', ikon: 'rapor' }],
    [{ yazi: 'Taşıma ayarları', rota: 'tms-ayarlar', ikon: 'ayarlar' }],
  ] },
];

export const wmsRotasiMi = (rota: string) => rota === 'wms' || rota.startsWith('wms-');
export const tmsRotasiMi = (rota: string) => rota === 'tms' || rota.startsWith('tms-');

const aktifMi = (o: Oge, rota: string) => o.rota === rota || !!o.esdeger?.some((e) => rota.startsWith(e));

export function WmsMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Depo yönetimi" ikon="depo" anahtar="erp.wmsmenu.acik" menu={WMS_MENUSU} rota={rota} aktifMi={aktifMi} />;
}

export function TmsMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Taşıma yönetimi" ikon="kamyon" anahtar="erp.tmsmenu.acik" menu={TMS_MENUSU} rota={rota} aktifMi={aktifMi} />;
}
