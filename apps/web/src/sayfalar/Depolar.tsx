import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, useForm, useVeri } from '../bilesenler/ortak';

export function Depolar() {
  const { api, firmaId, git, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const { veri, hata, yenile } = useVeri(async () => {
    const [depolar, subeler] = await Promise.all([api.depolar(firmaId), api.subeler(firmaId)]);
    return { depolar, subeler };
  }, [firmaId]);
  const form = useForm({ kod: '', ad: '', subeId: '' });

  return (
    <>
      <Baslik ikon="depolar" baslik="Depolar" aciklama="Merkez depo, şube mutfakları ve soğuk odalar.">
        {izin('stok.yaz') && <button className="ana" onClick={() => { form.sifirla(); setAcik(true); }}><Ikon ad="arti" />Yeni depo</button>}
      </Baslik>
      <section className="panel">
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && (veri.depolar.length === 0 ? <p className="bos">Henüz depo yok.</p> : (
          <div className="scroll"><table className="stack">
            <thead><tr><th>Kod</th><th>Ad</th><th>Şube</th><th className="s">Stoktaki ürün</th></tr></thead>
            <tbody>{veri.depolar.map((d) => (
              <tr key={d.id} className="tik" onClick={() => git(`stok-${d.id}`)}>
                <td className="kod">{d.kod}</td><td><b>{d.ad}</b></td><td>{d.subeAdi ?? ''}</td><td className="s">{d.urunSayisi}</td>
              </tr>))}</tbody>
          </table></div>
        ))}
      </section>
      <Pencere baslik="Yeni depo" acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        await api.depoEkle(firmaId, { kod: form.f.kod, ad: form.f.ad, subeId: form.f.subeId || undefined });
        yenile();
      }}>
        <div className="izgara">
          <label>Kod<input required {...form.alan('kod')} /></label>
          <label>Şube<select {...form.alan('subeId')}><option value="">Şubeye bağlı değil</option>
            {veri?.subeler.map((s) => <option key={s.id} value={s.id}>{s.ad}</option>)}</select></label>
        </div>
        <label>Ad<input required minLength={2} {...form.alan('ad')} /></label>
      </Pencere>
    </>
  );
}
