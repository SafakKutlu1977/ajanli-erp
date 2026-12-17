import { useEffect, useState, type ReactNode } from 'react';
import { eanGecerli } from '@erp/ortak';
import { Ikon, type IkonAdi } from './Ikon';

export /** Türkçe ondalık (virgül) de kabul eden sayı kutusu. Boş bırakılırsa null döner. */
function SayiKutusu({ deger, degistir, ...p }: { deger: number | null | undefined; degistir: (n: number | null) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  const [t, setT] = useState(deger == null ? '' : String(deger));
  useEffect(() => {
    const n = t.trim() === '' ? null : Number(t.replace(',', '.'));
    if (n !== deger) setT(deger == null ? '' : String(deger));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deger]);
  return (
    <input inputMode="decimal" {...p} value={t} onChange={(e) => {
      const v = e.target.value;
      setT(v);
      if (v.trim() === '') return degistir(null);
      const n = Number(v.replace(',', '.'));
      if (!Number.isNaN(n)) degistir(n);
    }} />
  );
}

export function Grup({ baslik, ikon, children, aciklama }: { baslik: string; ikon: IkonAdi; children: ReactNode; aciklama?: string }) {
  return (
    <fieldset className="grup">
      <legend><Ikon ad={ikon} boyut={18} />{baslik}</legend>
      {aciklama && <p className="ipucu">{aciklama}</p>}
      {children}
    </fieldset>
  );
}

export function BarkodDurumu({ barkod }: { barkod: string }) {
  if (!/^\d{8}$|^\d{12,14}$/.test(barkod)) return null;
  return eanGecerli(barkod)
    ? <small className="arti">EAN kontrol hanesi doğru</small>
    : <small className="eksi">Kontrol hanesi hatalı, okutulamayabilir</small>;
}

export function Liste<T>(p: { satirlar: T[]; ciz: (x: T, i: number) => ReactNode; ekle: () => void; sil: (i: number) => void; kilitli: boolean; bos: string }) {
  return (
    <div className="liste-duzen">
      {p.satirlar.length === 0 && <p className="bos">{p.bos}</p>}
      {p.satirlar.map((x, i) => (
        <div className="liste-satir" key={i}>
          {p.ciz(x, i)}
          {!p.kilitli && <button type="button" className="ikon-dugme" aria-label="Satırı sil" title="Satırı sil" onClick={() => p.sil(i)}><Ikon ad="sil" /></button>}
        </div>
      ))}
      {!p.kilitli && <button type="button" onClick={p.ekle}><Ikon ad="arti" />Satır ekle</button>}
    </div>
  );
}
