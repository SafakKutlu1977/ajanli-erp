import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from './Ikon';

type StokSekmesi = 'kartlar' | 'durum' | 'evraklar' | 'ekstre' | 'fiyat';

/** Stok bölümünün alt sekmeleri: kartlar, durum, evraklar, ekstre ve fiyat grupları. */
export function StokSekmeleri({ aktif }: { aktif: StokSekmesi }) {
  const { git } = useBaglam();
  const s: { ad: StokSekmesi; yazi: string; ikon: IkonAdi; rota: string }[] = [
    { ad: 'kartlar', yazi: 'Stok listesi', ikon: 'urunler', rota: 'stokkartlari' },
    { ad: 'durum', yazi: 'Stok durumu', ikon: 'stok', rota: 'stok' },
    { ad: 'evraklar', yazi: 'Stok evrakları', ikon: 'not', rota: 'stokevraklari' },
    { ad: 'ekstre', yazi: 'Stok ekstresi', ikon: 'hareket', rota: 'stokekstre' },
    { ad: 'fiyat', yazi: 'Fiyat grupları', ikon: 'etiket', rota: 'fiyatgruplari' },
  ];
  return (
    <div className="secmeli sekme" role="tablist" aria-label="Stok bölümleri">
      {s.map((x) => (
        <button key={x.ad} role="tab" aria-selected={aktif === x.ad} className={aktif === x.ad ? 'secili' : ''} onClick={() => git(x.rota)}>
          <Ikon ad={x.ikon} />{x.yazi}
        </button>
      ))}
    </div>
  );
}
