/**
 * Uyarılar: girilmemiş kayıtlar ve yapılmamış tanımlar, yapılmazsa neye yol açacakları ve düzeltme ekranları.
 * Kurallar @erp/ortak uyari.ts içinde; burada firmanın verisi toplanıp kurallara verilir.
 */
import { useMemo, useState } from 'react';
import {
  KDV_ORANLARI, MUHASEBE_AYAR_ALANLARI, uyarilarHesapla,
  type Uyari, type UyariAlani, type UyariGirdisi, type UyariSeviyesi,
} from '@erp/ortak';
import type { Api } from '../api/tipler';
import { Ikon } from '../bilesenler/Ikon';
import { useKalici } from '../bilesenler/ListeDuzeni';
import { OzetSerit, SayfaSerit } from '../bilesenler/ListeDuzeni';
import { Durum, bugun, useVeri } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';

const SEVIYE_ADI: Record<UyariSeviyesi, string> = { kritik: 'Kritik', uyari: 'Uyarı', bilgi: 'Bilgi' };
const GIZLI = (firmaId: string) => `erp.uyari.gizli.${firmaId}`;

/** Uyarı kurallarının ihtiyaç duyduğu veriyi toplar; yetkisi olmayan bölümler atlanır. */
export async function uyariVerisiTopla(api: Api, firmaId: string, izin: (i: string) => boolean): Promise<Uyari[]> {
  const al = async <T,>(kosul: boolean, f: () => Promise<T>, yedek: T): Promise<T> => { if (!kosul) return yedek; try { return await f(); } catch { return yedek; } };
  const [cariler, urunler, depolar, finans, cekler, siparisler, vadeliler, ayar, hesaplar, muhAyar, bekleyen, mizan] = await Promise.all([
    al(izin('cari.oku'), () => api.cariler(firmaId), []),
    al(izin('stok.oku'), () => api.urunler(firmaId), []),
    al(izin('stok.oku'), () => api.depolar(firmaId), []),
    al(izin('cari.oku'), () => api.finansHesaplari(firmaId), []),
    al(izin('cari.oku'), () => api.cekler(firmaId, { acik: true }), []),
    al(izin('siparis.oku'), () => api.siparisler(firmaId), []),
    al(izin('cari.oku'), () => api.vadeliHareketler(firmaId), []),
    al(izin('fatura.oku'), () => api.faturaAyarlari(firmaId), undefined),
    al(izin('muhasebe.oku'), () => api.muhasebeHesaplari(firmaId), undefined),
    al(izin('muhasebe.oku'), () => api.muhasebeAyari(firmaId), undefined),
    al(izin('muhasebe.oku'), () => api.muhasebeBekleyenler(firmaId), []),
    al(izin('muhasebe.oku'), () => api.mizan(firmaId, { seviye: 1 }), []),
  ]);
  let muhasebe: UyariGirdisi['muhasebe'] = null;
  if (hesaplar && muhAyar) {
    const plan = new Map(hesaplar.map((h) => [h.kod, h]));
    const yok = (k?: string) => !k || !plan.has(k);
    muhasebe = {
      hesapSayisi: hesaplar.length, otomatik: muhAyar.otomatik,
      eksikBaglantilar: MUHASEBE_AYAR_ALANLARI.filter((a) => !a.istege && yok(muhAyar.hesaplar[a.ad])).map((a) => ({ baslik: a.baslik, kod: muhAyar.hesaplar[a.ad] ?? '' })),
      eksikKdv: KDV_ORANLARI.flatMap((o) => {
        const k = muhAyar.kdv[o] ?? {};
        const alanlar: [string, string | undefined][] = o === 0 ? [['satış hesabı', k.satis]] : [['satış hesabı', k.satis], ['hesaplanan KDV', k.hesaplanan], ['indirilecek KDV', k.indirilecek]];
        return alanlar.filter(([, v]) => yok(v)).map(([alan]) => ({ oran: o, alan }));
      }),
      bekleyenler: bekleyen.map((b) => ({ no: `${b.no} (${b.aciklama})`, hata: b.hatalar.length > 0 })),
      mizanFarki: mizan.reduce((t, s) => t + s.borc - s.alacak, 0),
    };
  }
  return uyarilarHesapla({
    bugun: bugun(),
    firma: ayar ? { unvan: ayar.firma.unvan, vergiNo: ayar.firma.vergiNo, vergiDairesi: ayar.firma.vergiDairesi, adres: ayar.firma.adres, il: ayar.firma.il,
      faturaOnEki: ayar.firma.faturaOnEki, entegrator: !!ayar.entegrator } : null,
    muhasebe,
    cariler: cariler.map((c) => ({ ...c, efaturaEtiket: c.efaturaEtiket ?? null })),
    urunler: urunler.map((x) => ({ ...x, hesapTuru: x.hesapTuru })),
    depolar, finansHesaplari: finans, cekler, siparisler, vadeliler,
  });
}

/** Yan menü rozeti için gizlenmemiş kritik uyarı sayısı. */
export function useKritikUyariSayisi() {
  const { api, firmaId, izin } = useBaglam();
  const v = useVeri(() => uyariVerisiTopla(api, firmaId, izin), [firmaId]);
  let gizli: string[] = [];
  try { gizli = JSON.parse(localStorage.getItem(GIZLI(firmaId)) ?? '[]'); } catch { /* yok say */ }
  return (v.veri ?? []).filter((u) => u.seviye === 'kritik' && !gizli.includes(u.kod)).length;
}

export function Uyarilar() {
  const { api, firmaId, git, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => uyariVerisiTopla(api, firmaId, izin), [firmaId]);
  const [seviye, setSeviye] = useState<UyariSeviyesi | ''>('');
  const [alan, setAlan] = useState<UyariAlani | ''>('');
  const [gizliGoster, setGizliGoster] = useKalici('erp.uyari.gizligoster', false);
  const [gizli, setGizli] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(GIZLI(firmaId)) ?? '[]'); } catch { return []; } });
  const gizleDegis = (kod: string) => {
    const y = gizli.includes(kod) ? gizli.filter((x) => x !== kod) : [...gizli, kod];
    setGizli(y); try { localStorage.setItem(GIZLI(firmaId), JSON.stringify(y)); } catch { /* yok say */ }
  };
  const gorunen = useMemo(() => (veri ?? []).filter((u) => (gizliGoster || !gizli.includes(u.kod)) && (!seviye || u.seviye === seviye) && (!alan || u.alan === alan)), [veri, gizli, gizliGoster, seviye, alan]);
  const say = (s: UyariSeviyesi) => (veri ?? []).filter((u) => u.seviye === s && !gizli.includes(u.kod)).length;
  const alanlar = [...new Set((veri ?? []).map((u) => u.alan))];

  return (
    <>
      <SayfaSerit ikon="uyari" baslik="Uyarılar" sayi={veri && `${gorunen.length} uyarı`}>
        <button className="sade" onClick={yenile}><Ikon ad="yenile" boyut={16} />Yeniden denetle</button>
      </SayfaSerit>
      <p className="ipucu bant">Girilmemiş kayıtlar ve yapılmamış tanımlar burada toplanır. Her uyarıda yapılmazsa neye yol açacağı ve nereden düzeltileceği yazar; düzelttikçe listeden düşer.</p>
      {veri && <OzetSerit ogeler={[
        { ikon: 'uyari', ad: 'kritik', deger: say('kritik'), uyari: say('kritik') > 0 },
        { ikon: 'uyari', ad: 'uyarı', deger: say('uyari') },
        { ikon: 'not', ad: 'bilgi', deger: say('bilgi') },
        { ikon: 'kapat', ad: 'gizlenen', deger: gizli.filter((k) => veri.some((u) => u.kod === k)).length },
      ]} />}
      <div className="filtre">
        <label>Önem<select id="uy-seviye" value={seviye} onChange={(e) => setSeviye(e.target.value as UyariSeviyesi | '')}>
          <option value="">Tümü</option>{Object.entries(SEVIYE_ADI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
        <label>Alan<select id="uy-alan" value={alan} onChange={(e) => setAlan(e.target.value as UyariAlani | '')}>
          <option value="">Tümü</option>{alanlar.map((a) => <option key={a}>{a}</option>)}
        </select></label>
        <label className="kutu"><input type="checkbox" checked={gizliGoster} onChange={(e) => setGizliGoster(e.target.checked)} />Gizlenenleri de göster</label>
      </div>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && gorunen.length === 0 && <section className="panel uyari-bos"><Ikon ad="onay" boyut={28} /><p>{veri.length ? 'Seçime uyan uyarı yok.' : 'Her şey yolunda: eksik tanım ya da kayıt bulunamadı.'}</p></section>}
      <div className="uyari-listesi" id="uyari-listesi">
        {gorunen.map((u) => (
          <article key={u.kod} className={`panel uyari-kart ${u.seviye}${gizli.includes(u.kod) ? ' gizli' : ''}`} data-kod={u.kod}>
            <header>
              <span className={`uyari-seviye ${u.seviye}`}><Ikon ad={u.seviye === 'bilgi' ? 'not' : 'uyari'} boyut={16} />{SEVIYE_ADI[u.seviye]}</span>
              <span className="uyari-alan">{u.alan}</span>
              <h3>{u.baslik}</h3>
              {u.adet > 1 || u.ornekler.length > 0 ? <span className="sayac">{u.adet}</span> : null}
            </header>
            <p><b>Yapılmazsa:</b> {u.sonuc}</p>
            <p><b>Çözüm:</b> {u.cozum}</p>
            {u.ornekler.length > 0 && <ul className="uyari-ornek">
              {u.ornekler.map((o) => <li key={o.ad}>{o.rota ? <a href={`#${o.rota}`}>{o.ad}</a> : o.ad}</li>)}
              {u.adet > u.ornekler.length && <li className="soluk">ve {u.adet - u.ornekler.length} kayıt daha</li>}
            </ul>}
            <footer>
              <button className="ana" onClick={() => git(u.rota)}>Düzelt ›</button>
              <button className="sade" onClick={() => gizleDegis(u.kod)}>{gizli.includes(u.kod) ? 'Yeniden göster' : 'Gizle'}</button>
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}

/** Kenar menüde "Uyarılar" yanında gösterilen kritik uyarı sayısı. */
export function UyariRozeti() {
  const n = useKritikUyariSayisi();
  return n > 0 ? <span className="menu-rozet" title={`${n} kritik uyarı`}>{n}</span> : null;
}
