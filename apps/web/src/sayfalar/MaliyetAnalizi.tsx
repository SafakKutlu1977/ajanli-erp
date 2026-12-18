import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MALIYET_KAYNAK_ADI, MALIYET_YONTEMLERI, VARSAYILAN_MALIYET_AYARI, maliyetAyariHatasi, maliyetGrupla,
  type MaliyetAnalizi, type MaliyetAyari, type MaliyetDurumu, type MaliyetGrubu, type MaliyetUrunOzeti, type MaliyetYontemiKodu,
} from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Baslik, Durum, Pencere, bugun, hataMesaji, tarih } from '../bilesenler/ortak';
import { useKisayollar } from '../bilesenler/ListeDuzeni';
import { AnalizSekmeleri } from './Analiz';

const para = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sayi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
const birimF = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const yuzde = (n: number | null) => (n === null ? '—' : `%${n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`);

type Donem = 'buAy' | 'gecenAy' | 'son3Ay' | 'buYil' | 'ozel';
const DONEMLER: { kod: Donem; ad: string }[] = [
  { kod: 'buAy', ad: 'Bu ay' }, { kod: 'gecenAy', ad: 'Geçen ay' }, { kod: 'son3Ay', ad: 'Son 3 ay' }, { kod: 'buYil', ad: 'Bu yıl' }, { kod: 'ozel', ad: 'Özel aralık' },
];
const ayBasi = (t: string, geri = 0) => { const d = new Date(`${t.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - geri); return d.toISOString().slice(0, 10); };
const ayGunuSon = (t: string) => { const d = new Date(`${t.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
function donemAraligi(d: Donem, b: string): { baslangic: string; bitis: string } {
  if (d === 'gecenAy') { const bas = ayBasi(b, 1); return { baslangic: bas, bitis: ayGunuSon(bas) }; }
  if (d === 'son3Ay') return { baslangic: ayBasi(b, 2), bitis: b };
  if (d === 'buYil') return { baslangic: `${b.slice(0, 4)}-01-01`, bitis: b };
  return { baslangic: ayBasi(b), bitis: b };
}

const GRUPLAR: { kod: MaliyetGrubu; ad: string }[] = [
  { kod: 'urun', ad: 'Ürün' }, { kod: 'kategori', ad: 'Kategori' }, { kod: 'hesapTuru', ad: 'Hesap türü' }, { kod: 'cari', ad: 'Müşteri' }, { kod: 'ay', ad: 'Ay' },
];
const DURUM: Record<MaliyetDurumu, { ad: string; sinif: string }> = {
  iyi: { ad: 'Hedefte', sinif: 'iyi' }, hedefAlti: { ad: 'Hedef altı', sinif: 'uyari' }, zarar: { ad: 'Zararda', sinif: 'kotu' }, maliyetsiz: { ad: 'Maliyet yok', sinif: 'soluk' },
};
const AYAR = 'erp.analiz.maliyet';
interface Gorunum { donem: Donem; baslangic: string; bitis: string; yontem: '' | MaliyetYontemiKodu; grup: MaliyetGrubu; durum: '' | MaliyetDurumu; ara: string }
const gorunumOku = (): Gorunum => {
  const b = bugun();
  const v: Gorunum = { donem: 'buYil', ...donemAraligi('buYil', b), yontem: '', grup: 'urun', durum: '', ara: '' };
  try { const x = { ...v, ...JSON.parse(localStorage.getItem(AYAR) ?? '{}') } as Gorunum; return x.donem === 'ozel' ? x : { ...x, ...donemAraligi(x.donem, b) }; } catch { return v; }
};

function MarjCubugu({ marj, hedef }: { marj: number | null; hedef?: number }) {
  if (marj === null) return <span className="soluk">—</span>;
  const w = Math.max(0, Math.min(100, Math.abs(marj)));
  const sinif = marj < 0 ? 'kotu' : hedef !== undefined && marj < hedef ? 'uyari' : 'iyi';
  return (
    <span className="marj-hucre">
      <span className="marj-cubuk" aria-hidden><i className={sinif} style={{ width: `${w}%` }} />{hedef !== undefined && <u style={{ left: `${Math.min(100, hedef)}%` }} />}</span>
      <b className={sinif}>{yuzde(marj)}</b>
    </span>
  );
}

/** Analiz > Maliyet analizi raporu: satılan malın maliyeti, brüt kâr ve marj; yöntem karşılaştırması ve ürün maliyet dökümü. */
export function MaliyetAnaliziRaporu() {
  const { api, firmaId, ben, git } = useBaglam();
  const [g, setG] = useState<Gorunum>(gorunumOku);
  const [rapor, setRapor] = useState<MaliyetAnalizi>();
  const [hata, setHata] = useState<string>();
  const [calisiyor, setCalisiyor] = useState(false);
  const [calisan, setCalisan] = useState<string>();
  const [detay, setDetay] = useState<MaliyetUrunOzeti>();
  const sorgu = () => ({ baslangic: g.baslangic, bitis: g.bitis, yontem: g.yontem || undefined });
  const sorguRef = useRef(sorgu); sorguRef.current = sorgu;
  const calistir = async () => {
    const q = sorguRef.current();
    setCalisiyor(true); setHata(undefined);
    try { setRapor(await api.maliyetAnalizi(firmaId, q)); setCalisan(JSON.stringify(q)); } catch (e) { setHata(hataMesaji(e)); } finally { setCalisiyor(false); }
  };
  useEffect(() => { void calistir(); }, [firmaId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { localStorage.setItem(AYAR, JSON.stringify(g)); }, [g]);
  useKisayollar({ F5: () => void calistir() });
  const set = (x: Partial<Gorunum>) => setG((o) => ({ ...o, ...x }));
  const degisti = calisan !== undefined && calisan !== JSON.stringify(sorgu());
  const firma = ben.firmalar.find((f) => f.id === firmaId)?.unvan;
  const yontem = rapor ? MALIYET_YONTEMLERI.find((y) => y.kod === rapor.ayar.yontem)! : undefined;

  const urunler = useMemo(() => {
    if (!rapor) return [];
    const a = g.ara.trim().toLocaleLowerCase('tr');
    return rapor.urunler.filter((u) => (!g.durum || u.durum === g.durum) && (!a || `${u.kod} ${u.ad} ${u.kategori ?? ''}`.toLocaleLowerCase('tr').includes(a)));
  }, [rapor, g.durum, g.ara]);
  const gruplar = useMemo(() => {
    if (!rapor || g.grup === 'urun') return [];
    const idler = new Set(urunler.map((u) => u.urunId));
    return maliyetGrupla(rapor.satirlar.filter((s) => idler.has(s.urunId)), g.grup);
  }, [rapor, urunler, g.grup]);

  const disaAktar = () => {
    if (!rapor) return;
    const h = (x: string | number | null) => (typeof x === 'number' ? String(x).replace('.', ',') : `"${String(x ?? '').replace(/"/g, '""')}"`);
    const satirlar = g.grup === 'urun'
      ? [['Kod', 'Ürün', 'Kategori', 'Miktar', 'Net satış', 'Ort. fiyat', 'Birim maliyet', 'SMM', 'Brüt kâr', 'Marj %', 'Hedef %', 'Maliyet kaynağı', 'Durum'],
        ...urunler.map((u) => [u.kod, u.ad, u.kategori, u.miktar, u.tutar, u.ortFiyat, u.birimMaliyet, u.smm, u.kar, u.marj, u.hedefMarj, MALIYET_KAYNAK_ADI[u.kaynak], DURUM[u.durum].ad])]
      : [[GRUPLAR.find((x) => x.kod === g.grup)!.ad, 'Miktar', 'Net satış', 'SMM', 'Brüt kâr', 'Marj %', 'Satır'], ...gruplar.map((x) => [x.ad, x.miktar, x.tutar, x.smm, x.kar, x.marj, x.satirSayisi])];
    const metin = '\ufeff' + [[`MALİYET ANALİZİ ${firma ?? ''}`], [`${rapor.baslangic} - ${rapor.bitis}`, yontem?.ad ?? ''], [], ...satirlar].map((l) => l.map(h).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([metin], { type: 'text/csv;charset=utf-8' }));
    a.download = `maliyet-analizi-${rapor.baslangic}-${rapor.bitis}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const o = rapor?.ozet;
  const enIyiYontem = rapor ? Math.max(...rapor.yontemler.map((y) => y.kar)) : 0;
  return (
    <>
      <Baslik ikon="analiz" baslik="Analiz" aciklama="Satılan malın maliyeti, brüt kâr ve marj. Maliyetin neye göre hesaplanacağını Maliyet hesaplama ayarlarından seçersiniz.">
        <button onClick={disaAktar} disabled={!rapor}><Ikon ad="indir" />Tablo (Excel)</button>
        <button onClick={() => print()} disabled={!rapor}><Ikon ad="yazdir" />Yazdır</button>
        <button className="ana" onClick={() => void calistir()} disabled={calisiyor}><Ikon ad="yenile" />Çalıştır (F5)</button>
      </Baslik>
      <AnalizSekmeleri aktif="maliyet" />
      <div className="rapor-duzen">
        <aside className="panel rapor-parametre" aria-label="Rapor parametreleri">
          <form onSubmit={(e) => { e.preventDefault(); void calistir(); }}>
            <fieldset>
              <legend>Dönem</legend>
              <label>Dönem<select id="maliyet-donem" value={g.donem} onChange={(e) => { const d = e.target.value as Donem; set(d === 'ozel' ? { donem: d } : { donem: d, ...donemAraligi(d, bugun()) }); }}>
                {DONEMLER.map((d) => <option key={d.kod} value={d.kod}>{d.ad}</option>)}
              </select></label>
              <div className="iki">
                <label>Başlangıç<input type="date" required value={g.baslangic} onChange={(e) => set({ donem: 'ozel', baslangic: e.target.value })} /></label>
                <label>Bitiş<input type="date" required value={g.bitis} max={bugun()} onChange={(e) => set({ donem: 'ozel', bitis: e.target.value })} /></label>
              </div>
            </fieldset>
            <fieldset>
              <legend>Maliyet</legend>
              <label>Maliyet yöntemi<select id="maliyet-yontem" value={g.yontem} onChange={(e) => set({ yontem: e.target.value as Gorunum['yontem'] })}>
                <option value="">Ayardaki yöntem</option>
                {MALIYET_YONTEMLERI.map((y) => <option key={y.kod} value={y.kod}>{y.ad}</option>)}
              </select></label>
              <button type="button" className="sade baglanti" onClick={() => git('analiz-maliyetayar')}><Ikon ad="ayarlar" />Maliyet hesaplama ayarları</button>
            </fieldset>
            <fieldset>
              <legend>Görünüm</legend>
              <label>Gruplama<select id="maliyet-grup" value={g.grup} onChange={(e) => set({ grup: e.target.value as MaliyetGrubu })}>
                {GRUPLAR.map((x) => <option key={x.kod} value={x.kod}>{x.ad}</option>)}
              </select></label>
              <label>Durum<select value={g.durum} onChange={(e) => set({ durum: e.target.value as Gorunum['durum'] })}>
                <option value="">Tümü</option>{(Object.keys(DURUM) as MaliyetDurumu[]).map((k) => <option key={k} value={k}>{DURUM[k].ad}</option>)}
              </select></label>
              <label>Ürün ara<input value={g.ara} placeholder="Kod, ad, kategori" onChange={(e) => set({ ara: e.target.value })} /></label>
            </fieldset>
            <div className="parametre-dugmeler">
              <button type="submit" className="ana" disabled={calisiyor}><Ikon ad="yenile" />Çalıştır</button>
            </div>
            {degisti && <p className="ipucu bant">Parametreler değişti. Raporu güncellemek için Çalıştır'a basın.</p>}
          </form>
        </aside>

        <section className="panel rapor-kagit">
          <header className="kagit-baslik mali-baslik">
            <div className="kagit-firma">{firma}</div>
            <div className="kagit-ad"><h2>MALİYET ANALİZİ RAPORU</h2><span>{yontem?.ad ?? '…'}</span></div>
            <dl className="kagit-bilgi">
              <div><dt>Dönem</dt><dd>{rapor ? `${tarih(rapor.baslangic)} – ${tarih(rapor.bitis)}` : '—'}</dd></div>
              <div><dt>Ürün</dt><dd>{o?.urunSayisi ?? '—'}</dd></div>
              <div><dt>Fatura satırı</dt><dd>{o?.satirSayisi ?? '—'}</dd></div>
            </dl>
          </header>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <Durum yukleniyor={!rapor && !hata} />
          {rapor && o && yontem && (
            <>
              <div className="mali-ozet maliyet-ozet">
                <div className="satis"><span>Net satış</span><b>{para.format(o.tutar)} TL</b>{o.iadeTutari > 0 && <small>iade düşüldü: {para.format(o.iadeTutari)}</small>}</div>
                <div className="smm"><span>Satılan malın maliyeti</span><b>{para.format(o.smm)} TL</b>{(o.fireTutari > 0 || o.giderTutari > 0) && <small>fire {para.format(o.fireTutari)} · gider {para.format(o.giderTutari)}</small>}</div>
                <div className={o.kar >= 0 ? 'net arti' : 'net eksi'}><span>Brüt kâr</span><b>{para.format(o.kar)} TL</b></div>
                <div><span>Brüt marj</span><b>{yuzde(o.marj)}</b><small>hedef %{rapor.ayar.hedefMarj}</small></div>
              </div>
              <div className="maliyet-uyarilar">
                <button type="button" className={g.durum === 'zarar' ? 'secili kotu' : 'kotu'} onClick={() => set({ durum: g.durum === 'zarar' ? '' : 'zarar' })}><b>{o.zararli}</b> zararda satılan ürün</button>
                <button type="button" className={g.durum === 'hedefAlti' ? 'secili uyari' : 'uyari'} onClick={() => set({ durum: g.durum === 'hedefAlti' ? '' : 'hedefAlti' })}><b>{o.hedefAlti}</b> hedef marjın altında</button>
                <button type="button" className={g.durum === 'maliyetsiz' ? 'secili soluk' : 'soluk'} onClick={() => set({ durum: g.durum === 'maliyetsiz' ? '' : 'maliyetsiz' })}><b>{o.maliyetsiz}</b> maliyeti bulunamayan</button>
              </div>

              <div className="maliyet-ust">
                <div className="maliyet-nasil">
                  <h3>Maliyet nasıl hesaplandı?</h3>
                  <p><b>{yontem.ad}.</b> {yontem.aciklama}</p>
                  <ul>
                    <li>Reçeteli ürünler: {rapor.ayar.receteMaliyeti ? 'bileşenlerin maliyetinden toplanır' : 'kendi alış maliyetiyle'}</li>
                    <li>Birim maliyet = baz maliyet × (1 + fire %{para.format(rapor.ayar.firePayi)}) × (1 + gider %{para.format(rapor.ayar.giderPayi)})</li>
                    <li>Alış maliyeti yoksa: {rapor.ayar.maliyetYoksa === 'standart' ? 'standart maliyet (kartın alış fiyatı)' : rapor.ayar.maliyetYoksa === 'sonAlis' ? 'son alış fiyatı' : 'sıfır kabul edilir, ürün işaretlenir'}</li>
                    <li>Satış iadeleri {rapor.ayar.iadeleriDus ? 'satıştan ve maliyetten düşülür' : 'hesaba katılmaz'}</li>
                  </ul>
                </div>
                <div className="maliyet-yontemler">
                  <h3>Yöntem karşılaştırması</h3>
                  <table className="mali-tablo">
                    <thead><tr><th>Yöntem</th><th className="s">SMM</th><th className="s">Brüt kâr</th><th className="s">Marj</th></tr></thead>
                    <tbody>
                      {rapor.yontemler.map((y) => (
                        <tr key={y.yontem} className={`tik ${y.yontem === rapor.ayar.yontem ? 'aktif' : ''}`} title="Bu yöntemle çalıştır"
                          onClick={() => { set({ yontem: y.yontem }); sorguRef.current = () => ({ baslangic: g.baslangic, bitis: g.bitis, yontem: y.yontem }); void calistir(); }}>
                          <td className="ad">{MALIYET_YONTEMLERI.find((x) => x.kod === y.yontem)!.kisa}{y.kar === enIyiYontem && rapor.yontemler.length > 1 && <span className="kaynak">en kârlı</span>}</td>
                          <td className="s">{para.format(y.smm)}</td><td className="s">{para.format(y.kar)}</td><td className="s">{yuzde(y.marj)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="maliyet-tablo-kap">
              {g.grup === 'urun' ? (
                <table className="mali-tablo maliyet-tablo">
                  <thead><tr>
                    <th>Ürün</th><th className="s">Miktar</th><th className="s">Net satış</th><th className="s">Ort. fiyat</th><th className="s">Birim maliyet</th>
                    <th className="s">SMM</th><th className="s">Brüt kâr</th><th>Marj / hedef</th><th>Kaynak</th><th>Durum</th>
                  </tr></thead>
                  <tbody>
                    {urunler.length === 0 && <tr><td colSpan={10} className="bos">Bu dönemde gösterilecek satış yok.</td></tr>}
                    {urunler.map((u) => (
                      <tr key={u.urunId} className="tik" title="Maliyet dökümünü aç" onClick={() => setDetay(u)}>
                        <td className="ad"><span className="kod">{u.kod}</span>{u.ad}{u.kategori && <small>{u.kategori}</small>}</td>
                        <td className="s">{sayi.format(u.miktar)} <small>{u.birim}</small></td>
                        <td className="s">{para.format(u.tutar)}</td>
                        <td className="s">{birimF.format(u.ortFiyat)}</td>
                        <td className="s">{birimF.format(u.birimMaliyet)}</td>
                        <td className="s">{para.format(u.smm)}</td>
                        <td className={`s ${u.kar < 0 ? 'eksi' : ''}`}>{para.format(u.kar)}</td>
                        <td><MarjCubugu marj={u.marj} hedef={u.hedefMarj} /></td>
                        <td><span className={`kaynak-rozet k-${u.kaynak}`}>{MALIYET_KAYNAK_ADI[u.kaynak]}</span></td>
                        <td><span className={`durum-rozet ${DURUM[u.durum].sinif}`}>{DURUM[u.durum].ad}</span></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr>
                    <td>Toplam</td><td /><td className="s">{para.format(urunler.reduce((t, u) => t + u.tutar, 0))}</td><td /><td />
                    <td className="s">{para.format(urunler.reduce((t, u) => t + u.smm, 0))}</td><td className="s">{para.format(urunler.reduce((t, u) => t + u.kar, 0))}</td><td colSpan={3} />
                  </tr></tfoot>
                </table>
              ) : (
                <table className="mali-tablo maliyet-tablo">
                  <thead><tr><th>{GRUPLAR.find((x) => x.kod === g.grup)!.ad}</th><th className="s">Satır</th><th className="s">Net satış</th><th className="s">SMM</th><th className="s">Brüt kâr</th><th>Marj</th></tr></thead>
                  <tbody>
                    {gruplar.length === 0 && <tr><td colSpan={6} className="bos">Bu dönemde gösterilecek satış yok.</td></tr>}
                    {gruplar.map((x) => (
                      <tr key={x.anahtar}><td className="ad">{x.ad}</td><td className="s">{x.satirSayisi}</td><td className="s">{para.format(x.tutar)}</td>
                        <td className="s">{para.format(x.smm)}</td><td className={`s ${x.kar < 0 ? 'eksi' : ''}`}>{para.format(x.kar)}</td><td><MarjCubugu marj={x.marj} hedef={rapor.ayar.hedefMarj} /></td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              </div>
              <p className="ipucu">SMM: satılan malın maliyeti. Net satış KDV hariç, iskonto düşülmüş fatura satır tutarıdır. Bir ürüne tıklayarak maliyetin hangi alışlardan, reçeteden ve paylardan oluştuğunu görebilirsiniz.</p>
            </>
          )}
        </section>
      </div>
      {detay && rapor && <MaliyetDokumuPenceresi urun={detay} rapor={rapor} kapat={() => setDetay(undefined)} />}
    </>
  );
}

function MaliyetDokumuPenceresi({ urun: u, rapor, kapat }: { urun: MaliyetUrunOzeti; rapor: MaliyetAnalizi; kapat: () => void }) {
  const a = rapor.ayar;
  const d = u.dokum;
  const satirlar = rapor.satirlar.filter((s) => s.urunId === u.urunId);
  const fireli = u.bazMaliyet * (1 + a.firePayi / 100);
  return (
    <Pencere baslik={`${u.kod} · ${u.ad} maliyet dökümü`} acik kapat={kapat} genis kaydetYazi="Kapat" onKaydet={async () => undefined}>
      <div className="dokum-duzen">
        <div>
          <h4>Yöntemlere göre birim maliyet <small>({tarih(rapor.bitis)} itibarıyla)</small></h4>
          <table className="mali-tablo">
            <tbody>
              {MALIYET_YONTEMLERI.map((y) => {
                const v = d[y.kod];
                return <tr key={y.kod} className={y.kod === a.yontem ? 'aktif' : ''}><td>{y.ad}</td><td className="s">{v === null ? '—' : `${birimF.format(v)} TL`}</td></tr>;
              })}
            </tbody>
          </table>
          <p className="ipucu">{d.recete ? 'Reçeteli ürün: birim maliyet aşağıdaki bileşenlerin seçili yöntemle bulunan maliyetinden toplanır.' : `${d.alisSayisi} maliyetli alış hareketi kullanıldı.`}</p>
          {d.recete && (
            <>
              <h4>Reçete (1 {u.birim})</h4>
              <table className="mali-tablo">
                <thead><tr><th>Bileşen</th><th className="s">Miktar</th><th className="s">Birim maliyet</th><th className="s">Tutar</th></tr></thead>
                <tbody>{d.recete.map((r) => <tr key={r.urunId}><td><span className="kod">{r.kod}</span>{r.ad}</td><td className="s">{sayi.format(r.miktar)} {r.birim}</td>
                  <td className="s">{r.birimMaliyet === null ? <span className="durum-rozet soluk">yok</span> : birimF.format(r.birimMaliyet)}</td><td className="s">{birimF.format(r.tutar)}</td></tr>)}</tbody>
                <tfoot><tr><td colSpan={3}>Reçete maliyeti</td><td className="s">{birimF.format(d.recete.reduce((t, r) => t + r.tutar, 0))}</td></tr></tfoot>
              </table>
            </>
          )}
          {d.partiler.length > 0 && (
            <>
              <h4>Elde kalan FIFO partileri</h4>
              <table className="mali-tablo">
                <thead><tr><th>Alış tarihi</th><th className="s">Kalan</th><th className="s">Birim maliyet</th></tr></thead>
                <tbody>{d.partiler.slice(0, 8).map((p, i) => <tr key={i}><td>{tarih(p.tarih)}</td><td className="s">{sayi.format(p.miktar)}</td><td className="s">{birimF.format(p.birimMaliyet)}</td></tr>)}</tbody>
              </table>
            </>
          )}
        </div>
        <div>
          <h4>Dönem hesabı</h4>
          <ol className="dokum-adim">
            <li><span>Ortalama baz maliyet <small>({MALIYET_KAYNAK_ADI[u.kaynak]})</small></span><b>{birimF.format(u.bazMaliyet)}</b></li>
            <li><span>+ Fire payı %{para.format(a.firePayi)}</span><b>{birimF.format(fireli)}</b></li>
            <li><span>+ Genel gider payı %{para.format(a.giderPayi)}</span><b>{birimF.format(u.birimMaliyet)}</b></li>
            <li><span>× Satılan miktar {sayi.format(u.miktar)} {u.birim}</span><b>{para.format(u.smm)}</b></li>
            <li><span>Net satış</span><b>{para.format(u.tutar)}</b></li>
            <li className={u.kar < 0 ? 'eksi' : 'arti'}><span>Brüt kâr · marj {yuzde(u.marj)} (hedef %{u.hedefMarj})</span><b>{para.format(u.kar)}</b></li>
          </ol>
          <h4>Satış satırları</h4>
          <div className="dokum-satirlar">
            <table className="mali-tablo">
              <thead><tr><th>Tarih</th><th>Fatura / müşteri</th><th className="s">Miktar</th><th className="s">Tutar</th><th className="s">Maliyet</th></tr></thead>
              <tbody>{satirlar.map((s, i) => <tr key={i}><td>{tarih(s.tarih)}</td><td>{s.faturaNo}{s.iade && <span className="durum-rozet kotu">iade</span>}<small>{s.cariAd}</small></td>
                <td className="s">{sayi.format(s.miktar)}</td><td className="s">{para.format(s.tutar)}</td><td className="s">{para.format(s.smm)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      </div>
    </Pencere>
  );
}

/** Analiz > Maliyet hesaplama ayarları: maliyetin neye göre hesaplanacağı. */
export function MaliyetAyarlari() {
  const { api, firmaId, izin, git } = useBaglam();
  const [a, setA] = useState<MaliyetAyari>();
  const [hata, setHata] = useState<string>();
  const [mesaj, setMesaj] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const yazabilir = izin('stok.yaz');
  useEffect(() => { api.maliyetAyari(firmaId).then(setA, (e) => setHata(hataMesaji(e))); }, [api, firmaId]);
  const set = (x: Partial<MaliyetAyari>) => { setMesaj(undefined); setA((o) => (o ? { ...o, ...x } : o)); };
  const kaydet = async () => {
    if (!a || !yazabilir) return;
    const h = maliyetAyariHatasi(a);
    if (h) { setHata(h); return; }
    setMesgul(true); setHata(undefined);
    try { setA(await api.maliyetAyariKaydet(firmaId, a)); setMesaj('Maliyet ayarları kaydedildi. Rapor bundan sonra bu kurallarla hesaplanır.'); } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  useKisayollar({ F2: () => void kaydet() });
  const yuzdeAlani = (id: string, deger: number, max: number, degis: (n: number) => void) => (
    <span className="yuzde-alan"><span>%</span><input id={id} type="number" min={0} max={max} step="0.5" disabled={!yazabilir} value={deger} onChange={(e) => degis(Number(e.target.value) || 0)} /></span>
  );
  const ornek = a ? [100, 100 * (1 + a.firePayi / 100), 100 * (1 + a.firePayi / 100) * (1 + a.giderPayi / 100)] : [];
  return (
    <>
      <Baslik ikon="analiz" baslik="Analiz" aciklama="Maliyet analizinde satılan malın maliyetinin neye göre hesaplanacağı.">
        <button onClick={() => git('analiz-maliyet')}><Ikon ad="analiz" />Rapora dön</button>
        {yazabilir && <button className="ana" onClick={() => void kaydet()} disabled={mesgul || !a}><Ikon ad="kaydet" />Kaydet (F2)</button>}
      </Baslik>
      <AnalizSekmeleri aktif="maliyetayar" />
      {hata && <div className="hata" role="alert">{hata}</div>}
      {mesaj && <div className="bilgi-kutu" role="status">{mesaj}</div>}
      <Durum yukleniyor={!a && !hata} />
      {a && (
        <div className="maliyet-ayar">
          <section className="panel">
            <h3><span className="adim-no">1</span>Maliyet yöntemi</h3>
            <p className="ipucu">Satılan her ürünün birim maliyeti stok hareketlerinden bu yöntemle bulunur. Yöntem raporda geçici olarak da değiştirilebilir.</p>
            <div className="secenek-kartlari dikey" role="radiogroup" aria-label="Maliyet yöntemi">
              {MALIYET_YONTEMLERI.map((y) => (
                <button type="button" key={y.kod} role="radio" aria-checked={a.yontem === y.kod} disabled={!yazabilir} className={a.yontem === y.kod ? 'secili' : ''}
                  onClick={() => set({ yontem: y.kod })}><b>{y.ad}{y.kod === VARSAYILAN_MALIYET_AYARI.yontem && <span className="kaynak">önerilen</span>}</b><small>{y.aciklama}</small></button>
              ))}
            </div>
          </section>
          <div className="maliyet-ayar-sag">
            <section className="panel">
              <h3><span className="adim-no">2</span>Reçete ve bileşenler</h3>
              <label className="kutu"><input type="checkbox" disabled={!yazabilir} checked={a.receteMaliyeti} onChange={(e) => set({ receteMaliyeti: e.target.checked })} />
                Reçeteli ürünlerde (menü, set, karma koli) maliyeti bileşenlerden hesapla</label>
              <p className="ipucu">Örneğin bir burger menünün maliyeti köfte, ekmek, peynir, patates ve kutunun satış günündeki maliyetlerinin reçete miktarlarıyla toplamıdır. Reçete stok kartının Karma koli / reçete sekmesinde tanımlanır.</p>
            </section>
            <section className="panel">
              <h3><span className="adim-no">3</span>Ek maliyet payları</h3>
              <div className="iki">
                <label>Fire payı{yuzdeAlani('maliyet-fire', a.firePayi, 100, (n) => set({ firePayi: n }))}<small>Hazırlık, bozulma, porsiyon kaybı</small></label>
                <label>Genel gider payı{yuzdeAlani('maliyet-gider', a.giderPayi, 500, (n) => set({ giderPayi: n }))}<small>İşçilik, enerji, kira, ambalaj</small></label>
              </div>
              <div className="ornek-hesap" aria-label="Örnek hesap">
                <span>100,00 TL alış</span><Ikon ad="asagi" boyut={14} /><span>fire ile <b>{para.format(ornek[1])}</b></span><Ikon ad="asagi" boyut={14} /><span>gider ile <b>{para.format(ornek[2])} TL</b> birim maliyet</span>
              </div>
            </section>
            <section className="panel">
              <h3><span className="adim-no">4</span>Maliyet bulunamazsa</h3>
              <label>Alış hareketi olmayan ürünlerde<select id="maliyet-yoksa" disabled={!yazabilir} value={a.maliyetYoksa} onChange={(e) => set({ maliyetYoksa: e.target.value as MaliyetAyari['maliyetYoksa'] })}>
                <option value="standart">Standart maliyeti kullan (kartın alış fiyatı)</option>
                <option value="sonAlis">Son alış fiyatını kullan</option>
                <option value="sifir">Sıfır kabul et ve raporda işaretle</option>
              </select></label>
            </section>
            <section className="panel">
              <h3><span className="adim-no">5</span>Hedef ve iadeler</h3>
              <label>Varsayılan hedef brüt marj{yuzdeAlani('maliyet-hedef', a.hedefMarj, 99, (n) => set({ hedefMarj: n }))}<small>Stok kartında hedef kârlılık girilmişse o kullanılır.</small></label>
              <label className="kutu"><input type="checkbox" disabled={!yazabilir} checked={a.iadeleriDus} onChange={(e) => set({ iadeleriDus: e.target.checked })} />Satış iadelerini satıştan ve maliyetten düş</label>
            </section>
            <section className="panel formul">
              <h3>Formül</h3>
              <p><b>Birim maliyet</b> = baz maliyet × (1 + fire) × (1 + gider)</p>
              <p><b>SMM</b> = satılan miktar × birim maliyet</p>
              <p><b>Brüt kâr</b> = net satış − SMM · <b>Marj</b> = brüt kâr ÷ net satış</p>
            </section>
          </div>
        </div>
      )}
      {!yazabilir && <p className="ipucu">Bu ayarları değiştirme yetkiniz yok.</p>}
    </>
  );
}
