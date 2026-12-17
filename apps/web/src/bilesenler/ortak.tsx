import { Ikon, type IkonAdi } from './Ikon';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiHatasi } from '../api/tipler';

const para = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sayi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
export const tl = (n: number) => `${para.format(n)} TL`;
export const miktar = (n: number) => sayi.format(n);
export function tarih(s: string) {
  const [y, a, g] = s.slice(0, 10).split('-');
  const saat = s.length > 10 ? ` ${s.slice(11, 16)}` : '';
  return `${g}.${a}.${y}${saat}`;
}
export const bugun = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const hataMesaji = (e: unknown) => (e instanceof ApiHatasi || e instanceof Error ? e.message : 'Bir hata oluştu.');

/** Bir sorguyu çalıştırır; bağımlılıklar değişince ve yenile() çağrılınca tekrar yükler. */
export function useVeri<T>(yukle: () => Promise<T>, bagimlilik: unknown[]) {
  const [veri, setVeri] = useState<T>();
  const [hata, setHata] = useState<string>();
  const [sayac, setSayac] = useState(0);
  useEffect(() => {
    let iptal = false;
    setHata(undefined);
    yukle().then((v) => !iptal && setVeri(v), (e) => !iptal && setHata(hataMesaji(e)));
    return () => { iptal = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...bagimlilik, sayac]);
  const yenile = useCallback(() => setSayac((s) => s + 1), []);
  return { veri, hata, yenile };
}

/** Form içeren modal pencere. onKaydet hata fırlatırsa mesaj pencerede gösterilir. */
export function Pencere(p: { baslik: string; acik: boolean; kapat: () => void; onKaydet: () => Promise<void>; kaydetYazi?: string; genis?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.acik && !d.open) { setHata(undefined); d.showModal(); }
    if (!p.acik && d.open) d.close();
  }, [p.acik]);
  return (
    <dialog ref={ref} onClose={p.kapat} className={p.genis ? 'genis' : undefined}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        setMesgul(true); setHata(undefined);
        try { await p.onKaydet(); p.kapat(); } catch (x) { setHata(hataMesaji(x)); } finally { setMesgul(false); }
      }}>
        <h2>{p.baslik}</h2>
        {p.children}
        {hata && <div className="hata" role="alert">{hata}</div>}
        <div className="dugmeler">
          <button type="submit" className="ana" disabled={mesgul}>{mesgul ? 'Kaydediliyor…' : p.kaydetYazi ?? 'Kaydet'}</button>
          <button type="button" onClick={p.kapat}>Vazgeç</button>
        </div>
      </form>
    </dialog>
  );
}

export function Durum({ hata, yukleniyor }: { hata?: string; yukleniyor: boolean }) {
  if (hata) return <div className="hata" role="alert">{hata}</div>;
  if (yukleniyor) return <p className="bos">Yükleniyor…</p>;
  return null;
}

export function Baslik(p: { baslik: string; aciklama?: ReactNode; children?: ReactNode; ikon?: IkonAdi }) {
  return (
    <div className="baslik">
      <div className="baslik-sol">
        {p.ikon && <span className="baslik-ikon"><Ikon ad={p.ikon} boyut={26} /></span>}
        <div><h1>{p.baslik}</h1>{p.aciklama && <p>{p.aciklama}</p>}</div>
      </div>
      {p.children && <div className="dugmeler">{p.children}</div>}
    </div>
  );
}

/** Basit form durumu: alan değerlerini string olarak tutar. */
export function useForm<T extends Record<string, string | boolean>>(ilk: T) {
  const [f, setF] = useState(ilk);
  const alan = (ad: keyof T) => ({
    id: `f-${String(ad)}`,
    value: f[ad] as string,
    onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [ad]: e.target.value })),
  });
  const kutu = (ad: keyof T) => ({
    id: `f-${String(ad)}`,
    type: 'checkbox' as const,
    checked: f[ad] as boolean,
    onChange: (e: { target: { checked: boolean } }) => setF((x) => ({ ...x, [ad]: e.target.checked })),
  });
  return { f, setF, alan, kutu, sifirla: () => setF(ilk) };
}
