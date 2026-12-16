import { useBaglam } from '../baglam';
import { Baslik, Durum, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { HAREKET_ADLARI } from './Stok';

export function Panel() {
  const { api, firmaId, ben, git, izin } = useBaglam();
  const firma = ben.firmalar.find((f) => f.id === firmaId)!;
  const { veri, hata } = useVeri(async () => {
    const [stok, cariler, hareketler, depolar] = await Promise.all([
      izin('stok.oku') ? api.stok(firmaId) : [],
      izin('cari.oku') ? api.cariler(firmaId) : [],
      izin('stok.oku') ? api.stokHareketleri(firmaId) : [],
      izin('stok.oku') ? api.depolar(firmaId) : [],
    ]);
    return { stok, cariler, hareketler, depolar };
  }, [firmaId]);

  const alacak = veri?.cariler.filter((c) => c.bakiye > 0).reduce((t, c) => t + c.bakiye, 0) ?? 0;
  const borc = veri?.cariler.filter((c) => c.bakiye < 0).reduce((t, c) => t - c.bakiye, 0) ?? 0;
  const kritik = veri?.stok.filter((s) => s.kritik) ?? [];

  return (
    <>
      <Baslik baslik={firma.unvan} aciklama={firma.tur === 'merkez' ? 'Merkez firma' : firma.tur === 'franchise' ? 'Franchise firması' : 'Bağımsız firma'} />
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <div className="rakamlar">
            <div><b>{tl(alacak)}</b><span>Müşterilerden alacak</span></div>
            <div><b>{tl(borc)}</b><span>Tedarikçilere borç</span></div>
            <div className={kritik.length ? 'uyari' : ''}><b>{kritik.length}</b><span>Kritik seviyedeki stok</span></div>
            <div><b>{veri.depolar.length}</b><span>Depo</span></div>
          </div>
          <div className="iki">
            <section className="panel">
              <h2>Kritik stok</h2>
              {kritik.length === 0 ? <p className="bos">Kritik seviyede ürün yok.</p> : (
                <div className="scroll"><table>
                  <thead><tr><th>Ürün</th><th>Depo</th><th className="s">Mevcut</th><th className="s">Kritik</th></tr></thead>
                  <tbody>{kritik.map((s) => (
                    <tr key={s.depoId + s.urunId} className="tik" onClick={() => git('stok')}>
                      <td>{s.urunAdi}</td><td>{s.depoAdi}</td>
                      <td className="s eksi">{miktar(s.miktar)} {s.birim}</td><td className="s">{miktar(s.kritikStok)}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </section>
            <section className="panel">
              <h2>Son stok hareketleri</h2>
              {veri.hareketler.length === 0 ? <p className="bos">Henüz hareket yok.</p> : (
                <div className="scroll"><table>
                  <thead><tr><th>Tarih</th><th>Ürün</th><th>Tür</th><th className="s">Miktar</th></tr></thead>
                  <tbody>{veri.hareketler.slice(0, 7).map((h) => (
                    <tr key={h.id}>
                      <td className="kod">{tarih(h.tarih)}</td><td>{h.urunAdi}</td><td>{HAREKET_ADLARI[h.tur]}</td>
                      <td className={`s ${h.yon < 0 ? 'eksi' : 'arti'}`}>{h.yon < 0 ? '−' : '+'}{miktar(h.miktar)}</td>
                    </tr>))}</tbody>
                </table></div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
