/**
 * Desen tarzı liste ekranı düzeni: ince başlık şeridi, solda açılır kapanır işlem grupları,
 * sütun altında süzgeçli sık ızgara, seçili kaydın alt paneli ve en altta liste seçenekleri.
 * Stok listesiyle başladı; bütün liste ekranları bu parçaları kullanır.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Ikon, type IkonAdi } from './Ikon';
import { DegerSuzgeci, SutunSecici, SuzgecCipleri, useIzgaraSuzgeci, useSutunAyari, type IzgaraSutunu, type SutunAyari } from './IzgaraAraclari';

const oku = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const yaz = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* yok say */ } };

/** Tarayıcıda saklanan açık/kapalı seçeneği. */
export function useKalici(anahtar: string, varsayilan: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => { const x = oku(anahtar); return x == null ? varsayilan : x === '1'; });
  return [v, (y: boolean) => { setV(y); yaz(anahtar, y ? '1' : '0'); }];
}

export function SayfaSerit({ ikon, baslik, sayi, children }: { ikon: IkonAdi; baslik: string; sayi?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sayfa-serit">
      <h1><Ikon ad={ikon} />{baslik}{sayi != null && <small>{sayi}</small>}</h1>
      {children && <div className="serit-sag">{children}</div>}
    </div>
  );
}

/** Şeridin altındaki küçük özet rakamları. */
export function OzetSerit({ ogeler }: { ogeler: { ikon: IkonAdi; deger: ReactNode; ad: string; uyari?: boolean }[] }) {
  return (
    <div className="ozet-serit">
      {ogeler.map((o) => <span key={o.ad} className={o.uyari ? 'uyari' : ''}><Ikon ad={o.ikon} boyut={16} /><b>{o.deger}</b>{o.ad}</span>)}
    </div>
  );
}

export function ListeDuzeni({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return (
    <div className="stok-liste-duzen">
      <aside className="islemler acik-panel" aria-label="İşlemler">{panel}</aside>
      <div className="stok-liste-govde">{children}</div>
    </div>
  );
}

/** Açılır kapanır işlem grubu; durumu ekran başına saklanır. */
export function IslemGrubu({ anahtar, baslik, children }: { anahtar: string; baslik: string; children: ReactNode }) {
  const [acik, setAcik] = useKalici(`erp.islemgrubu.${anahtar}`, true);
  return (
    <div className={`islem-grubu${acik ? ' acik' : ''}`}>
      <button type="button" className="islem-grubu-baslik" aria-expanded={acik} onClick={() => setAcik(!acik)}>
        <span>{baslik}</span><Ikon ad="asagi" boyut={16} />
      </button>
      {acik && <div className="islem-grubu-icerik">{children}</div>}
    </div>
  );
}

export function Islem({ ikon, yazi, kisayol, onClick, disabled, tehlike, title }: {
  ikon: IkonAdi; yazi: string; kisayol?: string; onClick: () => void; disabled?: boolean; tehlike?: boolean; title?: string;
}) {
  return (
    <button type="button" className={tehlike ? 'tehlike' : undefined} disabled={disabled} title={title} onClick={onClick}>
      <Ikon ad={ikon} /><span>{yazi}</span>{kisayol && <kbd>{kisayol}</kbd>}
    </button>
  );
}

export function ListeSecenekleri({ children }: { children: ReactNode }) {
  return <div className="liste-secenek">{children}</div>;
}
export function SecenekKutusu({ etiket, deger, degistir }: { etiket: string; deger: boolean; degistir: (v: boolean) => void }) {
  return <label className="kutu"><input type="checkbox" checked={deger} onChange={(e) => degistir(e.target.checked)} />{etiket}</label>;
}

/** Seçili kaydın alt paneli. */
export function AltPanel({ ikon, baslik, children }: { ikon: IkonAdi; baslik: ReactNode; children: ReactNode }) {
  return (
    <section className="panel depo-alt">
      <h2><Ikon ad={ikon} />{baslik}</h2>
      {children}
    </section>
  );
}

interface IzgaraAyari<T> {
  /** Sütun düzeninin saklandığı anahtar ve süzgeç kutularının kimlik ön eki. */
  ad: string;
  satirlar: T[] | undefined;
  sutunlar: IzgaraSutunu<T>[];
  gizli?: string[];
  kimlik: (x: T) => string;
  /** Çift tıklama ya da Enter. */
  ac?: (x: T) => void;
  ekKosul?: (x: T) => boolean;
  satirSinifi?: (x: T) => string;
  /** "Aktif" sütunu: işaretli kutu pasifleri de gösterir. */
  aktif?: { deger: (x: T) => boolean; pasifGoster: boolean; setPasifGoster: (v: boolean) => void };
  /** Çoklu seçim kutuları (ör. irsaliyeleri faturalamak için). */
  isaret?: { secili: string[]; degistir: (ids: string[]) => void; secilebilir: (x: T) => boolean; baslik?: string };
  altBilgi?: (liste: T[]) => ReactNode;
  bosMetin?: string;
}

/**
 * Süzgeçli, sütunları seçilebilen, klavyeyle gezilen ızgara.
 * Dönen `izgara` ekrana konur; `sec` seçili kayıttır (yoksa ilk satır).
 */
export function useListeIzgarasi<T>(a: IzgaraAyari<T>) {
  const varsayilan: SutunAyari[] = a.sutunlar.map((s) => ({ ad: s.ad, gorunur: !(a.gizli ?? []).includes(s.ad) }));
  const [ayar, setAyar] = useSutunAyari(`erp.${a.ad}.sutunlar`, varsayilan);
  const gorunur = ayar.filter((x) => x.gorunur).map((x) => a.sutunlar.find((s) => s.ad === x.ad)!).filter(Boolean);
  const ek = a.ekKosul ?? (() => true);
  const sz = useIzgaraSuzgeci(a.satirlar ?? [], a.sutunlar, (x) => ek(x) && (!a.aktif || a.aktif.pasifGoster || a.aktif.deger(x)));
  const [seciliId, setSeciliId] = useState<string>();
  const sec = sz.liste.find((x) => a.kimlik(x) === seciliId) ?? sz.liste[0];
  const ref = useRef<HTMLDivElement>(null);

  // Klavye: ↑↓ satır seçer, Enter açar (yazı kutusunda ya da açık pencerede değilken).
  const k = useRef({ liste: sz.liste, sec, ac: a.ac, kimlik: a.kimlik });
  k.current = { liste: sz.liste, sec, ac: a.ac, kimlik: a.kimlik };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const t = (e.target as HTMLElement)?.tagName;
      if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || t === 'BUTTON') return;
      const { liste, sec: s, ac, kimlik } = k.current;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && liste.length) {
        e.preventDefault();
        const i = Math.max(0, liste.findIndex((x) => x === s));
        const y = liste[Math.min(liste.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        setSeciliId(kimlik(y));
        ref.current?.querySelector(`[data-id="${kimlik(y)}"]`)?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && s && ac) { e.preventDefault(); ac(s); }
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, []);

  const is = a.isaret;
  const isaretlenebilir = is ? sz.liste.filter(is.secilebilir) : [];
  const ekSutun = (a.aktif ? 1 : 0) + (is ? 1 : 0);

  const izgara = (
    <section className="panel izgara-panel">
      <div className="izgara-ust">
        <SutunSecici sutunlar={a.sutunlar} ayar={ayar} degistir={setAyar} varsayilan={varsayilan} />
        <SuzgecCipleri sutunlar={a.sutunlar} gorunur={gorunur} secimler={sz.secimler} kaldir={(ad) => sz.setSecimler((m) => ({ ...m, [ad]: undefined }))} />
      </div>
      <div className="scroll izgara-kaydir" ref={ref}>
        <table className="veri-izgara sik">
          <thead>
            <tr>
              <th className="no">#</th>
              {is && <th className="orta">{is.baslik ?? 'Seç'}</th>}
              {a.aktif && <th className="orta">Aktif</th>}
              {gorunur.map((s) => <th key={s.ad} className={s.s ? 's' : ''}>{s.baslik}</th>)}
            </tr>
            <tr className="suzgec">
              <th className="no"><Ikon ad="ara" boyut={14} /></th>
              {is && <th><input type="checkbox" aria-label="Görünenlerin hepsini seç" disabled={!isaretlenebilir.length}
                checked={isaretlenebilir.length > 0 && isaretlenebilir.every((x) => is.secili.includes(a.kimlik(x)))}
                onChange={(e) => {
                  const ids = isaretlenebilir.map(a.kimlik);
                  is.degistir(e.target.checked ? [...new Set([...is.secili, ...ids])] : is.secili.filter((id) => !ids.includes(id)));
                }} /></th>}
              {a.aktif && <th><input type="checkbox" aria-label="Pasifleri de göster" title="Pasifleri de göster" checked={a.aktif.pasifGoster} onChange={(e) => a.aktif!.setPasifGoster(e.target.checked)} /></th>}
              {gorunur.map((s) => (
                <th key={s.ad}><div className="suzgec-hucre">
                  <input aria-label={`${s.baslik} süz`} id={`${a.ad}-suz-${s.ad}`} value={sz.filtre[s.ad] ?? ''} onChange={(e) => sz.setFiltre({ ...sz.filtre, [s.ad]: e.target.value })} />
                  <DegerSuzgeci baslik={s.baslik} secim={sz.secimler[s.ad]} degerleriGetir={() => sz.degerler(s)}
                    degistir={(x) => sz.setSecimler((m) => ({ ...m, [s.ad]: x }))} />
                </div></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sz.liste.map((x, i) => {
              const id = a.kimlik(x);
              return (
                <tr key={id} data-id={id} className={`${sec === x ? 'secili' : ''} ${a.aktif && !a.aktif.deger(x) ? 'soluk' : ''} ${a.satirSinifi?.(x) ?? ''}`}
                  onClick={() => setSeciliId(id)} onDoubleClick={() => a.ac?.(x)}>
                  <td className="no">{i + 1}</td>
                  {is && <td className="orta" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label="Seç" checked={is.secili.includes(id)} disabled={!is.secili.includes(id) && !is.secilebilir(x)}
                      onChange={() => is.degistir(is.secili.includes(id) ? is.secili.filter((y) => y !== id) : [...is.secili, id])} />
                  </td>}
                  {a.aktif && <td className="orta">{a.aktif.deger(x) ? <Ikon ad="onay" boyut={16} /> : ''}</td>}
                  {gorunur.map((s) => <td key={s.ad} className={s.s ? 's' : ''}>{s.goster ? s.goster(x) : String(s.deger(x) ?? '')}</td>)}
                </tr>
              );
            })}
            {sz.liste.length === 0 && <tr><td colSpan={gorunur.length + 1 + ekSutun} className="bos">{a.satirlar?.length ? 'Süzgece uyan kayıt yok.' : a.bosMetin ?? 'Kayıt bulunamadı.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="izgara-alt">
        <span>{sz.liste.length} / {a.satirlar?.length ?? 0} kayıt{a.altBilgi && <> · {a.altBilgi(sz.liste)}</>}</span>
        {sz.suzguVar && <button className="sade" onClick={sz.temizle}>Süzgeçleri temizle</button>}
      </div>
    </section>
  );
  return { izgara, liste: sz.liste, sec, setSeciliId };
}

/**
 * Ekran kısayolları: 'Insert', 'F5', 'F4', 'F6', 'Ctrl+Delete', 'Shift+A', 'Alt+H' gibi.
 * Açık pencerede çalışmaz; harfli kısayollar yazı kutusundayken çalışmaz.
 */
export function useKisayollar(tuslar: Record<string, (() => void) | false | undefined>) {
  const r = useRef(tuslar);
  r.current = tuslar;
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const t = (e.target as HTMLElement)?.tagName;
      const yazi = t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA';
      const tus = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      const ad = `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey && e.key.length === 1 ? 'Shift+' : ''}${tus}`;
      const fn = r.current[ad];
      if (!fn || (yazi && e.key.length === 1)) return;
      e.preventDefault(); fn();
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, []);
}

/** Tek kayıt ekranlarının üstündeki sık, salt okunur künye alanları. Boş değerler gösterilmez. */
export function Kunye({ ogeler, children }: { ogeler: [string, ReactNode][]; children?: ReactNode }) {
  return (
    <section className="panel form-kunye salt" aria-label="Künye">
      {ogeler.filter(([, v]) => v != null && v !== '' && v !== false).map(([a, v]) => <div key={a}><span>{a}</span><b>{v}</b></div>)}
      {children}
    </section>
  );
}
