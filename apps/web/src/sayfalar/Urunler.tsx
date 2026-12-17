import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import type { Birim } from '../api/tipler';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, miktar, useForm, useVeri } from '../bilesenler/ortak';

export const BIRIMLER: Birim[] = ['ADET', 'KG', 'GR', 'LT', 'ML', 'PAKET', 'KOLI', 'PORSIYON'];

export function Urunler() {
  const { api, firmaId, ben, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const [ara, setAra] = useState('');
  const { veri, hata, yenile } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const merkezFirma = ben.firmalar.find((f) => f.id === firmaId)?.tur === 'merkez';
  const form = useForm({ kod: '', ad: '', barkod: '', birim: 'ADET', kdvOrani: '20', kritikStok: '0', lotTakibi: false, sktTakibi: false, ortak: merkezFirma });
  const a = ara.toLocaleLowerCase('tr');
  const liste = veri?.filter((u) => !a || u.ad.toLocaleLowerCase('tr').includes(a) || u.kod.toLocaleLowerCase('tr').includes(a) || u.barkod === ara);

  return (
    <>
      <Baslik ikon="urunler" baslik="Ürünler" aciklama={merkezFirma
        ? 'Ortak ürünler tüm franchise ağıyla paylaşılır.'
        : 'Merkezin ortak ürünlerini kullanırsınız; yalnızca size özel ürünleri buradan ekleyebilirsiniz.'}>
        {izin('stok.yaz') && <button className="ana" onClick={() => { form.sifirla(); setAcik(true); }}><Ikon ad="arti" />Yeni ürün</button>}
      </Baslik>
      <div className="filtre"><label>Ara<input id="urun-ara" placeholder="Ad, kod veya barkod" value={ara} onChange={(e) => setAra(e.target.value)} /></label></div>
      <section className="panel">
        <Durum hata={hata} yukleniyor={!veri} />
        {liste && (liste.length === 0 ? <p className="bos">Kayıt bulunamadı.</p> : (
          <div className="scroll"><table className="stack">
            <thead><tr><th>Kod</th><th>Ad</th><th>Kaynak</th><th>Birim</th><th className="s">KDV</th><th className="s">Kritik</th><th className="s">Stok</th></tr></thead>
            <tbody>{liste.map((u) => {
              const dusuk = u.kritikStok > 0 && u.toplamStok <= u.kritikStok;
              return (
                <tr key={u.id}>
                  <td className="kod">{u.kod}</td><td><b>{u.ad}</b>{u.sktTakibi && <div className="kod">SKT takipli</div>}</td>
                  <td>{u.ortak ? <span className="etiket v">Merkez</span> : <span className="etiket">Yerel</span>}</td>
                  <td>{u.birim}</td><td className="s">%{u.kdvOrani}</td><td className="s">{miktar(u.kritikStok)}</td>
                  <td className={`s ${dusuk ? 'eksi' : ''}`}>{miktar(u.toplamStok)}</td>
                </tr>);
            })}</tbody>
          </table></div>
        ))}
      </section>
      <Pencere baslik="Yeni ürün" acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        const f = form.f;
        await api.urunEkle(firmaId, {
          kod: f.kod, ad: f.ad, barkod: f.barkod || undefined, birim: f.birim as Birim, kdvOrani: Number(f.kdvOrani),
          kritikStok: Number(f.kritikStok || 0), lotTakibi: f.lotTakibi, sktTakibi: f.sktTakibi, ortak: merkezFirma && f.ortak,
        });
        yenile();
      }}>
        <div className="izgara">
          <label>Kod<input required {...form.alan('kod')} /></label>
          <label>Barkod<input {...form.alan('barkod')} /></label>
        </div>
        <label>Ad<input required minLength={2} {...form.alan('ad')} /></label>
        <div className="izgara">
          <label>Birim<select {...form.alan('birim')}>{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</select></label>
          <label>KDV oranı<select {...form.alan('kdvOrani')}>{[0, 1, 10, 20].map((k) => <option key={k} value={k}>%{k}</option>)}</select></label>
          <label>Kritik stok<input type="number" min="0" step="0.001" {...form.alan('kritikStok')} /></label>
        </div>
        <label className="kutu"><input {...form.kutu('sktTakibi')} /> Son kullanma tarihi takibi</label>
        <label className="kutu"><input {...form.kutu('lotTakibi')} /> Lot / parti takibi</label>
        {merkezFirma && <label className="kutu"><input {...form.kutu('ortak')} /> Tüm franchise ağıyla paylaş (ortak ürün)</label>}
      </Pencere>
    </>
  );
}
