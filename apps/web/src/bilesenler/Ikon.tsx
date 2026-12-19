/**
 * Dawn ERP ikonları: 24×24 ızgarada, 1.8 kalınlıkta çizgi ikonlar.
 * Her iş alanının kendi ikonu vardır; renk her zaman metinden (currentColor) gelir.
 */
const YOLLAR: Record<string, string> = {
  ozet: 'M4 13a8 8 0 0 1 16 0M12 13l4-4M6.5 17h11M4 20h16',
  yonetim: 'M4 8h16v12H4zM9 8V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V8M4 13h16M11 12v2h2v-2',
  asistan: 'M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8zM5.5 15l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z',
  cariler: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.9.7 3.2 2.5 3.5 5.2',
  urunler: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  depolar: 'M3 10l9-6 9 6v10H3zM7 20v-7h10v7M7 16h10',
  stok: 'M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5',
  siparisler: 'M8 4h8v3H8zM6 5.5H5a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1M8 12h8M8 16h5',
  satis: 'M3 4h2.5l2.2 11h10.6L20.5 7H6.5M9.5 19.5a1 1 0 1 0 0 .1M17 19.5a1 1 0 1 0 0 .1',
  satinalma: 'M4 8h16l-1.5 12h-13zM8.5 8V6.5a3.5 3.5 0 0 1 7 0V8M12 11.5v5M9.5 14l2.5 2.5 2.5-2.5',
  raporlar: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6M20 16V6',
  kamyon: 'M2.5 6h11v10h-11zM13.5 9h4l3 3.5V16h-7M5 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0M15 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  toplama: 'M9 4h6v3H9zM7 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1M8.5 12l1.5 1.5 3-3M8.5 17h7',
  konum: 'M12 21s-6-5.5-6-10.5a6 6 0 0 1 12 0C18 15.5 12 21 12 21zM12 12.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  yazdir: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  aktarim: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',
  arti: 'M12 5v14M5 12h14',
  kaydet: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  gonder: 'M4 12l16-8-6 16-2.5-6.5zM11.5 13.5L20 4',
  hareket: 'M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5',
  transfer: 'M4 8h14M14.5 4.5L18 8l-3.5 3.5M20 16H6M9.5 12.5L6 16l3.5 3.5',
  rapor: 'M6 3h9l4 4v14H6zM14.5 3v4.5H19M9 17v-3M12.5 17v-6M16 17v-4',
  cikis: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10',
  yenile: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  uyari: 'M12 4l9 16H3zM12 10v4M12 17v.1',
  firma: 'M4 21V5l8-2v18M12 8h8v13M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2M3 21h18',
  analiz: 'M11 4a8 8 0 1 0 8 8h-8zM14 3v7h7a7 7 0 0 0-7-7z',
  muhasebe: 'M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3zM4 17a3 3 0 0 1 3-3h11M8 8h6M8 11h4',
  finans: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  banka: 'M3 21h18M5 10h14M4 10l8-6 8 6M7 10v8M12 10v8M17 10v8',
  kasa: 'M4 7h16v13H4zM4 11h16M14.5 15.5h2.5M8 4h8v3',
  kart: 'M3 6h18v12H3zM3 10h18M7 15h4',
  cek: 'M3 7h18v10H3zM6 11h8M6 14h5M15.5 14h2.5',
  para: 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 10v.1M17.5 14v.1',
  onay: 'M5 12.5l4.5 4.5L19 7.5',
  kapat: 'M6 6l12 12M18 6L6 18',
  irsaliye: 'M6 3h9l4 4v5M6 3v18h6M14.5 3v4.5H19M9 9h5M9 12.5h4M13.5 15h5l2.5 2.6V20h-7.5zM15.8 20.6a1 1 0 1 0 0 .1M19.6 20.6a1 1 0 1 0 0 .1',
  fatura: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  ayarlar: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  indir: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M4 19h16',
  barkod: 'M4 5v14M7 5v14M10 5v14M14 5v14M16 5v14M20 5v14M3 3h3M18 3h3M3 21h3M18 21h3',
  kopyala: 'M9 9h11v11H9zM5 15H4V4h11v1',
  restoran: 'M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 7.5H17',
  not: 'M5 4h14v12l-4 4H5zM15 20v-4h4M8.5 9h7M8.5 12.5h5',
  sil: 'M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  birim: 'M3 16.5L16.5 3 21 7.5 7.5 21zM7.5 12l2 2M10.5 9l2 2M13.5 6l2 2',
  etiket: 'M3 12V4h8l10 10-8 8zM7.5 8v.1',
  ara: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  depo: 'M3 10l9-6 9 6v10H3zM7 20v-7h10v7M7 16h10',
  asagi: 'M6 9l6 6 6-6',
  uretim: 'M3 21V11l5 3v-3l5 3V5h4v16zM3 21h18M17 9h4v12M7 17h2M12 17h2',
  karekod: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM6.5 6.5v1M16.5 6.5v1M6.5 16.5v1M14 14h2v2h-2zM18 14h2M14 18v2M17 17h3v3h-3z',
  raf: 'M4 3v18M20 3v18M4 9h16M4 15h16M7 6h3v3H7zM13 12h4v3h-4zM8 18h3v2H8z',
  rota: 'M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7.5a3 3 0 0 0 0-6h-7a3 3 0 0 1 0-6H16',
  teklif: 'M6 3h9l4 4v14H6zM14.5 3v4.5H19M9.5 18l5-7M10 11.5h.01M14 17.5h.01',
  eposta: 'M3 6h18v12H3zM3.5 6.5L12 13l8.5-6.5',
};

export type IkonAdi = keyof typeof YOLLAR;

export function Ikon({ ad, boyut = 20 }: { ad: IkonAdi; boyut?: number }) {
  return (
    <svg className="ikon" width={boyut} height={boyut} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={YOLLAR[ad]} />
    </svg>
  );
}

/** Dawn ERP logosu: ufuk çizgisinden doğan güneş, üç ışık şeridi. */
export function LogoIsaret({ boyut = 36 }: { boyut?: number }) {
  return (
    <svg width={boyut} height={boyut} viewBox="0 0 48 48" aria-hidden="true" className="logo-isaret">
      <defs>
        <linearGradient id="dawn-gok" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1f45" />
          <stop offset="1" stopColor="#4a2a52" />
        </linearGradient>
        <linearGradient id="dawn-gunes" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffc15e" />
          <stop offset="1" stopColor="#ff6a3d" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill="url(#dawn-gok)" />
      <path d="M11 30a13 13 0 0 1 26 0z" fill="url(#dawn-gunes)" />
      <path d="M24 9v5M12.5 14l3 3.5M35.5 14l-3 3.5" stroke="#ffc15e" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M7 30h34" stroke="#fff4e6" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M13 35.5h22M18 40.5h12" stroke="#ff8a4c" strokeWidth="2.6" strokeLinecap="round" opacity=".85" />
    </svg>
  );
}

export function Logo({ boyut = 36 }: { boyut?: number }) {
  return (
    <div className="logo">
      <LogoIsaret boyut={boyut} />
      <span className="logo-yazi">Dawn<span>ERP</span></span>
    </div>
  );
}
