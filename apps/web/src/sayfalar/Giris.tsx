import { useState } from 'react';
import type { Api } from '../api/tipler';
import { hataMesaji } from '../bilesenler/ortak';
import { Logo } from '../bilesenler/Ikon';
import { ShafakSahnesi } from './Panel';

export function Giris({ api, demo, girildi }: { api: Api; demo: boolean; girildi: () => void }) {
  const [eposta, setEposta] = useState('');
  const [parola, setParola] = useState('');
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  async function gir(e: string, p: string) {
    setMesgul(true); setHata(undefined);
    try { await api.giris(e, p); girildi(); } catch (x) { setHata(hataMesaji(x)); } finally { setMesgul(false); }
  }
  return (
    <div className="giris">
      <section className="sol">
        <ShafakSahnesi />
        <Logo boyut={44} />
        <div>
          <h1>İşinize her sabah net bir bakış.</h1>
          <p>Cari, stok, depo ve raporlar tek yerde. Merkez bütün franchise ağını görür, her şube kendi verisiyle çalışır; yapay zekâ ajanları da işin yükünü alır.</p>
        </div>
        <div className="agac" aria-label="Örnek franchise yapısı">
          <div className="m"><b>Örnek Burger Gıda A.Ş.</b><small>Merkez</small></div>
          <div className="f"><span>Kadıköy Burger Ltd. Şti.</span><small>Franchise</small></div>
          <div className="f"><span>Çankaya Burger Ltd. Şti.</span><small>Franchise</small></div>
        </div>
      </section>
      <section className="sag">
        <form onSubmit={(e) => { e.preventDefault(); gir(eposta, parola); }}>
          <h2>Dawn ERP'ye giriş</h2>
          <label>E-posta<input id="eposta" type="email" autoComplete="username" required value={eposta} onChange={(e) => setEposta(e.target.value)} /></label>
          <label>Parola<input id="parola" type="password" autoComplete="current-password" required value={parola} onChange={(e) => setParola(e.target.value)} /></label>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <button className="ana" type="submit" disabled={mesgul}>{mesgul ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
          {demo && (
            <div className="hizli">
              <p className="not">Önizleme: örnek verilerle çalışır, kayıtlar yalnızca bu tarayıcıda tutulur. Bir kullanıcıyla hemen girin:</p>
              <button type="button" onClick={() => gir('merkez@ornek.test', 'demo')} disabled={mesgul}>
                Merkez yöneticisi<small>Tüm ağı görür, ortak ürün tanımlar</small>
              </button>
              <button type="button" onClick={() => gir('kadikoy@ornek.test', 'demo')} disabled={mesgul}>
                Kadıköy franchise sahibi<small>Yalnızca kendi firmasını görür</small>
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
