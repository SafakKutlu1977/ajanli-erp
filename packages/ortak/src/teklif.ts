/** Satış teklifi kuralları ve e-posta/yazdırma görünümü: API, önizleme ve arayüz aynı kodu kullanır. */
export type TeklifDurumu = 'taslak' | 'gonderildi' | 'onaylandi' | 'reddedildi' | 'iptal';

export const TEKLIF_DURUMLARI: Record<TeklifDurumu, string> = {
  taslak: 'Taslak', gonderildi: 'Gönderildi', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi', iptal: 'İptal',
};

/** Belge numarası: TKL-2026-00001. */
export const teklifNo = (yil: number, sira: number) => `TKL-${yil}-${String(sira).padStart(5, '0')}`;

/** Teklifin hâlâ düzenlenip onaylanabileceği durumlar. */
export const teklifAcikMi = (durum: TeklifDurumu) => durum === 'taslak' || durum === 'gonderildi';

/** Geçerlilik tarihi geçmiş mi (bugün dahil geçerli sayılır). */
export const teklifSuresiDolduMu = (gecerlilikTarihi: string | null | undefined, bugun: string) =>
  !!gecerlilikTarihi && gecerlilikTarihi < bugun;

const EPOSTA_DESENI = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export const epostaGecerliMi = (e: string) => EPOSTA_DESENI.test(e.trim()) && e.trim().length <= 254;

export interface TeklifBelgesi {
  no: string;
  tarih: string;
  gecerlilikTarihi?: string | null;
  teslimTarihi?: string | null;
  aciklama?: string | null;
  cariUnvan: string;
  cariAdres?: string | null;
  araToplam: number;
  kdvToplam: number;
  genelToplam: number;
  satirlar: { urunKodu: string; urunAdi: string; birim: string; miktar: number; birimFiyat: number; iskontoOrani: number; kdvOrani: number; tutar: number }[];
}
export interface TeklifFirmasi {
  unvan: string; adres?: string | null; il?: string | null; vergiDairesi?: string | null; vergiNo?: string | null; telefon?: string | null; eposta?: string | null;
  /** PNG/JPEG/WEBP data URL. */
  logo?: string | null; web?: string | null; iban?: string | null;
  /** Belgenin vurgu rengi (#rrggbb). */
  belgeRengi?: string | null;
  /** Her teklifin altına yazılan standart koşullar. */
  teklifKosullari?: string | null;
}

/** Firma belge ayarları (logo, iletişim, renk, koşullar). */
export interface BelgeAyarlari {
  logo: string | null; telefon: string | null; eposta: string | null; web: string | null;
  belgeRengi: string | null; teklifKosullari: string | null; iban: string | null;
}
export const LOGO_DESENI = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const LOGO_AZAMI = 420000;
export const VARSAYILAN_BELGE_RENGI = '#e8730c';
const RENK_DESENI = /^#[0-9a-fA-F]{6}$/;
const guvenliRenk = (r?: string | null) => (r && RENK_DESENI.test(r) ? r : VARSAYILAN_BELGE_RENGI);
const guvenliLogo = (l?: string | null) => (l && l.length <= LOGO_AZAMI && LOGO_DESENI.test(l) ? l : null);

/** Belge ayarlarını denetler; hata varsa açıklamasını döner. */
export function belgeAyarHatasi(a: Partial<BelgeAyarlari>): string | null {
  if (a.logo && (a.logo.length > LOGO_AZAMI || !LOGO_DESENI.test(a.logo))) return 'Logo PNG, JPEG ya da WEBP olmalı ve 300 KB\'ı geçmemeli.';
  if (a.belgeRengi && !RENK_DESENI.test(a.belgeRengi)) return 'Renk #RRGGBB biçiminde olmalı.';
  if (a.eposta && !epostaGecerliMi(a.eposta)) return 'E-posta adresi geçersiz.';
  if (a.telefon && a.telefon.length > 40) return 'Telefon en fazla 40 karakter olabilir.';
  if (a.web && a.web.length > 200) return 'Web adresi en fazla 200 karakter olabilir.';
  if (a.teklifKosullari && a.teklifKosullari.length > 2000) return 'Koşullar en fazla 2000 karakter olabilir.';
  if (a.iban && !/^TR\d{2}[0-9A-Z ]{10,34}$/.test(a.iban.replace(/\s+/g, ' ').trim().toUpperCase())) return 'IBAN TR ile başlamalı.';
  return null;
}

const BIRLER = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const ONLAR = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
const BASAMAK = ['', 'bin', 'milyon', 'milyar', 'trilyon'];
function ucHane(n: number): string {
  const y = Math.floor(n / 100); const o = Math.floor((n % 100) / 10); const b = n % 10;
  return `${y ? `${y > 1 ? BIRLER[y] : ''}yüz` : ''}${ONLAR[o]}${BIRLER[b]}`;
}
/** Tutarı yazıyla: 1250,5 → "binikiyüzelliTürkLirasıellikuruş". Belgelerde "Yalnız …" satırı için. */
export function tutarYaziyla(tutar: number): string {
  const kurusToplam = Math.round(Math.abs(tutar) * 100);
  let lira = Math.floor(kurusToplam / 100); const kurus = kurusToplam % 100;
  const parcalar: string[] = [];
  for (let i = 0; lira > 0 && i < BASAMAK.length; i++) {
    const h = lira % 1000;
    if (h) parcalar.unshift(i === 1 && h === 1 ? 'bin' : `${ucHane(h)}${BASAMAK[i]}`);
    lira = Math.floor(lira / 1000);
  }
  const liraYazi = parcalar.join('') || 'sıfır';
  return `${liraYazi}TürkLirası${kurus ? `${ucHane(kurus)}kuruş` : ''}`;
}

const kacis = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const para = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' TL';
const sayi = (n: number) => n.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
const gun = (t?: string | null) => (t ? t.split('-').reverse().join('.') : '');

export const teklifEpostaKonusu = (t: Pick<TeklifBelgesi, 'no'>, f: Pick<TeklifFirmasi, 'unvan'>) => `${f.unvan} · Fiyat teklifi ${t.no}`;

/**
 * Teklifin e-posta gövdesi ve yazdırma görünümü. Satır içi stil kullanır;
 * e-posta istemcileri harici CSS okumaz.
 */
export function teklifHtml(t: TeklifBelgesi, f: TeklifFirmasi, not?: string): string {
  const td = 'padding:8px 10px;border-bottom:1px solid #e6e2da;';
  const sag = `${td}text-align:right;white-space:nowrap;`;
  const satirlar = t.satirlar.map((s) => `<tr>
      <td style="${td}"><b>${kacis(s.urunAdi)}</b><br><span style="color:#8a8378;font-size:12px">${kacis(s.urunKodu)}</span></td>
      <td style="${sag}">${sayi(s.miktar)} ${kacis(s.birim)}</td>
      <td style="${sag}">${para(s.birimFiyat)}</td>
      <td style="${sag}">${s.iskontoOrani ? `%${sayi(s.iskontoOrani)}` : '–'}</td>
      <td style="${sag}">%${s.kdvOrani}</td>
      <td style="${sag}"><b>${para(s.tutar)}</b></td></tr>`).join('');
  const firmaSatiri = [f.adres, f.il].filter(Boolean).map(kacis).join(', ');
  const vergi = f.vergiNo ? `${kacis(f.vergiDairesi ?? '')} V.D. ${kacis(f.vergiNo)}` : '';
  const iletisim = [f.telefon, f.eposta].filter(Boolean).map(kacis).join(' · ');
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${kacis(t.no)}</title></head>
<body style="margin:0;background:#f6f3ee;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#2b2722">
<div style="max-width:760px;margin:0 auto;padding:24px">
${not ? `<div style="background:#fff;border-radius:10px;padding:16px 18px;margin-bottom:16px;white-space:pre-line;line-height:1.5">${kacis(not)}</div>` : ''}
<div style="background:#fff;border-radius:10px;padding:24px">
  <table style="width:100%;border-collapse:collapse"><tr>
    <td style="vertical-align:top">${guvenliLogo(f.logo) ? `<img src="${guvenliLogo(f.logo)}" alt="${kacis(f.unvan)}" style="max-height:56px;max-width:200px;display:block;margin-bottom:8px">` : ''}<div style="font-size:20px;font-weight:700">${kacis(f.unvan)}</div>
      <div style="color:#6d665c;font-size:13px;line-height:1.5">${firmaSatiri}${firmaSatiri && vergi ? '<br>' : ''}${vergi}${iletisim ? `<br>${iletisim}` : ''}</div></td>
    <td style="vertical-align:top;text-align:right"><div style="font-size:22px;font-weight:700;color:${guvenliRenk(f.belgeRengi)}">FİYAT TEKLİFİ</div>
      <div style="font-size:13px;line-height:1.6">No: <b>${kacis(t.no)}</b><br>Tarih: ${gun(t.tarih)}${t.gecerlilikTarihi ? `<br>Geçerlilik: <b>${gun(t.gecerlilikTarihi)}</b>` : ''}${t.teslimTarihi ? `<br>Teslim: ${gun(t.teslimTarihi)}` : ''}</div></td>
  </tr></table>
  <div style="margin:18px 0 14px;padding:12px 14px;background:#faf7f2;border-radius:8px;font-size:14px">Sayın <b>${kacis(t.cariUnvan)}</b>${t.cariAdres ? `<br><span style="color:#6d665c">${kacis(t.cariAdres)}</span>` : ''}</div>
  <table style="width:100%;border-collapse:collapse;font-size:14px">
    <thead><tr style="background:#2b2722;color:#fff">
      <th style="padding:8px 10px;text-align:left">Ürün</th><th style="padding:8px 10px;text-align:right">Miktar</th>
      <th style="padding:8px 10px;text-align:right">Birim fiyat</th><th style="padding:8px 10px;text-align:right">İsk.</th>
      <th style="padding:8px 10px;text-align:right">KDV</th><th style="padding:8px 10px;text-align:right">Tutar</th></tr></thead>
    <tbody>${satirlar}</tbody>
  </table>
  <table style="margin-left:auto;margin-top:12px;font-size:14px;border-collapse:collapse">
    <tr><td style="padding:4px 10px;color:#6d665c">Ara toplam</td><td style="padding:4px 10px;text-align:right">${para(t.araToplam)}</td></tr>
    <tr><td style="padding:4px 10px;color:#6d665c">KDV</td><td style="padding:4px 10px;text-align:right">${para(t.kdvToplam)}</td></tr>
    <tr><td style="padding:8px 10px;font-weight:700;border-top:2px solid #2b2722">Genel toplam</td><td style="padding:8px 10px;text-align:right;font-weight:700;font-size:17px;border-top:2px solid #2b2722">${para(t.genelToplam)}</td></tr>
  </table>
  ${t.aciklama ? `<p style="margin-top:16px;font-size:13px;color:#4b453d;white-space:pre-line">${kacis(t.aciklama)}</p>` : ''}
  <p style="margin-top:20px;font-size:12px;color:#8a8378">Fiyatlara KDV ayrıca gösterilmiştir.${t.gecerlilikTarihi ? ` Bu teklif ${gun(t.gecerlilikTarihi)} tarihine kadar geçerlidir.` : ''} Onayınızı bu e-postayı yanıtlayarak iletebilirsiniz.</p>
</div>
<p style="text-align:center;font-size:11px;color:#a59e92;margin-top:14px">Dawn ERP ile hazırlanmıştır.</p>
</div></body></html>`;
}

/** Rengi açar (0..1 arası beyaza karışım). */
function ac(hex: string, oran: number): string {
  const n = parseInt(hex.slice(1), 16);
  const k = (v: number) => Math.round(v + (255 - v) * oran).toString(16).padStart(2, '0');
  return `#${k((n >> 16) & 255)}${k((n >> 8) & 255)}${k(n & 255)}`;
}

/**
 * Teklifin A4 belge (PDF) görünümü: yazdırma ya da "PDF olarak kaydet" için.
 * Logo, vurgu rengi, KDV kırılımı, yazıyla tutar, koşullar ve imza alanı içerir.
 */
export function teklifBelgeHtml(t: TeklifBelgesi, f: TeklifFirmasi, s: { hazirlayan?: string | null; durum?: string | null } = {}): string {
  const r = guvenliRenk(f.belgeRengi);
  const r1 = ac(r, 0.9); const r2 = ac(r, 0.75);
  const logo = guvenliLogo(f.logo);
  const kdvler = new Map<number, { matrah: number; kdv: number }>();
  for (const x of t.satirlar) {
    const k = kdvler.get(x.kdvOrani) ?? { matrah: 0, kdv: 0 };
    k.matrah += x.tutar; k.kdv += Math.round(x.tutar * x.kdvOrani) / 100; kdvler.set(x.kdvOrani, k);
  }
  const brut = t.satirlar.reduce((a, x) => a + x.miktar * x.birimFiyat, 0);
  const iskonto = Math.round((brut - t.araToplam) * 100) / 100;
  const satirlar = t.satirlar.map((x, i) => `<tr>
    <td class="no">${i + 1}</td>
    <td><div class="urun">${kacis(x.urunAdi)}</div><div class="kod">${kacis(x.urunKodu)}</div></td>
    <td class="s">${sayi(x.miktar)} <span class="birim">${kacis(x.birim)}</span></td>
    <td class="s">${para(x.birimFiyat)}</td>
    <td class="s">${x.iskontoOrani ? `%${sayi(x.iskontoOrani)}` : '–'}</td>
    <td class="s">%${x.kdvOrani}</td>
    <td class="s tutar">${para(x.tutar)}</td></tr>`).join('');
  const adres = [f.adres, f.il].filter(Boolean).map(kacis).join(', ');
  const iletisim = [f.telefon && `Tel: ${kacis(f.telefon)}`, f.eposta && kacis(f.eposta), f.web && kacis(f.web)].filter(Boolean).join('  ·  ');
  const vergi = f.vergiNo ? `${kacis(f.vergiDairesi ?? '')} V.D. · ${kacis(f.vergiNo)}` : '';
  const bilgi = (ad: string, d?: string | null) => (d ? `<div class="bilgi"><span>${ad}</span><b>${d}</b></div>` : '');
  const kosullar = [t.aciklama, f.teklifKosullari].filter((x): x is string => !!x && !!x.trim());
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${kacis(t.no)} - ${kacis(t.cariUnvan)}</title>
<style>
@page{size:A4;margin:14mm 13mm 16mm}
@page{@bottom-left{content:"${kacis(t.no)}";font:9px Segoe UI,Helvetica,Arial,sans-serif;color:#9a948a}@bottom-right{content:"Sayfa " counter(page) " / " counter(pages);font:9px Segoe UI,Helvetica,Arial,sans-serif;color:#9a948a}}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:"Segoe UI",Helvetica,Arial,sans-serif;color:#26221d;font-size:11.5px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#e9e5de}
.sayfa{width:210mm;min-height:297mm;margin:0 auto;background:#fff;padding:14mm 13mm 16mm;position:relative}
@media print{body{background:#fff}.sayfa{width:auto;min-height:0;margin:0;padding:0;box-shadow:none}}
@media screen{.sayfa{box-shadow:0 2px 18px rgba(0,0,0,.12);margin:16px auto}}
.ust{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:14px;border-bottom:3px solid ${r}}
.firma{display:flex;gap:16px;align-items:center;max-width:66%}
.firma img{max-height:64px;max-width:170px;object-fit:contain}
.firma h1{margin:0 0 3px;font-size:16px;letter-spacing:.2px}
.firma p{margin:0;color:#6b645a;font-size:10.5px}
.baslik{text-align:right}
.baslik .tur{font-size:24px;font-weight:800;color:${r};letter-spacing:1.5px;line-height:1}
.baslik .no{display:inline-block;margin-top:8px;padding:4px 10px;border-radius:99px;background:${r1};color:${r};font-weight:700;font-size:12px}
.kartlar{display:grid;grid-template-columns:1.3fr 1fr;gap:12px;margin:16px 0 14px}
.kart{border:1px solid #e7e2da;border-radius:10px;padding:10px 12px}
.kart h2{margin:0 0 6px;font-size:9.5px;letter-spacing:1.2px;text-transform:uppercase;color:${r}}
.kart .ad{font-size:14px;font-weight:700}
.kart .alt{color:#6b645a}
.bilgi{display:flex;justify-content:space-between;gap:10px;padding:2px 0;border-bottom:1px dashed #eee8df}
.bilgi:last-child{border-bottom:0}.bilgi span{color:#6b645a}
table.kalemler{width:100%;border-collapse:collapse}
.kalemler thead{display:table-header-group}
.kalemler th{background:${r};color:#fff;font-size:10px;letter-spacing:.6px;text-transform:uppercase;text-align:left;padding:7px 8px;font-weight:600}
.kalemler th:first-child{border-radius:6px 0 0 6px}.kalemler th:last-child{border-radius:0 6px 6px 0}
.kalemler td{padding:7px 8px;border-bottom:1px solid #eee8df;vertical-align:top}
.kalemler tr{break-inside:avoid}
.kalemler tbody tr:nth-child(even) td{background:#faf8f4}
.kalemler .s,.kalemler th.s{text-align:right;white-space:nowrap}
.kalemler .no{width:26px;color:#9a948a;text-align:right}.kalemler th.no{color:#fff;opacity:.8}
.kalemler th{border:0}
.urun{font-weight:600}.kod{color:#9a948a;font-size:9.5px}.birim{color:#6b645a;font-size:10px}
.tutar{font-weight:700}
.alt-bolum{display:grid;grid-template-columns:1fr 78mm;gap:16px;margin-top:14px;break-inside:avoid}
.yazi{font-size:10.5px;color:#4a443c;background:${r1};border-radius:8px;padding:8px 10px;margin-top:10px}
.toplam{border:1px solid #e7e2da;border-radius:10px;overflow:hidden}
.toplam div{display:flex;justify-content:space-between;padding:5px 12px}
.toplam div span{color:#6b645a}
.toplam .genel{background:${r};color:#fff;padding:9px 12px;font-size:15px;font-weight:800}
.toplam .genel span{color:#fff;font-weight:600;font-size:12px;align-self:center}
.kosul{margin-top:14px;break-inside:avoid}
.kosul h3{margin:0 0 4px;font-size:9.5px;letter-spacing:1.2px;text-transform:uppercase;color:${r}}
.kosul p{margin:0 0 6px;white-space:pre-line;color:#4a443c}
.imza{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:22px;break-inside:avoid}
.imza div{border-top:1px solid #cfc8bd;padding-top:6px;min-height:58px;color:#6b645a;font-size:10px}
.imza b{display:block;color:#26221d;font-size:11px}
.dip{margin-top:18px;padding-top:8px;border-top:1px solid #eee8df;color:#9a948a;font-size:9.5px;text-align:center}
.serit{position:absolute;top:0;left:0;right:0;height:5px;background:linear-gradient(90deg,${r},${r2})}
@media print{.serit{display:none}}
</style></head><body><div class="sayfa"><div class="serit"></div>
<header class="ust">
  <div class="firma">${logo ? `<img src="${logo}" alt="">` : ''}<div><h1>${kacis(f.unvan)}</h1>
    <p>${[adres, vergi, f.telefon && `Tel: ${kacis(f.telefon)}`, [f.eposta, f.web].filter(Boolean).map(kacis).join('  ·  ')].filter(Boolean).join('<br>')}</p></div></div>
  <div class="baslik"><div class="tur">FİYAT TEKLİFİ</div><div class="no">${kacis(t.no)}</div></div>
</header>
<section class="kartlar">
  <div class="kart"><h2>Sayın</h2><div class="ad">${kacis(t.cariUnvan)}</div>${t.cariAdres ? `<div class="alt">${kacis(t.cariAdres)}</div>` : ''}</div>
  <div class="kart"><h2>Teklif bilgileri</h2>
    ${bilgi('Teklif tarihi', gun(t.tarih))}${bilgi('Geçerlilik', t.gecerlilikTarihi ? gun(t.gecerlilikTarihi) : null)}${bilgi('Teslim', t.teslimTarihi ? gun(t.teslimTarihi) : null)}${bilgi('Hazırlayan', s.hazirlayan ? kacis(s.hazirlayan) : null)}${bilgi('Durum', s.durum ? kacis(s.durum) : null)}
  </div>
</section>
<table class="kalemler">
  <thead><tr><th class="no">#</th><th>Ürün / hizmet</th><th class="s">Miktar</th><th class="s">Birim fiyat</th><th class="s">İsk.</th><th class="s">KDV</th><th class="s">Tutar</th></tr></thead>
  <tbody>${satirlar}</tbody>
</table>
<section class="alt-bolum">
  <div>
    <div class="yazi"><b>Yalnız:</b> ${kacis(tutarYaziyla(t.genelToplam))}</div>
    ${f.iban ? `<div class="yazi"><b>Banka bilgisi:</b> ${kacis(f.unvan)}<br>IBAN: <b>${kacis(f.iban)}</b></div>` : ''}
  </div>
  <div class="toplam">
    ${iskonto > 0.004 ? `<div><span>Brüt tutar</span><b>${para(brut)}</b></div><div><span>İskonto</span><b>−${para(iskonto)}</b></div>` : ''}
    <div><span>Ara toplam</span><b>${para(t.araToplam)}</b></div>
    ${[...kdvler.entries()].sort((a, b) => a[0] - b[0]).map(([o, k]) => `<div><span>KDV %${o}</span><b>${para(k.kdv)}</b></div>`).join('')}
    <div class="genel"><span>GENEL TOPLAM</span>${para(t.genelToplam)}</div>
  </div>
</section>
${kosullar.length || t.gecerlilikTarihi ? `<section class="kosul"><h3>Açıklama ve koşullar</h3>${kosullar.map((k) => `<p>${kacis(k)}</p>`).join('')}${t.gecerlilikTarihi ? `<p>Bu teklif ${gun(t.gecerlilikTarihi)} tarihine kadar geçerlidir. Fiyatlara KDV ayrıca gösterilmiştir.</p>` : ''}</section>` : ''}
<section class="imza"><div><b>Teklifi hazırlayan</b>${s.hazirlayan ? kacis(s.hazirlayan) : ''}<br>${kacis(f.unvan)}</div><div><b>Müşteri onayı</b>Kaşe / imza / tarih</div></section>
<footer class="dip">${kacis(f.unvan)}${iletisim ? ` · ${iletisim}` : ''} · Dawn ERP ile hazırlanmıştır.</footer>
</div></body></html>`;
}

/** HTML okuyamayan e-posta istemcileri için düz metin. */
export function teklifMetni(t: TeklifBelgesi, f: TeklifFirmasi, not?: string): string {
  const satirlar = t.satirlar.map((s) => `- ${s.urunAdi} (${s.urunKodu}): ${sayi(s.miktar)} ${s.birim} × ${para(s.birimFiyat)}${s.iskontoOrani ? ` %${sayi(s.iskontoOrani)} isk.` : ''} = ${para(s.tutar)} + KDV %${s.kdvOrani}`);
  return [
    not ?? '', not ? '' : null,
    `${f.unvan} · Fiyat teklifi ${t.no}`,
    `Tarih: ${gun(t.tarih)}${t.gecerlilikTarihi ? ` · Geçerlilik: ${gun(t.gecerlilikTarihi)}` : ''}`,
    `Sayın ${t.cariUnvan}`, '', ...satirlar, '',
    `Ara toplam: ${para(t.araToplam)}`, `KDV: ${para(t.kdvToplam)}`, `Genel toplam: ${para(t.genelToplam)}`,
    t.aciklama ? `\n${t.aciklama}` : '',
  ].filter((x) => x !== null).join('\n').trim();
}
