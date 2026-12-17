import { useRef, useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Baslik, Durum, Pencere, useVeri } from '../bilesenler/ortak';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';
import type { Cari, FiyatGrubu } from '../api/tipler';

const TUR_ADI = { satis: 'Satış', alis: 'Alış' } as const;

/** Fiyat grupları: tanım, carilere uygulama. Ürün fiyatları stok kartındaki Fiyat bilgileri sekmesinden girilir. */
export function FiyatGruplari() {
  const { api, firmaId, izin } = useBaglam();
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
            Grubun ürün fiyatlarını stok kartının <b>Fiyat bilgileri</b> sekmesinden girin.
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
