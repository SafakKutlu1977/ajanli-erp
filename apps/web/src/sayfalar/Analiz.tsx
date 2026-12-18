import { useEffect, useMemo, useRef, useState } from 'react';
import { MALI_ANALIZ_KALEMLERI, type MaliAnaliz, type MaliKalem } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { Baslik, Durum, Pencere, bugun, hataMesaji, tarih } from '../bilesenler/ortak';
import { useKisayollar } from '../bilesenler/ListeDuzeni';
import type { MaliAnalizSorgusu } from '../api/tipler';

type Doviz = 'TL' | 'USD' | 'EUR';
interface Ayar {
  maliyet: 'ortalama' | 'sonAlis';
  doviz: Doviz;
  usd: number; eur: number;
  detayli: boolean;
  sifirGizle: boolean;
  altLimit: number;
  haric: string[];
  cariBas?: string; cariBit?: string;
}
const AYAR = 'erp.analiz.mali';
const VARSAYILAN: Ayar = { maliyet: 'ortalama', doviz: 'TL', usd: 42.6, eur: 49.9, detayli: false, sifirGizle: false, altLimit: 0, haric: [] };
const ayarOku = (): Ayar => { try { return { ...VARSAYILAN, ...JSON.parse(localStorage.getItem(AYAR) ?? '{}') }; } catch { return VARSAYILAN; } };

const para = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SIMGE: Record<Doviz, string> = { TL: 'TL', USD: 'USD', EUR: 'EUR' };

export function AnalizSekmeleri({ aktif }: { aktif: 'mali' | 'kalemler' | 'maliyet' | 'maliyetayar' }) {
  const { git } = useBaglam();
  const s: { ad: typeof aktif; yazi: string; ikon: IkonAdi; rota: string }[] = [
    { ad: 'mali', yazi: 'Mali analiz raporu', ikon: 'analiz', rota: 'analiz' },
    { ad: 'kalemler', yazi: 'Elle girilen değerler', ikon: 'para', rota: 'analiz-kalemler' },
    { ad: 'maliyet', yazi: 'Maliyet analizi', ikon: 'rapor', rota: 'analiz-maliyet' },
    { ad: 'maliyetayar', yazi: 'Maliyet hesaplama ayarları', ikon: 'ayarlar', rota: 'analiz-maliyetayar' },
  ];
  return (
    <div className="secmeli sekme alt-sekme" role="tablist" aria-label="Analiz">
      {s.map((x) => <button key={x.ad} role="tab" aria-selected={aktif === x.ad} className={aktif === x.ad ? 'secili' : ''} onClick={() => git(x.rota)}><Ikon ad={x.ikon} />{x.yazi}</button>)}
    </div>
  );
}

/** Mali analiz raporu: solda parametreler, sağda borçlar ve varlıklar tabloları. */
export function MaliAnalizRaporu() {
  const { api, firmaId, ben, izin } = useBaglam();
  const [ayar, setAyar] = useState<Ayar>(ayarOku);
  const [rapTarih, setRapTarih] = useState(bugun());
  const [rapor, setRapor] = useState<MaliAnaliz>();
  const [hata, setHata] = useState<string>();
  const [calisiyor, setCalisiyor] = useState(false);
  const [zaman, setZaman] = useState<Date>();
  const [calisan, setCalisan] = useState<string>();
  const [duzenle, setDuzenle] = useState<MaliKalem>();
  const sorgu = (): MaliAnalizSorgusu => ({ tarih: rapTarih, maliyet: ayar.maliyet, cariBas: ayar.cariBas || undefined, cariBit: ayar.cariBit || undefined });
  const sorguRef = useRef(sorgu); sorguRef.current = sorgu;

  const calistir = async () => {
    const q = sorguRef.current();
    setCalisiyor(true); setHata(undefined);
    try {
      setRapor(await api.maliAnaliz(firmaId, q)); setCalisan(JSON.stringify(q)); setZaman(new Date());
    } catch (e) { setHata(hataMesaji(e)); } finally { setCalisiyor(false); }
  };
  useEffect(() => { void calistir(); }, [firmaId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { localStorage.setItem(AYAR, JSON.stringify(ayar)); }, [ayar]);
  useKisayollar({ F5: () => void calistir() });

  const set = (x: Partial<Ayar>) => setAyar((o) => ({ ...o, ...x }));
  const degisti = calisan !== undefined && calisan !== JSON.stringify(sorgu());
  const kur = ayar.doviz === 'USD' ? ayar.usd : ayar.doviz === 'EUR' ? ayar.eur : 1;
  const cevir = (n: number) => (kur > 0 ? n / kur : 0);
  const p = (n: number) => para.format(cevir(n));
  const firma = ben.firmalar.find((f) => f.id === firmaId)?.unvan;
  const yazabilir = izin('cari.yaz');

  const gorunen = useMemo(() => {
    if (!rapor) return undefined;
    const suz = (l: MaliKalem[]) => l.filter((k) => !ayar.haric.includes(k.kod)
      && !(ayar.sifirGizle && Math.abs(k.bakiye) < 0.005)
      && !(ayar.altLimit > 0 && Math.abs(cevir(k.bakiye)) < ayar.altLimit));
    const borclar = suz(rapor.borclar); const varliklar = suz(rapor.varliklar);
    const top = (l: MaliKalem[]) => l.reduce((t, k) => t + k.bakiye, 0);
    return { borclar, varliklar, toplamBorc: top(borclar), toplamVarlik: top(varliklar) };
  }, [rapor, ayar]); // eslint-disable-line react-hooks/exhaustive-deps

  const disaAktar = () => {
    if (!gorunen) return;
    const satir = (l: (string | number)[]) => l.map((x) => (typeof x === 'number' ? cevir(x).toFixed(2).replace('.', ',') : `"${x.replace(/"/g, '""')}"`)).join(';');
    const parca = (baslik: string, l: MaliKalem[], toplam: number) => [
      satir([baslik, '', '']), satir(['Adı', 'Açıklama', `Bakiye (${SIMGE[ayar.doviz]})`]),
      ...l.flatMap((k) => [satir([k.ad, k.elleAciklama ?? k.aciklama, k.bakiye]),
        ...(ayar.detayli ? k.detay.map((d) => satir([`   ${d.kod ? `${d.kod} ` : ''}${d.ad}`, '', d.tutar])) : [])]),
      satir(['Toplam', '', toplam]), '',
    ];
    const metin = ['\ufeff' + satir(['MALİ ANALİZ RAPORU', firma ?? '', '']), satir(['Son hareket tarihi', rapTarih, '']), '',
      ...parca('BORÇLAR', gorunen.borclar, gorunen.toplamBorc), ...parca('VARLIKLAR', gorunen.varliklar, gorunen.toplamVarlik),
      satir(['Net durum (varlıklar - borçlar)', '', gorunen.toplamVarlik - gorunen.toplamBorc])].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([metin], { type: 'text/csv;charset=utf-8' }));
    a.download = `mali-analiz-${rapTarih}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const tablo = (baslik: string, l: MaliKalem[], toplam: number, sinif: string) => (
    <div className={`mali-blok ${sinif}`}>
      <h3>{baslik}</h3>
      <table className="mali-tablo">
        <thead><tr><th className="c-ad">Adı</th><th className="c-aciklama">Açıklama</th><th className="s c-bakiye">Bakiye</th></tr></thead>
        <tbody>
          {l.length === 0 && <tr><td colSpan={3} className="bos">Gösterilecek kalem yok.</td></tr>}
          {l.map((k) => [
            <tr key={k.kod} className={`${yazabilir ? 'tik' : ''} ${Math.abs(k.bakiye) < 0.005 ? 'sifir' : ''}`}
              title={yazabilir ? 'Elle tutar ya da düzeltme gir' : undefined} onClick={() => yazabilir && setDuzenle(k)}>
              <td className="ad">{k.ad}{k.otomatik !== null && <span className="kaynak" title="Kayıtlardan hesaplanır">oto</span>}</td>
              <td className="aciklama">{k.elleAciklama ?? k.aciklama}{k.otomatik !== null && k.elle !== 0 && <small> · düzeltme {p(k.elle)}</small>}</td>
              <td className="s">{p(k.bakiye)}</td>
            </tr>,
            ...(ayar.detayli ? k.detay.slice(0, 12).map((d, i) => (
              <tr key={`${k.kod}-${i}`} className="detay"><td>{d.kod && <span className="kod">{d.kod}</span>}{d.ad}</td><td className="aciklama" /><td className="s">{p(d.tutar)}</td></tr>
            )) : []),
            ...(ayar.detayli && k.detay.length > 12 ? [<tr key={`${k.kod}-fazla`} className="detay"><td colSpan={3}>+{k.detay.length - 12} kayıt daha</td></tr>] : []),
          ])}
        </tbody>
        <tfoot><tr><td>Toplam</td><td className="aciklama" /><td className="s">{p(toplam)}</td></tr></tfoot>
      </table>
    </div>
  );

  const net = gorunen ? gorunen.toplamVarlik - gorunen.toplamBorc : 0;
  return (
    <>
      <Baslik ikon="analiz" baslik="Analiz" aciklama="Firmanın borçları ve varlıkları tek raporda. Cari, KDV ve stok kalemleri kayıtlardan hesaplanır; diğerlerini elle girersiniz.">
        <button onClick={disaAktar} disabled={!gorunen}><Ikon ad="indir" />Tablo (Excel)</button>
        <button onClick={() => print()} disabled={!rapor}><Ikon ad="yazdir" />Yazdır</button>
        <button className="ana" onClick={() => void calistir()} disabled={calisiyor}><Ikon ad="yenile" />Çalıştır (F5)</button>
      </Baslik>
      <AnalizSekmeleri aktif="mali" />

      <div className="rapor-duzen">
        <aside className="panel rapor-parametre" aria-label="Rapor parametreleri">
          <form onSubmit={(e) => { e.preventDefault(); void calistir(); }}>
            <fieldset>
              <legend>Tarih ve maliyet</legend>
              <label>Son hareket tarihi<input id="mali-tarih" type="date" required value={rapTarih} max={bugun()} onChange={(e) => setRapTarih(e.target.value)} /></label>
              <label>Maliyet yöntemi<select id="mali-maliyet" value={ayar.maliyet} onChange={(e) => set({ maliyet: e.target.value as Ayar['maliyet'] })}>
                <option value="ortalama">Ortalama maliyet</option><option value="sonAlis">Son alış fiyatı</option>
              </select></label>
            </fieldset>
            <fieldset>
              <legend>Döviz</legend>
              <label>Döviz türü<select id="mali-doviz" value={ayar.doviz} onChange={(e) => set({ doviz: e.target.value as Doviz })}>
                <option value="TL">Yerel (TL)</option><option value="USD">Dolar (USD)</option><option value="EUR">Euro (EUR)</option>
              </select></label>
              <div className="iki">
                <label>Dolar kuru<input type="number" step="0.0001" min="0" value={ayar.usd} onChange={(e) => set({ usd: Number(e.target.value) })} /></label>
                <label>Euro kuru<input type="number" step="0.0001" min="0" value={ayar.eur} onChange={(e) => set({ eur: Number(e.target.value) })} /></label>
              </div>
            </fieldset>
            <fieldset>
              <legend>Görünüm</legend>
              <label>Detay<select id="mali-detay" value={ayar.detayli ? 'detayli' : 'normal'} onChange={(e) => set({ detayli: e.target.value === 'detayli' })}>
                <option value="normal">Normal</option><option value="detayli">Detaylı (cari ve kategori kırılımı)</option>
              </select></label>
              <label>Alt limit<input type="number" min="0" step="1" value={ayar.altLimit || ''} placeholder="0" onChange={(e) => set({ altLimit: Number(e.target.value) || 0 })} /></label>
              <label className="kutu"><input type="checkbox" checked={ayar.sifirGizle} onChange={(e) => set({ sifirGizle: e.target.checked })} />Sıfır bakiyeli kalemleri gizle</label>
            </fieldset>
            <fieldset>
              <legend>Cari süzgeci</legend>
              <div className="iki">
                <label>Cari baş. kodu<input value={ayar.cariBas ?? ''} onChange={(e) => set({ cariBas: e.target.value || undefined })} /></label>
                <label>Cari bitiş kodu<input value={ayar.cariBit ?? ''} onChange={(e) => set({ cariBit: e.target.value || undefined })} /></label>
              </div>
            </fieldset>
            <details className="haric-liste">
              <summary>Hariç tutulacaklar{ayar.haric.length > 0 && ` (${ayar.haric.length})`}</summary>
              {MALI_ANALIZ_KALEMLERI.map((k) => (
                <label key={k.kod} className="kutu"><input type="checkbox" checked={ayar.haric.includes(k.kod)}
                  onChange={(e) => set({ haric: e.target.checked ? [...ayar.haric, k.kod] : ayar.haric.filter((x) => x !== k.kod) })} />{k.ad}</label>
              ))}
            </details>
            <div className="parametre-dugmeler">
              <button type="submit" className="ana" disabled={calisiyor}><Ikon ad="yenile" />Çalıştır</button>
              <button type="button" className="sade" onClick={() => { setAyar(VARSAYILAN); setRapTarih(bugun()); }}>Varsayılanlar</button>
            </div>
            {degisti && <p className="ipucu bant">Parametreler değişti. Raporu güncellemek için Çalıştır'a basın.</p>}
          </form>
        </aside>

        <section className="panel rapor-kagit">
          <header className="kagit-baslik mali-baslik">
            <div className="kagit-firma">{firma}</div>
            <div className="kagit-ad"><h2>MALİ ANALİZ RAPORU</h2><span>{ayar.maliyet === 'ortalama' ? 'Ortalama maliyet' : 'Son alış fiyatı'} · {SIMGE[ayar.doviz]}</span></div>
            <dl className="kagit-bilgi">
              <div><dt>Rapor tarihi</dt><dd>{zaman ? zaman.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</dd></div>
              <div><dt>Son hareket tarihi</dt><dd>{rapor ? tarih(rapor.tarih) : '—'}</dd></div>
              <div><dt>Dolar kuru</dt><dd>{para.format(ayar.usd)}</dd></div>
              <div><dt>Euro kuru</dt><dd>{para.format(ayar.eur)}</dd></div>
            </dl>
          </header>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <Durum yukleniyor={!rapor && !hata} />
          {rapor && gorunen && (
            <>
              <div className="mali-ozet">
                <div className="varlik"><span>Toplam varlık</span><b>{p(gorunen.toplamVarlik)} {SIMGE[ayar.doviz]}</b></div>
                <div className="borc"><span>Toplam borç</span><b>{p(gorunen.toplamBorc)} {SIMGE[ayar.doviz]}</b></div>
                <div className={net >= 0 ? 'net arti' : 'net eksi'}><span>Net durum</span><b>{p(net)} {SIMGE[ayar.doviz]}</b></div>
                <div><span>Borç / varlık</span><b>{gorunen.toplamVarlik > 0 ? `%${para.format((gorunen.toplamBorc / gorunen.toplamVarlik) * 100)}` : '—'}</b></div>
              </div>
              <div className="mali-tablolar">
                {tablo('BORÇLAR', gorunen.borclar, gorunen.toplamBorc, 'borc')}
                {tablo('VARLIKLAR', gorunen.varliklar, gorunen.toplamVarlik, 'varlik')}
              </div>
              <p className="ipucu">
                KDV ({rapor.kdv.donem}): hesaplanan {p(rapor.kdv.hesaplanan)}, indirilecek {p(rapor.kdv.indirilecek)}.
                {' '}"oto" işaretli kalemler cari, fatura ve stok kayıtlarından hesaplanır; diğerleri elle girilir.
                {!rapor.stokIzni && ' Stok okuma izniniz olmadığı için stok değerleri boş.'}
                {yazabilir && ' Bir satıra tıklayarak tutar ya da düzeltme girebilirsiniz.'}
              </p>
            </>
          )}
        </section>
      </div>
      {duzenle && <KalemPenceresi kalem={duzenle} kapat={() => setDuzenle(undefined)} kaydedildi={() => void calistir()} />}
    </>
  );
}

function KalemPenceresi({ kalem, kapat, kaydedildi }: { kalem: MaliKalem; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const [tutar, setTutar] = useState(kalem.elle ? String(kalem.elle) : '');
  const [aciklama, setAciklama] = useState(kalem.elleAciklama ?? '');
  return (
    <Pencere baslik={kalem.ad} acik kapat={kapat} onKaydet={async () => {
      await api.maliKalemleriKaydet(firmaId, [{ kod: kalem.kod, tutar: Number(tutar.replace(',', '.')) || 0, aciklama }]);
      kaydedildi();
    }}>
      {kalem.otomatik !== null && <p className="ipucu">Kayıtlardan hesaplanan: <b>{para.format(kalem.otomatik)} TL</b>. Girdiğiniz tutar buna düzeltme olarak eklenir (eksi girilebilir).</p>}
      <label>{kalem.otomatik !== null ? 'Düzeltme tutarı (TL)' : 'Tutar (TL)'}<input id="kalem-tutar" inputMode="decimal" autoFocus value={tutar} onChange={(e) => setTutar(e.target.value)} placeholder="0,00" /></label>
      <label>Açıklama<input maxLength={200} value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder={kalem.aciklama} /></label>
      <p className="ipucu">Tutarı boş bırakır ya da sıfır yazarsanız elle girilen değer silinir.</p>
    </Pencere>
  );
}

/** Elle girilen değerlerin toplu düzenlenmesi. */
export function MaliKalemler() {
  const { api, firmaId, izin, git } = useBaglam();
  const [rapor, setRapor] = useState<MaliAnaliz>();
  const [deger, setDeger] = useState<Record<string, { tutar: string; aciklama: string }>>({});
  const [hata, setHata] = useState<string>();
  const [mesaj, setMesaj] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const yazabilir = izin('cari.yaz');

  const yukle = async () => {
    try {
      const r = await api.maliAnaliz(firmaId, {});
      setRapor(r);
      setDeger(Object.fromEntries([...r.borclar, ...r.varliklar].map((k) => [k.kod, { tutar: k.elle ? String(k.elle).replace('.', ',') : '', aciklama: k.elleAciklama ?? '' }])));
    } catch (e) { setHata(hataMesaji(e)); }
  };
  useEffect(() => { void yukle(); }, [firmaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const kaydet = async () => {
    if (!rapor || !yazabilir) return;
    setMesgul(true); setHata(undefined); setMesaj(undefined);
    try {
      const kalemler = [...rapor.borclar, ...rapor.varliklar].flatMap((k) => {
        const d = deger[k.kod]; if (!d) return [];
        const tutar = Number(d.tutar.replace(/\./g, '').replace(',', '.')) || 0;
        if (tutar === k.elle && (d.aciklama || null) === k.elleAciklama) return [];
        if (!Number.isFinite(tutar)) throw new Error(`${k.ad}: geçersiz tutar.`);
        return [{ kod: k.kod, tutar, aciklama: d.aciklama }];
      });
      if (!kalemler.length) { setMesaj('Değişiklik yok.'); return; }
      await api.maliKalemleriKaydet(firmaId, kalemler);
      setMesaj(`${kalemler.length} kalem kaydedildi.`);
      await yukle();
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  useKisayollar({ F2: () => void kaydet() });

  const liste = (baslik: string, l: MaliKalem[]) => (
    <div className="mali-blok">
      <h3>{baslik}</h3>
      <table className="mali-tablo duzenle">
        <thead><tr><th>Kalem</th><th className="s">Kayıtlardan</th><th className="s">Elle tutar</th><th>Açıklama</th></tr></thead>
        <tbody>
          {l.map((k) => (
            <tr key={k.kod}>
              <td className="ad">{k.ad}</td>
              <td className="s">{k.otomatik === null ? '—' : para.format(k.otomatik)}</td>
              <td className="s"><input aria-label={`${k.ad} tutarı`} inputMode="decimal" disabled={!yazabilir} value={deger[k.kod]?.tutar ?? ''} placeholder={k.otomatik === null ? '0,00' : 'düzeltme'}
                onChange={(e) => setDeger((o) => ({ ...o, [k.kod]: { ...o[k.kod], tutar: e.target.value } }))} /></td>
              <td><input aria-label={`${k.ad} açıklaması`} maxLength={200} disabled={!yazabilir} value={deger[k.kod]?.aciklama ?? ''} placeholder={k.aciklama}
                onChange={(e) => setDeger((o) => ({ ...o, [k.kod]: { ...o[k.kod], aciklama: e.target.value } }))} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <Baslik ikon="analiz" baslik="Analiz" aciklama="Kasa, banka, çek/senet, vergi ve SGK gibi kayıtlardan hesaplanamayan kalemlerin güncel tutarları.">
        <button onClick={() => git('analiz')}><Ikon ad="analiz" />Rapora dön</button>
        {yazabilir && <button className="ana" onClick={() => void kaydet()} disabled={mesgul || !rapor}><Ikon ad="kaydet" />Kaydet (F2)</button>}
      </Baslik>
      <AnalizSekmeleri aktif="kalemler" />
      {hata && <div className="hata" role="alert">{hata}</div>}
      {mesaj && <div className="bilgi-kutu" role="status">{mesaj}</div>}
      <Durum yukleniyor={!rapor && !hata} />
      {rapor && (
        <section className="panel">
          {!yazabilir && <p className="ipucu">Bu değerleri değiştirme yetkiniz yok.</p>}
          <div className="mali-tablolar">
            {liste('BORÇLAR', rapor.borclar)}
            {liste('VARLIKLAR', rapor.varliklar)}
          </div>
          <p className="ipucu">"Kayıtlardan" sütunu dolu olan kalemlere girilen tutar düzeltme olarak eklenir. Sıfır ya da boş bırakılan değer silinir.</p>
        </section>
      )}
    </>
  );
}
