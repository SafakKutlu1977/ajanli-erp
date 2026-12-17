import { RaporSekmeleri } from './Ekstreler';
import { Ikon } from '../bilesenler/Ikon';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { AJAN_RAPOR_ANAHTARI } from './Asistan';
import { HAZIR_RAPORLAR, VERI_SETLERI, pivotla, veriSeti, type Gorunum, type RaporSonucu, type RaporTanimi, type VeriSetiAdi } from '@erp/ortak';
import type { KayitliRapor } from '../api/tipler';
import { useBaglam } from '../baglam';
import { Baslik, Pencere, hataMesaji, miktar, tl, useForm, useVeri } from '../bilesenler/ortak';

type Bolge = 'satirlar' | 'sutunlar' | 'degerler' | 'filtreler';
const BOLGELER: { ad: Bolge; baslik: string; ipucu: string }[] = [
  { ad: 'satirlar', baslik: 'Satırlar', ipucu: 'Boyut bırakın' },
  { ad: 'sutunlar', baslik: 'Sütunlar', ipucu: 'Pivot için boyut' },
  { ad: 'degerler', baslik: 'Değerler', ipucu: 'Ölçü bırakın' },
  { ad: 'filtreler', baslik: 'Filtreler', ipucu: 'Boyut bırakın' },
];
const GORUNUMLER: { ad: Gorunum; baslik: string }[] = [
  { ad: 'tablo', baslik: 'Tablo' }, { ad: 'cubuk', baslik: 'Çubuk' }, { ad: 'cizgi', baslik: 'Çizgi' }, { ad: 'sayi', baslik: 'Tek sayı' },
];
const bosTanim = (vs: VeriSetiAdi = 'anlik_stok'): RaporTanimi =>
  ({ veriSeti: vs, satirlar: [], sutunlar: [], degerler: [], filtreler: [], gorunum: 'tablo' });

function deger(n: number | null | undefined, para?: boolean) {
  if (n === null || n === undefined) return '';
  return para ? tl(n) : miktar(n);
}

function ajanOnerisiniAl(): { baslik: string; tanim: RaporTanimi } | undefined {
  try {
    const v = sessionStorage.getItem(AJAN_RAPOR_ANAHTARI);
    sessionStorage.removeItem(AJAN_RAPOR_ANAHTARI);
    const o = v ? JSON.parse(v) : undefined;
    return o && veriSeti(o.tanim?.veriSeti) ? { baslik: o.baslik, tanim: { ...o.tanim, firmaIdler: undefined } } : undefined;
  } catch { return undefined; }
}

export function Raporlar() {
  const { api, firmaId, ben } = useBaglam();
  // Asistanın önerdiği rapor varsa onunla açılır.
  const [oneri] = useState(ajanOnerisiniAl);
  const [tanim, setTanim] = useState<RaporTanimi>(() => ({ ...bosTanim(), ...(oneri?.tanim ?? HAZIR_RAPORLAR[0].tanim) }));
  const [ad, setAd] = useState(oneri?.baslik ?? HAZIR_RAPORLAR[0].ad);
  const [tumAg, setTumAg] = useState(false);
  const [sonuc, setSonuc] = useState<RaporSonucu>();
  const [hata, setHata] = useState<string>();
  const [calisiyor, setCalisiyor] = useState(false);
  const [filtreAcik, setFiltreAcik] = useState<string>();
  const [kaydetAcik, setKaydetAcik] = useState(false);
  const surukle = useRef<{ alan: string; tur: 'boyut' | 'olcu'; kaynak?: Bolge }>();
  const kayitli = useVeri(() => api.raporlar(), []);
  const form = useForm({ ad: '', paylasim: 'kisisel' });
  const vs = veriSeti(tanim.veriSeti)!;
  const coklu = ben.firmalar.length > 1;
  const kapsam = tumAg ? ben.firmalar.map((f) => f.id) : [firmaId];

  // Tanım her değiştiğinde raporu yeniden çalıştır.
  useEffect(() => {
    if (!tanim.degerler.length) { setSonuc(undefined); setHata(undefined); return; }
    let iptal = false;
    setCalisiyor(true);
    api.raporCalistir({ ...tanim, firmaIdler: kapsam }).then(
      (s) => { if (!iptal) { setSonuc(s); setHata(undefined); } },
      (e) => { if (!iptal) { setSonuc(undefined); setHata(hataMesaji(e)); } },
    ).finally(() => !iptal && setCalisiyor(false));
    return () => { iptal = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(tanim), tumAg, firmaId]);

  const kullanilan = new Set([...tanim.satirlar, ...tanim.sutunlar, ...tanim.degerler]);

  function ekle(bolge: Bolge, alan: string, kaynak?: Bolge) {
    const olcu = vs.olculer.some((o) => o.ad === alan);
    if ((bolge === 'degerler') !== olcu) return; // ölçü yalnızca Değerler'e, boyut diğerlerine
    setTanim((t) => {
      const yeni = { ...t, satirlar: [...t.satirlar], sutunlar: [...t.sutunlar], degerler: [...t.degerler], filtreler: [...t.filtreler] };
      if (kaynak && kaynak !== 'filtreler') yeni[kaynak] = yeni[kaynak].filter((x) => x !== alan);
      if (bolge === 'filtreler') {
        if (!yeni.filtreler.some((f) => f.alan === alan)) yeni.filtreler.push({ alan, degerler: [] });
        setFiltreAcik(alan);
      } else {
        for (const b of ['satirlar', 'sutunlar'] as const) if (b !== bolge && !olcu) yeni[b] = yeni[b].filter((x) => x !== alan);
        if (!yeni[bolge].includes(alan)) yeni[bolge].push(alan);
      }
      return yeni;
    });
  }
  function cikar(bolge: Bolge, alan: string) {
    setTanim((t) => bolge === 'filtreler'
      ? { ...t, filtreler: t.filtreler.filter((f) => f.alan !== alan) }
      : { ...t, [bolge]: t[bolge].filter((x) => x !== alan), siralama: t.siralama?.alan === alan ? undefined : t.siralama });
  }
  const birak = (bolge: Bolge) => (e: DragEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).classList.remove('ustunde');
    if (surukle.current) ekle(bolge, surukle.current.alan, surukle.current.kaynak);
    surukle.current = undefined;
  };
  const baslik = (alan: string) => vs.boyutlar.find((b) => b.ad === alan)?.baslik ?? vs.olculer.find((o) => o.ad === alan)?.baslik ?? alan;
  const yukle = (t: RaporTanimi, a: string) => { setTanim({ ...bosTanim(), ...t, firmaIdler: undefined }); setAd(a); setFiltreAcik(undefined); };

  return (
    <>
      <Baslik ikon="raporlar" baslik="Raporlar" aciklama="Alanları sürükleyip kutulara bırakın; rapor anında güncellenir.">
        <button onClick={() => yukle(bosTanim(tanim.veriSeti), 'Yeni rapor')}><Ikon ad="arti" />Yeni rapor</button>
        <button className="ana" disabled={!tanim.degerler.length} onClick={() => { form.setF({ ad: ad === 'Yeni rapor' ? '' : ad, paylasim: 'kisisel' }); setKaydetAcik(true); }}><Ikon ad="kaydet" />Kaydet</button>
      </Baslik>
      <RaporSekmeleri aktif="tasarim" />

      <div className="tasarimci">
        <aside className="panel alanlar">
          <label>Veri seti
            <select id="rapor-veriseti" value={tanim.veriSeti} onChange={(e) => yukle(bosTanim(e.target.value as VeriSetiAdi), 'Yeni rapor')}>
              {VERI_SETLERI.map((v) => <option key={v.ad} value={v.ad}>{v.baslik}</option>)}
            </select>
          </label>
          <p className="not">{vs.aciklama}</p>
          <h3>Boyutlar</h3>
          <div className="cipler">{vs.boyutlar.filter((b) => b.ad !== 'firma' || coklu).map((b) => (
            <button key={b.ad} type="button" draggable className={`cip boyut ${kullanilan.has(b.ad) ? 'kullanildi' : ''}`}
              onDragStart={() => { surukle.current = { alan: b.ad, tur: 'boyut' }; }}
              onClick={() => ekle('satirlar', b.ad)} title="Sürükleyin ya da satırlara eklemek için tıklayın">{b.baslik}</button>
          ))}</div>
          <h3>Ölçüler</h3>
          <div className="cipler">{vs.olculer.map((o) => (
            <button key={o.ad} type="button" draggable className={`cip olcu ${kullanilan.has(o.ad) ? 'kullanildi' : ''}`}
              onDragStart={() => { surukle.current = { alan: o.ad, tur: 'olcu' }; }}
              onClick={() => ekle('degerler', o.ad)} title="Sürükleyin ya da değerlere eklemek için tıklayın">{o.baslik}</button>
          ))}</div>
        </aside>

        <div className="tasarim">
          <div className="bolgeler">
            {BOLGELER.map((b) => {
              const icerik = b.ad === 'filtreler' ? tanim.filtreler.map((f) => f.alan) : tanim[b.ad];
              return (
                <div key={b.ad} className="bolge" onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('ustunde'); }}
                  onDragLeave={(e) => e.currentTarget.classList.remove('ustunde')} onDrop={birak(b.ad)}>
                  <span className="bolge-ad">{b.baslik}</span>
                  {icerik.length === 0 && <span className="not">{b.ipucu}</span>}
                  {icerik.map((a) => {
                    const f = b.ad === 'filtreler' ? tanim.filtreler.find((x) => x.alan === a) : undefined;
                    return (
                      <span key={a} className={`cip ${b.ad === 'degerler' ? 'olcu' : 'boyut'}`} draggable={b.ad !== 'filtreler'}
                        onDragStart={() => { surukle.current = { alan: a, tur: b.ad === 'degerler' ? 'olcu' : 'boyut', kaynak: b.ad }; }}>
                        {f ? <button type="button" className="ic" onClick={() => setFiltreAcik(filtreAcik === a ? undefined : a)}>
                          {baslik(a)}{f.degerler.length ? `: ${f.degerler.length} seçili` : ': hepsi'}</button> : baslik(a)}
                        <button type="button" className="sil" aria-label={`${baslik(a)} kaldır`} onClick={() => cikar(b.ad, a)}>×</button>
                      </span>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {filtreAcik && tanim.filtreler.some((f) => f.alan === filtreAcik) && (
            <FiltreSecici key={filtreAcik + tanim.veriSeti} tanim={{ ...tanim, firmaIdler: kapsam }} alan={filtreAcik} baslik={baslik(filtreAcik)}
              kapat={() => setFiltreAcik(undefined)}
              degistir={(d) => setTanim((t) => ({ ...t, filtreler: t.filtreler.map((f) => f.alan === filtreAcik ? { ...f, degerler: d } : f) }))} />
          )}

          <div className="arac-cubugu">
            <div className="secmeli" role="group" aria-label="Görünüm">
              {GORUNUMLER.map((g) => <button key={g.ad} type="button" className={tanim.gorunum === g.ad ? 'secili' : ''} onClick={() => setTanim({ ...tanim, gorunum: g.ad })}>{g.baslik}</button>)}
            </div>
            {vs.boyutlar.some((b) => b.tarih) && <>
              <label className="kisa">Başlangıç<input type="date" id="rapor-bas" value={tanim.tarihAraligi?.baslangic ?? ''} onChange={(e) => setTanim({ ...tanim, tarihAraligi: { ...tanim.tarihAraligi, baslangic: e.target.value || undefined } })} /></label>
              <label className="kisa">Bitiş<input type="date" id="rapor-bit" value={tanim.tarihAraligi?.bitis ?? ''} onChange={(e) => setTanim({ ...tanim, tarihAraligi: { ...tanim.tarihAraligi, bitis: e.target.value || undefined } })} /></label>
            </>}
            {coklu && <label className="kutu"><input type="checkbox" id="rapor-tumag" checked={tumAg} onChange={(e) => setTumAg(e.target.checked)} /> Tüm ağ ({ben.firmalar.length} firma)</label>}
          </div>

          <section className="panel sonuc">
            <h2>{ad}{calisiyor && <span className="not"> · hesaplanıyor…</span>}</h2>
            {hata && <div className="hata" role="alert">{hata}</div>}
            {!tanim.degerler.length && <p className="bos">Başlamak için soldan bir ölçüyü Değerler kutusuna sürükleyin.</p>}
            {sonuc && <Sonuc tanim={tanim} sonuc={sonuc} siralaFn={(alan) => setTanim({ ...tanim, siralama: { alan, yon: tanim.siralama?.alan === alan && tanim.siralama.yon === 'azalan' ? 'artan' : 'azalan' } })} />}
          </section>
        </div>

        <aside className="panel kitaplik">
          <h3>Kayıtlı raporlar</h3>
          {kayitli.veri?.length === 0 && <p className="not">Henüz kayıtlı rapor yok.</p>}
          {kayitli.veri?.map((r: KayitliRapor) => (
            <div key={r.id} className="kitap">
              <button type="button" className="sade" onClick={() => yukle(r.tanim, r.ad)}>{r.ad}</button>
              {r.paylasim === 'ag' && <span className="etiket v">Ağ</span>}
              {r.benim && <button type="button" className="sil" aria-label={`${r.ad} sil`} onClick={async () => { await api.raporSil(r.id); kayitli.yenile(); }}>×</button>}
            </div>
          ))}
          <h3>Hazır şablonlar</h3>
          {HAZIR_RAPORLAR.filter((h) => coklu || !h.tanim.sutunlar.includes('firma')).map((h) => (
            <div key={h.ad} className="kitap"><button type="button" className="sade" onClick={() => { yukle(h.tanim, h.ad); if (h.tanim.sutunlar.includes('firma')) setTumAg(true); }}>{h.ad}</button></div>
          ))}
        </aside>
      </div>

      <Pencere baslik="Raporu kaydet" acik={kaydetAcik} kapat={() => setKaydetAcik(false)} onKaydet={async () => {
        await api.raporKaydet({ ad: form.f.ad, tanim, paylasim: form.f.paylasim as 'kisisel' | 'ag' });
        setAd(form.f.ad); kayitli.yenile();
      }}>
        <label>Rapor adı<input required minLength={2} {...form.alan('ad')} /></label>
        {ben.merkezYetkili && <label>Kimler görsün?<select {...form.alan('paylasim')}>
          <option value="kisisel">Yalnızca ben</option><option value="ag">Tüm franchise ağı (herkes kendi verisini görür)</option>
        </select></label>}
      </Pencere>
    </>
  );
}

function FiltreSecici(p: { tanim: RaporTanimi; alan: string; baslik: string; kapat: () => void; degistir: (d: string[]) => void }) {
  const { api } = useBaglam();
  const secili = p.tanim.filtreler.find((f) => f.alan === p.alan)?.degerler ?? [];
  const { veri, hata } = useVeri(() => api.alanDegerleri({ ...p.tanim, filtreler: [] }, p.alan), [p.alan]);
  return (
    <div className="panel filtre-secici">
      <div className="baslik"><b>{p.baslik} filtresi</b><button type="button" className="sade" onClick={p.kapat}>Kapat</button></div>
      {hata && <div className="hata">{hata}</div>}
      <div className="secenek-listesi">
        {veri?.map((d) => (
          <label key={d} className="kutu"><input type="checkbox" checked={secili.includes(d)}
            onChange={(e) => p.degistir(e.target.checked ? [...secili, d] : secili.filter((x) => x !== d))} /> {d}</label>
        ))}
      </div>
      <p className="not">Hiçbiri seçilmezse tüm değerler dahil edilir.</p>
    </div>
  );
}

function Sonuc({ tanim, sonuc, siralaFn }: { tanim: RaporTanimi; sonuc: RaporSonucu; siralaFn: (alan: string) => void }) {
  if (sonuc.satirlar.length === 0) return <p className="bos">Bu seçimlere uyan kayıt yok.</p>;
  const olculer = sonuc.alanlar.filter((a) => a.olcu);
  if (tanim.gorunum === 'sayi') {
    const p = pivotla(tanim, sonuc);
    return <div className="rakamlar">{olculer.map((o, k) => <div key={o.ad}><b>{deger(p.genelToplam[k], o.para)}</b><span>{o.baslik}</span></div>)}</div>;
  }
  if ((tanim.gorunum === 'cubuk' || tanim.gorunum === 'cizgi') && tanim.satirlar.length) {
    const p = pivotla(tanim, sonuc);
    const etiketler = p.satirBasliklari.map((r) => r.join(' · '));
    const degerler = p.satirToplamlari.map((t) => t[0]);
    return tanim.gorunum === 'cubuk'
      ? <Cubuk etiketler={etiketler} degerler={degerler} olcu={olculer[0]} />
      : <Cizgi etiketler={etiketler} degerler={degerler} olcu={olculer[0]} />;
  }
  if (tanim.sutunlar.length) return <PivotTablo tanim={tanim} sonuc={sonuc} />;
  const s = tanim.siralama;
  return (
    <>
      <div className="scroll"><table>
        <thead><tr>{sonuc.alanlar.map((a) => (
          <th key={a.ad} className={a.olcu ? 's' : ''}>
            <button type="button" className="th-sirala" onClick={() => siralaFn(a.ad)}>{a.baslik}{s?.alan === a.ad ? (s.yon === 'azalan' ? ' ↓' : ' ↑') : ''}</button>
          </th>))}</tr></thead>
        <tbody>{sonuc.satirlar.map((r, i) => (
          <tr key={i}>{sonuc.alanlar.map((a) => <td key={a.ad} className={a.olcu ? `s ${(r[a.ad] as number) < 0 ? 'eksi' : ''}` : ''}>
            {a.olcu ? deger(r[a.ad] as number, a.para) : String(r[a.ad] ?? '—')}</td>)}</tr>))}</tbody>
        {olculer.length > 0 && tanim.satirlar.length > 0 && <tfoot><tr>{sonuc.alanlar.map((a, i) => <td key={a.ad} className={a.olcu ? 's' : ''}>
          <b>{a.olcu ? deger(sonuc.satirlar.reduce((t, r) => t + Number(r[a.ad] ?? 0), 0), a.para) : i === 0 ? 'Toplam' : ''}</b></td>)}</tr></tfoot>}
      </table></div>
      {sonuc.kesildi && <p className="not">İlk 2000 satır gösteriliyor; daha dar bir filtre seçin.</p>}
    </>
  );
}

function PivotTablo({ tanim, sonuc }: { tanim: RaporTanimi; sonuc: RaporSonucu }) {
  const p = pivotla(tanim, sonuc);
  const olculer = sonuc.alanlar.filter((a) => a.olcu);
  const satirAlanlari = sonuc.alanlar.filter((a) => tanim.satirlar.includes(a.ad));
  const coklu = olculer.length > 1;
  return (
    <div className="scroll"><table className="pivot">
      <thead><tr>
        {satirAlanlari.map((a) => <th key={a.ad}>{a.baslik}</th>)}
        {p.sutunBasliklari.map((c) => olculer.map((o) => <th key={c.join() + o.ad} className="s">{c.join(' · ')}{coklu && <div className="kod">{o.baslik}</div>}</th>))}
        {olculer.map((o) => <th key={o.ad} className="s">Toplam{coklu && <div className="kod">{o.baslik}</div>}</th>)}
      </tr></thead>
      <tbody>{p.satirBasliklari.map((r, i) => (
        <tr key={r.join()}>
          {r.map((h, k) => <td key={k}>{h}</td>)}
          {p.hucreler[i].map((h, j) => h.map((v, k) => <td key={`${j}-${k}`} className="s">{deger(v, olculer[k].para)}</td>))}
          {p.satirToplamlari[i].map((v, k) => <td key={k} className="s"><b>{deger(v, olculer[k].para)}</b></td>)}
        </tr>))}</tbody>
      <tfoot><tr>
        {satirAlanlari.map((a, i) => <td key={a.ad}><b>{i === 0 ? 'Toplam' : ''}</b></td>)}
        {p.sutunToplamlari.map((t, j) => t.map((v, k) => <td key={`${j}-${k}`} className="s"><b>{deger(v, olculer[k].para)}</b></td>))}
        {p.genelToplam.map((v, k) => <td key={k} className="s"><b>{deger(v, olculer[k].para)}</b></td>)}
      </tr></tfoot>
    </table></div>
  );
}

function Cubuk({ etiketler, degerler, olcu }: { etiketler: string[]; degerler: number[]; olcu: RaporSonucu['alanlar'][number] }) {
  const enBuyuk = Math.max(...degerler.map(Math.abs), 1);
  return (
    <div className="cubuk-grafik" role="img" aria-label={olcu.baslik}>
      <p className="not">{olcu.baslik}</p>
      {etiketler.slice(0, 40).map((e, i) => (
        <div key={i} className="cubuk-satir">
          <span className="cubuk-etiket" title={e}>{e}</span>
          <span className="cubuk-iz"><i className={degerler[i] < 0 ? 'eksi-bar' : ''} style={{ width: `${(Math.abs(degerler[i]) / enBuyuk) * 100}%` }} /></span>
          <span className="cubuk-deger">{deger(degerler[i], olcu.para)}</span>
        </div>
      ))}
      {etiketler.length > 40 && <p className="not">İlk 40 satır gösteriliyor.</p>}
    </div>
  );
}

function Cizgi({ etiketler, degerler, olcu }: { etiketler: string[]; degerler: number[]; olcu: RaporSonucu['alanlar'][number] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [gen, setGen] = useState(600);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const gozlemci = new ResizeObserver(() => setGen(el.clientWidth));
    gozlemci.observe(el);
    return () => gozlemci.disconnect();
  }, []);
  const yuk = 260, sol = 64, alt = 34, ust = 12, sag = 12;
  const min = Math.min(0, ...degerler), max = Math.max(...degerler, 1);
  const x = (i: number) => sol + (etiketler.length === 1 ? (gen - sol - sag) / 2 : (i * (gen - sol - sag)) / (etiketler.length - 1));
  const y = (v: number) => ust + (1 - (v - min) / (max - min || 1)) * (yuk - ust - alt);
  const yol = degerler.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const adim = Math.ceil(etiketler.length / Math.max(1, Math.floor((gen - sol) / 90)));
  return (
    <div ref={ref} className="cizgi-grafik">
      <p className="not">{olcu.baslik}</p>
      <svg width={gen} height={yuk} role="img" aria-label={olcu.baslik}>
        {[min, (min + max) / 2, max].map((v, i) => <g key={i}>
          <line x1={sol} x2={gen - sag} y1={y(v)} y2={y(v)} stroke="var(--cizgi)" />
          <text x={sol - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--soluk)">{miktar(Math.round(v))}</text>
        </g>)}
        <path d={yol} fill="none" stroke="var(--vurgu)" strokeWidth="2.5" />
        {degerler.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="var(--vurgu)"><title>{`${etiketler[i]}: ${deger(v, olcu.para)}`}</title></circle>)}
        {etiketler.map((e, i) => i % adim === 0 && <text key={i} x={x(i)} y={yuk - 10} textAnchor="middle" fontSize="12" fill="var(--soluk)">{e}</text>)}
      </svg>
    </div>
  );
}
