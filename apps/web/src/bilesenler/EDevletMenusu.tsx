/**
 * E-Devlet modülünün şerit menüsü (Desen'deki E-Devlet sekmesi): posta kutuları ve tanımlar.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const EDEVLET_MENUSU: Grup[] = [
  { baslik: 'Posta kutusu', sutunlar: [
    [{ yazi: 'e-Fatura posta kutusu', rota: 'efatura', ikon: 'fatura' }, { yazi: 'Gelen e-Faturalar', rota: 'efatura-gelen', ikon: 'eposta' }],
    [{ yazi: 'e-Arşiv toplu işlemler', rota: 'earsiv', ikon: 'fatura' }],
    [{ yazi: 'e-İrsaliye posta kutusu', rota: 'eirsaliye', ikon: 'irsaliye' }, { yazi: 'Gelen e-İrsaliyeler', rota: 'eirsaliye-gelen', ikon: 'eposta' }],
  ] },
  { baslik: 'Tanımlar', sutunlar: [
    [{ yazi: 'E-Devlet seri tanımları', rota: 'ebelgeseriler', ikon: 'etiket' }, { yazi: 'Evrak türü eşleştirmesi', rota: 'ebelgeeslestirme', ikon: 'etiket' }],
    [{ yazi: 'e-Belge ve fatura ayarları', rota: 'ebelgeayarlari', ikon: 'ayarlar' }],
  ] },
];

const ROTALAR = new Set(EDEVLET_MENUSU.flatMap((g) => g.sutunlar.flat().map((o) => o.rota)).filter((r) => r !== 'ebelgeayarlari'));
export const edevletRotasiMi = (rota: string) => rota === 'edevlet' || ROTALAR.has(rota);

export function EDevletMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="E-Devlet" ikon="gonder" anahtar="erp.edevletmenu.acik" menu={EDEVLET_MENUSU} rota={rota} aktifMi={(o: Oge, r: string) => o.rota === r} />;
}
