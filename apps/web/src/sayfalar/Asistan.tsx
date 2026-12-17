import { Ikon } from '../bilesenler/Ikon';
import { useEffect, useRef, useState } from 'react';
import { useBaglam } from '../baglam';
import { Baslik, hataMesaji, miktar } from '../bilesenler/ortak';
import type { AjanYaniti } from '../api/tipler';

interface Konusma { soru: string; yanit?: AjanYaniti; hata?: string }

const ORNEKLER = [
  'Hangi ürünler kritik seviyede, ne kadar sipariş vermeliyim?',
  'Ürün bazında fire raporu hazırla',
  'Son 30 günün günlük stok çıkışını grafikle göster',
  'Cari bakiyelerini büyükten küçüğe sırala',
];

const AJAN_ADLARI: Record<string, string> = { orkestrator: 'Asistan', raporlama: 'Raporlama ajanı', stok: 'Stok ajanı' };
const ARAC_ADLARI: Record<string, string> = {
  raporlama_ajani: 'Raporlama ajanına devretti', stok_ajani: 'Stok ajanına devretti', alan_degerleri: 'Alan değerlerine baktı',
  rapor_dene: 'Raporu denedi', rapor_onerisi_sun: 'Rapor önerisi hazırladı', kritik_stoklar: 'Kritik stokları listeledi',
  stok_ara: 'Stok aradı', tuketim_ozeti: 'Tüketimi özetledi',
};

/** Rapor tasarımcısı açılınca bu anahtardaki öneriyi yükler. */
export const AJAN_RAPOR_ANAHTARI = 'erp.ajan.rapor';

export function Asistan() {
  const { api, git } = useBaglam();
  const [mesaj, setMesaj] = useState('');
  const [konusmalar, setKonusmalar] = useState<Konusma[]>(() => {
    try { return JSON.parse(sessionStorage.getItem('erp.asistan') ?? '[]'); } catch { return []; }
  });
  const [bekliyor, setBekliyor] = useState(false);
  const son = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem('erp.asistan', JSON.stringify(konusmalar.slice(-20))); } catch { /* yok say */ }
    son.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [konusmalar]);

  const sor = async (soru: string) => {
    soru = soru.trim();
    if (!soru || bekliyor) return;
    setMesaj('');
    setBekliyor(true);
    setKonusmalar((k) => [...k, { soru }]);
    let sonuc: Konusma;
    try { sonuc = { soru, yanit: await api.ajanSor(soru) }; } catch (e) { sonuc = { soru, hata: hataMesaji(e) }; }
    setKonusmalar((k) => [...k.slice(0, -1), sonuc]);
    setBekliyor(false);
  };

  const raporuAc = (y: AjanYaniti) => {
    try { sessionStorage.setItem(AJAN_RAPOR_ANAHTARI, JSON.stringify(y.raporOnerisi)); } catch { /* yok say */ }
    git('raporlar');
  };

  return (
    <>
      <Baslik ikon="asistan" baslik="Asistan" aciklama="Ne istediğinizi yazın; asistan işi raporlama ya da stok ajanına verir. Ajanlar yalnızca sizin görebildiğiniz verilere bakar ve kayıt değiştirmez.">
        {konusmalar.length > 0 && <button className="sade" onClick={() => setKonusmalar([])}>Konuşmayı temizle</button>}
      </Baslik>

      <div className="sohbet">
        {konusmalar.length === 0 && (
          <section className="panel">
            <h2>Örnek sorular</h2>
            <div className="ornekler">
              {ORNEKLER.map((o) => <button key={o} type="button" onClick={() => sor(o)}>{o}</button>)}
            </div>
          </section>
        )}
        {konusmalar.map((k, i) => (
          <div key={i} className="tur">
            <p className="soru">{k.soru}</p>
            {!k.yanit && !k.hata && <p className="yanit bos" aria-live="polite">Ajanlar çalışıyor…</p>}
            {k.hata && <div className="hata" role="alert">{k.hata}</div>}
            {k.yanit && <Yanit y={k.yanit} raporuAc={() => raporuAc(k.yanit!)} />}
          </div>
        ))}
        <div ref={son} />
      </div>

      <form className="soru-kutusu" onSubmit={(e) => { e.preventDefault(); sor(mesaj); }}>
        <textarea id="asistan-mesaj" aria-label="Asistana mesaj" rows={2} maxLength={4000} value={mesaj} placeholder="Örneğin: Kadıköy deposunda patates ne zaman biter?"
          onChange={(e) => setMesaj(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sor(mesaj); } }} />
        <button className="ana" disabled={bekliyor || !mesaj.trim()}><Ikon ad="gonder" />{bekliyor ? 'Çalışıyor…' : 'Gönder'}</button>
      </form>
    </>
  );
}

function Yanit({ y, raporuAc }: { y: AjanYaniti; raporuAc: () => void }) {
  return (
    <div className="yanit">
      {y.onizleme && <p className="not">Önizleme: burada gerçek ajan çalışmaz, isteğiniz anahtar kelimelerle eşleştirildi. Kurulu sistemde bu yanıtı Claude üretir.</p>}
      <p className="metin">{y.yanit}</p>
      {y.stokUyarilari && y.stokUyarilari.length > 0 && (
        <div className="scroll"><table>
          <thead><tr><th>Ürün</th><th>Depo</th><th className="s">Mevcut</th><th className="s">Kritik</th></tr></thead>
          <tbody>{y.stokUyarilari.map((u) => (
            <tr key={u.firma + u.depo + u.urunKodu}>
              <td>{u.urun} <span className="kod">{u.urunKodu}</span></td><td>{u.depo}</td>
              <td className="s eksi">{miktar(u.miktar)} {u.birim}</td><td className="s">{miktar(u.kritikStok)}</td>
            </tr>))}</tbody>
        </table></div>
      )}
      {y.raporOnerisi && (
        <div className="oneri">
          <div><b>{y.raporOnerisi.baslik}</b><span>{y.raporOnerisi.aciklama}</span></div>
          <button className="ana" onClick={raporuAc}><Ikon ad="rapor" />Rapor tasarımcısında aç</button>
        </div>
      )}
      {y.adimlar.length > 0 && (
        <details>
          <summary>Ajan adımları ({y.adimlar.length})</summary>
          <ol className="adimlar">
            {y.adimlar.map((a, i) => (
              <li key={i} className={a.hata ? 'eksi' : ''}>
                <span className="etiket">{AJAN_ADLARI[a.ajan] ?? a.ajan}</span>{' '}
                {a.tur === 'arac' ? (ARAC_ADLARI[a.ad!] ?? a.ad) : a.tur === 'alt_ajan' ? 'Görevi aldı' : 'Yanıtladı'}
                {a.hata && ` (hata: ${a.ozet})`}
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
