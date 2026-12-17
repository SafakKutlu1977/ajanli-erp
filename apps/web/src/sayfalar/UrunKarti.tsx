import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { eanGecerli, magazaIciBarkod } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { Durum, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import type { Birim, Cari, Depo, StokHareket, Urun, UrunFiyat, UrunKartGirdisi, UrunKarti } from '../api/tipler';
import { BIRIMLER, HESAP_TURLERI, KDV_ORANLARI, bosKart, kartGirdisi, temizle } from '../api/urunKarti';
import { HAREKET_ADLARI } from './Stok';

const KOPYA = 'erp.urun.kopya';
const SEKME_SIRASI = ['genel', 'birimler', 'fiyatlar', 'depolar', 'tedarikciler', 'alternatifler', 'pos', 'aciklama', 'hareketler'] as const;
type Sekme = typeof SEKME_SIRASI[number];

/** Türkçe ondalık (virgül) de kabul eden sayı kutusu. Boş bırakılırsa null döner. */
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

function Grup({ baslik, ikon, children, aciklama }: { baslik: string; ikon: IkonAdi; children: ReactNode; aciklama?: string }) {
  return (
    <fieldset className="grup">
      <legend><Ikon ad={ikon} boyut={18} />{baslik}</legend>
      {aciklama && <p className="ipucu">{aciklama}</p>}
      {children}
    </fieldset>
  );
}

export function UrunKartiSayfasi({ id }: { id: string }) {
  const { api, firmaId, ben, git, izin } = useBaglam();
  const yeni = id === 'yeni';
  const merkezFirma = ben.firmalar.find((f) => f.id === firmaId)?.tur === 'merkez';
  const yazabilir = izin('stok.yaz');

  const [kart, setKart] = useState<UrunKarti>();
  const [g, setG] = useState<UrunKartGirdisi>(() => bosKart(merkezFirma));
  const [ilk, setIlk] = useState('');
  const [yukHata, setYukHata] = useState<string>();
  const [sekme, setSekme] = useState<Sekme>('genel');
  const [hata, setHata] = useState<string>();
  const [bilgi, setBilgi] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const kodRef = useRef<HTMLInputElement>(null);

  const yardimci = useVeri(async () => {
    const [urunler, depolar, cariler] = await Promise.all([api.urunler(firmaId), api.depolar(firmaId), api.cariler(firmaId)]);
    return { urunler, depolar, cariler: cariler.filter((c) => c.tur !== 'musteri') };
  }, [firmaId]);

  // Kartı yükle (ya da kopyadan / boş başlat)
  useEffect(() => {
    let iptal = false;
    setYukHata(undefined); setHata(undefined); setBilgi(undefined); setSekme('genel');
    if (yeni) {
      const kopya = sessionStorage.getItem(KOPYA);
      sessionStorage.removeItem(KOPYA);
      const baslangic = kopya ? { ...JSON.parse(kopya) as UrunKartGirdisi, ortak: merkezFirma } : bosKart(merkezFirma);
      setKart(undefined); setG(baslangic); setIlk(JSON.stringify(bosKart(merkezFirma)));
      setTimeout(() => kodRef.current?.focus(), 0);
      return;
    }
    api.urun(firmaId, id).then((k) => {
      if (iptal) return;
      const girdi = kartGirdisi(k);
      setKart(k); setG(girdi); setIlk(JSON.stringify(girdi));
    }).catch((e) => !iptal && setYukHata(hataMesaji(e)));
    return () => { iptal = true; };
  }, [id, firmaId]); // eslint-disable-line react-hooks/exhaustive-deps

  const kilitli = !yazabilir || (!!kart && !kart.duzenlenebilir); // ürüne ait alanlar
  const firmaKilitli = !yazabilir;                                 // firmaya ait sekmeler
  const degisti = JSON.stringify(g) !== ilk;

  const set = <K extends keyof UrunKartGirdisi>(k: K, v: UrunKartGirdisi[K]) => setG((x) => ({ ...x, [k]: v }));
  const metin = (k: keyof UrunKartGirdisi, kilit = kilitli) => ({
    id: `k-${k}`, value: (g[k] as string | null | undefined) ?? '', disabled: kilit,
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as never),
  });
  const sayi = (k: keyof UrunKartGirdisi, kilit = kilitli) => ({
    id: `k-${k}`, deger: g[k] as number, disabled: kilit, degistir: (n: number | null) => set(k, (n ?? 0) as never),
  });
  const kutu = (k: keyof UrunKartGirdisi, kilit = kilitli) => ({
    id: `k-${k}`, type: 'checkbox' as const, checked: g[k] as boolean, disabled: kilit,
    onChange: (e: { target: { checked: boolean } }) => set(k, e.target.checked as never),
  });
  const kdvSec = (k: 'kdvOrani' | 'alisKdv' | 'iadeKdv') => (
    <select id={`k-${k}`} value={g[k]} disabled={kilitli} onChange={(e) => set(k, Number(e.target.value))}>
      {KDV_ORANLARI.map((o) => <option key={o} value={o}>%{o}</option>)}
    </select>
  );

  const kartBirimleri: Birim[] = [g.birim, ...g.birimler.map((b) => b.birim)];
  const yeniBarkod = () => magazaIciBarkod(Date.now() % 10_000_000_000);

  async function kaydet() {
    if (mesgul || !yazabilir) return;
    if (!g.kod.trim() || g.ad.trim().length < 2) {
      setHata('Kod ve en az 2 harfli ad girilmeli.'); setSekme('genel'); kodRef.current?.focus(); return;
    }
    setMesgul(true); setHata(undefined); setBilgi(undefined);
    try {
      const girdi = temizle({
        ...g,
        depolar: g.depolar.filter((d) => d.asgari > 0 || d.azami != null || (d.raf ?? '').trim()),
      });
      const k = yeni ? await api.urunEkle(firmaId, girdi) : await api.urunGuncelle(firmaId, id, girdi);
      const yeniGirdi = kartGirdisi(k);
      setKart(k); setG(yeniGirdi); setIlk(JSON.stringify(yeniGirdi));
      setBilgi(yeni ? 'Stok kartı açıldı.' : 'Değişiklikler kaydedildi.');
      if (yeni) git(`urun-${k.id}`);
    } catch (e) {
      setHata(hataMesaji(e));
    } finally {
      setMesgul(false);
    }
  }
  const vazgec = () => {
    if (degisti && !confirm('Kaydedilmemiş değişiklikler silinecek. Çıkılsın mı?')) return;
    git('urunler');
  };
  const kopyala = () => {
    if (degisti && !confirm('Kaydedilmemiş değişiklikler kopyaya taşınır ama bu kart kaydedilmez. Devam edilsin mi?')) return;
    const { guncelleme: _g, ...k } = g;
    sessionStorage.setItem(KOPYA, JSON.stringify({ ...k, kod: '', barkod: '', barkodlar: [], ad: `${g.ad} (kopya)` }));
    if (yeni) location.reload(); else git('urun-yeni');
  };

  // Klavye: F2 kaydet, Esc vazgeç, Alt+1…9 sekmeler
  const kisayol = useRef({ kaydet, vazgec });
  kisayol.current = { kaydet, vazgec };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) { e.preventDefault(); kisayol.current.kaydet(); }
      else if (e.key === 'Escape') { e.preventDefault(); kisayol.current.vazgec(); }
      else if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); setSekme(SEKME_SIRASI[Number(e.key) - 1]); }
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, []);

  const depoSatirlari = useMemo(() => kart?.depolar
    ?? (yardimci.veri?.depolar ?? []).map((d: Depo) => ({ depoId: d.id, depoAdi: d.ad, miktar: 0 })), [kart, yardimci.veri]);
  const ozelSayi = Object.keys(g.ozelAlanlar).length;

  const SEKMELER: { ad: Sekme; baslik: string; ikon: IkonAdi; sayi?: number }[] = [
    { ad: 'genel', baslik: 'Genel', ikon: 'ayarlar' },
    { ad: 'birimler', baslik: 'Birimler ve barkodlar', ikon: 'barkod', sayi: g.birimler.length + g.barkodlar.length },
    { ad: 'fiyatlar', baslik: 'Fiyatlar', ikon: 'para', sayi: g.fiyatlar.length },
    { ad: 'depolar', baslik: 'Depolar', ikon: 'depolar', sayi: g.depolar.length },
    { ad: 'tedarikciler', baslik: 'Tedarikçiler', ikon: 'satinalma', sayi: g.tedarikciler.length },
    { ad: 'alternatifler', baslik: 'Alternatifler', ikon: 'transfer', sayi: g.alternatifler.length },
    { ad: 'pos', baslik: 'Restoran ve POS', ikon: 'restoran' },
    { ad: 'aciklama', baslik: 'Açıklama ve özel alanlar', ikon: 'not', sayi: ozelSayi },
    { ad: 'hareketler', baslik: 'Stok hareketleri', ikon: 'hareket' },
  ];

  if (yukHata) return <><button className="sade geri" onClick={() => git('urunler')}>← Ürünler</button><Durum hata={yukHata} yukleniyor={false} /></>;
  if (!yeni && !kart) return <Durum yukleniyor />;

  const toplamStok = kart?.depolar.reduce((t, d) => t + d.miktar, 0) ?? 0;
  const yrd = yardimci.veri;

  return (
    <>
      <button className="sade geri" onClick={vazgec}>← Ürünler</button>
      <div className="kart-duzen">
        <aside className="islemler" aria-label="İşlemler">
          <div className="islem-baslik">İşlemler</div>
          {yazabilir && <button className="ana" onClick={kaydet} disabled={mesgul}><Ikon ad="kaydet" /><span>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</span><kbd>F2</kbd></button>}
          <button onClick={vazgec}><Ikon ad="kapat" /><span>Vazgeç</span><kbd>Esc</kbd></button>
          {yazabilir && <button onClick={kopyala}><Ikon ad="kopyala" /><span>Kopyala</span></button>}
          {yazabilir && !kilitli && <button onClick={() => { set('barkod', yeniBarkod()); setBilgi('Mağaza içi EAN-13 barkod üretildi; kaydetmeyi unutmayın.'); }}><Ikon ad="barkod" /><span>Barkod üret</span></button>}
          {!yeni && <button onClick={() => setSekme('hareketler')}><Ikon ad="hareket" /><span>Stok hareketleri</span></button>}
          {yazabilir && <button onClick={() => (yeni ? location.reload() : git('urun-yeni'))}><Ikon ad="arti" /><span>Yeni kart</span></button>}
          <p className="ipucu kisayollar">Alt + 1…9 ile sekmeler arasında geçebilirsiniz.</p>
        </aside>

        <div className="kart-govde">
          <section className="panel kart-ust">
            <div className="kart-kimlik">
              <span className="baslik-ikon"><Ikon ad="urunler" boyut={26} /></span>
              <div>
                <h1>{yeni ? 'Yeni stok kartı' : g.ad || kart?.ad}</h1>
                <div className="kart-rozetler">
                  {g.ortak ? <span className="etiket v">Merkez ortak ürünü</span> : <span className="etiket">Firmaya özel</span>}
                  <span className="etiket">{HESAP_TURLERI[g.hesapTuru]}</span>
                  {!g.aktif && <span className="etiket durum soluk">Pasif</span>}
                  {!yeni && <span className="etiket durum yesil">Stok: {miktar(toplamStok)} {g.birim}</span>}
                  {degisti && <span className="etiket durum sari">Kaydedilmedi</span>}
                </div>
              </div>
            </div>
            {kart && !kart.duzenlenebilir && (
              <p className="ipucu bant">Bu ürün merkezin ortak ürünüdür. Kart bilgilerini merkez yönetir; siz firmanız için fiyat, depo, tedarikçi ve alternatifleri düzenleyebilirsiniz.</p>
            )}
            <div className="kart-alanlar">
              <label className="zorunlu">Kod<input ref={kodRef} required maxLength={30} {...metin('kod')} /></label>
              <label className="zorunlu">Ana birim
                <select id="k-birim" value={g.birim} disabled={kilitli || (!yeni && toplamStok !== 0)} onChange={(e) => set('birim', e.target.value as Birim)}
                  title={!yeni && toplamStok !== 0 ? 'Stoğu olan ürünün ana birimi değiştirilemez' : undefined}>
                  {BIRIMLER.map((b) => <option key={b}>{b}</option>)}
                </select>
              </label>
              <label>Barkod
                <span className="yan-yana">
                  <input maxLength={50} inputMode="numeric" {...metin('barkod')} />
                  {!kilitli && <button type="button" title="Barkod üret" aria-label="Barkod üret" onClick={() => set('barkod', yeniBarkod())}><Ikon ad="barkod" /></button>}
                </span>
                <BarkodDurumu barkod={g.barkod ?? ''} />
              </label>
              <label className="zorunlu tam">Ad<input required maxLength={250} {...metin('ad')} /></label>
              <label>Kısa ad<input maxLength={60} placeholder="Fiş ve etiketlerde" {...metin('kisaAd')} /></label>
              <label className="genis2">Diğer ad<input maxLength={250} placeholder="Yabancı dilde ya da tedarikçinin kullandığı ad" {...metin('digerAd')} /></label>
              {yeni && merkezFirma && <label className="kutu tam"><input {...kutu('ortak', false)} /> Tüm franchise ağıyla paylaş (ortak ürün)</label>}
            </div>
          </section>

          <div className="kart-sekmeler" role="tablist" aria-label="Kart sekmeleri">
            {SEKMELER.map((s, i) => (
              <button key={s.ad} role="tab" aria-selected={sekme === s.ad} className={sekme === s.ad ? 'secili' : ''} onClick={() => setSekme(s.ad)}
                title={`Alt + ${i + 1}`} disabled={s.ad === 'hareketler' && yeni}>
                <Ikon ad={s.ikon} boyut={18} />{s.baslik}{!!s.sayi && <span className="sayac">{s.sayi}</span>}
              </button>
            ))}
          </div>

          <section className="panel kart-icerik" role="tabpanel">
            {sekme === 'genel' && (
              <div className="gruplar">
                <Grup baslik="Stok seviyeleri" ikon="stok" aciklama="Asgari stoğun altına inildiğinde uyarı oluşur, stok ajanı sipariş önerir.">
                  <div className="izgara">
                    <label>Asgari stok<SayiKutusu {...sayi('kritikStok')} /></label>
                    <label>Optimum stok<SayiKutusu {...sayi('optimumStok')} /></label>
                    <label>Tedarik süresi (gün)<SayiKutusu {...sayi('tedarikGun')} /></label>
                    <label>Tüketim süresi (gün)<SayiKutusu {...sayi('tuketimGun')} /></label>
                  </div>
                </Grup>
                <Grup baslik="Sınıflandırma" ikon="etiket">
                  <div className="izgara">
                    <label>Hesap türü
                      <select id="k-hesapTuru" value={g.hesapTuru} disabled={kilitli} onChange={(e) => set('hesapTuru', e.target.value as UrunKartGirdisi['hesapTuru'])}>
                        {Object.entries(HESAP_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                    <label>Marka<input list="dl-marka" {...metin('marka')} /></label>
                    <label>Model<input {...metin('model')} /></label>
                    <label>Kategori 1<input list="dl-kategori" {...metin('kategori1')} /></label>
                    <label>Kategori 2<input {...metin('kategori2')} /></label>
                    <label>Kategori 3<input {...metin('kategori3')} /></label>
                    <label>Raf / reyon<input {...metin('rafReyon')} /></label>
                  </div>
                </Grup>
                <Grup baslik="Vergi ve dış ticaret" ikon="fatura">
                  <div className="izgara">
                    <label>Satış KDV{kdvSec('kdvOrani')}</label>
                    <label>Alış KDV{kdvSec('alisKdv')}</label>
                    <label>İade KDV{kdvSec('iadeKdv')}</label>
                    <label>ÖTV oranı (%)<SayiKutusu {...sayi('otvOrani')} /></label>
                    <label>GTİP no<input maxLength={20} placeholder="ör. 1602.50.95" {...metin('gtipNo')} /></label>
                    <label>Menşei<input maxLength={60} {...metin('mensei')} /></label>
                  </div>
                </Grup>
                <Grup baslik="Takip ve iade" ikon="onay">
                  <div className="kutular">
                    <label className="kutu"><input {...kutu('lotTakibi')} /> Lot / parti takibi</label>
                    <label className="kutu"><input {...kutu('sktTakibi')} /> Son kullanma tarihi takibi</label>
                    <label className="kutu"><input {...kutu('seriTakibi')} /> Seri numarası takibi</label>
                    <label className="kutu"><input {...kutu('bakiyeKontrolu')} /> Bakiye kontrolü (eksi stoğa izin verme)</label>
                    <label className="kutu"><input {...kutu('iadeEdilemez')} /> İade edilemez</label>
                    <label className="kutu"><input {...kutu('aktif')} /> Kart aktif</label>
                  </div>
                  <div className="izgara"><label>İade süresi (gün)<SayiKutusu {...sayi('iadeGun')} disabled={kilitli || g.iadeEdilemez} /></label></div>
                </Grup>
              </div>
            )}

            {sekme === 'birimler' && (
              <div className="gruplar">
                <Grup baslik="Alt birimler" ikon="birim" aciklama={`Ana birim ${g.birim}. Siparişte ve fiyatta alt birimler kullanılabilir.`}>
                  <Liste bos="Alt birim yok." satirlar={g.birimler} kilitli={kilitli}
                    ekle={() => { const b = BIRIMLER.find((x) => !kartBirimleri.includes(x)); if (b) set('birimler', [...g.birimler, { birim: b, carpan: 1 }]); }}
                    sil={(i) => set('birimler', g.birimler.filter((_, j) => j !== i))}
                    ciz={(b, i) => (
                      <div className="satir-alanlar">
                        <label>Birim
                          <select value={b.birim} disabled={kilitli} onChange={(e) => set('birimler', g.birimler.map((x, j) => (j === i ? { ...x, birim: e.target.value as Birim } : x)))}>
                            {BIRIMLER.filter((x) => x === b.birim || !kartBirimleri.includes(x)).map((x) => <option key={x}>{x}</option>)}
                          </select>
                        </label>
                        <label>1 {b.birim} = kaç {g.birim}?
                          <SayiKutusu deger={b.carpan} disabled={kilitli} degistir={(n) => set('birimler', g.birimler.map((x, j) => (j === i ? { ...x, carpan: n ?? 0 } : x)))} />
                        </label>
                      </div>
                    )} />
                </Grup>
                <Grup baslik="Ek barkodlar" ikon="barkod" aciklama="Koli, paket ya da tedarikçi barkodları. Ana barkod kartın üstündedir.">
                  <Liste bos="Ek barkod yok." satirlar={g.barkodlar} kilitli={kilitli}
                    ekle={() => set('barkodlar', [...g.barkodlar, { barkod: '', birim: g.birim }])}
                    sil={(i) => set('barkodlar', g.barkodlar.filter((_, j) => j !== i))}
                    ciz={(b, i) => (
                      <div className="satir-alanlar">
                        <label>Barkod
                          <span className="yan-yana">
                            <input value={b.barkod} disabled={kilitli} inputMode="numeric" maxLength={50}
                              onChange={(e) => set('barkodlar', g.barkodlar.map((x, j) => (j === i ? { ...x, barkod: e.target.value } : x)))} />
                            {!kilitli && <button type="button" aria-label="Barkod üret" title="Barkod üret"
                              onClick={() => set('barkodlar', g.barkodlar.map((x, j) => (j === i ? { ...x, barkod: yeniBarkod() } : x)))}><Ikon ad="barkod" /></button>}
                          </span>
                          <BarkodDurumu barkod={b.barkod} />
                        </label>
                        <label>Birim
                          <select value={b.birim} disabled={kilitli} onChange={(e) => set('barkodlar', g.barkodlar.map((x, j) => (j === i ? { ...x, birim: e.target.value as Birim } : x)))}>
                            {kartBirimleri.map((x) => <option key={x}>{x}</option>)}
                          </select>
                        </label>
                      </div>
                    )} />
                </Grup>
              </div>
            )}

            {sekme === 'fiyatlar' && (
              <div className="gruplar tek">
                <Grup baslik="Firmanızın fiyatları" ikon="para" aciklama="Aynı liste için tarih aralığı vererek kampanya ya da dönem fiyatı tanımlayabilirsiniz.">
                  <Liste bos="Fiyat tanımlı değil." satirlar={g.fiyatlar} kilitli={firmaKilitli}
                    ekle={() => set('fiyatlar', [...g.fiyatlar, { tur: 'satis', liste: 'Genel', birim: g.birim, fiyat: 0, paraBirimi: 'TRY', kdvDahil: false }])}
                    sil={(i) => set('fiyatlar', g.fiyatlar.filter((_, j) => j !== i))}
                    ciz={(f, i) => <FiyatSatiri f={f} birimler={kartBirimleri} kilitli={firmaKilitli} merkez={merkezFirma}
                      degistir={(y) => set('fiyatlar', g.fiyatlar.map((x, j) => (j === i ? y : x)))} />} />
                </Grup>
                {!!kart?.tavsiyeFiyatlar.length && (
                  <Grup baslik="Merkezin tavsiye fiyatları" ikon="firma">
                    <div className="scroll"><table>
                      <thead><tr><th>Tür</th><th>Liste</th><th>Birim</th><th className="s">Fiyat</th><th>Geçerlilik</th></tr></thead>
                      <tbody>{kart.tavsiyeFiyatlar.map((f, i) => (
                        <tr key={i}><td>{f.tur === 'satis' ? 'Satış' : 'Alış'}</td><td>{f.liste}</td><td>{f.birim}</td>
                          <td className="s">{fiyatYazi(f)}</td><td className="kod">{gecerlilik(f)}</td></tr>
                      ))}</tbody>
                    </table></div>
                  </Grup>
                )}
              </div>
            )}

            {sekme === 'depolar' && (
              <Grup baslik="Depo bazında ayarlar" ikon="depolar" aciklama="Boş bırakılan depolar için kartın genel asgari stoğu geçerlidir.">
                {depoSatirlari.length === 0 ? <p className="bos">Firmanızda depo yok.</p> : (
                  <div className="scroll"><table className="stack duzen-tablo">
                    <thead><tr><th>Depo</th><th className="s">Mevcut</th><th>Asgari</th><th>Azami</th><th>Raf</th></tr></thead>
                    <tbody>{depoSatirlari.map((d) => {
                      const a = g.depolar.find((x) => x.depoId === d.depoId) ?? { depoId: d.depoId, asgari: 0, azami: null, raf: '' };
                      const yaz = (y: Partial<typeof a>) => set('depolar', [...g.depolar.filter((x) => x.depoId !== d.depoId), { ...a, ...y }]);
                      return (
                        <tr key={d.depoId}>
                          <td data-l="Depo"><b>{d.depoAdi}</b></td>
                          <td data-l="Mevcut" className={`s ${d.miktar < 0 ? 'eksi' : ''}`}>{miktar(d.miktar)} {g.birim}</td>
                          <td data-l="Asgari"><SayiKutusu aria-label={`${d.depoAdi} asgari`} deger={a.asgari} disabled={firmaKilitli} degistir={(n) => yaz({ asgari: n ?? 0 })} /></td>
                          <td data-l="Azami"><SayiKutusu aria-label={`${d.depoAdi} azami`} deger={a.azami} disabled={firmaKilitli} degistir={(n) => yaz({ azami: n })} /></td>
                          <td data-l="Raf"><input aria-label={`${d.depoAdi} raf`} value={a.raf ?? ''} disabled={firmaKilitli} maxLength={50} onChange={(e) => yaz({ raf: e.target.value })} /></td>
                        </tr>
                      );
                    })}</tbody>
                  </table></div>
                )}
              </Grup>
            )}

            {sekme === 'tedarikciler' && (
              <Grup baslik="Tedarikçiler" ikon="satinalma" aciklama="Varsayılan tedarikçi, stok ajanının sipariş önerilerinde kullanılır.">
                <Liste bos="Tedarikçi bağlanmamış." satirlar={g.tedarikciler} kilitli={firmaKilitli || !yrd?.cariler.length}
                  ekle={() => {
                    const c = yrd?.cariler.find((x) => !g.tedarikciler.some((t) => t.cariId === x.id));
                    if (c) set('tedarikciler', [...g.tedarikciler, { cariId: c.id, tedarikGun: g.tedarikGun, varsayilan: g.tedarikciler.length === 0, tedarikciUrunKodu: '', fiyat: null }]);
                  }}
                  sil={(i) => set('tedarikciler', g.tedarikciler.filter((_, j) => j !== i))}
                  ciz={(t, i) => {
                    const yaz = (y: Partial<typeof t>) => set('tedarikciler', g.tedarikciler.map((x, j) => (j === i ? { ...x, ...y } : y.varsayilan ? { ...x, varsayilan: false } : x)));
                    return (
                      <div className="satir-alanlar">
                        <label className="genis2">Tedarikçi
                          <select value={t.cariId} disabled={firmaKilitli} onChange={(e) => yaz({ cariId: e.target.value })}>
                            {(yrd?.cariler ?? []).filter((c: Cari) => c.id === t.cariId || !g.tedarikciler.some((x) => x.cariId === c.id))
                              .map((c: Cari) => <option key={c.id} value={c.id}>{c.unvan}</option>)}
                          </select>
                        </label>
                        <label>Tedarikçinin ürün kodu<input value={t.tedarikciUrunKodu ?? ''} disabled={firmaKilitli} maxLength={50} onChange={(e) => yaz({ tedarikciUrunKodu: e.target.value })} /></label>
                        <label>Tedarik süresi (gün)<SayiKutusu deger={t.tedarikGun} disabled={firmaKilitli} degistir={(n) => yaz({ tedarikGun: n ?? 0 })} /></label>
                        <label>Son alış fiyatı<SayiKutusu deger={t.fiyat} disabled={firmaKilitli} degistir={(n) => yaz({ fiyat: n })} /></label>
                        <label className="kutu"><input type="radio" name="varsayilan" checked={t.varsayilan} disabled={firmaKilitli} onChange={() => yaz({ varsayilan: true })} /> Varsayılan</label>
                      </div>
                    );
                  }} />
                {yrd && !yrd.cariler.length && <p className="ipucu">Önce Cariler ekranından tedarikçi tanımlayın.</p>}
              </Grup>
            )}

            {sekme === 'alternatifler' && (
              <Grup baslik="Alternatif ürünler" ikon="transfer" aciklama="Bu ürün bittiğinde yerine kullanılabilecek ürünler.">
                {g.alternatifler.length === 0 ? <p className="bos">Alternatif tanımlı değil.</p> : (
                  <ul className="alternatifler">
                    {g.alternatifler.map((a) => {
                      const u = yrd?.urunler.find((x: Urun) => x.id === a) ?? kart?.alternatifler.find((x) => x.id === a);
                      return (
                        <li key={a}><span className="kod">{u?.kod}</span><b>{u?.ad ?? a}</b>
                          {!firmaKilitli && <button className="ikon-dugme" aria-label="Kaldır" onClick={() => set('alternatifler', g.alternatifler.filter((x) => x !== a))}><Ikon ad="sil" /></button>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {!firmaKilitli && (
                  <label>Alternatif ekle
                    <select value="" onChange={(e) => e.target.value && set('alternatifler', [...g.alternatifler, e.target.value])}>
                      <option value="">Ürün seçin…</option>
                      {(yrd?.urunler ?? []).filter((u: Urun) => u.id !== kart?.id && !g.alternatifler.includes(u.id))
                        .map((u: Urun) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>)}
                    </select>
                  </label>
                )}
              </Grup>
            )}

            {sekme === 'pos' && (
              <div className="gruplar">
                <Grup baslik="Kasa (POS)" ikon="restoran" aciklama="Menü ve satış ürünlerinin kasaya hangi kodla gönderileceği.">
                  <div className="izgara"><label>POS kodu<input maxLength={30} {...metin('posKodu')} /></label></div>
                  <label className="kutu"><input {...kutu('posaGitsin')} /> Kasaya (POS) gönderilsin</label>
                </Grup>
                <Grup baslik="Terazi" ikon="birim" aciklama="Tartılı satılan ürünlerde terazi barkodundaki ağırlık bu çarpanla ana birime çevrilir.">
                  <label className="kutu"><input {...kutu('teraziUrunu')} /> Terazi ürünü (tartılı satış)</label>
                  <div className="izgara"><label>Terazi çarpanı<SayiKutusu {...sayi('teraziCarpani')} disabled={kilitli || !g.teraziUrunu} /></label></div>
                </Grup>
              </div>
            )}

            {sekme === 'aciklama' && (
              <div className="gruplar">
                <Grup baslik="Açıklamalar" ikon="not">
                  <label>Açıklama<textarea rows={5} maxLength={4000} {...metin('aciklama')} /></label>
                  <label>Ek açıklama<textarea rows={4} maxLength={4000} {...metin('ekAciklama')} /></label>
                </Grup>
                <Grup baslik="Özel alanlar" ikon="etiket" aciklama="Firmanıza özgü bilgiler: saklama ısısı, alerjen, gramaj…">
                  <OzelAlanlar deger={g.ozelAlanlar} kilitli={kilitli} degistir={(o) => set('ozelAlanlar', o)} />
                </Grup>
              </div>
            )}

            {sekme === 'hareketler' && kart && <Hareketler urunId={kart.id} birim={g.birim} />}
          </section>

          {hata && <div className="hata" role="alert">{hata}</div>}
          {bilgi && !hata && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
          {yazabilir && (degisti || mesgul) && (
            <div className="kaydet-cubugu">
              <span>Kaydedilmemiş değişiklikler var.</span>
              <button className="ana" onClick={kaydet} disabled={mesgul}><Ikon ad="kaydet" />{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</button>
            </div>
          )}
        </div>
      </div>
      <datalist id="dl-marka">{[...new Set((yrd?.urunler ?? []).map((u: Urun) => u.marka).filter(Boolean))].map((m) => <option key={m!} value={m!} />)}</datalist>
      <datalist id="dl-kategori">{[...new Set((yrd?.urunler ?? []).map((u: Urun) => u.kategori1).filter(Boolean))].map((m) => <option key={m!} value={m!} />)}</datalist>
    </>
  );
}

function BarkodDurumu({ barkod }: { barkod: string }) {
  if (!/^\d{8}$|^\d{12,14}$/.test(barkod)) return null;
  return eanGecerli(barkod)
    ? <small className="arti">EAN kontrol hanesi doğru</small>
    : <small className="eksi">Kontrol hanesi hatalı, okutulamayabilir</small>;
}

function Liste<T>(p: { satirlar: T[]; ciz: (x: T, i: number) => ReactNode; ekle: () => void; sil: (i: number) => void; kilitli: boolean; bos: string }) {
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

const fiyatYazi = (f: UrunFiyat) =>
  `${f.paraBirimi === 'TRY' ? tl(f.fiyat) : `${f.fiyat.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} ${f.paraBirimi}`}${f.kdvDahil ? ' (KDV dahil)' : ''}`;
const gecerlilik = (f: UrunFiyat) =>
  f.baslangic || f.bitis ? `${f.baslangic ? tarih(f.baslangic) : '…'} – ${f.bitis ? tarih(f.bitis) : '…'}` : 'Süresiz';

function FiyatSatiri({ f, birimler, kilitli, merkez, degistir }: { f: UrunFiyat; birimler: Birim[]; kilitli: boolean; merkez: boolean; degistir: (f: UrunFiyat) => void }) {
  const yaz = (y: Partial<UrunFiyat>) => degistir({ ...f, ...y });
  return (
    <div className="satir-alanlar fiyat">
      <label>Tür
        <select value={f.tur} disabled={kilitli} onChange={(e) => yaz({ tur: e.target.value as UrunFiyat['tur'] })}>
          <option value="satis">Satış</option><option value="alis">Alış</option>
        </select>
      </label>
      <label>Liste<input value={f.liste} disabled={kilitli} maxLength={50} list="dl-liste" onChange={(e) => yaz({ liste: e.target.value })} /></label>
      <label>Birim<select value={f.birim} disabled={kilitli} onChange={(e) => yaz({ birim: e.target.value as Birim })}>{birimler.map((b) => <option key={b}>{b}</option>)}</select></label>
      <label>Fiyat<SayiKutusu deger={f.fiyat} disabled={kilitli} degistir={(n) => yaz({ fiyat: n ?? 0 })} /></label>
      <label>Para birimi<select value={f.paraBirimi} disabled={kilitli} onChange={(e) => yaz({ paraBirimi: e.target.value as UrunFiyat['paraBirimi'] })}><option>TRY</option><option>USD</option><option>EUR</option></select></label>
      <label>Başlangıç<input type="date" value={f.baslangic ?? ''} disabled={kilitli} onChange={(e) => yaz({ baslangic: e.target.value || null })} /></label>
      <label>Bitiş<input type="date" value={f.bitis ?? ''} disabled={kilitli} onChange={(e) => yaz({ bitis: e.target.value || null })} /></label>
      <div className="kutular">
        <label className="kutu"><input type="checkbox" checked={f.kdvDahil} disabled={kilitli} onChange={(e) => yaz({ kdvDahil: e.target.checked })} /> KDV dahil</label>
        {merkez && <label className="kutu" title="Franchise firmalar bu fiyatı tavsiye olarak görür"><input type="checkbox" checked={!!f.ortak} disabled={kilitli} onChange={(e) => yaz({ ortak: e.target.checked })} /> Ağa tavsiye et</label>}
      </div>
      <datalist id="dl-liste"><option value="Genel" /><option value="Restoran" /><option value="Paket servis" /><option value="Franchise" /><option value="Toptan" /></datalist>
    </div>
  );
}

function OzelAlanlar({ deger, kilitli, degistir }: { deger: Record<string, string>; kilitli: boolean; degistir: (o: Record<string, string>) => void }) {
  // Sıra ve yarım girilmiş satırlar için yerel liste tutulur.
  const [satirlar, setSatirlar] = useState(() => Object.entries(deger));
  useEffect(() => {
    const yerel = Object.fromEntries(satirlar.filter(([a]) => a.trim()));
    if (JSON.stringify(yerel) !== JSON.stringify(deger)) setSatirlar(Object.entries(deger));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deger]);
  const yaz = (s: [string, string][]) => { setSatirlar(s); degistir(Object.fromEntries(s.filter(([a]) => a.trim()))); };
  return (
    <Liste bos="Özel alan yok." satirlar={satirlar} kilitli={kilitli}
      ekle={() => setSatirlar([...satirlar, ['', '']])}
      sil={(i) => yaz(satirlar.filter((_, j) => j !== i))}
      ciz={([a, d], i) => (
        <div className="satir-alanlar">
          <label>Alan adı<input value={a} disabled={kilitli} maxLength={50} onChange={(e) => yaz(satirlar.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} /></label>
          <label className="genis2">Değer<input value={d} disabled={kilitli} maxLength={500} onChange={(e) => yaz(satirlar.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} /></label>
        </div>
      )} />
  );
}

function Hareketler({ urunId, birim }: { urunId: string; birim: Birim }) {
  const { api, firmaId } = useBaglam();
  const { veri, hata } = useVeri<StokHareket[]>(() => api.stokHareketleri(firmaId, { urunId }), [firmaId, urunId]);
  return (
    <>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (veri.length === 0 ? <p className="bos">Bu ürün için firmanızda hareket yok.</p> : (
        <div className="scroll"><table className="stack">
          <thead><tr><th>Tarih</th><th>Depo</th><th>Hareket</th><th className="s">Miktar</th><th className="s">Birim maliyet</th><th>Açıklama</th></tr></thead>
          <tbody>{veri.map((h) => (
            <tr key={h.id}>
              <td className="kod" data-l="Tarih">{tarih(h.tarih)}</td><td data-l="Depo">{h.depoAdi}</td><td data-l="Hareket">{HAREKET_ADLARI[h.tur]}</td>
              <td data-l="Miktar" className={`s ${h.yon < 0 ? 'eksi' : 'arti'}`}>{h.yon < 0 ? '−' : '+'}{miktar(h.miktar)} {birim}</td>
              <td data-l="Birim maliyet" className="s">{h.birimMaliyet == null ? '–' : tl(h.birimMaliyet)}</td>
              <td data-l="Açıklama" className="kod">{h.aciklama ?? h.belgeNo ?? ''}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ))}
    </>
  );
}
