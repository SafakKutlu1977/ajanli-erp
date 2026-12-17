import { useState } from 'react';
import { Ikon } from '../bilesenler/Ikon';
import { useBaglam } from '../baglam';
import { Baslik, Durum, miktar, useVeri } from '../bilesenler/ortak';
import { HESAP_TURLERI } from '../api/urunKarti';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';

export { BIRIMLER } from '../api/urunKarti';

export function Urunler() {
  const { api, firmaId, ben, izin, git } = useBaglam();
  const [ara, setAra] = useState('');
  const [kategori, setKategori] = useState('');
  const { veri, hata } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const merkezFirma = ben.firmalar.find((f) => f.id === firmaId)?.tur === 'merkez';
  const a = ara.toLocaleLowerCase('tr');
  const kategoriler = [...new Set((veri ?? []).map((u) => u.kategori1).filter(Boolean))] as string[];
  const liste = veri?.filter((u) => (!kategori || u.kategori1 === kategori) && (!a || u.ad.toLocaleLowerCase('tr').includes(a)
    || u.kod.toLocaleLowerCase('tr').includes(a) || u.barkod === ara || (u.marka ?? '').toLocaleLowerCase('tr').includes(a)));

  return (
    <>
      <Baslik ikon="stok" baslik="Stok" aciklama={merkezFirma
        ? 'Stok kartları, anlık stok ve hareketler. Ortak kartlar tüm franchise ağıyla paylaşılır; kartı açmak için satıra tıklayın.'
        : 'Merkezin ortak stok kartlarında kendi fiyat, depo ve tedarikçinizi tanımlayabilir, size özel kart açabilirsiniz.'}>
        {izin('stok.yaz') && <button className="ana" onClick={() => git('urun-yeni')}><Ikon ad="arti" />Yeni stok kartı</button>}
      </Baslik>
      <StokSekmeleri aktif="kartlar" />
      <div className="filtre">
        <label>Ara<input id="urun-ara" placeholder="Ad, kod, marka veya barkod" value={ara} onChange={(e) => setAra(e.target.value)} /></label>
        {kategoriler.length > 0 && (
          <label>Kategori<select value={kategori} onChange={(e) => setKategori(e.target.value)}>
            <option value="">Tümü</option>{kategoriler.map((k) => <option key={k}>{k}</option>)}
          </select></label>
        )}
      </div>
      <section className="panel">
        <Durum hata={hata} yukleniyor={!veri} />
        {liste && (liste.length === 0 ? <p className="bos">Kayıt bulunamadı.</p> : (
          <div className="scroll"><table className="stack">
            <thead><tr><th>Kod</th><th>Ad</th><th>Kategori</th><th>Kaynak</th><th>Birim</th><th className="s">KDV</th><th className="s">Asgari</th><th className="s">Stok</th></tr></thead>
            <tbody>{liste.map((u) => {
              const dusuk = u.kritikStok > 0 && u.toplamStok <= u.kritikStok;
              return (
                <tr key={u.id} className="tik" onClick={() => git(`urun-${u.id}`)}>
                  <td className="kod" data-l="Kod"><a href={`#urun-${u.id}`} onClick={(e) => e.stopPropagation()}>{u.kod}</a></td>
                  <td data-l="Ad"><b>{u.ad}</b>{(u.marka || u.sktTakibi) && <div className="kod">{[u.marka, u.sktTakibi && 'SKT takipli'].filter(Boolean).join(' · ')}</div>}</td>
                  <td data-l="Kategori">{u.kategori1 ?? ''}{u.hesapTuru && u.hesapTuru !== 'ticari_mal' && <div className="kod">{HESAP_TURLERI[u.hesapTuru]}</div>}</td>
                  <td data-l="Kaynak">{u.ortak ? <span className="etiket v">Merkez</span> : <span className="etiket">Yerel</span>}</td>
                  <td data-l="Birim">{u.birim}</td><td data-l="KDV" className="s">%{u.kdvOrani}</td><td data-l="Asgari" className="s">{miktar(u.kritikStok)}</td>
                  <td data-l="Stok" className={`s ${dusuk ? 'eksi' : ''}`}>{miktar(u.toplamStok)}</td>
                </tr>);
            })}</tbody>
          </table></div>
        ))}
      </section>
    </>
  );
}
