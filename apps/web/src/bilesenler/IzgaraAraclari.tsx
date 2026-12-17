import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Ikon } from './Ikon';

export const BOS_DEGER = '(Boş)';

/** Düğmenin altında açılan, kaydırılan tablonun dışına taşabilen küçük pencere. */
function Acilir({ capa, kapat, children, genislik = 260 }: { capa: HTMLElement; kapat: () => void; children: ReactNode; genislik?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [konum, setKonum] = useState<{ left: number; top: number }>();
  const konumla = useCallback(() => {
    const r = capa.getBoundingClientRect();
    const yukseklik = ref.current?.offsetHeight ?? 300;
    const left = Math.max(8, Math.min(r.left, innerWidth - genislik - 8));
    const top = r.bottom + 4 + yukseklik > innerHeight - 8 ? Math.max(8, r.top - 4 - yukseklik) : r.bottom + 4;
    setKonum({ left, top });
  }, [capa, genislik]);
  useLayoutEffect(konumla, [konumla]);
  useEffect(() => {
    const disari = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !capa.contains(e.target as Node)) kapat(); };
    const tus = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); kapat(); capa.focus(); } };
    // Kaydırmada kapanmaz, düğmeyi izler (telefonda klavye açılınca sayfa kayar).
    const izle = (e: Event) => { if (!ref.current?.contains(e.target as Node)) konumla(); };
    document.addEventListener('pointerdown', disari);
    document.addEventListener('keydown', tus, true);
    addEventListener('scroll', izle, true);
    addEventListener('resize', konumla);
    return () => {
      document.removeEventListener('pointerdown', disari);
      document.removeEventListener('keydown', tus, true);
      removeEventListener('scroll', izle, true);
      removeEventListener('resize', konumla);
    };
  }, [capa, kapat, konumla]);
  return (
    <div ref={ref} className="acilir" role="dialog" style={{ width: genislik, left: konum?.left ?? -9999, top: konum?.top ?? 0 }}>
      {children}
    </div>
  );
}

/**
 * Sütun başlığındaki huni: sütundaki farklı değerleri listeler, birden çok değer seçilerek süzülür.
 * secim boş dizi/undefined ise süzgeç kapalıdır.
 */
export function DegerSuzgeci({ baslik, degerleriGetir, secim, degistir }: {
  baslik: string; degerleriGetir: () => { deger: string; adet: number }[]; secim?: string[]; degistir: (s: string[] | undefined) => void;
}) {
  const [degerler, setDegerler] = useState<{ deger: string; adet: number }[]>([]);
  const [capa, setCapa] = useState<HTMLButtonElement | null>(null);
  const [ara, setAra] = useState('');
  const [taslak, setTaslak] = useState<Set<string>>(new Set());
  const aktif = !!secim?.length;
  const gorunen = useMemo(() => {
    const a = ara.trim().toLocaleLowerCase('tr');
    return a ? degerler.filter((d) => d.deger.toLocaleLowerCase('tr').includes(a)) : degerler;
  }, [degerler, ara]);
  const ac = (b: HTMLButtonElement) => {
    const d = degerleriGetir();
    // Seçili olup artık listede görünmeyen değerler de kaybolmasın
    const ek = (secim ?? []).filter((x) => !d.some((y) => y.deger === x)).map((x) => ({ deger: x, adet: 0 }));
    setDegerler([...d, ...ek]);
    setTaslak(new Set(secim?.length ? secim : d.map((x) => x.deger)));
    setAra(''); setCapa(b);
  };
  const kapat = () => setCapa(null);
  const uygula = () => {
    const hepsi = degerler.every((d) => taslak.has(d.deger));
    degistir(hepsi ? undefined : [...taslak]);
    kapat();
  };
  const hepsiGorunenSecili = gorunen.length > 0 && gorunen.every((d) => taslak.has(d.deger));

  return (
    <>
      <button type="button" className={`huni ${aktif ? 'aktif' : ''}`} aria-label={`${baslik} değerlerine göre süz`} aria-expanded={!!capa}
        title={aktif ? `${secim!.length} değer seçili` : 'Değer seçerek süz'} onClick={(e) => (capa ? kapat() : ac(e.currentTarget))}>
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 5h16l-6 7.5V19l-4 1.5v-8z" fill={aktif ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        {aktif && <span className="huni-sayi">{secim!.length}</span>}
      </button>
      {capa && (
        <Acilir capa={capa} kapat={kapat}>
          <div className="acilir-baslik">{baslik}</div>
          <input className="acilir-ara" autoFocus placeholder="Değer ara" aria-label={`${baslik} değerlerinde ara`} value={ara} onChange={(e) => setAra(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); uygula(); } }} />
          <label className="acilir-secenek tumu">
            <input type="checkbox" checked={hepsiGorunenSecili} onChange={(e) => setTaslak((t) => {
              const y = new Set(t);
              gorunen.forEach((d) => (e.target.checked ? y.add(d.deger) : y.delete(d.deger)));
              return y;
            })} />
            <span>{ara ? 'Bulunanların tümü' : 'Tümünü seç'}</span>
          </label>
          <div className="acilir-liste">
            {gorunen.map((d) => (
              <label key={d.deger} className="acilir-secenek">
                <input type="checkbox" checked={taslak.has(d.deger)} onChange={() => setTaslak((t) => {
                  const y = new Set(t);
                  if (y.has(d.deger)) y.delete(d.deger); else y.add(d.deger);
                  return y;
                })} />
                <span className={d.deger === BOS_DEGER ? 'soluk' : ''}>{d.deger}</span><small>{d.adet}</small>
              </label>
            ))}
            {gorunen.length === 0 && <p className="bos">Eşleşen değer yok.</p>}
          </div>
          <div className="acilir-dugmeler">
            <button type="button" className="sade" onClick={() => { degistir(undefined); kapat(); }}>Temizle</button>
            <button type="button" className="ana" disabled={taslak.size === 0} onClick={uygula}>Uygula</button>
          </div>
        </Acilir>
      )}
    </>
  );
}

export interface SutunAyari { ad: string; gorunur: boolean }

/** Sütunları göster/gizle ve sırala. */
export function SutunSecici({ sutunlar, ayar, degistir, varsayilan }: {
  sutunlar: { ad: string; baslik: string }[]; ayar: SutunAyari[]; degistir: (a: SutunAyari[]) => void; varsayilan: SutunAyari[];
}) {
  const [capa, setCapa] = useState<HTMLButtonElement | null>(null);
  const kapat = () => setCapa(null);
  const baslik = (ad: string) => sutunlar.find((s) => s.ad === ad)?.baslik ?? ad;
  const gorunurSayi = ayar.filter((a) => a.gorunur).length;
  const tasi = (i: number, y: number) => {
    const j = i + y;
    if (j < 0 || j >= ayar.length) return;
    const a = [...ayar];
    [a[i], a[j]] = [a[j], a[i]];
    degistir(a);
  };
  return (
    <>
      <button type="button" className="sutun-dugme" aria-expanded={!!capa} onClick={(e) => (capa ? kapat() : setCapa(e.currentTarget))}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 5h16v14H4zM9.5 5v14M14.5 5v14" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        Sütunlar <small>{gorunurSayi}/{ayar.length}</small>
      </button>
      {capa && (
        <Acilir capa={capa} kapat={kapat} genislik={280}>
          <div className="acilir-baslik">Görünen sütunlar</div>
          <p className="acilir-not">İşareti kaldırdığınız sütun gizlenir. Oklarla sırasını değiştirin; seçiminiz hatırlanır.</p>
          <div className="acilir-liste uzun">
            {ayar.map((a, i) => (
              <div key={a.ad} className="acilir-secenek sutun-satir">
                <label>
                  <input type="checkbox" checked={a.gorunur} disabled={a.gorunur && gorunurSayi === 1}
                    onChange={() => degistir(ayar.map((x) => (x.ad === a.ad ? { ...x, gorunur: !x.gorunur } : x)))} />
                  <span>{baslik(a.ad)}</span>
                </label>
                <span className="sirala">
                  <button type="button" aria-label={`${baslik(a.ad)} yukarı`} disabled={i === 0} onClick={() => tasi(i, -1)}>↑</button>
                  <button type="button" aria-label={`${baslik(a.ad)} aşağı`} disabled={i === ayar.length - 1} onClick={() => tasi(i, 1)}>↓</button>
                </span>
              </div>
            ))}
          </div>
          <div className="acilir-dugmeler">
            <button type="button" className="sade" onClick={() => degistir(varsayilan)}>Varsayılana dön</button>
            <button type="button" className="ana" onClick={kapat}><Ikon ad="onay" boyut={16} />Tamam</button>
          </div>
        </Acilir>
      )}
    </>
  );
}

/** localStorage'da saklanan sütun ayarı; yeni eklenen sütunlar varsayılan görünürlükle sona eklenir. */
export function useSutunAyari(anahtar: string, varsayilan: SutunAyari[]): [SutunAyari[], (a: SutunAyari[]) => void] {
  const [ayar, setAyar] = useState<SutunAyari[]>(() => {
    try {
      const k = JSON.parse(localStorage.getItem(anahtar) ?? 'null') as SutunAyari[] | null;
      if (Array.isArray(k)) {
        const bilinen = k.filter((x) => varsayilan.some((v) => v.ad === x.ad));
        return [...bilinen, ...varsayilan.filter((v) => !bilinen.some((x) => x.ad === v.ad))];
      }
    } catch { /* yok say */ }
    return varsayilan;
  });
  const degistir = (a: SutunAyari[]) => { setAyar(a); try { localStorage.setItem(anahtar, JSON.stringify(a)); } catch { /* yok say */ } };
  return [ayar, degistir];
}

export interface IzgaraSutunu<T> {
  ad: string; baslik: string; s?: boolean;
  deger: (x: T) => string | number | boolean | null | undefined;
  /** Süzgeçte ve değer listesinde kullanılan metin; verilmezse değerin kendisi. */
  metin?: (x: T) => string;
  goster?: (x: T) => ReactNode;
}

export const izgaraMetni = <T,>(s: IzgaraSutunu<T>, x: T) => {
  if (s.metin) return s.metin(x) || BOS_DEGER;
  const v = s.deger(x);
  return v == null || v === '' ? BOS_DEGER : String(v);
};

/** Sütun altı metin süzgeci ve huniden çok değerli seçim; değer listesi diğer süzgeçlere göre daralır. */
export function useIzgaraSuzgeci<T>(satirlar: T[], sutunlar: IzgaraSutunu<T>[], ekKosul: (x: T) => boolean = () => true) {
  const [filtre, setFiltre] = useState<Record<string, string>>({});
  const [secimler, setSecimler] = useState<Record<string, string[] | undefined>>({});
  const gecer = (x: T, haric?: string) => ekKosul(x) && sutunlar.every((s) => {
    if (s.ad === haric) return true;
    const sec = secimler[s.ad];
    if (sec?.length && !sec.includes(izgaraMetni(s, x))) return false;
    const f = filtre[s.ad]?.trim().toLocaleLowerCase('tr');
    if (!f) return true;
    return String(s.deger(x) ?? '').toLocaleLowerCase('tr').includes(f) || (!!s.metin && s.metin(x).toLocaleLowerCase('tr').includes(f));
  });
  const liste = satirlar.filter((x) => gecer(x));
  const degerler = (s: IzgaraSutunu<T>) => {
    const say = new Map<string, number>();
    for (const x of satirlar) if (gecer(x, s.ad)) { const m = izgaraMetni(s, x); say.set(m, (say.get(m) ?? 0) + 1); }
    const sayisal = (v: string) => Number(v.replace(/[^\d,-]/g, '').replace(',', '.'));
    return [...say].map(([deger, adet]) => ({ deger, adet })).sort((a, b) => (a.deger === BOS_DEGER ? 1 : b.deger === BOS_DEGER ? -1
      : s.s ? sayisal(a.deger) - sayisal(b.deger) : a.deger.localeCompare(b.deger, 'tr')));
  };
  const aktifSecimler = sutunlar.filter((s) => secimler[s.ad]?.length);
  const suzguVar = Object.values(filtre).some((x) => x.trim()) || aktifSecimler.length > 0;
  const temizle = () => { setFiltre({}); setSecimler({}); };
  return { liste, filtre, setFiltre, secimler, setSecimler, degerler, aktifSecimler, suzguVar, temizle };
}

/** Etkin değer süzgeçlerini çip olarak gösterir. */
export function SuzgecCipleri<T>({ sutunlar, gorunur, secimler, kaldir }: {
  sutunlar: IzgaraSutunu<T>[]; gorunur: IzgaraSutunu<T>[]; secimler: Record<string, string[] | undefined>; kaldir: (ad: string) => void;
}) {
  return (
    <>
      {sutunlar.filter((s) => secimler[s.ad]?.length).map((s) => {
        const v = secimler[s.ad]!;
        return (
          <span key={s.ad} className="suzgec-cip">
            <b>{s.baslik}:</b> {v.length > 2 ? `${v.slice(0, 2).join(', ')} +${v.length - 2}` : v.join(', ')}
            {!gorunur.includes(s) && <small> (gizli sütun)</small>}
            <button type="button" aria-label={`${s.baslik} süzgecini kaldır`} onClick={() => kaldir(s.ad)}>×</button>
          </span>
        );
      })}
    </>
  );
}
