import { useBaglam } from '../baglam';
import { Ikon } from './Ikon';

/** Stok bölümünün alt sekmeleri: kartlar ve durum/hareketler. */
export function StokSekmeleri({ aktif }: { aktif: 'kartlar' | 'durum' }) {
  const { git } = useBaglam();
  return (
    <div className="secmeli sekme" role="tablist" aria-label="Stok bölümleri">
      <button role="tab" aria-selected={aktif === 'kartlar'} className={aktif === 'kartlar' ? 'secili' : ''} onClick={() => git('stokkartlari')}>
        <Ikon ad="urunler" />Stok kartları
      </button>
      <button role="tab" aria-selected={aktif === 'durum'} className={aktif === 'durum' ? 'secili' : ''} onClick={() => git('stok')}>
        <Ikon ad="stok" />Stok durumu ve hareketler
      </button>
    </div>
  );
}
