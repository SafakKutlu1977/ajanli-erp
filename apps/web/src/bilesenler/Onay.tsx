/**
 * Tarayıcının confirm()/prompt() kutuları yerine sayfa içi onay penceresi.
 * Önizleme gibi gömülü ortamlarda yerel kutular gösterilemediği için her onay buradan geçer.
 *   if (!(await onayla('Silinsin mi?'))) return;
 *   const neden = await metinIste('Ret nedeni'); // vazgeçilirse null
 */
import { useEffect, useRef, useState } from 'react';
import { Ikon } from './Ikon';

type Istek = { mesaj: string; tehlike?: boolean; evet?: string; metin?: { etiket: string; deger?: string }; coz: (v: string | boolean | null) => void };
let dinleyici: ((i: Istek) => void) | null = null;

function iste(i: Omit<Istek, 'coz'>) {
  return new Promise<string | boolean | null>((coz) => {
    if (dinleyici) dinleyici({ ...i, coz });
    else coz(i.metin ? null : false);
  });
}

/** Evet derse true döner. */
export async function onayla(mesaj: string, s: { tehlike?: boolean; evet?: string } = {}) {
  return (await iste({ mesaj, ...s })) === true;
}

/** Bir metin ister; Tamam derse girilen metni (boş olabilir), Vazgeç derse null döner. */
export async function metinIste(mesaj: string, etiket: string, s: { evet?: string; tehlike?: boolean } = {}) {
  const v = await iste({ mesaj, metin: { etiket }, ...s });
  return typeof v === 'string' ? v : null;
}

export function OnayKutusu() {
  const [istek, setIstek] = useState<Istek | null>(null);
  const [metin, setMetin] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  const kuyruk = useRef<Istek[]>([]);
  useEffect(() => {
    dinleyici = (i) => {
      setIstek((v) => { if (v) { kuyruk.current.push(i); return v; } return i; });
    };
    return () => { dinleyici = null; };
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (istek && !d.open) { setMetin(istek.metin?.deger ?? ''); d.showModal(); }
    if (!istek && d.open) d.close();
  }, [istek]);
  const bitir = (v: string | boolean | null) => {
    if (!istek) return;
    istek.coz(v);
    setIstek(kuyruk.current.shift() ?? null);
  };
  return (
    <dialog ref={ref} className="onay-kutusu" onCancel={(e) => { e.preventDefault(); bitir(istek?.metin ? null : false); }}>
      {istek && (
        <form onSubmit={(e) => { e.preventDefault(); bitir(istek.metin ? metin.trim() : true); }}>
          <div className="onay-govde">
            <span className={`onay-ikon${istek.tehlike ? ' tehlike' : ''}`}><Ikon ad={istek.tehlike ? 'uyari' : 'not'} boyut={22} /></span>
            <p>{istek.mesaj}</p>
          </div>
          {istek.metin && (
            <label>{istek.metin.etiket}
              <input id="onay-metin" autoFocus value={metin} maxLength={500} onChange={(e) => setMetin(e.target.value)} />
            </label>
          )}
          <div className="dugmeler">
            <button type="submit" className={istek.tehlike ? 'ana tehlike' : 'ana'} autoFocus={!istek.metin}>{istek.evet ?? (istek.metin ? 'Tamam' : 'Evet')}</button>
            <button type="button" onClick={() => bitir(istek.metin ? null : false)}>Vazgeç</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
