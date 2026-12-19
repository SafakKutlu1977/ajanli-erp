/** Üretim modülünün şerit menüsü. */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const URETIM_MENUSU: Grup[] = [
  { baslik: 'Evrak listesi', sutunlar: [
    [{ yazi: 'Üretim reçete listesi', rota: 'uretim-receteler', ikon: 'not', esdeger: ['uretim-recete-'] }, { yazi: 'Üretim fişi listesi', rota: 'uretim-fisler', ikon: 'irsaliye', esdeger: ['uretim-fis-'] }],
    [{ yazi: 'Yeni üretim fişi', rota: 'uretim-yeni', ikon: 'arti', esdeger: ['uretim-yeni-'] }, { yazi: 'Üretim kaydı girişi', rota: 'uretim-kayit', ikon: 'karekod', esdeger: ['uretim-kayit-'] }],
  ] },
  { baslik: 'Raporlar', sutunlar: [
    [{ yazi: 'Üretim fişleri detaylı raporu', rota: 'uretim-rapor', ikon: 'rapor' }, { yazi: 'Lot / karekod izlenebilirlik', rota: 'uretim-izle', ikon: 'karekod' }],
  ] },
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'Taşıyıcı tanımları', rota: 'uretim-tasiyicilar', ikon: 'toplama' }, { yazi: 'Etiket ve üretim ayarları', rota: 'uretim-ayarlar', ikon: 'etiket' }],
  ] },
];

export const uretimRotasiMi = (rota: string) => rota === 'uretim' || rota.startsWith('uretim-');

const aktifMi = (o: Oge, rota: string) => o.rota === rota || !!o.esdeger?.some((e) => rota.startsWith(e));

export function UretimMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Üretim" ikon="uretim" anahtar="erp.uretimmenu.acik" menu={URETIM_MENUSU} rota={rota} aktifMi={aktifMi} />;
}
