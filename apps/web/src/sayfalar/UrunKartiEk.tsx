import { useEffect, useRef, useState } from 'react';
import { magazaIciBarkod } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { hataMesaji, miktar, tarih, tl } from '../bilesenler/ortak';
import { onayla } from '../bilesenler/Onay';
import { BarkodDurumu, Grup, Liste, SayiKutusu } from '../bilesenler/kartAraclari';
import type { Urun, UrunDokuman, UrunEticaret, UrunKartGirdisi, UrunKarti } from '../api/tipler';
import { birlesimler, varyantKodu } from '../api/urunKarti';

type Yaz = <K extends keyof UrunKartGirdisi>(k: K, v: UrunKartGirdisi[K]) => void;

// ------------------------------------------------------------ Boyutlu malzeme
function DegerKutusu({ degerler, kilitli, degistir }: { degerler: string[]; kilitli: boolean; degistir: (d: string[]) => void }) {
  const [t, setT] = useState(degerler.join(', '));
  useEffect(() => { setT(degerler.join(', ')); }, [degerler.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const uygula = () => degistir([...new Set(t.split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 40));
  return <input value={t} disabled={kilitli} placeholder="Virgülle ayırın: Kırmızı, Mavi, Yeşil" onChange={(e) => setT(e.target.value)} onBlur={uygula}
    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); uygula(); } }} />;
}

export function BoyutluMalzeme({ g, set, kilitli }: { g: UrunKartGirdisi; set: Yaz; kilitli: boolean }) {
  const [not, setNot] = useState<string>();
  const tum = g.boyutlar.every((b) => b.degerler.length) ? birlesimler(g.boyutlar) : [];
  const anahtar = (o: Record<string, string>) => g.boyutlar.map((b) => o[b.ad]).join('|');
  const mevcut = new Set(g.varyantlar.map((v) => anahtar(v.ozellikler)));
  const eksik = g.boyutlar.length ? tum.filter((o) => !mevcut.has(anahtar(o))) : [];

  const boyutlariYaz = (yeni: UrunKartGirdisi['boyutlar']) => {
    set('boyutlar', yeni);
    const gecerli = g.varyantlar.filter((v) => Object.keys(v.ozellikler).length === yeni.length && yeni.every((b) => b.degerler.includes(v.ozellikler[b.ad])));
    if (gecerli.length !== g.varyantlar.length) {
      set('varyantlar', gecerli);
      setNot(`${g.varyantlar.length - gecerli.length} varyant yeni boyut tanımına uymadığı için kaldırıldı.`);
    }
  };

  return (
    <div className="gruplar tek">
      <Grup baslik="Boyutlar" ikon="birim" aciklama="Ürünün çeşitlendiği özellikler: renk, beden, gramaj, aroma… En fazla 3 boyut.">
        <Liste bos="Boyut tanımlı değil. Ürün tek çeşitse boş bırakın." satirlar={g.boyutlar} kilitli={kilitli}
          ekle={() => g.boyutlar.length < 3 && boyutlariYaz([...g.boyutlar, { ad: ['Renk', 'Beden', 'Aroma'].find((a) => !g.boyutlar.some((b) => b.ad === a)) ?? 'Boyut', degerler: [] }])}
          sil={(i) => boyutlariYaz(g.boyutlar.filter((_, j) => j !== i))}
          ciz={(b, i) => (
            <div className="satir-alanlar">
              <label>Boyut adı<input value={b.ad} disabled={kilitli} maxLength={30} list="dl-boyut"
                onChange={(e) => boyutlariYaz(g.boyutlar.map((x, j) => (j === i ? { ...x, ad: e.target.value } : x)))} /></label>
              <label className="genis2">Değerler
                <DegerKutusu degerler={b.degerler} kilitli={kilitli} degistir={(d) => boyutlariYaz(g.boyutlar.map((x, j) => (j === i ? { ...x, degerler: d } : x)))} />
              </label>
            </div>
          )} />
        <datalist id="dl-boyut"><option value="Renk" /><option value="Beden" /><option value="Gramaj" /><option value="Aroma" /><option value="Boy" /></datalist>
        {not && <p className="ipucu bant">{not}</p>}
      </Grup>

      {g.boyutlar.length > 0 && (
        <Grup baslik={`Varyantlar (${g.varyantlar.length} / ${tum.length} birleşim)`} ikon="etiket"
          aciklama="Her varyantın kendi kodu, barkodu ve ana fiyata eklenen fiyat farkı olabilir.">
          {!kilitli && eksik.length > 0 && (
            <button type="button" className="ana" onClick={() => {
              if (!g.kod.trim()) { setNot('Varyant kodları ana koddan türetilir; önce kartın kodunu girin.'); return; }
              set('varyantlar', [...g.varyantlar, ...eksik.slice(0, 500 - g.varyantlar.length).map((o) => ({ kod: varyantKodu(g.kod, o), ozellikler: o, barkod: '', fiyatFarki: 0, aktif: true }))]);
              setNot(undefined);
            }}><Ikon ad="arti" />Eksik {eksik.length} varyantı oluştur</button>
          )}
          {g.varyantlar.length === 0 ? <p className="bos">Henüz varyant yok.</p> : (
            <div className="scroll"><table className="stack duzen-tablo">
              <thead><tr><th>Özellikler</th><th>Kod</th><th>Barkod</th><th>Fiyat farkı</th><th>Aktif</th><th /></tr></thead>
              <tbody>{g.varyantlar.map((v, i) => {
                const yaz = (y: Partial<typeof v>) => set('varyantlar', g.varyantlar.map((x, j) => (j === i ? { ...x, ...y } : x)));
                return (
                  <tr key={anahtar(v.ozellikler)}>
                    <td data-l="Özellikler"><div className="cipler">{g.boyutlar.map((b) => <span key={b.ad} className="etiket">{v.ozellikler[b.ad]}</span>)}</div></td>
                    <td data-l="Kod"><input className="genis-girdi" aria-label="Varyant kodu" value={v.kod} disabled={kilitli} maxLength={50} onChange={(e) => yaz({ kod: e.target.value })} /></td>
                    <td data-l="Barkod">
                      <span className="yan-yana">
                        <input aria-label="Varyant barkodu" value={v.barkod ?? ''} disabled={kilitli} inputMode="numeric" maxLength={50} onChange={(e) => yaz({ barkod: e.target.value })} />
                        {!kilitli && <button type="button" aria-label="Barkod üret" title="Barkod üret" onClick={() => yaz({ barkod: magazaIciBarkod((Date.now() + i) % 10_000_000_000) })}><Ikon ad="barkod" /></button>}
                      </span>
                      <BarkodDurumu barkod={v.barkod ?? ''} />
                    </td>
                    <td data-l="Fiyat farkı"><SayiKutusu aria-label="Fiyat farkı" deger={v.fiyatFarki} disabled={kilitli} degistir={(n) => yaz({ fiyatFarki: n ?? 0 })} /></td>
                    <td data-l="Aktif"><input type="checkbox" className="tek-kutu" aria-label="Aktif" checked={v.aktif} disabled={kilitli} onChange={(e) => yaz({ aktif: e.target.checked })} /></td>
                    <td>{!kilitli && <button type="button" className="ikon-dugme" aria-label="Varyantı sil" onClick={() => set('varyantlar', g.varyantlar.filter((_, j) => j !== i))}><Ikon ad="sil" /></button>}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
        </Grup>
      )}
    </div>
  );
}

// ------------------------------------------------------------ Karma koli / reçete
export function KarmaKoli({ g, set, kilitli, kart, urunler }: { g: UrunKartGirdisi; set: Yaz; kilitli: boolean; kart?: UrunKarti; urunler: Urun[] }) {
  const bilgi = (id: string) => urunler.find((u) => u.id === id) ?? kart?.bilesenler.find((b) => b.bilesenId === id);
  const stok = (id: string) => { const u = urunler.find((x) => x.id === id); return u ? u.toplamStok : kart?.bilesenler.find((b) => b.bilesenId === id)?.stok ?? 0; };
  const yapilabilir = g.bilesenler.length ? Math.min(...g.bilesenler.map((b) => Math.floor(Math.max(0, stok(b.bilesenId)) / b.miktar))) : 0;
  const darbogaz = g.bilesenler.length ? g.bilesenler.reduce((m, b) => (stok(b.bilesenId) / b.miktar < stok(m.bilesenId) / m.miktar ? b : m)) : undefined;
  return (
    <Grup baslik="Karma koli / reçete" ikon="restoran"
      aciklama={`1 ${g.birim} ${g.ad || 'ürün'} için gereken bileşenler. Menü, set ürün, hediye paketi ya da karma koli tanımlayın.`}>
      <Liste bos="Bileşen yok. Bu ürün tek başına satılıyor." satirlar={g.bilesenler} kilitli={kilitli}
        ekle={() => {
          const u = urunler.find((x) => x.id !== kart?.id && !g.bilesenler.some((b) => b.bilesenId === x.id));
          if (u) set('bilesenler', [...g.bilesenler, { bilesenId: u.id, miktar: 1 }]);
        }}
        sil={(i) => set('bilesenler', g.bilesenler.filter((_, j) => j !== i))}
        ciz={(b, i) => {
          const u = bilgi(b.bilesenId);
          const s = stok(b.bilesenId);
          return (
            <div className="satir-alanlar">
              <label className="genis2">Bileşen
                <select value={b.bilesenId} disabled={kilitli} onChange={(e) => set('bilesenler', g.bilesenler.map((x, j) => (j === i ? { ...x, bilesenId: e.target.value } : x)))}>
                  {urunler.filter((x) => x.id === b.bilesenId || (x.id !== kart?.id && !g.bilesenler.some((y) => y.bilesenId === x.id)))
                    .map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}
                </select>
              </label>
              <label>Miktar ({u?.birim ?? ''})<SayiKutusu deger={b.miktar} disabled={kilitli} degistir={(n) => set('bilesenler', g.bilesenler.map((x, j) => (j === i ? { ...x, miktar: n ?? 0 } : x)))} /></label>
              <div className="bilesen-stok"><small>Firmanızdaki stok</small><b className={s < b.miktar ? 'eksi' : ''}>{miktar(s)} {u?.birim}</b></div>
            </div>
          );
        }} />
      {g.bilesenler.length > 0 && (
        <div className="durum-bandi yesil">
          <Ikon ad="stok" />
          <span>Mevcut stokla en fazla <b>{miktar(yapilabilir)} {g.birim}</b> hazırlanabilir.</span>
          {darbogaz && <span className="kod">Sınırlayan: {bilgi(darbogaz.bilesenId)?.ad}</span>}
        </div>
      )}
    </Grup>
  );
}

// ------------------------------------------------------------ E-Ticaret
const slug = (t: string) => t.toLocaleLowerCase('tr')
  .replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h]!)
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);

export function Eticaret({ g, set, kilitli, kapak }: { g: UrunKartGirdisi; set: Yaz; kilitli: boolean; kapak?: string }) {
  const e = g.eticaret;
  const yaz = (y: Partial<UrunEticaret>) => set('eticaret', { ...e, ...y });
  const desi = e.enCm && e.boyCm && e.yukseklikCm ? (e.enCm * e.boyCm * e.yukseklikCm) / 3000 : null;
  const fiyat = g.fiyatlar.find((f) => f.tur === 'satis' && /e-?ticaret|web/i.test(f.liste)) ?? g.fiyatlar.find((f) => f.tur === 'satis');
  const metin = (k: keyof UrunEticaret) => ({ value: (e[k] as string | null | undefined) ?? '', disabled: kilitli, onChange: (x: { target: { value: string } }) => yaz({ [k]: x.target.value }) });
  return (
    <div className="gruplar">
      <Grup baslik="Mağaza bilgileri" ikon="satis" aciklama="Web mağazanıza ya da pazaryerine aktarılacak bilgiler.">
        <label className="kutu"><input type="checkbox" checked={!!e.yayinda} disabled={kilitli} onChange={(x) => yaz({ yayinda: x.target.checked })} /> Web mağazasında yayında</label>
        <label>Ürün başlığı<input maxLength={200} placeholder={g.ad} {...metin('baslik')} /></label>
        <label>Adres (URL)
          <span className="yan-yana">
            <input maxLength={120} placeholder="ornek-urun-adi" {...metin('url')} onChange={(x) => yaz({ url: slug(x.target.value) || x.target.value })} />
            {!kilitli && <button type="button" onClick={() => yaz({ url: slug(e.baslik || g.ad) })}>Addan üret</button>}
          </span>
        </label>
        <label>Kategori yolu<input maxLength={200} placeholder="Menüler > Burger" {...metin('kategoriYolu')} /></label>
        <label>Anahtar kelimeler<input maxLength={300} placeholder="burger, menü, paket servis" {...metin('anahtarKelimeler')} /></label>
        <label>Açıklama<textarea rows={5} maxLength={8000} {...metin('aciklama')} /></label>
      </Grup>
      <div className="gruplar tek">
        <Grup baslik="Kargo ölçüleri" ikon="depolar">
          <div className="izgara">
            <label>Ağırlık (kg)<SayiKutusu deger={e.agirlikKg} disabled={kilitli} degistir={(n) => yaz({ agirlikKg: n })} /></label>
            <label>En (cm)<SayiKutusu deger={e.enCm} disabled={kilitli} degistir={(n) => yaz({ enCm: n })} /></label>
            <label>Boy (cm)<SayiKutusu deger={e.boyCm} disabled={kilitli} degistir={(n) => yaz({ boyCm: n })} /></label>
            <label>Yükseklik (cm)<SayiKutusu deger={e.yukseklikCm} disabled={kilitli} degistir={(n) => yaz({ yukseklikCm: n })} /></label>
          </div>
          {desi != null && <p className="ipucu">Hacimsel ağırlık: <b>{miktar(Math.round(desi * 100) / 100)} desi</b>{e.agirlikKg ? ` · kargo ${miktar(Math.max(desi, e.agirlikKg))} üzerinden ücretlenir` : ''}</p>}
        </Grup>
        <Grup baslik="Önizleme" ikon="ozet">
          <div className="magaza-onizleme">
            <div className="mo-resim">{kapak ? <img src={kapak} alt="" /> : <Ikon ad="urunler" boyut={40} />}</div>
            <div>
              <span className={`etiket ${e.yayinda ? 'durum yesil' : ''}`}>{e.yayinda ? 'Yayında' : 'Taslak'}</span>
              <b>{e.baslik || g.ad || 'Ürün adı'}</b>
              {e.kategoriYolu && <small>{e.kategoriYolu}</small>}
              <span className="mo-fiyat">{fiyat ? `${fiyat.paraBirimi === 'TRY' ? tl(fiyat.fiyat) : `${fiyat.fiyat} ${fiyat.paraBirimi}`}${fiyat.kdvDahil ? '' : ' + KDV'}` : 'Fiyat girilmedi'}</span>
              <small className="kod">/urun/{e.url || slug(g.ad) || '…'}</small>
            </div>
          </div>
        </Grup>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ Dökümanlar
const IZINLI = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const boyutYazi = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const base64 = (f: File) => new Promise<string>((ok, red) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => red(new Error('Dosya okunamadı.'));
  r.readAsDataURL(f);
});

/** Resim dökümanlarının küçük resimlerini yükler (yetkili istekle). */
export function useResimler(kart?: UrunKarti) {
  const { api, firmaId } = useBaglam();
  const [urller, setUrller] = useState<Record<string, string>>({});
  const imza = kart?.dokumanlar.filter((d) => d.tur.startsWith('image/')).map((d) => d.id).join(',') ?? '';
  useEffect(() => {
    if (!kart || !imza) { setUrller({}); return; }
    let iptal = false;
    const olusan: string[] = [];
    Promise.all(imza.split(',').map(async (id) => {
      try { const u = URL.createObjectURL(await api.dokumanIndir(firmaId, kart.id, id)); olusan.push(u); return [id, u] as const; } catch { return null; }
    })).then((l) => { if (!iptal) setUrller(Object.fromEntries(l.filter((x): x is readonly [string, string] => !!x))); });
    return () => { iptal = true; olusan.forEach((u) => URL.revokeObjectURL(u)); };
  }, [kart?.id, imza, firmaId]); // eslint-disable-line react-hooks/exhaustive-deps
  return urller;
}

export function Dokumanlar({ kart, yazabilir, merkez, resimler, degisti }: {
  kart?: UrunKarti; yazabilir: boolean; merkez: boolean; resimler: Record<string, string>; degisti: (d: UrunDokuman[]) => void;
}) {
  const { api, firmaId } = useBaglam();
  const [hata, setHata] = useState<string>();
  const [yukleniyor, setYukleniyor] = useState(false);
  const [uzerinde, setUzerinde] = useState(false);
  const [kapak, setKapak] = useState(false);
  const [ortak, setOrtak] = useState(false);
  const girdi = useRef<HTMLInputElement>(null);
  if (!kart) return <p className="bos">Döküman eklemek için önce kartı kaydedin.</p>;

  async function yukle(dosyalar: FileList | null) {
    if (!dosyalar?.length || !kart) return;
    setHata(undefined); setYukleniyor(true);
    let liste = kart.dokumanlar;
    try {
      for (const f of Array.from(dosyalar).slice(0, 10)) {
        if (!IZINLI.includes(f.type)) throw new Error(`${f.name}: bu dosya türü desteklenmiyor (resim, PDF, Excel, Word, metin).`);
        if (f.size > 5 * 1024 * 1024) throw new Error(`${f.name}: dosya 5 MB'tan büyük.`);
        const d = await api.dokumanYukle(firmaId, kart.id, { ad: f.name, tur: f.type, icerik: await base64(f), kapak: kapak && f.type.startsWith('image/'), ortak });
        liste = [d, ...liste.map((x) => (d.kapak && x.bizim ? { ...x, kapak: false } : x))];
        degisti(liste);
      }
    } catch (e) { setHata(hataMesaji(e)); } finally { setYukleniyor(false); if (girdi.current) girdi.current.value = ''; }
  }
  async function ac(d: UrunDokuman) {
    try {
      const u = URL.createObjectURL(await api.dokumanIndir(firmaId, kart!.id, d.id));
      const a = document.createElement('a');
      a.href = u; a.download = d.ad; a.click();
      setTimeout(() => URL.revokeObjectURL(u), 10_000);
    } catch (e) { setHata(hataMesaji(e)); }
  }
  async function sil(d: UrunDokuman) {
    if (!(await onayla(`"${d.ad}" silinsin mi?`, { tehlike: true }))) return;
    try { await api.dokumanSil(firmaId, kart!.id, d.id); degisti(kart!.dokumanlar.filter((x) => x.id !== d.id)); } catch (e) { setHata(hataMesaji(e)); }
  }

  return (
    <Grup baslik="Dökümanlar" ikon="not" aciklama="Ürün fotoğrafı, teknik föy, analiz raporu, sertifika… Resim, PDF, Excel, Word ya da metin; en fazla 5 MB.">
      {yazabilir && (
        <>
          <div className={`yukleme-alani ${uzerinde ? 'uzerinde' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setUzerinde(true); }} onDragLeave={() => setUzerinde(false)}
            onDrop={(e) => { e.preventDefault(); setUzerinde(false); yukle(e.dataTransfer.files); }}>
            <Ikon ad="aktarim" boyut={28} />
            <span>{yukleniyor ? 'Yükleniyor…' : 'Dosyaları buraya sürükleyin ya da'}</span>
            <button type="button" disabled={yukleniyor} onClick={() => girdi.current?.click()}>Dosya seçin</button>
            <input ref={girdi} type="file" multiple hidden accept={IZINLI.join(',')} onChange={(e) => yukle(e.target.files)} />
          </div>
          <div className="kutular">
            <label className="kutu"><input type="checkbox" checked={kapak} onChange={(e) => setKapak(e.target.checked)} /> Yüklenen resmi kapak fotoğrafı yap</label>
            {merkez && <label className="kutu"><input type="checkbox" checked={ortak} onChange={(e) => setOrtak(e.target.checked)} /> Tüm franchise ağıyla paylaş</label>}
          </div>
        </>
      )}
      {hata && <div className="hata" role="alert">{hata}</div>}
      {kart.dokumanlar.length === 0 ? <p className="bos">Döküman yok.</p> : (
        <ul className="dokumanlar">
          {kart.dokumanlar.map((d) => (
            <li key={d.id}>
              <span className="dok-onizleme">{resimler[d.id] ? <img src={resimler[d.id]} alt="" /> : <span className="dok-tur">{(d.ad.split('.').pop() ?? '').slice(0, 4).toUpperCase()}</span>}</span>
              <span className="dok-bilgi">
                <b>{d.ad}</b>
                <small>{boyutYazi(d.boyut)} · {tarih(d.zaman)}{d.kapak ? ' · Kapak' : ''}{d.ortak ? (d.bizim ? ' · Ağla paylaşılıyor' : ' · Merkezden') : ''}</small>
              </span>
              <button type="button" className="ikon-dugme" aria-label={`${d.ad} indir`} title="İndir" onClick={() => ac(d)}><Ikon ad="indir" /></button>
              {yazabilir && d.bizim && <button type="button" className="ikon-dugme" aria-label={`${d.ad} sil`} title="Sil" onClick={() => sil(d)}><Ikon ad="sil" /></button>}
            </li>
          ))}
        </ul>
      )}
    </Grup>
  );
}
