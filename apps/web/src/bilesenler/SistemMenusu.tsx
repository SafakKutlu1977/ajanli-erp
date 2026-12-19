/**
 * Sistem modülünün şerit menüsü: kurulum ve şirket tanımları.
 */
import { SeritMenu, type Grup, type Oge } from './StokSekmeleri';

export const SISTEM_MENUSU: Grup[] = [
  { baslik: 'Kurulum', sutunlar: [
    [{ yazi: 'Devreye alma', rota: 'devreyealma', ikon: 'onay' }, { yazi: 'Şirket bilgileri', rota: 'sirketbilgileri', ikon: 'firma' }],
    [{ yazi: 'Uyarılar', rota: 'uyarilar', ikon: 'uyari' }, { yazi: 'Veri aktarımı', rota: 'aktarim', ikon: 'aktarim' }],
  ] },
  { baslik: 'Ayarlar', sutunlar: [
    [{ yazi: 'e-Belge ayarları', rota: 'ebelgeayarlari', ikon: 'ayarlar' }, { yazi: 'Evrak numaraları', rota: 'numaralandirma', ikon: 'etiket' }],
  ] },
];

export const sistemRotasiMi = (rota: string) => rota === 'sistem' || rota === 'uyarilar' || rota === 'devreyealma' || rota === 'sirketbilgileri' || rota === 'ebelgeayarlari' || rota === 'numaralandirma';

export function SistemMenusu({ rota }: { rota: string }) {
  return <SeritMenu modul="Sistem" ikon="ayarlar" anahtar="erp.sistemmenu.acik" menu={SISTEM_MENUSU} rota={rota} aktifMi={(o: Oge, r: string) => o.rota === r || (r === 'sistem' && o.rota === 'devreyealma')} />;
}
