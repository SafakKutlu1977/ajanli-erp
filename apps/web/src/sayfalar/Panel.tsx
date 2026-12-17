import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { Durum, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { HAREKET_ADLARI } from './Stok';

const KISAYOLLAR: { rota: string; ad: string; ikon: IkonAdi; izin?: string }[] = [
  { rota: 'asistan', ad: 'Asistana sor', ikon: 'asistan' },
  { rota: 'stok', ad: 'Stok hareketi', ikon: 'hareket', izin: 'stok.yaz' },
  { rota: 'siparisler', ad: 'Siparişler', ikon: 'siparisler', izin: 'siparis.oku' },
  { rota: 'raporlar', ad: 'Rapor oluştur', ikon: 'raporlar' },
];

function selam() {
  const s = new Date().getHours();
  return s < 5 ? 'İyi geceler' : s < 12 ? 'Günaydın' : s < 18 ? 'İyi günler' : 'İyi akşamlar';
}

/** Karşılama bandındaki şafak manzarası: katmanlı tepeler ve doğan güneş. */
export function ShafakSahnesi() {
  return (
    <svg className="sahne" viewBox="0 0 800 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sahne-gok" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1f45" /><stop offset=".55" stopColor="#7a3a5c" /><stop offset="1" stopColor="#f08a5d" />
        </linearGradient>
        <radialGradient id="sahne-isik" cx=".72" cy=".86" r=".5">
          <stop offset="0" stopColor="#ffd38a" stopOpacity=".9" /><stop offset="1" stopColor="#ffd38a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sahne-gunes" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff1c9" /><stop offset="1" stopColor="#ffb25e" />
        </linearGradient>
      </defs>
      <rect width="800" height="260" fill="url(#sahne-gok)" />
      <rect width="800" height="260" fill="url(#sahne-isik)" />
      <circle cx="576" cy="214" r="58" fill="url(#sahne-gunes)" />
      <g fill="#fff4e6" opacity=".55"><circle cx="120" cy="40" r="1.6" /><circle cx="210" cy="22" r="1.2" /><circle cx="330" cy="54" r="1.4" /><circle cx="60" cy="96" r="1.1" /><circle cx="430" cy="30" r="1.2" /></g>
      <path d="M0 206 C120 170 220 196 330 180 S560 150 800 188 V260 H0Z" fill="#b8566a" opacity=".75" />
      <path d="M0 226 C150 200 260 224 400 208 S640 196 800 220 V260 H0Z" fill="#6e3253" />
      <path d="M0 246 C180 230 330 250 480 238 S700 232 800 244 V260 H0Z" fill="#3a2244" />
    </svg>
  );
}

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
      <section className="karsilama">
        <ShafakSahnesi />
        <div className="karsilama-metin">
          <p className="selam">{selam()}, {ben.adSoyad?.split(' ')[0]}</p>
          <h1>{firma.unvan}</h1>
          <p>{firma.tur === 'merkez' ? 'Merkez firma · tüm franchise ağını görüyorsunuz' : firma.tur === 'franchise' ? 'Franchise firması' : 'Bağımsız firma'}</p>
        </div>
        <nav className="kisayollar" aria-label="Hızlı işlemler">
          {KISAYOLLAR.filter((k) => !k.izin || izin(k.izin)).map((k) => (
            <button key={k.rota} type="button" onClick={() => git(k.rota)}><Ikon ad={k.ikon} boyut={22} /><span>{k.ad}</span></button>
          ))}
        </nav>
      </section>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <div className="rakamlar">
            <div><span className="rakam-ikon iyi"><Ikon ad="para" /></span><b>{tl(alacak)}</b><span>Müşterilerden alacak</span></div>
            <div><span className="rakam-ikon"><Ikon ad="satinalma" /></span><b>{tl(borc)}</b><span>Tedarikçilere borç</span></div>
            <div className={kritik.length ? 'uyari' : ''}><span className="rakam-ikon v"><Ikon ad="uyari" /></span><b>{kritik.length}</b><span>Kritik seviyedeki stok</span></div>
            <div><span className="rakam-ikon"><Ikon ad="depolar" /></span><b>{veri.depolar.length}</b><span>Depo</span></div>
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
