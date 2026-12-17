import { useEffect, useMemo, useRef, useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Baslik, Durum, Pencere, hataMesaji, useVeri } from '../bilesenler/ortak';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';
import { Islem, IslemGrubu, ListeDuzeni, SayfaSerit, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { onayla } from '../bilesenler/Onay';
import type { Cari, FiyatGrubu, GrupFiyatSatiri } from '../api/tipler';

const TUR_ADI = { satis: 'Satış', alis: 'Alış' } as const;

/** Fiyat grupları: tanım, carilere uygulama. Ürün fiyatları stok kartındaki Fiyat bilgileri sekmesinden girilir. */
export function FiyatGruplari() {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [duzenle, setDuzenle] = useState<FiyatGrubu | 'yeni'>();
  const [uygula, setUygula] = useState<FiyatGrubu>();
  const [bilgi, setBilgi] = useState<string>();
  const { veri, hata } = useVeri(() => api.fiyatGruplari(firmaId), [firmaId, yenile]);
  const yazabilir = izin('stok.yaz');
  return (
    <>
      <Baslik baslik="Stok" ikon="stok" aciklama="Fiyat gruplarını tanımlayın, istediğiniz carilere uygulayın.">
        {yazabilir && <button className="ana" onClick={() => setDuzenle('yeni')}><Ikon ad="arti" />Fiyat grubu ekle</button>}
      </Baslik>
      <StokSekmeleri aktif="fiyat" />
      {bilgi && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <section className="panel">
          <p className="not">
            Bir cariye fiyat grubu uygulandığında siparişte önce o grubun fiyatı, yoksa genel fiyat, o da yoksa stok kartındaki satış/alış fiyatı gelir.
            Grubun stok fiyatlarını <b>Stok fiyatları</b> düğmesiyle tek ekranda toplu girebilir, ya da tek tek stok kartının <b>Fiyat bilgileri</b> sekmesinden girebilirsiniz.
          </p>
          {veri.length === 0 ? <p className="bos">Henüz fiyat grubu yok. Örneğin “Bayi”, “Toptan”, “Personel” gibi gruplar ekleyebilirsiniz.</p> : (
            <div className="scroll"><table className="stack">
              <thead><tr><th>Kod</th><th>Ad</th><th>Tür</th><th className="s">Cari</th><th className="s">Ürün</th><th>Durum</th><th /></tr></thead>
              <tbody>{veri.map((g) => (
                <tr key={g.id}>
                  <td data-l="Kod" className="kod">{g.kod}</td>
                  <td data-l="Ad"><b>{g.ad}</b>{g.aciklama && <div className="kod">{g.aciklama}</div>}</td>
                  <td data-l="Tür"><span className={`etiket durum ${g.tur === 'satis' ? 'yesil' : 'mavi'}`}>{TUR_ADI[g.tur]}</span></td>
                  <td data-l="Cari" className="s">{g.cariSayisi}</td>
                  <td data-l="Ürün" className="s">{g.urunSayisi}</td>
                  <td data-l="Durum">{g.aktif ? 'Kullanımda' : <span className="etiket durum soluk">Pasif</span>}</td>
                  <td className="satir-islem">
                    <button className="kucuk ana" onClick={() => git(`fiyatgrubu-${g.id}`)}><Ikon ad="para" boyut={16} />Stok fiyatları</button>
                    {izin('cari.yaz') && <button className="kucuk" onClick={() => { setBilgi(undefined); setUygula(g); }}><Ikon ad="cariler" boyut={16} />Carilere uygula</button>}
                    {yazabilir && <button className="kucuk sade" onClick={() => setDuzenle(g)}><Ikon ad="ayarlar" boyut={16} />Düzenle</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      )}
      <GrupPenceresi grup={duzenle} kapat={() => setDuzenle(undefined)} kaydedildi={() => setYenile((x) => x + 1)} />
      <CarilereUygula grup={uygula} kapat={() => setUygula(undefined)} kaydedildi={(m) => { setBilgi(m); setYenile((x) => x + 1); }} />
    </>
  );
}

function GrupPenceresi({ grup, kapat, kaydedildi }: { grup?: FiyatGrubu | 'yeni'; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const g = grup && grup !== 'yeni' ? grup : undefined;
  const [f, setF] = useState({ kod: '', ad: '', tur: 'satis' as 'satis' | 'alis', aciklama: '', aktif: true });
  const son = useRef<string>();
  const anahtar = grup === 'yeni' ? 'yeni' : g?.id;
  if (grup && son.current !== anahtar) {
    son.current = anahtar;
    setF({ kod: g?.kod ?? '', ad: g?.ad ?? '', tur: g?.tur ?? 'satis', aciklama: g?.aciklama ?? '', aktif: g?.aktif ?? true });
  }
  if (!grup && son.current) son.current = undefined;
  const kullaniliyor = !!g && (g.cariSayisi > 0 || g.urunSayisi > 0);
  return (
    <Pencere baslik={g ? `${g.ad} grubunu düzenle` : 'Yeni fiyat grubu'} acik={!!grup} kapat={kapat} onKaydet={async () => {
      await api.fiyatGrubuKaydet(firmaId, { kod: f.kod, ad: f.ad, tur: f.tur, aciklama: f.aciklama || undefined, aktif: f.aktif }, g?.id);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Kod<input id="fg-kod" required maxLength={20} placeholder="BAYI" autoCapitalize="characters" value={f.kod} onChange={(e) => setF((x) => ({ ...x, kod: e.target.value.toLocaleUpperCase('tr') }))} /></label>
        <label>Ad<input id="fg-ad" required maxLength={50} placeholder="Franchise bayi" value={f.ad} onChange={(e) => setF((x) => ({ ...x, ad: e.target.value }))} /></label>
        <label>Tür
          <select id="fg-tur" value={f.tur} disabled={kullaniliyor} onChange={(e) => setF((x) => ({ ...x, tur: e.target.value as 'satis' | 'alis' }))}>
            <option value="satis">Satış (müşterilere)</option><option value="alis">Alış (tedarikçilere)</option>
          </select>
        </label>
      </div>
      {kullaniliyor && <p className="ipucu">Bu grubun carisi ya da fiyatı olduğu için türü değiştirilemez.</p>}
      <label>Açıklama<input id="fg-aciklama" maxLength={300} value={f.aciklama} onChange={(e) => setF((x) => ({ ...x, aciklama: e.target.value }))} /></label>
      <label className="kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF((x) => ({ ...x, aktif: e.target.checked }))} />Kullanımda (pasif grubun fiyatları uygulanmaz)</label>
    </Pencere>
  );
}

/** Grubun cari listesini düzenler: işaretli olanlar gruba girer, işareti kaldırılanların grubu boşalır. */
function CarilereUygula({ grup, kapat, kaydedildi }: { grup?: FiyatGrubu; kapat: () => void; kaydedildi: (m: string) => void }) {
  const { api, firmaId } = useBaglam();
  const [ara, setAra] = useState('');
  const [secili, setSecili] = useState<Set<string>>(new Set());
  const son = useRef<string>();
  const { veri } = useVeri(async () => (grup ? api.cariler(firmaId) : undefined), [grup?.id, firmaId]);
  const alan = grup?.tur === 'alis' ? 'alisFiyatGrubuId' : 'satisFiyatGrubuId';
  const uygun = (veri ?? []).filter((c: Cari) => (grup?.tur === 'alis' ? c.tur !== 'musteri' : c.tur !== 'tedarikci'));
  if (grup && veri && son.current !== grup.id) {
    son.current = grup.id;
    setSecili(new Set(uygun.filter((c) => c[alan] === grup.id).map((c) => c.id)));
    setAra('');
  }
  if (!grup && son.current) son.current = undefined;
  const a = ara.toLocaleLowerCase('tr');
  const gorunen = uygun.filter((c) => !a || c.unvan.toLocaleLowerCase('tr').includes(a) || c.kod.toLocaleLowerCase('tr').includes(a) || (c.il ?? '').toLocaleLowerCase('tr').includes(a));
  const degistir = (id: string, v: boolean) => setSecili((s) => { const y = new Set(s); if (v) y.add(id); else y.delete(id); return y; });
  const hepsi = gorunen.length > 0 && gorunen.every((c) => secili.has(c.id));
  return (
    <Pencere genis baslik={grup ? `${grup.ad} grubunu carilere uygula` : ''} acik={!!grup} kapat={kapat} kaydetYazi="Uygula" onKaydet={async () => {
      if (!grup) return;
      const r = await api.fiyatGrubuCarileri(firmaId, grup.id, [...secili]);
      kaydedildi(`${grup.ad}: ${r.toplam} cari grupta. ${r.eklenen} eklendi, ${r.cikarilan} çıkarıldı.`);
    }}>
      <p className="ipucu">{grup?.tur === 'alis' ? 'Tedarikçiler' : 'Müşteriler'} listelenir. Başka gruptaki bir cariyi işaretlerseniz bu gruba taşınır.</p>
      <div className="cari-sec-ust">
        <input id="fg-ara" type="search" placeholder="Ünvan, kod ya da il ara" value={ara} onChange={(e) => setAra(e.target.value)} />
        <label className="kutu"><input type="checkbox" checked={hepsi} onChange={(e) => gorunen.forEach((c) => degistir(c.id, e.target.checked))} />Görünenlerin tümü</label>
        <span className="sayi-etiket">{secili.size} seçili</span>
      </div>
      {!veri ? <p className="bos">Yükleniyor…</p> : gorunen.length === 0 ? <p className="bos">Uygun cari bulunamadı.</p> : (
        <ul className="cari-sec">
          {gorunen.map((c) => {
            const baska = c[alan] && c[alan] !== grup?.id ? (grup?.tur === 'alis' ? c.alisFiyatGrubu : c.satisFiyatGrubu) : null;
            return (
              <li key={c.id}>
                <label className="kutu">
                  <input type="checkbox" checked={secili.has(c.id)} onChange={(e) => degistir(c.id, e.target.checked)} />
                  <span><b>{c.unvan}</b> <span className="kod">{c.kod}{c.il ? ` · ${c.il}` : ''}</span></span>
                  {baska && <span className="etiket durum turuncu" title="Şu anki grubu">{baska}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </Pencere>
  );
}

type Kaynak = 'genel' | 'kart';
const fiyatYaz = (n: number | null) => (n == null ? '' : String(n).replace('.', ','));
const fiyatOku = (v: string): number | null | 'hata' => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : 'hata';
};
const para4 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * Bir fiyat grubunun stok fiyatları: tüm stoklar tek ızgarada, grup fiyatı satırda yazılır.
 * Genel ya da kart fiyatından yüzdeyle toplu doldurulabilir. Kayıttan sonra bu gruptaki carilerin
 * sipariş ve tekliflerine bu fiyat gelir.
 */
export function GrupFiyatlari({ grupId }: { grupId: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(() => api.grupFiyatlari(firmaId, grupId), [firmaId, grupId, yenile]);
  const [taslak, setTaslak] = useState<Record<string, string>>({});
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const [mesgul, setMesgul] = useState(false);
  const [doldur, setDoldur] = useState({ kaynak: 'genel' as Kaynak, oran: '-10', yuvarla: '0.01', bosOlanlar: true });
  const yazabilir = izin('stok.yaz');
  useEffect(() => { if (veri) setTaslak(Object.fromEntries(veri.satirlar.map((s) => [s.urunId, fiyatYaz(s.grupFiyati)]))); }, [veri]);
  const degisen = useMemo(() => (veri?.satirlar ?? []).filter((s) => {
    const v = fiyatOku(taslak[s.urunId] ?? '');
    return v === 'hata' || v !== s.grupFiyati;
  }), [veri, taslak]);
  const hatali = degisen.filter((s) => fiyatOku(taslak[s.urunId] ?? '') === 'hata');

  const sutunlar: IzgaraSutunu<GrupFiyatSatiri>[] = [
    { ad: 'kod', baslik: 'Kod', deger: (s) => s.kod, goster: (s) => <span className="kod">{s.kod}</span> },
    { ad: 'ad', baslik: 'Stok adı', deger: (s) => s.ad, goster: (s) => <b>{s.ad}</b> },
    { ad: 'kategori', baslik: 'Kategori', deger: (s) => s.kategori ?? '' },
    { ad: 'marka', baslik: 'Marka', deger: (s) => s.marka ?? '' },
    { ad: 'birim', baslik: 'Birim', deger: (s) => s.birim },
    { ad: 'genel', baslik: 'Genel fiyat', s: true, deger: (s) => s.genelFiyat ?? -1, goster: (s) => (s.genelFiyat == null ? <span className="soluk">—</span> : para4.format(s.genelFiyat)) },
    { ad: 'kart', baslik: 'Kart fiyatı', s: true, deger: (s) => s.kartFiyati ?? -1, goster: (s) => (s.kartFiyati == null ? <span className="soluk">—</span> : para4.format(s.kartFiyati)) },
    { ad: 'grup', baslik: `${veri?.grup.ad ?? 'Grup'} fiyatı`, s: true,
      deger: (s) => { const v = fiyatOku(taslak[s.urunId] ?? ''); return typeof v === 'number' ? v : -1; },
      goster: (s) => {
        const v = fiyatOku(taslak[s.urunId] ?? '');
        return <input className={`grup-fiyat-girdi${v === 'hata' ? ' hatali' : v !== s.grupFiyati ? ' degisti' : ''}`} inputMode="decimal" aria-label={`${s.ad} grup fiyatı`}
          disabled={!yazabilir} value={taslak[s.urunId] ?? ''} placeholder="—"
          onClick={(e) => e.stopPropagation()} onChange={(e) => setTaslak((t) => ({ ...t, [s.urunId]: e.target.value }))} />;
      } },
    { ad: 'fark', baslik: 'Genele göre', s: true,
      deger: (s) => { const v = fiyatOku(taslak[s.urunId] ?? ''); return typeof v === 'number' && s.genelFiyat ? (v / s.genelFiyat - 1) * 100 : 0; },
      goster: (s) => {
        const v = fiyatOku(taslak[s.urunId] ?? '');
        if (typeof v !== 'number' || !s.genelFiyat) return '';
        const f = (v / s.genelFiyat - 1) * 100;
        return <span className={f < 0 ? 'arti' : f > 0 ? 'eksi' : ''}>{f > 0 ? '+' : ''}%{para4.format(Math.round(f * 10) / 10)}</span>;
      } },
    { ad: 'diger', baslik: 'Kademe', s: true, deger: (s) => s.digerSatir, goster: (s) => (s.digerSatir ? <span className="etiket durum v" title="Kademeli ya da tarihli fiyat; stok kartında">+{s.digerSatir}</span> : '') },
  ];
  const iz = useListeIzgarasi<GrupFiyatSatiri>({
    ad: 'grupfiyat', satirlar: veri?.satirlar, sutunlar, kimlik: (s) => s.urunId, gizli: ['marka'],
    ac: (s) => git(`urun-${s.urunId}`),
    satirSinifi: (s) => (degisen.includes(s) ? 'degisti' : ''),
    bosMetin: 'Stok bulunamadı.',
  });

  const topluDoldur = () => {
    const oran = Number(doldur.oran.replace(',', '.')) || 0;
    const adim = Number(doldur.yuvarla) || 0.01;
    let n = 0;
    const yeni = { ...taslak };
    for (const s of iz.liste) {
      const taban = doldur.kaynak === 'genel' ? s.genelFiyat : s.kartFiyati;
      if (taban == null) continue;
      if (doldur.bosOlanlar && (yeni[s.urunId] ?? '').trim()) continue;
      const v = Math.round((taban * (1 + oran / 100)) / adim) * adim;
      yeni[s.urunId] = fiyatYaz(Math.round(v * 10000) / 10000); n++;
    }
    setTaslak(yeni);
    setMesaj({ metin: n ? `${n} stokun fiyatı dolduruldu. Kaydetmeyi unutmayın (F2).` : 'Doldurulacak stok yok: görünen satırlarda kaynak fiyat boş ya da grup fiyatı zaten var.' });
  };
  const kaydet = async () => {
    if (!veri || !yazabilir) return;
    if (hatali.length) { setMesaj({ hata: true, metin: `${hatali.length} satırda geçersiz fiyat var (${hatali.slice(0, 3).map((s) => s.kod).join(', ')}).` }); return; }
    if (!degisen.length) { setMesaj({ metin: 'Değişiklik yok.' }); return; }
    setMesgul(true);
    try {
      const r = await api.grupFiyatlariKaydet(firmaId, grupId, degisen.map((s) => ({ urunId: s.urunId, fiyat: fiyatOku(taslak[s.urunId] ?? '') as number | null })));
      setMesaj({ metin: `${veri.grup.ad} fiyatları kaydedildi: ${r.yazilan} fiyat yazıldı${r.silinen ? `, ${r.silinen} fiyat kaldırıldı` : ''}. Bu gruptaki cariler sipariş ve teklifte bu fiyatları alır.` });
      setYenile((x) => x + 1);
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); } finally { setMesgul(false); }
  };
  const geri = async () => { if (!degisen.length || (await onayla('Kaydedilmemiş fiyatlar var. Çıkılsın mı?', { evet: 'Çık', tehlike: true }))) git('fiyatgruplari'); };
  useKisayollar({ F2: yazabilir && (() => void kaydet()), Escape: () => void geri() });

  const tanimli = veri?.satirlar.filter((s) => s.grupFiyati != null).length ?? 0;
  return (
    <>
      <SayfaSerit ikon="etiket" baslik={veri ? `${veri.grup.ad} · grup fiyatları` : 'Grup fiyatları'} sayi={veri ? `${tanimli} / ${veri.satirlar.length} stok fiyatlı` : undefined}>
        {yazabilir && <button className="ana yalniz-mobil" onClick={() => void kaydet()} disabled={mesgul}><Ikon ad="kaydet" />Kaydet</button>}
      </SayfaSerit>
      <p className="serit-aciklama">
        Grubun fiyatını stok satırına yazın ya da yukarıdan yüzdeyle toplu doldurun, F2 ile kaydedin. Boş bırakılan stokta bu gruptaki cariye genel fiyat, o da yoksa kart fiyatı gelir.
        Kademeli (ör. 500 adet üstü) ya da tarihli grup fiyatlarını stok kartının Fiyat bilgileri sekmesinde girersiniz.
      </p>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="grupfiyat.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="kaydet" yazi={`Kaydet${degisen.length ? ` (${degisen.length})` : ''}`} kisayol="F2" disabled={mesgul || !degisen.length} onClick={() => void kaydet()} />}
          {yazabilir && <Islem ikon="kapat" yazi="Görünenlerin fiyatını temizle" disabled={!iz.liste.length} onClick={() => setTaslak((t) => ({ ...t, ...Object.fromEntries(iz.liste.map((s) => [s.urunId, ''])) }))} />}
          {degisen.length > 0 && <Islem ikon="yenile" yazi="Değişiklikleri geri al" onClick={() => setYenile((x) => x + 1)} />}
          <Islem ikon="urunler" yazi="Stok kartını aç" disabled={!iz.sec} onClick={() => iz.sec && git(`urun-${iz.sec.urunId}`)} />
          <Islem ikon="cikis" yazi="Fiyat gruplarına dön" kisayol="Esc" onClick={() => void geri()} />
        </IslemGrubu>
        <IslemGrubu anahtar="grupfiyat.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="cariler" yazi="Cariler" onClick={() => git('cariler')} />
          <Islem ikon="rapor" yazi="Satış fiyat listesi" onClick={() => git('fiyatlistesi-satis')} />
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role={mesaj.hata ? 'alert' : 'status'}>{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        {veri && yazabilir && (
          <div className="toplu-doldur" aria-label="Toplu doldur">
            <b><Ikon ad="yenile" boyut={16} />Toplu doldur</b>
            <label>Kaynak<select id="gf-kaynak" value={doldur.kaynak} onChange={(e) => setDoldur((d) => ({ ...d, kaynak: e.target.value as Kaynak }))}>
              <option value="genel">Genel fiyat</option><option value="kart">Kart fiyatı</option>
            </select></label>
            <label>Oran %<input id="gf-oran" inputMode="decimal" value={doldur.oran} onChange={(e) => setDoldur((d) => ({ ...d, oran: e.target.value }))} title="Eksi indirim, artı zam" /></label>
            <label>Yuvarla<select value={doldur.yuvarla} onChange={(e) => setDoldur((d) => ({ ...d, yuvarla: e.target.value }))}>
              <option value="0.01">Kuruş</option><option value="0.05">0,05</option><option value="0.1">0,10</option><option value="0.5">0,50</option><option value="1">1 TL</option>
            </select></label>
            <label className="satir-kutu"><input type="checkbox" checked={doldur.bosOlanlar} onChange={(e) => setDoldur((d) => ({ ...d, bosOlanlar: e.target.checked }))} />Yalnız boş olanlar</label>
            <button id="gf-doldur" onClick={topluDoldur} disabled={!iz.liste.length}>Görünenlere uygula ({iz.liste.length})</button>
          </div>
        )}
        {veri && iz.izgara}
      </ListeDuzeni>
    </>
  );
}
