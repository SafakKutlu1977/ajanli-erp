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
export interface TeklifFirmasi { unvan: string; adres?: string | null; il?: string | null; vergiDairesi?: string | null; vergiNo?: string | null; telefon?: string | null; eposta?: string | null }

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
    <td style="vertical-align:top"><div style="font-size:20px;font-weight:700">${kacis(f.unvan)}</div>
      <div style="color:#6d665c;font-size:13px;line-height:1.5">${firmaSatiri}${firmaSatiri && vergi ? '<br>' : ''}${vergi}${iletisim ? `<br>${iletisim}` : ''}</div></td>
    <td style="vertical-align:top;text-align:right"><div style="font-size:22px;font-weight:700;color:#e8730c">FİYAT TEKLİFİ</div>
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
