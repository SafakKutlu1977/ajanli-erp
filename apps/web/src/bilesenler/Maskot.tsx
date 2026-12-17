import { useCallback, useEffect, useRef, useState } from 'react';
import { olayDinle } from './olaylar';

/**
 * Tan Hoca: ekranda dolaşan, ipucu veren asistan karakteri.
 * Yüz ifadeleri: normal (gülümser, göz kırpar), şaşkın (hata olunca gözleri büyür),
 * mutlu (kayıt başarılı olunca). Ayarlar tarayıcıda saklanır.
 */

export type Ifade = 'normal' | 'saskin' | 'mutlu' | 'dusunuyor';
export interface MaskotAyari { gizli: boolean; dolas: boolean; sessiz: boolean }
const ANAHTAR = 'erp.maskot';
const VARSAYILAN: MaskotAyari = { gizli: false, dolas: true, sessiz: false };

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
  urunler: ['Bir ürünün kartını açmak için satırına tıklayın.', 'Stok kartında F2 kaydeder, Alt + 1…9 sekmeler arasında gezdirir.', 'Barkod üret düğmesi mağaza içi geçerli bir EAN-13 üretir.'],
  cariler: ['Cari kartta e-Fatura mükellefi işaretliyse faturayı e-Fatura olarak keserim, değilse e-Arşiv.'],
  siparisler: ['Sipariş onaylanınca sevk ya da mal kabul yapılabilir; kısmi teslim de olur.', 'Teslim edilen miktarlar "Faturala" ile tek tıkta faturaya dönüşür.'],
  faturalar: ['Fatura ayarlarından EDM ya da İzibiz bilgilerinizi girebilirsiniz.', 'Gönderilmiş faturanın durumunu "Durumu sorgula" ile yenileyin.'],
  stok: ['Transfer, iki depodaki stoğu aynı anda günceller.', 'Fire kaydı stoktan düşer ve raporda ayrıca görünür.'],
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
  const gozOlcek = saskin ? 1.4 : 1;
  const gozY = kirp && !saskin ? 0.1 : 1;
  const px = bak.x * 2.6, py = bak.y * 2;
  const goz = (cx: number) => (
    <g transform={`translate(${cx} 63) scale(${gozOlcek} ${gozOlcek * gozY}) translate(${-cx} -63)`} className="tan-goz">
      <ellipse cx={cx} cy="63" rx="7.2" ry="6.6" fill="#fff" />
      <circle cx={cx + px} cy={63 + py} r={saskin ? 3.6 : 4.4} fill="#3b82d6" />
      <circle cx={cx + px} cy={63 + py} r={saskin ? 1.6 : 2.1} fill="#14213d" />
      <circle cx={cx + px + 1.3} cy={61.6 + py} r="1.1" fill="#fff" />
    </g>
  );
  const kas = saskin ? -7 : ifade === 'dusunuyor' ? -3 : 0;
  return (
    <svg viewBox="0 0 120 150" className={`tan tan-${ifade}`} aria-hidden="true">
      {/* gölge */}
      <ellipse cx="60" cy="146" rx="34" ry="4" fill="rgb(29 23 41 / .18)" className="tan-golge" />
      <g className="tan-govde">
        {/* önlük */}
        <path d="M20 150c0-24 14-36 40-36s40 12 40 36z" fill="#f7f7fb" stroke="#d9d6e3" strokeWidth="1.5" />
        <path d="M46 116l14 22 14-22" fill="#e3e8f4" />
        <path d="M60 120l-5 6 5 20 5-20z" fill="#e8552a" />
        <path d="M46 116l-8 6 10 26M74 116l8 6-10 26" fill="none" stroke="#d9d6e3" strokeWidth="1.5" />
        <rect x="76" y="128" width="12" height="3" rx="1.5" fill="#3b82d6" />
        {/* boyun ve kulaklar */}
        <rect x="52" y="100" width="16" height="16" rx="6" fill="#e9b893" />
        <ellipse cx="28" cy="66" rx="6" ry="8" fill="#eebf9c" />
        <ellipse cx="92" cy="66" rx="6" ry="8" fill="#eebf9c" />
        {/* kafa */}
        <ellipse cx="60" cy="66" rx="31" ry="36" fill="#f6cfae" />
        {/* kır saçlar: yanlarda kabarık, tepede seyrek */}
        <g fill="#d5d8de" stroke="#b7bcc5" strokeWidth="1">
          <circle cx="27" cy="50" r="9" /><circle cx="22" cy="60" r="8" /><circle cx="25" cy="41" r="7" />
          <circle cx="93" cy="50" r="9" /><circle cx="98" cy="60" r="8" /><circle cx="95" cy="41" r="7" />
          <circle cx="36" cy="33" r="8" /><circle cx="84" cy="33" r="8" /><circle cx="47" cy="27" r="7" /><circle cx="73" cy="27" r="7" />
          <path d="M55 30c2-8 8-10 12-6-4 0-6 2-7 6zM50 31c-1-6 2-9 5-9-2 2-3 5-2 9z" />
        </g>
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
        <ellipse cx="38" cy="82" rx="6" ry="3.5" fill="#f2a38c" opacity={ifade === 'mutlu' ? 0.75 : 0.45} />
        <ellipse cx="82" cy="82" rx="6" ry="3.5" fill="#f2a38c" opacity={ifade === 'mutlu' ? 0.75 : 0.45} />
        {/* burun ve bıyık */}
        <path d="M60 68c-2 6-3 10 0 12" fill="none" stroke="#d99a77" strokeWidth="2" strokeLinecap="round" />
        <path d="M44 86c5-5 12-5 16-2 4-3 11-3 16 2-6 1-11 1-16-1-5 2-10 2-16 1z" fill="#c4c8cf" />
        {/* ağız */}
        {saskin
          ? <ellipse cx="60" cy="94" rx="5" ry="6" fill="#7a2f2a" />
          : ifade === 'mutlu'
            ? <path d="M47 90c4 10 22 10 26 0z" fill="#7a2f2a" stroke="#7a2f2a" strokeWidth="1.5" strokeLinejoin="round" />
            : ifade === 'dusunuyor'
              ? <path d="M52 94c4-2 10-1 15 1" fill="none" stroke="#7a2f2a" strokeWidth="2.4" strokeLinecap="round" />
              : <path d="M49 91c5 6 17 6 22 0" fill="none" stroke="#7a2f2a" strokeWidth="2.6" strokeLinecap="round" />}
        {ifade === 'mutlu' && <path d="M50 91h20" stroke="#fff" strokeWidth="2.2" />}
      </g>
    </svg>
  );
}

const BOYUT = () => (dar() ? 84 : 120);
// Sağ alt köşe; kaydet çubuğu gibi yapışkan düğmelerin üstünde durur.
const evKonumu = () => ({ x: innerWidth - BOYUT() - (dar() ? 10 : 24), y: innerHeight - BOYUT() * 1.25 - (dar() ? 84 : 96) });

export function Maskot({ sayfa, asistanaGit }: { sayfa: string; asistanaGit: () => void }) {
  const [ayar, ayarla] = useMaskotAyari();
  const [ifade, setIfade] = useState<Ifade>('normal');
  const [kirp, setKirp] = useState(false);
  const [bak, setBak] = useState({ x: 0, y: 0 });
  const [balon, setBalon] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [konum, setKonum] = useState(evKonumu);
  const [yuruyor, setYuruyor] = useState(false);
  const [surukle, setSurukle] = useState(false);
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
      t = window.setTimeout(() => { setKirp(true); setTimeout(() => setKirp(false), 140); dongu(); }, 2500 + Math.random() * 3500);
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
      if (o.tur === 'hata') { yuzYap('saskin', 3200); soyle(`Hımm, bir terslik var: ${o.mesaj}`, 7000, true); }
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

  // Sayfa değişince ara sıra ipucu
  const ilk = useRef(true);
  useEffect(() => {
    if (ilk.current) {
      ilk.current = false;
      const t = setTimeout(() => soyle('Merhaba, ben Tan Hoca! Takıldığınız yerde ipucu veririm. Üzerime tıklayarak ayarlarımı açabilirsiniz.', 8000), 900);
      return () => clearTimeout(t);
    }
    if (Math.random() < 0.35 && IPUCLARI[sayfa]) {
      const t = setTimeout(() => { yuzYap('dusunuyor', 1200); soyle(rastgele(IPUCLARI[sayfa])); }, 1500);
      return () => clearTimeout(t);
    }
  }, [sayfa, soyle, yuzYap]);

  // Ekranda dolaşma
  useEffect(() => {
    if (!ayar.dolas || ayar.gizli || azHareket() || dar()) return;
    let t: number, donus: number;
    const planla = () => {
      t = window.setTimeout(() => {
        if (menu || surukle || document.querySelector('dialog[open]')) return planla();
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

  if (ayar.gizli) return null;
  const sagda = konum.x > innerWidth / 2;
  const s = BOYUT();
  return (
    <div ref={kok} className={`maskot ${yuruyor ? 'yuruyor' : ''} ${surukle ? 'surukleniyor' : ''} ${sagda ? 'sagda' : 'solda'}`}
      style={{ transform: `translate(${konum.x}px, ${konum.y}px)`, width: s }}>
      {balon && !menu && (
        <div className="maskot-balon" role="status" aria-live="polite">
          {balon}
          <button className="balon-kapat" aria-label="Kapat" onClick={() => setBalon(undefined)}>×</button>
        </div>
      )}
      {menu && (
        <div className="maskot-menu" role="menu" aria-label="Tan Hoca">
          <b>Tan Hoca</b>
          <button role="menuitem" onClick={() => { setMenu(false); yuzYap('dusunuyor', 1200); soyle(rastgele([...(IPUCLARI[sayfa] ?? []), ...GENEL]), 7000, true); }}>💡 Bir ipucu ver</button>
          <button role="menuitem" onClick={() => { setMenu(false); asistanaGit(); }}>✨ Asistana soru sor</button>
          <label className="kutu"><input type="checkbox" checked={ayar.dolas} onChange={(e) => { ayarla({ dolas: e.target.checked }); if (!e.target.checked) setKonum(ev.current ?? evKonumu()); }} /> Ekranda dolaşsın</label>
          <label className="kutu"><input type="checkbox" checked={!ayar.sessiz} onChange={(e) => ayarla({ sessiz: !e.target.checked })} /> İpucu balonları</label>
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
