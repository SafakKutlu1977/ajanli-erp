import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { olayDinle } from './olaylar';
import { EKRANLAR } from './ekranBilgileri';

/**
 * Dawn: ekranda dolaşan, ipucu veren asistan karakteri (kel, sakallı, mavi tişörtlü).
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
  stok: ['Bir satırı seçip soldaki İşlemler panelinden işlem yapın; çift tık kartı açar.', 'Stok kartında F2 kaydeder, Alt + 1…9 sekmeler arasında gezdirir.', 'Transfer, iki depodaki stoğu aynı anda günceller.', 'Fire kaydı stoktan düşer ve raporda ayrıca görünür.'],
  urunler: ['Satırı seçin, F4 ya da çift tık kartı açar; F6 kopyalar.', 'Stok kartında F2 kaydeder, Alt + 1…9 sekmeler arasında gezdirir.', 'Barkod üret düğmesi mağaza içi geçerli bir EAN-13 üretir.'],
  muhasebe: ['Faturalar, tahsilatlar ve stok fişleri kaydedilirken muhasebe fişleri arka planda oluşur.', 'Hesabı bulunamayan evraklar Evrak muhasebeleştirme ekranında bekler; bağlantıyı tanımlayıp tek tuşla fişleştirin.', 'Mizan her zaman denk olmalı; değilse Muhasebe fişleri ekranından elle fişleri kontrol edin.'],
  finans: ['Tahsilatı cari listesinden "Tahsilat al" ile tek adımda girebilirsiniz.', 'Vadesi geçen alacaklar Cari vadeli hareketler ekranında kırmızı görünür.', 'Kasa eksiye düşemez; önce bankadan virman yapın.'],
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
export function DawnKarakter({ ifade, kirp, bak, isaret = false, sahne = false }: {
  ifade: Ifade; kirp: boolean; bak: { x: number; y: number };
  /** Sol kolu kaldırıp bilgisayar ekranını gösterir. */
  isaret?: boolean;
  /** Masada, bilgisayarın başında oturan sahne; yoksa yalnızca portre. */
  sahne?: boolean;
}) {
  const saskin = ifade === 'saskin';
  const gozOlcek = saskin ? 1.35 : 1;
  const kapali = kirp && !saskin;
  const px = bak.x * 2.4, py = bak.y * 1.8;
  const goz = (cx: number) => kapali
    // Kırpışta göz, gülen bir yay olarak kapanır.
    ? <path key={cx} d={`M${cx - 7} 63.5q7 5.5 14 0`} fill="none" stroke="#3a2a22" strokeWidth="2.4" strokeLinecap="round" />
    : (
      <g key={cx} transform={`translate(${cx} 63) scale(${gozOlcek}) translate(${-cx} -63)`} className="tan-goz">
        <ellipse cx={cx} cy="63" rx="8.2" ry="7.8" fill="#fff" />
        <circle cx={cx + px} cy={63.5 + py} r={saskin ? 4 : 5.3} fill="#7a4a2a" />
        <circle cx={cx + px} cy={63.5 + py} r={saskin ? 4 : 5.3} fill="none" stroke="#5a3519" strokeWidth=".8" />
        <circle cx={cx + px} cy={63.5 + py} r={saskin ? 1.7 : 2.6} fill="#21140c" />
        <circle cx={cx + px + 1.7} cy={61.6 + py} r="1.6" fill="#fff" />
        <circle cx={cx + px - 1.6} cy={65.4 + py} r=".8" fill="#fff" opacity=".9" />
      </g>
    );
  const kas = saskin ? -7 : ifade === 'dusunuyor' ? -3 : 0;
  const kimlik = `tan${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const tanimlar = (
      <defs>
        <linearGradient id={`${kimlik}-ekose`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b6fd8" /><stop offset="1" stopColor="#2552b5" />
        </linearGradient>
        <radialGradient id={`${kimlik}-bas`} cx=".38" cy=".3" r=".75">
          <stop offset="0" stopColor="#f3c8a4" /><stop offset=".7" stopColor="#e6ad86" /><stop offset="1" stopColor="#d99c76" />
        </radialGradient>
        <pattern id={`${kimlik}-sakal`} width="2.6" height="2.6" patternUnits="userSpaceOnUse">
          <circle cx="1.3" cy="1.3" r=".45" fill="#2a2427" />
        </pattern>
      </defs>
  );
  const govde = (
      <g className="tan-govde">
        {/* lacivert-mavi V yaka tişört */}
        <path d="M20 150c0-24 14-36 40-36s40 12 40 36z" fill={`url(#${kimlik}-ekose)`} stroke="#1f4799" strokeWidth="1.5" />
        <path d="M49 113l11 19 11-19z" fill="#e2a982" />
        <path d="M48 112.5l12 21 12-21" fill="none" stroke="#1f4799" strokeWidth="2.2" strokeLinejoin="round" />
        {/* boyun ve kulaklar */}
        <rect x="51" y="98" width="18" height="18" rx="6" fill="#e2a982" />
        <ellipse cx="28" cy="68" rx="6" ry="8.5" fill="#e3ab84" />
        <ellipse cx="92" cy="68" rx="6" ry="8.5" fill="#e3ab84" />
        <path d="M27 64c2 2 2 6 0 8M93 64c-2 2-2 6 0 8" fill="none" stroke="#c98d68" strokeWidth="1.2" strokeLinecap="round" />
        {/* kel kafa, parlak alın */}
        <ellipse cx="60" cy="64" rx="31.5" ry="38" fill={`url(#${kimlik}-bas)`} />
        <ellipse cx="49" cy="36" rx="11" ry="6" fill="#fff" opacity=".28" transform="rotate(-18 49 36)" />
        {/* top sakal: bıyık ağzın iki yanından inip çenedeki sakalla birleşir; yanaklar tıraşlı */}
        <path d="M44 86c-1 9 2 15 7 18 3 2 6 2.5 9 2.5s6-.5 9-2.5c5-3 8-9 7-18-2 0-3.5 1.5-4 4-1 5-5 8-12 8s-11-3-12-8c-.5-2.5-2-4-4-4z" fill="#3e2a20" />
        <path d="M44 86c-1 9 2 15 7 18 3 2 6 2.5 9 2.5s6-.5 9-2.5c5-3 8-9 7-18-2 0-3.5 1.5-4 4-1 5-5 8-12 8s-11-3-12-8c-.5-2.5-2-4-4-4z" fill={`url(#${kimlik}-sakal)`} opacity=".5" />
        <path d="M45 87.5c3-4.5 9-6 15-3.6 6-2.4 12-.9 15 3.6-4 1.2-9 1-15-.6-6 1.6-11 1.8-15 .6z" fill="#3e2a20" />
        {/* kalın koyu kaşlar */}
        <g fill="#2e211b" className="tan-kas" style={{ transform: `translateY(${kas}px)` }}>
          <path d="M35 52c5-5 12-6 18-3.5l-1.2 3.6c-5-1.4-10-.6-14.5 2.2z" />
          <path d="M85 52c-5-5-12-6-18-3.5l1.2 3.6c5-1.4 10-.6 14.5 2.2z" />
        </g>
        {goz(46)}{goz(74)}
        {/* yanaklar */}
        <ellipse cx="37" cy="76" rx="6" ry="3.6" fill="#ef8f78" opacity={ifade === 'mutlu' ? 0.55 : 0.35} />
        <ellipse cx="83" cy="76" rx="6" ry="3.6" fill="#ef8f78" opacity={ifade === 'mutlu' ? 0.55 : 0.35} />
        {/* burun */}
        <path d="M57 68c-1 4-3 7-3 9 0 2 3 3 6 3s6-1 6-3c0-2-2-5-3-9" fill="#d99874" opacity=".55" />
        <ellipse cx="60" cy="77.5" rx="4.2" ry="3" fill="#dc9a74" />
        <ellipse cx="59" cy="76.5" rx="1.3" ry=".8" fill="#fff" opacity=".45" />
        {/* ağız (sakalın içinde) */}
        {saskin
          ? <ellipse cx="60" cy="94" rx="5" ry="6" fill="#6b2622" />
          : ifade === 'mutlu'
            ? <path d="M48 90c4 10 20 10 24 0z" fill="#6b2622" stroke="#6b2622" strokeWidth="1.5" strokeLinejoin="round" />
            : ifade === 'dusunuyor'
              ? <path d="M52 94c4-2 10-1 15 1" fill="none" stroke="#c46f5c" strokeWidth="2.6" strokeLinecap="round" />
              : <path d="M49 90c5 7 17 7 22 0" fill="#7a2f2a" stroke="#c46f5c" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
        {ifade === 'mutlu' && <path d="M51 91h18" stroke="#fff" strokeWidth="2.2" />}
        {ifade === 'normal' && <path d="M51.5 90.6h17" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />}
      </g>
  );
  /** Portrede eller göğüs hizasında kenetlenmiş (görseldeki gibi). */
  const eller = (
    <g className="tan-eller">
      <path d="M30 150c2-12 8-18 18-20l6 8c-6 2-10 6-12 12z" fill={`url(#${kimlik}-ekose)`} stroke="#1f4799" strokeWidth="1.2" />
      <path d="M90 150c-2-12-8-18-18-20l-6 8c6 2 10 6 12 12z" fill={`url(#${kimlik}-ekose)`} stroke="#1f4799" strokeWidth="1.2" />
      <path d="M46 128c4-6 12-8 18-5l3 9c-4 5-12 7-19 4z" fill="#e2a982" stroke="#c98d68" strokeWidth="1" strokeLinejoin="round" />
      <path d="M74 128c-4-6-12-8-18-5l-3 9c4 5 12 7 19 4z" fill="#eab48e" stroke="#c98d68" strokeWidth="1" strokeLinejoin="round" />
      <path d="M58 125l6 2M57 129l7 1.5M57 133l6 1" stroke="#c98d68" strokeWidth=".9" strokeLinecap="round" />
    </g>
  );
  if (!sahne) {
    return (
      <svg viewBox="0 0 120 150" className={`tan tan-${ifade}`} aria-hidden="true">
        <ellipse cx="60" cy="146" rx="34" ry="4" fill="rgb(29 23 41 / .18)" className="tan-golge" />
        {tanimlar}{govde}{eller}
      </svg>
    );
  }
  const ekose = `url(#${kimlik}-ekose)`;
  return (
    <svg viewBox="0 0 160 150" className={`tan tan-sahne tan-${ifade} ${isaret ? 'isaret' : ''}`} aria-hidden="true">
      {tanimlar}
      {/* sandalye arkalığı */}
      <rect x="64" y="92" width="72" height="54" rx="14" fill="#3d3550" />
      <rect x="70" y="98" width="60" height="44" rx="10" fill="#4a4161" />
      {/* karakter: başı sandalyenin önünde */}
      <g transform="translate(40 2)">{govde}</g>
      {/* masa üstü */}
      <path d="M0 133h160v8H0z" fill="#c8915e" />
      <path d="M0 133h160v2H0z" fill="#dcaa79" />
      {/* bilgisayar: ayak, ekran ve içerik */}
      <path d="M18 133.5c2-3 6-4 14-4s12 1 14 4z" fill="#5b5f6b" />
      <rect x="29" y="110" width="6" height="21" fill="#6b6f7b" />
      <g className="tan-ekran">
        <rect x="3" y="70" width="58" height="42" rx="4" fill="#25222e" />
        <rect x="6" y="73" width="52" height="34" rx="2" fill="#f7f3ea" />
        <rect x="6" y="73" width="52" height="9" rx="2" fill="#1d1729" />
        {/* Dawn ERP logosu: doğan güneş */}
        <path d="M9 79.5a3 3 0 0 1 6 0z" fill="#ffb648" />
        <path d="M12 74.6v1.2M8.7 76l.8.8M15.3 76l-.8.8" stroke="#ffb648" strokeWidth=".8" strokeLinecap="round" />
        <path d="M8 79.8h8" stroke="#e8552a" strokeWidth=".9" strokeLinecap="round" />
        <text x="17.5" y="79.6" fontSize="5.6" fontWeight="800" fontFamily="system-ui, sans-serif" fill="#fff" letterSpacing="-.1">Dawn<tspan fill="#ffb648"> ERP</tspan></text>
        <rect x="48" y="76" width="7" height="2.2" rx="1.1" fill="#e8552a" />
        <rect x="10" y="94" width="5" height="10" rx="1" fill="#f0a35c" />
        <rect x="18" y="89" width="5" height="15" rx="1" fill="#e8552a" />
        <rect x="26" y="92" width="5" height="12" rx="1" fill="#f0a35c" />
        <rect x="34" y="85" width="5" height="19" rx="1" fill="#e8552a" className="tan-cubuk" />
        <path d="M43 101l4-5 4 2 4-8" fill="none" stroke="#2f8f5b" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="42" y="83" width="13" height="2" rx="1" fill="#d6cdbd" /><rect x="42" y="87" width="9" height="2" rx="1" fill="#d6cdbd" />
        <circle cx="36.5" cy="83" r="6" fill="none" stroke="#ffb648" strokeWidth="1.6" className="tan-halka" />
      </g>
      {/* klavye ve fare */}
      <path d="M80 136.5l3-3h38l3 3z" fill="#e9e6ef" stroke="#b9b4c4" strokeWidth=".8" />
      <ellipse cx="132" cy="135.5" rx="4.5" ry="2.4" fill="#e9e6ef" stroke="#b9b4c4" strokeWidth=".8" />
      {/* sağ kol: klavyede yazıyor */}
      <g className="tan-yazan">
        <path d="M134 118c6 4 8 10 6 17l-14 1c0-6-2-10-4-12z" fill={ekose} stroke="#1f4799" strokeWidth="1.2" strokeLinejoin="round" />
        <ellipse cx="119" cy="134.5" rx="6" ry="3.6" fill="#e6ad86" stroke="#c98d68" strokeWidth=".8" />
      </g>
      {/* sol kol dinlenirken: eli masada, klavyenin yanında */}
      <g className="tan-kol-dinlen">
        <path d="M66 118c-6 4-8 10-6 17l14 1c0-6 2-10 4-12z" fill={ekose} stroke="#1f4799" strokeWidth="1.2" strokeLinejoin="round" />
        <ellipse cx="80" cy="134.5" rx="6" ry="3.6" fill="#e6ad86" stroke="#c98d68" strokeWidth=".8" />
      </g>
      {/* sol kol işaret ederken: ekrana uzanır */}
      <g className="tan-kol">
        <path d="M70 120c-8 2-22 4-34 5l1 9c12 0 26-2 35-5z" fill={ekose} stroke="#1f4799" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="34" cy="129.5" r="5.2" fill="#e6ad86" stroke="#c98d68" strokeWidth=".8" />
        <path d="M31 127.5l-9-1.6" stroke="#e6ad86" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M31 127.5l-9-1.6" stroke="#e0ab88" strokeWidth="3.4" strokeLinecap="round" strokeOpacity=".35" fill="none" />
      </g>
      {/* masa önü */}
      <path d="M2 141h156v9H2z" fill="#a9744a" />
      <path d="M2 141h156v1.6H2z" fill="#8f6140" />
    </svg>
  );
}

const BOYUT = () => (dar() ? 92 : 128);
/** Sahnenin yüksekliği genişliğinin 150/160'ı. */
const ORAN = 150 / 160;
// Sağ alt köşe; kaydet çubuğu gibi yapışkan düğmelerin üstünde durur.
const evKonumu = () => ({ x: innerWidth - BOYUT() - (dar() ? 10 : 24), y: innerHeight - BOYUT() * ORAN - (dar() ? 84 : 96) });

export function Maskot({ sayfa, ekran, asistanaGit }: { sayfa: string; ekran: string; asistanaGit: () => void }) {
  const [ayar, ayarla] = useMaskotAyari();
  const [ifade, setIfade] = useState<Ifade>('normal');
  const [kirp, setKirp] = useState(false);
  const [bak, setBak] = useState({ x: 0, y: 0 });
  const [balon, setBalon] = useState<string>();
  const [menu, setMenu] = useState(false);
  const [konum, setKonum] = useState(evKonumu);
  const [yuruyor, setYuruyor] = useState(false);
  const [isaretAn, setIsaretAn] = useState(false);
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

  // Ara sıra ekranı işaret eder
  useEffect(() => {
    if (azHareket()) return;
    let t: number, bitir: number;
    const dongu = () => {
      t = window.setTimeout(() => {
        setIsaretAn(true);
        bitir = window.setTimeout(() => setIsaretAn(false), 2600);
        dongu();
      }, 9000 + Math.random() * 14000);
    };
    dongu();
    return () => { clearTimeout(t); clearTimeout(bitir); };
  }, []);

  // Gözler fareyi izler
  useEffect(() => {
    let istek = 0;
    const izle = (e: PointerEvent) => {
      cancelAnimationFrame(istek);
      istek = requestAnimationFrame(() => {
        const r = kok.current?.getBoundingClientRect();
        if (!r) return;
        const dx = e.clientX - (r.left + r.width * 0.625), dy = e.clientY - (r.top + r.height * 0.45);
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
      const t = setTimeout(() => soyle('Merhaba, ben Dawn! Takıldığınız yerde ipucu veririm. Üzerime tıklayarak ayarlarımı açabilirsiniz.', 8000), 900);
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
        const hedef = { x: 20 + Math.random() * (innerWidth - b - 60), y: innerHeight * 0.35 + Math.random() * (innerHeight * 0.65 - b * ORAN - 20) };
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
      return ev.current ? { x: Math.min(k.x, innerWidth - b - 8), y: Math.min(k.y, innerHeight - b * ORAN - 8) } : evKonumu();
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
    setKonum({ x: Math.max(4, Math.min(innerWidth - s - 4, b.kx + dx)), y: Math.max(4, Math.min(innerHeight - s * ORAN - 4, b.ky + dy)) });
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
  // Tanıtımda ve ipucu verirken ekranı gösterir; şaşırınca kolunu indirir.
  const isaret = ifade !== 'saskin' && !surukle && (isaretAn || !!tur || (!!balon && ifade === 'dusunuyor'));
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
        <div className="maskot-menu" role="menu" aria-label="Dawn">
          <b>Dawn</b>
          <button role="menuitem" onClick={() => { setMenu(false); yuzYap('dusunuyor', 1200); soyle(rastgele([...(IPUCLARI[sayfa] ?? []), ...GENEL]), 7000, true); }}>💡 Bir ipucu ver</button>
          {EKRANLAR[ekran] && <button role="menuitem" onClick={() => { setMenu(false); setBalon(undefined); setTur({ ekran, adim: 0 }); }}>📖 Bu ekranı anlat</button>}
          <button role="menuitem" onClick={() => { setMenu(false); asistanaGit(); }}>✨ Asistana soru sor</button>
          <label className="kutu"><input type="checkbox" checked={ayar.dolas} onChange={(e) => { ayarla({ dolas: e.target.checked }); if (!e.target.checked) setKonum(ev.current ?? evKonumu()); }} /> Ekranda dolaşsın</label>
          <label className="kutu"><input type="checkbox" checked={!ayar.sessiz} onChange={(e) => ayarla({ sessiz: !e.target.checked })} /> İpucu balonları</label>
          <label className="kutu"><input type="checkbox" checked={ayar.tanitim} onChange={(e) => ayarla({ tanitim: e.target.checked })} /> Yeni ekranları tanıtsın</label>
          <button role="menuitem" className="tehlike" onClick={() => { setMenu(false); ayarla({ gizli: true }); }}>Asistanı kaldır</button>
          <small>Geri getirmek için sol menüdeki "Dawn'ı göster"e tıklayın.</small>
        </div>
      )}
      <button className="maskot-karakter" aria-label="Dawn, asistan menüsü" aria-expanded={menu}
        onPointerDown={bas} onPointerMove={tasi} onPointerUp={birak} onPointerCancel={() => { basla.current = null; setSurukle(false); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMenu((m) => !m); } }}>
        <DawnKarakter ifade={ifade} kirp={kirp} sahne isaret={isaret} bak={isaret ? { x: -1, y: 0.35 } : bak} />
      </button>
    </div>
  );
}
