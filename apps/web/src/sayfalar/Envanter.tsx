import { useEffect, useMemo, useRef, useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Baslik, Durum, bugun, hataMesaji, miktar, tarih, useVeri } from '../bilesenler/ortak';
import { HESAP_TURLERI } from '../api/urunKarti';
import type { EnvanterSorgusu, StokEnvanteri as Rapor } from '../api/tipler';
import { RaporSekmeleri } from './Ekstreler';

const AYAR = 'erp.envanter.ayar';
const VARSAYILAN: EnvanterSorgusu = { maliyet: 'ikisi', ortalamaDonemi: '1y', ortalamaYoksaSonAlis: true, bakiye: 'tumu', aktiflik: 'aktif', siralama: 'kod' };
const MALIYET = { ikisi: 'Ortalama + son alış', ortalama: 'Ortalama maliyet', sonAlis: 'Son alış fiyatı' } as const;
const DONEM = { '3a': 'Son 3 ay', '6a': 'Son 6 ay', '1y': 'Son 1 yıl', tum: 'Tüm zamanlar' } as const;
const BAKIYE = { tumu: 'Tümü', sifirOlmayan: 'Sıfır olmayanlar', pozitif: 'Artı bakiyeli', negatif: 'Eksi bakiyeli', sifir: 'Sıfır bakiyeli' } as const;

const para = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const p2 = (n: number | null) => (n === null ? '—' : para.format(n));
const yuzde = (n: number | null) => (n === null ? '—' : `${n > 0 ? '+' : ''}${para.format(n)}`);

function ayarOku(): EnvanterSorgusu {
  try { return { ...VARSAYILAN, ...JSON.parse(localStorage.getItem(AYAR) ?? '{}') }; } catch { return VARSAYILAN; }
}

/** Stok envanter raporu: solda parametreler, sağda yazdırılabilir rapor sayfası. */
export function StokEnvanteri() {
  const { api, firmaId, ben, git } = useBaglam();
  const [q, setQ] = useState<EnvanterSorgusu>(() => ({ ...ayarOku(), tarih: bugun() }));
  const [rapor, setRapor] = useState<Rapor>();
  const [hata, setHata] = useState<string>();
  const [calisiyor, setCalisiyor] = useState(false);
  const [calisan, setCalisan] = useState<EnvanterSorgusu>();
  const [zaman, setZaman] = useState<Date>();
  const qRef = useRef(q); qRef.current = q;

  const y = useVeri(async () => {
    const [depolar, gruplar, urunler] = await Promise.all([api.depolar(firmaId), api.fiyatGruplari(firmaId), api.urunler(firmaId)]);
    const benzersiz = (l: (string | null | undefined)[]) => [...new Set(l.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'tr'));
    return { depolar, gruplar: gruplar.filter((g) => g.tur === 'satis' && g.aktif),
      kategoriler: benzersiz(urunler.map((u) => u.kategori1)), markalar: benzersiz(urunler.map((u) => u.marka)) };
  }, [firmaId]);

  const calistir = async () => {
    const s = qRef.current;
    setCalisiyor(true); setHata(undefined);
    try {
      const { tarih: _t, ...kalici } = s;
      localStorage.setItem(AYAR, JSON.stringify(kalici));
      setRapor(await api.stokEnvanteri(firmaId, s)); setCalisan(s); setZaman(new Date());
    } catch (e) { setHata(hataMesaji(e)); } finally { setCalisiyor(false); }
  };
  useEffect(() => { void calistir(); }, [firmaId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const tus = (e: KeyboardEvent) => { if (e.key === 'F5') { e.preventDefault(); void calistir(); } };
    addEventListener('keydown', tus);
    return () => removeEventListener('keydown', tus);
  }, [firmaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const degisti = useMemo(() => calisan && JSON.stringify(calisan) !== JSON.stringify(q), [calisan, q]);
  const set = (x: Partial<EnvanterSorgusu>) => setQ((o) => ({ ...o, ...x }));
  const firma = ben.firmalar.find((f) => f.id === firmaId)?.unvan;
  const c = calisan ?? q;
  const ortGoster = c.maliyet !== 'sonAlis';
  const sonGoster = c.maliyet !== 'ortalama';
  const fiyatGoster = !!c.fiyatGrubu;
  const depoAdi = (id?: string) => y.veri?.depolar.find((d) => d.id === id)?.ad;
  const sutun = 4 + (c.depoGruplu ? 1 : 0);

  return (
    <>
      <Baslik ikon="raporlar" baslik="Raporlar" aciklama="Seçtiğiniz tarihteki stok miktarları, ortalama ve son alış maliyetiyle stok değeri.">
        <button onClick={() => print()} disabled={!rapor}><Ikon ad="yazdir" />Yazdır</button>
        <button className="ana" onClick={() => void calistir()} disabled={calisiyor}><Ikon ad="yenile" />Çalıştır (F5)</button>
      </Baslik>
      <RaporSekmeleri aktif="envanter" />

      <div className="rapor-duzen">
        <aside className="panel rapor-parametre" aria-label="Rapor parametreleri">
          <form onSubmit={(e) => { e.preventDefault(); void calistir(); }}>
            <fieldset>
              <legend>Tarih ve depo</legend>
              <label>Envanter tarihi<input id="env-tarih" type="date" required value={q.tarih ?? ''} max={bugun()} onChange={(e) => set({ tarih: e.target.value })} /></label>
              <label>Depo<select id="env-depo" value={q.depoId ?? ''} onChange={(e) => set({ depoId: e.target.value || undefined })}>
                <option value="">Tüm depolar</option>{y.veri?.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
              </select></label>
              <label>Hariç depo<select value={q.haricDepoId ?? ''} onChange={(e) => set({ haricDepoId: e.target.value || undefined })}>
                <option value="">Yok</option>{y.veri?.depolar.filter((d) => d.id !== q.depoId).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
              </select></label>
              <label className="kutu"><input id="env-gruplu" type="checkbox" checked={!!q.depoGruplu} onChange={(e) => set({ depoGruplu: e.target.checked })} />Depo bazında göster</label>
            </fieldset>
            <fieldset>
              <legend>Maliyet</legend>
              <label>Maliyet yöntemi<select id="env-maliyet" value={q.maliyet} onChange={(e) => set({ maliyet: e.target.value as EnvanterSorgusu['maliyet'] })}>
                {Object.entries(MALIYET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
              <label>Ortalama dönemi<select value={q.ortalamaDonemi} disabled={q.maliyet === 'sonAlis'} onChange={(e) => set({ ortalamaDonemi: e.target.value as EnvanterSorgusu['ortalamaDonemi'] })}>
                {Object.entries(DONEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
              <label className="kutu"><input type="checkbox" checked={q.ortalamaYoksaSonAlis !== false} disabled={q.maliyet === 'sonAlis'} onChange={(e) => set({ ortalamaYoksaSonAlis: e.target.checked })} />Ortalama yoksa son alışı kullan</label>
              <label>Satış fiyatı<select id="env-fiyat" value={q.fiyatGrubu ?? ''} onChange={(e) => set({ fiyatGrubu: e.target.value || undefined })}>
                <option value="">Gösterme</option><option value="genel">Genel satış fiyatı</option>
                {y.veri?.gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
              </select></label>
            </fieldset>
            <fieldset>
              <legend>Stok süzgeçleri</legend>
              <label>Kod ya da ad<input id="env-ara" type="search" value={q.ara ?? ''} onChange={(e) => set({ ara: e.target.value || undefined })} /></label>
              <div className="iki">
                <label>Başlangıç kodu<input value={q.kodBas ?? ''} onChange={(e) => set({ kodBas: e.target.value || undefined })} /></label>
                <label>Bitiş kodu<input value={q.kodBit ?? ''} onChange={(e) => set({ kodBit: e.target.value || undefined })} /></label>
              </div>
              <label>Hesap türü<select value={q.hesapTuru ?? ''} onChange={(e) => set({ hesapTuru: e.target.value || undefined })}>
                <option value="">Tümü</option>{Object.entries(HESAP_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
              <label>Kategori<select value={q.kategori ?? ''} onChange={(e) => set({ kategori: e.target.value || undefined })}>
                <option value="">Tümü</option>{y.veri?.kategoriler.map((k) => <option key={k}>{k}</option>)}
              </select></label>
              <label>Marka<select value={q.marka ?? ''} onChange={(e) => set({ marka: e.target.value || undefined })}>
                <option value="">Tümü</option>{y.veri?.markalar.map((k) => <option key={k}>{k}</option>)}
              </select></label>
              <label>Bakiye durumu<select id="env-bakiye" value={q.bakiye} onChange={(e) => set({ bakiye: e.target.value as EnvanterSorgusu['bakiye'] })}>
                {Object.entries(BAKIYE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
              <label>Aktif / pasif<select value={q.aktiflik} onChange={(e) => set({ aktiflik: e.target.value as EnvanterSorgusu['aktiflik'] })}>
                <option value="aktif">Yalnız aktif</option><option value="pasif">Yalnız pasif</option><option value="tumu">Aktif ve pasif</option>
              </select></label>
              <label>Sıralama<select value={q.siralama} onChange={(e) => set({ siralama: e.target.value as EnvanterSorgusu['siralama'] })}>
                <option value="kod">Stok kodu</option><option value="ad">Stok adı</option><option value="miktar">Miktar (çoktan aza)</option><option value="tutar">Tutar (çoktan aza)</option>
              </select></label>
            </fieldset>
            <div className="parametre-dugmeler">
              <button type="submit" className="ana" disabled={calisiyor}><Ikon ad="yenile" />Çalıştır</button>
              <button type="button" className="sade" onClick={() => setQ({ ...VARSAYILAN, tarih: bugun() })}>Varsayılanlar</button>
            </div>
            {degisti && <p className="ipucu bant">Parametreler değişti. Raporu güncellemek için Çalıştır'a basın.</p>}
          </form>
        </aside>

        <section className="panel rapor-kagit">
          <header className="kagit-baslik">
            <div className="kagit-firma">{firma}</div>
            <div className="kagit-ad">
              <h2>Stok envanter raporu</h2>
              <span>{MALIYET[c.maliyet ?? 'ikisi']}{c.depoId ? ` · ${depoAdi(c.depoId)}` : ' · Tüm depolar'}{c.haricDepoId ? ` (hariç: ${depoAdi(c.haricDepoId)})` : ''}</span>
            </div>
            <dl className="kagit-bilgi">
              <div><dt>Envanter tarihi</dt><dd>{rapor ? tarih(rapor.tarih) : '—'}</dd></div>
              <div><dt>Rapor tarihi</dt><dd>{zaman ? zaman.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</dd></div>
              {ortGoster && rapor && <div><dt>Ortalama dönemi</dt><dd>{rapor.ortalamaBaslangici ? `${tarih(rapor.ortalamaBaslangici)}’ten` : 'Tüm zamanlar'}</dd></div>}
              {rapor?.fiyatGrubuAdi && <div><dt>Satış fiyatı</dt><dd>{rapor.fiyatGrubuAdi}</dd></div>}
            </dl>
          </header>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <Durum yukleniyor={!rapor && !hata} />
          {rapor && (
            <>
              <div className="kagit-ozet">
                <span><b>{rapor.toplam.kalem}</b> kalem</span>
                {ortGoster && <span>Ortalama maliyetle <b>{p2(rapor.toplam.ortalamaTutar)} TL</b></span>}
                {sonGoster && <span>Son alışla <b>{p2(rapor.toplam.sonAlisTutar)} TL</b></span>}
                {fiyatGoster && <span>Satış değeri <b>{p2(rapor.toplam.satisTutari)} TL</b></span>}
                {rapor.toplam.eksiKalem > 0 && <span className="eksi"><Ikon ad="uyari" boyut={15} />{rapor.toplam.eksiKalem} kalem eksi bakiyede</span>}
                {calisiyor && <span>hesaplanıyor…</span>}
              </div>
              <div className="scroll kagit-kaydir">
                <table className="envanter-tablo">
                  <thead>
                    <tr>
                      <th className="no" rowSpan={2}>Sıra</th><th rowSpan={2}>Kodu</th><th rowSpan={2}>Adı</th><th rowSpan={2}>Hesap türü</th>
                      {c.depoGruplu && <th rowSpan={2}>Depo</th>}<th rowSpan={2}>Birim</th><th className="s" rowSpan={2}>Miktar</th>
                      {ortGoster && <th className="grup" colSpan={2}>Ortalama maliyet</th>}
                      {sonGoster && <th className="grup" colSpan={2}>Son alış</th>}
                      {ortGoster && sonGoster && <th className="s" rowSpan={2} title="Son alış fiyatının ortalama maliyete göre farkı">Değişim %</th>}
                      {fiyatGoster && <th className="grup" colSpan={2}>Satış fiyatı</th>}
                    </tr>
                    <tr className="alt">
                      {ortGoster && <><th className="s">Birim</th><th className="s">Tutar</th></>}
                      {sonGoster && <><th className="s">Birim</th><th className="s">Tutar</th></>}
                      {fiyatGoster && <><th className="s">Birim</th><th className="s">Tutar</th></>}
                    </tr>
                  </thead>
                  <tbody>
                    {rapor.satirlar.length === 0 && <tr><td colSpan={20} className="bos">Bu süzgeçlere uyan stok yok.</td></tr>}
                    {rapor.satirlar.map((s) => (
                      <tr key={`${s.urunId}-${s.depoId}`} className="tik" title="Stok ekstresini aç" onClick={() => git(`rapor-stokekstre-${s.urunId}`)}>
                        <td className="no">{s.sira}</td>
                        <td className="kod">{s.kod}</td>
                        <td className="ad">{s.ad}</td>
                        <td>{s.hesapTuru ? HESAP_TURLERI[s.hesapTuru as keyof typeof HESAP_TURLERI] ?? s.hesapTuru : ''}</td>
                        {c.depoGruplu && <td>{s.depoAdi ?? '—'}</td>}
                        <td>{s.birim}</td>
                        <td className={`s ${s.miktar < 0 ? 'eksi' : ''}`}><b>{miktar(s.miktar)}</b></td>
                        {ortGoster && <>
                          <td className="s" title={s.ortalamaSonAlistan ? 'Dönemde alış yok; son alış fiyatı kullanıldı' : undefined}>{p2(s.ortalama)}{s.ortalamaSonAlistan && <sup>*</sup>}</td>
                          <td className="s">{p2(s.ortalamaTutar)}</td>
                        </>}
                        {sonGoster && <><td className="s">{p2(s.sonAlis)}</td><td className="s">{p2(s.sonAlisTutar)}</td></>}
                        {ortGoster && sonGoster && <td className={`s ${s.degisim && s.degisim > 0 ? 'eksi' : s.degisim && s.degisim < 0 ? 'arti' : ''}`}>{yuzde(s.degisim)}</td>}
                        {fiyatGoster && <><td className="s">{p2(s.satisFiyati)}</td><td className="s">{p2(s.satisTutari)}</td></>}
                      </tr>
                    ))}
                  </tbody>
                  {rapor.satirlar.length > 0 && (
                    <tfoot><tr>
                      <td colSpan={sutun}>Toplam · {rapor.toplam.kalem} kalem</td><td /><td />
                      {ortGoster && <><td /><td className="s">{p2(rapor.toplam.ortalamaTutar)}</td></>}
                      {sonGoster && <><td /><td className="s">{p2(rapor.toplam.sonAlisTutar)}</td></>}
                      {ortGoster && sonGoster && <td />}
                      {fiyatGoster && <><td /><td className="s">{p2(rapor.toplam.satisTutari)}</td></>}
                    </tr></tfoot>
                  )}
                </table>
              </div>
              {ortGoster && rapor.satirlar.some((s) => s.ortalamaSonAlistan) && <p className="ipucu">* Ortalama döneminde alışı olmayan stoklarda son alış fiyatı kullanıldı.</p>}
              <p className="ipucu">Tutarlar KDV hariç TL'dir. Satıra tıklayınca stoğun ekstresi açılır.</p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
