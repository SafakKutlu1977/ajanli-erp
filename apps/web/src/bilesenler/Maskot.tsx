import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { olayDinle } from './olaylar';
import { EKRANLAR } from './ekranBilgileri';

/**
 * Tan Hoca: ekranda dolaşan, ipucu veren asistan karakteri.
 * Yüz ifadeleri: normal (gülümser, göz kırpar), şaşkın (hata olunca gözleri büyür),
 * mutlu (kayıt başarılı olunca). Ayarlar tarayıcıda saklanır.
 */

export type Ifade = 'normal' | 'saskin' | 'mutlu' | 'dusunuyor';
export interface MaskotAyari { gizli: boolean; dolas: boolean; sessiz: boolean; tanitim: boolean }
const ANAHTAR = 'erp.maskot';
const VARSAYILAN: MaskotAyari = { gizli: false, dolas: true, sessiz: false, tanitim: true };
const GORULEN = 'erp.maskot.gorulen';
const gorulenler = (): string[] => { try { return JSON.parse(localStorage.getItem(GORULEN) ?? '[]'); } catch { return []; } };
const gorulduYap = (e: string) => { try { localStorage.setItem(GORULEN, JSON.stringify([...new Set([...gorulenler(), e])])); } catch { /* yok say */ } };

export function maskotAyari(): MaskotAyari {
  try { return { ...VARSAYILAN, ...JSON.parse(localStorage.getItem(ANAHTAR) ?? '{}') }; } catch { return VARSAYILAN; }
}
export function maskotAyariYaz(a: MaskotAyari) {
  try { localStorage.setItem(ANAHTAR, JSON.stringify(a)); } catch { /* yok say */ }
  dispatchEvent(new Event('erp:maskot-ayar'));
}
export function useMaskotAyari(): [MaskotAyari, (a: Partial<MaskotAyari>) => void] {
  const [a, setA] = useState(maskotAyari);
  useEffect(() => {
    const d = () => setA(maskotAyari());
    addEventListener('erp:maskot-ayar', d);
    return () => removeEventListener('erp:maskot-ayar', d);
  }, []);
  return [a, (y) => maskotAyariYaz({ ...maskotAyari(), ...y })];
}

const IPUCLARI: Record<string, string[]> = {
  panel: ['Günaydın! Kritik stokları Özet ekranında kırmızıyla gösteriyorum.', 'Asistan ekranına "bu hafta en çok ne sattık?" diye sorabilirsiniz.'],
  stok: ['Stok kartını açmak için satırına tıklayın.', 'Stok kartında F2 kaydeder, Alt + 1…9 sekmeler arasında gezdirir.', 'Transfer, iki depodaki stoğu aynı anda günceller.', 'Fire kaydı stoktan düşer ve raporda ayrıca görünür.'],
  urunler: ['Bir ürünün kartını açmak için satırına tıklayın.', 'Stok kartında F2 kaydeder, Alt + 1…9 sekmeler arasında gezdirir.', 'Barkod üret düğmesi mağaza içi geçerli bir EAN-13 üretir.'],
  cariler: ['Cari kartta e-Fatura mükellefi işaretliyse faturayı e-Fatura olarak keserim, değilse e-Arşiv.'],
  siparisler: ['Sipariş onaylanınca sevk ya da mal kabul yapılabilir; kısmi teslim de olur.', 'Teslim edilen miktarlar "Faturala" ile tek tıkta faturaya dönüşür.'],
  faturalar: ['Fatura ayarlarından EDM ya da İzibiz bilgilerinizi girebilirsiniz.', 'Gönderilmiş faturanın durumunu "Durumu sorgula" ile yenileyin.'],
  depolar: ['Depo bazında asgari stok ve rafı ürün kartının Depolar sekmesinden girersiniz.'],
  raporlar: ['Alanları sürükleyip satır, sütun ve değer kutularına bırakın; rapor anında oluşur.', 'Beğendiğiniz raporu kaydedip ağ genelinde paylaşabilirsiniz.'],
  aktarim: ['Logo ya da Mikro\'dan aldığınız Excel dosyasını sürükleyin, sütunları ben eşleştiririm.'],
  asistan: ['Bana Türkçe soru sorun: "Kadıköy\'de kritik stoklar neler?" gibi.'],
};
const GENEL = ['Beni sürükleyip istediğiniz yere taşıyabilirsiniz.', 'Üzerime tıklarsanız ayarlarımı açarım; isterseniz beni gizleyebilirsiniz.', 'Ctrl + F ile tablolarda hızlıca arama yapabilirsiniz.'];

const rastgele = <T,>(d: T[]) => d[Math.floor(Math.random() * d.length)];
const azHareket = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const dar = () => innerWidth < 700;

/** Karakterin çizimi. `bak` gözbebeklerinin yönü (-1…1). */
export function TanHoca({ ifade, kirp, bak }: { ifade: Ifade; kirp: boolean; bak: { x: number; y: number } }) {
  const saskin = ifade === 'saskin';
  const gozOlcek = saskin ? 1.35 : 1;
  const kapali = kirp && !saskin;
  const px = bak.x * 2.4, py = bak.y * 1.8;
  const goz = (cx: number) => kapali
    // Kırpışta göz, gülen bir yay olarak kapanır.
    ? <path key={cx} d={`M${cx - 7} 63.5q7 5.5 14 0`} fill="none" stroke="#2f2840" strokeWidth="2.4" strokeLinecap="round" />
    : (
      <g key={cx} transform={`translate(${cx} 63) scale(${gozOlcek}) translate(${-cx} -63)`} className="tan-goz">
        <ellipse cx={cx} cy="63" rx="8.2" ry="7.8" fill="#fff" />
        <circle cx={cx + px} cy={63.5 + py} r={saskin ? 4 : 5.3} fill="#3b82d6" />
        <circle cx={cx + px} cy={63.5 + py} r={saskin ? 4 : 5.3} fill="none" stroke="#2563b0" strokeWidth=".8" />
        <circle cx={cx + px} cy={63.5 + py} r={saskin ? 1.7 : 2.6} fill="#14213d" />
        <circle cx={cx + px + 1.7} cy={61.6 + py} r="1.6" fill="#fff" />
        <circle cx={cx + px - 1.6} cy={65.4 + py} r=".8" fill="#fff" opacity=".9" />
      </g>
    );
  const kas = saskin ? -7 : ifade === 'dusunuyor' ? -3 : 0;
  const kimlik = `tan${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg viewBox="0 0 120 150" className={`tan tan-${ifade}`} aria-hidden="true">
      {/* gölge */}
      <ellipse cx="60" cy="146" rx="34" ry="4" fill="rgb(29 23 41 / .18)" className="tan-golge" />
      <defs>
        <pattern id={`${kimlik}-ekose`} width="10" height="10" patternUnits="userSpaceOnUse">
          <rect width="10" height="10" fill="#2f5f9e" />
          <rect width="10" height="4" fill="rgb(255 255 255 / .22)" />
          <rect width="4" height="10" fill="rgb(255 255 255 / .22)" />
          <rect x="7" width="1.2" height="10" fill="rgb(232 85 42 / .75)" />
          <rect y="7" width="10" height="1.2" fill="rgb(232 85 42 / .75)" />
        </pattern>
        <pattern id={`${kimlik}-sakal`} width="2.6" height="2.6" patternUnits="userSpaceOnUse">
          <circle cx="1.3" cy="1.3" r=".45" fill="#2a2427" />
        </pattern>
      </defs>
      <g className="tan-govde">
        {/* kareli gömlek */}
        <path d="M20 150c0-24 14-36 40-36s40 12 40 36z" fill={`url(#${kimlik}-ekose)`} stroke="#264d80" strokeWidth="1.5" />
        <path d="M50 114l10 16 10-16z" fill="#e9b893" />
        <path d="M60 130v20" stroke="#264d80" strokeWidth="1.4" />
        <circle cx="62.5" cy="136" r="1.1" fill="#f4f1ea" /><circle cx="62.5" cy="144" r="1.1" fill="#f4f1ea" />
        <path d="M49 112l11 18-14-6-4-10zM71 112l-11 18 14-6 4-10z" fill={`url(#${kimlik}-ekose)`} stroke="#264d80" strokeWidth="1.3" strokeLinejoin="round" />
        <rect x="72" y="131" width="13" height="10" rx="1.5" fill="none" stroke="#264d80" strokeWidth="1.2" />
        <rect x="75" y="127" width="2.2" height="8" rx="1" fill="#ffb648" />
        {/* boyun ve kulaklar */}
        <rect x="52" y="100" width="16" height="16" rx="6" fill="#e9b893" />
        <ellipse cx="28" cy="66" rx="6" ry="8" fill="#eebf9c" />
        <ellipse cx="92" cy="66" rx="6" ry="8" fill="#eebf9c" />
        {/* kafa */}
        <ellipse cx="60" cy="66" rx="31" ry="36" fill="#f6cfae" />
        {/* kirli sakal: çene, yanaklar ve üst dudak */}
        <path d="M31 72c1 18 12 31 29 31s28-13 29-31c-4 9-9 14-14 15-4-5-9-6-15-6s-11 1-15 6c-5-1-10-6-14-15z" fill={`url(#${kimlik}-sakal)`} opacity=".6" />
        <path d="M31 72c1 18 12 31 29 31s28-13 29-31c-4 9-9 14-14 15-4-5-9-6-15-6s-11 1-15 6c-5-1-10-6-14-15z" fill="#3b3538" opacity=".32" />
        {/* düz kır saç: yandan ayrılmış, alına düşen perçem */}
        <path d="M29 66c-3-26 9-42 31-42s35 16 31 42l-3.5 1c0-11-3-19-8-25-9 7-25 10-41 6-3 6-5 11-5 18z" fill="#cfd3d9" stroke="#aeb4bd" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M38 33c10-6 30-8 44 2M44 29c8 3 16 9 22 17M33 42c1 7 2 14 1.5 22M87 44c2 7 2 13 1.5 21" fill="none" stroke="#b3b9c1" strokeWidth="1.1" strokeLinecap="round" />
        <path d="M45 26c-3 4-4 9-3 14" fill="none" stroke="#eef0f3" strokeWidth="1.4" strokeLinecap="round" />
        {/* kaşlar */}
        <g fill="#aab0ba" className="tan-kas" style={{ transform: `translateY(${kas}px)` }}>
          <path d="M37 50c4-4 10-5 15-3l-1 3c-4-1-9 0-12 2z" />
          <path d="M83 50c-4-4-10-5-15-3l1 3c4-1 9 0 12 2z" />
        </g>
        {goz(46)}{goz(74)}
        {/* gözlük */}
        <g fill="rgb(255 255 255 / .18)" stroke="#2f2840" strokeWidth="2.6">
          <circle cx="46" cy="63" r="12" /><circle cx="74" cy="63" r="12" />
          <path d="M58 62c1.4-1.6 2.6-1.6 4 0M34 61l-6-2M86 61l6-2" fill="none" />
        </g>
        {/* yanaklar */}
        <ellipse cx="37" cy="80" rx="7" ry="4.2" fill="#f59a86" opacity={ifade === 'mutlu' ? 0.8 : 0.6} />
        <ellipse cx="83" cy="80" rx="7" ry="4.2" fill="#f59a86" opacity={ifade === 'mutlu' ? 0.8 : 0.6} />
        {/* burun ve üst dudak */}
        <ellipse cx="60" cy="77" rx="3.6" ry="2.7" fill="#eaa985" />
        <ellipse cx="59" cy="76.2" rx="1.2" ry=".8" fill="#fff" opacity=".5" />
        <path d="M46 86c5-4 10-4 14-2 4-2 9-2 14 2-5 2-9 2-14 1-5 1-9 1-14-1z" fill={`url(#${kimlik}-sakal)`} />
        {/* ağız */}
        {saskin
          ? <ellipse cx="60" cy="94" rx="5" ry="6" fill="#7a2f2a" />
          : ifade === 'mutlu'
            ? <path d="M47 90c4 10 22 10 26 0z" fill="#7a2f2a" stroke="#7a2f2a" strokeWidth="1.5" strokeLinejoin="round" />
            : ifade === 'dusunuyor'
              ? <path d="M52 94c4-2 10-1 15 1" fill="none" stroke="#7a2f2a" strokeWidth="2.4" strokeLinecap="round" />
              : <path d="M48 89.5c5 7.5 19 7.5 24 0" fill="none" stroke="#7a2f2a" strokeWidth="2.6" strokeLinecap="round" />}
        {ifade === 'mutlu' && <path d="M50 91h20" stroke="#fff" strokeWidth="2.2" />}
      </g>
    </svg>
  );
}

const BOYUT = () => (dar() ? 84 : 120);
// Sağ alt köşe; kaydet çubuğu gibi yapışkan düğmelerin üstünde durur.
const evKonumu = () => ({ x: innerWidth - BOYUT() - (dar() ? 10 : 24), y: innerHeight - BOYUT() * 1.25 - (dar() ? 84 : 96) });

export function Maskot({ sayfa, ekran, asistanaGit }: { sayfa: string; ekran: string; asistanaGit: () => void }) {
  const [ayar, ayarla] = useMaskotAyari();
  const [ifade, setIfade] = useState<Ifade>('normal');
  const [kirp, setKirp] = useState(false);
  const [bak, setBak] = useState({ x: 0, y: 0 });
  const [balon, setBalon] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [konum, setKonum] = useState(evKonumu);
  const [yuruyor, setYuruyor] = useState(false);
  const [surukle, setSurukle] = useState(false);
  const [tur, setTur] = useState<{ ekran: string; adim: number } | null>(null);
  const turAcik = useRef(false);
  turAcik.current = !!tur;
  const ev = useRef<{ x: number; y: number } | null>(null); // kullanıcının taşıdığı yer
  const kok = useRef<HTMLDivElement>(null);
  const ifadeZaman = useRef<number>();
  const balonZaman = useRef<number>();

  const soyle = useCallback((m: string, sure = 6000, zorla = false) => {
    if (maskotAyari().sessiz && !zorla) return;
    setBalon(m);
    clearTimeout(balonZaman.current);
    balonZaman.current = window.setTimeout(() => setBalon(undefined), sure);
  }, []);
  const yuzYap = useCallback((i: Ifade, sure = 2600) => {
    setIfade(i);
    clearTimeout(ifadeZaman.current);
    ifadeZaman.current = window.setTimeout(() => setIfade('normal'), sure);
  }, []);

  // Göz kırpma
  useEffect(() => {
    let t: number;
    const dongu = () => {
      t = window.setTimeout(() => {
        const kirpis = (sonra?: () => void) => { setKirp(true); setTimeout(() => { setKirp(false); sonra?.(); }, 170); };
        // Ara sıra art arda iki kez kırpar.
        kirpis(Math.random() < 0.3 ? () => setTimeout(() => kirpis(), 160) : undefined);
        dongu();
      }, 2000 + Math.random() * 2800);
    };
    dongu();
    return () => clearTimeout(t);
  }, []);

  // Gözler fareyi izler
  useEffect(() => {
    let istek = 0;
    const izle = (e: PointerEvent) => {
      cancelAnimationFrame(istek);
      istek = requestAnimationFrame(() => {
        const r = kok.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.42);
        const u = Math.hypot(dx, dy) || 1;
        setBak({ x: dx / Math.max(u, 120), y: dy / Math.max(u, 120) });
      });
    };
    addEventListener('pointermove', izle);
    return () => removeEventListener('pointermove', izle);
  }, []);

  // Hata, başarı ve eksik form alanlarına tepki
  useEffect(() => {
    const kapat = olayDinle((o) => {
      if (o.tur === 'hata') { setTur(null); yuzYap('saskin', 3200); soyle(`Hımm, bir terslik var: ${o.mesaj}`, 7000, true); }
      else { yuzYap('mutlu', 2200); if (Math.random() < 0.5) soyle(rastgele(['Harika, kaydettim!', 'Tamamdır, işlendi.', 'Güzel iş!']), 2500); }
    });
    const eksik = (e: Event) => {
      const el = e.target as HTMLInputElement;
      const ad = el.closest('label')?.firstChild?.textContent?.trim();
      yuzYap('saskin', 3000);
      soyle(ad ? `"${ad}" alanı eksik ya da hatalı görünüyor.` : 'Bir alan eksik ya da hatalı görünüyor.', 5000, true);
    };
    document.addEventListener('invalid', eksik, true);
    return () => { kapat(); document.removeEventListener('invalid', eksik, true); };
  }, [soyle, yuzYap]);

  // Ekran tanıtımı: ilk ziyarette kendiliğinden, menüden istendiğinde yeniden.
  const turuBitir = useCallback(() => {
    setTur((t) => { if (t) gorulduYap(t.ekran); return null; });
  }, []);
  useEffect(() => {
    setTur(null);
    if (!maskotAyari().tanitim || maskotAyari().gizli || !EKRANLAR[ekran] || gorulenler().includes(ekran)) return;
    const t = setTimeout(() => { setBalon(undefined); setTur({ ekran, adim: 0 }); yuzYap('mutlu', 1200); }, 1100);
    return () => clearTimeout(t);
  }, [ekran, yuzYap]);
  // Adımın hedef öğesini vurgula
  useEffect(() => {
    if (!tur) return;
    const hedef = EKRANLAR[tur.ekran]?.adimlar[tur.adim]?.hedef;
    const el = hedef ? document.querySelector<HTMLElement>(hedef) : null;
    if (!el) return;
    el.classList.add('tan-vurgu');
    el.scrollIntoView({ block: 'nearest', behavior: azHareket() ? 'auto' : 'smooth' });
    return () => el.classList.remove('tan-vurgu');
  }, [tur]);

  // Sayfa değişince ara sıra ipucu
  const ilk = useRef(true);
  useEffect(() => {
    if (ilk.current) {
      ilk.current = false;
      if (maskotAyari().tanitim && EKRANLAR[ekran] && !gorulenler().includes(ekran)) return;
      const t = setTimeout(() => soyle('Merhaba, ben Tan Hoca! Takıldığınız yerde ipucu veririm. Üzerime tıklayarak ayarlarımı açabilirsiniz.', 8000), 900);
      return () => clearTimeout(t);
    }
    if (Math.random() < 0.35 && IPUCLARI[sayfa] && (gorulenler().includes(ekran) || !maskotAyari().tanitim)) {
      const t = setTimeout(() => { yuzYap('dusunuyor', 1200); soyle(rastgele(IPUCLARI[sayfa])); }, 1500);
      return () => clearTimeout(t);
    }
  }, [sayfa, soyle, yuzYap]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ekranda dolaşma
  useEffect(() => {
    if (!ayar.dolas || ayar.gizli || azHareket() || dar()) return;
    let t: number, donus: number;
    const planla = () => {
      t = window.setTimeout(() => {
        if (menu || surukle || turAcik.current || document.querySelector('dialog[open]')) return planla();
        const b = BOYUT();
        const hedef = { x: 20 + Math.random() * (innerWidth - b - 60), y: innerHeight * 0.35 + Math.random() * (innerHeight * 0.65 - b * 1.3 - 20) };
        setYuruyor(true); setKonum(hedef);
        donus = window.setTimeout(() => {
          setYuruyor(false);
          if (Math.random() < 0.6) soyle(rastgele([...(IPUCLARI[sayfa] ?? []), ...GENEL]));
          donus = window.setTimeout(() => { setYuruyor(true); setKonum(ev.current ?? evKonumu()); setTimeout(() => setYuruyor(false), 3200); }, 9000);
        }, 3200);
        planla();
      }, 45000 + Math.random() * 45000);
    };
    planla();
    return () => { clearTimeout(t); clearTimeout(donus); };
  }, [ayar.dolas, ayar.gizli, menu, surukle, sayfa, soyle]);

  // Pencere boyutu değişince ekrana sığdır
  useEffect(() => {
    const sigdir = () => setKonum((k) => {
      const b = BOYUT();
      return ev.current ? { x: Math.min(k.x, innerWidth - b - 8), y: Math.min(k.y, innerHeight - b * 1.25 - 8) } : evKonumu();
    });
    addEventListener('resize', sigdir);
    return () => removeEventListener('resize', sigdir);
  }, []);

  // Sürükleme
  const basla = useRef<{ x: number; y: number; kx: number; ky: number; tasindi: boolean } | null>(null);
  const bas = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    basla.current = { x: e.clientX, y: e.clientY, kx: konum.x, ky: konum.y, tasindi: false };
  };
  const tasi = (e: React.PointerEvent) => {
    const b = basla.current;
    if (!b) return;
    const dx = e.clientX - b.x, dy = e.clientY - b.y;
    if (!b.tasindi && Math.hypot(dx, dy) < 6) return;
    if (!b.tasindi) { b.tasindi = true; setSurukle(true); setMenu(false); }
    const s = BOYUT();
    setKonum({ x: Math.max(4, Math.min(innerWidth - s - 4, b.kx + dx)), y: Math.max(4, Math.min(innerHeight - s * 1.25 - 4, b.ky + dy)) });
  };
  const birak = () => {
    const b = basla.current;
    basla.current = null;
    if (!b) return;
    if (b.tasindi) { setSurukle(false); ev.current = { ...konum }; yuzYap('mutlu', 1200); }
    else { setMenu((m) => !m); setBalon(undefined); }
  };

  // Menü dışına tıklanınca ve Esc ile kapanır
  useEffect(() => {
    if (!menu) return;
    const d = (e: PointerEvent) => { if (!kok.current?.contains(e.target as Node)) setMenu(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(false); } };
    addEventListener('pointerdown', d); addEventListener('keydown', k, true);
    return () => { removeEventListener('pointerdown', d); removeEventListener('keydown', k, true); };
  }, [menu]);

  // Esc tanıtımı kapatır
  useEffect(() => {
    if (!tur) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); turuBitir(); } };
    addEventListener('keydown', k, true);
    return () => removeEventListener('keydown', k, true);
  }, [tur, turuBitir]);

  if (ayar.gizli) return null;
  const sagda = konum.x > innerWidth / 2;
  const s = BOYUT();
  return (
    <div ref={kok} className={`maskot ${yuruyor ? 'yuruyor' : ''} ${surukle ? 'surukleniyor' : ''} ${sagda ? 'sagda' : 'solda'}`}
      style={{ transform: `translate(${konum.x}px, ${konum.y}px)`, width: s }}>
      {tur && !menu && (() => {
        const b = EKRANLAR[tur.ekran];
        const son = tur.adim === b.adimlar.length - 1;
        return (
          <div className="maskot-balon tanitim" role="dialog" aria-label={`${b.baslik} ekranı tanıtımı`}>
            <div className="tanitim-ust"><b>{b.baslik}</b><span>{tur.adim + 1} / {b.adimlar.length}</span></div>
            <p>{b.adimlar[tur.adim].metin}</p>
            <div className="tanitim-dugmeler">
              <button className="sade" onClick={turuBitir}>Geç</button>
              {tur.adim > 0 && <button onClick={() => setTur({ ...tur, adim: tur.adim - 1 })}>Geri</button>}
              <button className="ana" autoFocus onClick={() => (son ? (turuBitir(), yuzYap('mutlu', 1500)) : setTur({ ...tur, adim: tur.adim + 1 }))}>{son ? 'Anladım' : 'İleri'}</button>
            </div>
          </div>
        );
      })()}
      {balon && !menu && !tur && (
        <div className="maskot-balon" role="status" aria-live="polite">
          {balon}
          <button className="balon-kapat" aria-label="Kapat" onClick={() => setBalon(undefined)}>×</button>
        </div>
      )}
      {menu && (
        <div className="maskot-menu" role="menu" aria-label="Tan Hoca">
          <b>Tan Hoca</b>
          <button role="menuitem" onClick={() => { setMenu(false); yuzYap('dusunuyor', 1200); soyle(rastgele([...(IPUCLARI[sayfa] ?? []), ...GENEL]), 7000, true); }}>💡 Bir ipucu ver</button>
          {EKRANLAR[ekran] && <button role="menuitem" onClick={() => { setMenu(false); setBalon(undefined); setTur({ ekran, adim: 0 }); }}>📖 Bu ekranı anlat</button>}
          <button role="menuitem" onClick={() => { setMenu(false); asistanaGit(); }}>✨ Asistana soru sor</button>
          <label className="kutu"><input type="checkbox" checked={ayar.dolas} onChange={(e) => { ayarla({ dolas: e.target.checked }); if (!e.target.checked) setKonum(ev.current ?? evKonumu()); }} /> Ekranda dolaşsın</label>
          <label className="kutu"><input type="checkbox" checked={!ayar.sessiz} onChange={(e) => ayarla({ sessiz: !e.target.checked })} /> İpucu balonları</label>
          <label className="kutu"><input type="checkbox" checked={ayar.tanitim} onChange={(e) => ayarla({ tanitim: e.target.checked })} /> Yeni ekranları tanıtsın</label>
          <button role="menuitem" className="tehlike" onClick={() => { setMenu(false); ayarla({ gizli: true }); }}>Asistanı kaldır</button>
          <small>Geri getirmek için sol menüdeki "Tan Hoca'yı göster"e tıklayın.</small>
        </div>
      )}
      <button className="maskot-karakter" aria-label="Tan Hoca, asistan menüsü" aria-expanded={menu}
        onPointerDown={bas} onPointerMove={tasi} onPointerUp={birak} onPointerCancel={() => { basla.current = null; setSurukle(false); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMenu((m) => !m); } }}>
        <TanHoca ifade={ifade} kirp={kirp} bak={bak} />
      </button>
    </div>
  );
}
