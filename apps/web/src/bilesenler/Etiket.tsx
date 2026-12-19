/**
 * GS1 standartlarına uygun üretim etiketleri: ürün etiketi (GS1 DataMatrix, GS1 QR ya da
 * GS1 Digital Link QR) ve taşıyıcı (palet/koli) lojistik etiketi (SSCC, GS1-128).
 * Semboller bwip-js ile SVG olarak çizilir; GS1 içerik ve kontrol haneleri çizimde de denetlenir.
 * Yazdırma, etiket ölçüsünde (@page) ayrı bir çerçevede yapılır; böylece sayfanın geri kalanı basılmaz.
 */
import { useMemo } from 'react';
import { drawingSVG, gs1_128, gs1datamatrix, gs1qrcode, qrcode } from 'bwip-js/browser';
import type { EtiketBoyutu, Gs1Alan } from '@erp/ortak';

export type EtiketSembolu = 'gs1datamatrix' | 'gs1qrcode' | 'qrcode';

export interface EtiketVerisi {
  boyut: EtiketBoyutu;
  firma?: string;
  baslik: string;
  altBaslik?: string;
  /** Karekod (2B sembol). */
  sembol?: EtiketSembolu;
  icerik?: string;
  /** GS1-128 doğrusal barkodlar (taşıyıcı etiketi); her biri "(00)..." biçiminde. */
  dogrusal?: string[];
  /** İnsan tarafından okunabilir satırlar. */
  satirlar: [string, string][];
  /** Karekodun altındaki okunabilir GS1 metni. */
  altYazi?: string;
  rozet?: string;
}

const cizim = { gs1datamatrix, gs1qrcode, qrcode } as const;

/** Karekodu SVG olarak çizer. Geçersiz içerikte hatayı döner. */
export function karekodSvg(sembol: EtiketSembolu, icerik: string): { svg?: string; hata?: string } {
  try {
    return { svg: cizim[sembol]({ bcid: sembol, text: icerik, scale: 3, ...(sembol === 'qrcode' ? { eclevel: 'M' } : {}) }, drawingSVG()) };
  } catch (e) {
    return { hata: (e as Error).message.replace(/^bwipp\.\w+#\d+:\s*/, '') };
  }
}

export function dogrusalSvg(icerik: string): { svg?: string; hata?: string } {
  try {
    return { svg: gs1_128({ bcid: 'gs1-128', text: icerik, scale: 2, height: 14 }, drawingSVG()).replace('<svg ', '<svg preserveAspectRatio="none" ') };
  } catch (e) {
    return { hata: (e as Error).message.replace(/^bwipp\.\w+#\d+:\s*/, '') };
  }
}

/**
 * GS1-128 sembolü en fazla 48 veri karakteri taşır. SSCC (00) tek başına basılır; diğer alanlar
 * sığdıkça aynı barkoda, sığmazsa yeni barkoda yazılır (GS1 lojistik etiketi düzeni).
 */
export function gs1128Bolumleri(alanlar: Gs1Alan[]): string[] {
  const bolumler: Gs1Alan[][] = [];
  let k: Gs1Alan[] = [];
  let uzunluk = 0;
  for (const a of alanlar.filter((x) => x.ai !== '00')) {
    const n = a.ai.length + a.deger.length + 1;
    if (k.length && uzunluk + n > 48) { bolumler.push(k); k = []; uzunluk = 0; }
    k.push(a); uzunluk += n;
  }
  if (k.length) bolumler.push(k);
  const sscc = alanlar.find((x) => x.ai === '00');
  if (sscc) bolumler.push([sscc]);
  return bolumler.map((b) => b.map((a) => `(${a.ai})${a.deger}`).join(''));
}

const kacis = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const olcu = (b: EtiketBoyutu) => { const [g, y] = b.split('x').map(Number); return { g, y }; };

/** Etiketin HTML'i; önizleme ve yazdırma aynı çıktıyı kullanır. */
export function etiketHtml(e: EtiketVerisi): string {
  const { g, y } = olcu(e.boyut);
  const kucuk = g <= 60;
  const kare = e.sembol && e.icerik ? karekodSvg(e.sembol, e.icerik) : undefined;
  const barlar = (e.dogrusal ?? []).map(dogrusalSvg);
  const karekodBoyu = Math.min(y - (barlar.length ? 26 * barlar.length : 14), g * (kucuk ? 0.42 : 0.4));
  const satirlar = e.satirlar.map(([a, v]) => `<div><span>${kacis(a)}</span><b>${kacis(v)}</b></div>`).join('');
  const hata = [kare?.hata, ...barlar.map((b) => b.hata)].filter(Boolean)[0];
  return `<div class="gs1-etiket${kucuk ? ' kucuk' : ''}" style="width:${g}mm;height:${y}mm">`
    + (e.firma ? `<div class="ge-firma">${kacis(e.firma)}</div>` : '')
    + `<div class="ge-baslik"><b>${kacis(e.baslik)}</b>${e.altBaslik ? `<span>${kacis(e.altBaslik)}</span>` : ''}${e.rozet ? `<i>${kacis(e.rozet)}</i>` : ''}</div>`
    + `<div class="ge-govde">`
    + (kare?.svg ? `<div class="ge-karekod" style="width:${karekodBoyu}mm;height:${karekodBoyu}mm">${kare.svg}</div>` : '')
    + `<div class="ge-satirlar">${satirlar}</div></div>`
    + barlar.map((b, i) => (b.svg ? `<div class="ge-dogrusal">${b.svg}</div><div class="ge-hri orta">${kacis(e.dogrusal![i])}</div>` : '')).join('')
    + (e.altYazi && !barlar.length ? `<div class="ge-hri">${kacis(e.altYazi)}</div>` : '')
    + (hata ? `<div class="ge-hata">Karekod çizilemedi: ${kacis(hata)}</div>` : '')
    + `</div>`;
}

export const ETIKET_CSS = `
.gs1-etiket{box-sizing:border-box;background:#fff;color:#000;font:9pt/1.2 Arial,Helvetica,sans-serif;padding:2.5mm;display:flex;flex-direction:column;gap:1.5mm;overflow:hidden}
.gs1-etiket.kucuk{font-size:7pt;padding:1.5mm;gap:1mm}
.ge-firma{font-size:.8em;border-bottom:.3mm solid #000;padding-bottom:1mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ge-baslik{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 2mm}
.ge-baslik b{font-size:1.25em}
.ge-baslik span{font-size:.85em}
.ge-baslik i{font-style:normal;font-weight:700;border:.3mm solid #000;padding:0 1mm;font-size:.8em;margin-left:auto}
.ge-govde{display:flex;gap:2.5mm;align-items:flex-start;min-height:0}
.ge-karekod{flex:none}
.ge-karekod svg,.ge-dogrusal svg{display:block;width:100%;height:100%}
.ge-satirlar{display:grid;gap:.6mm;min-width:0;flex:1}
.ge-satirlar div{display:flex;justify-content:space-between;gap:2mm;border-bottom:.2mm dotted #999}
.ge-satirlar span{font-size:.8em;white-space:nowrap}
.ge-satirlar b{font-family:'Courier New',monospace;text-align:right;overflow-wrap:anywhere}
.ge-dogrusal{height:17mm;margin:0 3mm}
.ge-hri{font:7pt 'Courier New',monospace;overflow-wrap:anywhere;margin-top:auto}
.ge-hri.orta{text-align:center;margin-top:0;font-size:8pt}
.ge-hata{color:#b00;font-size:.8em}
`;

let stilEklendi = false;
const stilEkle = () => {
  if (stilEklendi || typeof document === 'undefined') return;
  const s = document.createElement('style');
  s.textContent = ETIKET_CSS;
  document.head.appendChild(s);
  stilEklendi = true;
};

export function EtiketOnizleme({ veri, olcek = 3.2 }: { veri: EtiketVerisi; olcek?: number }) {
  stilEkle();
  const html = useMemo(() => etiketHtml(veri), [veri]);
  const { g, y } = olcu(veri.boyut);
  return (
    <div className="etiket-onizleme" style={{ width: `${g * olcek}px`, height: `${y * olcek}px` }} aria-label={`Etiket: ${veri.baslik}`}>
      <div style={{ transform: `scale(${olcek / 3.7795})`, transformOrigin: '0 0' }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

/** Etiketleri etiket ölçüsünde ayrı bir çerçevede yazdırır (her etiket bir sayfa). */
export function etiketleriYazdir(etiketler: EtiketVerisi[]) {
  if (!etiketler.length || typeof document === 'undefined') return;
  const { g, y } = olcu(etiketler[0].boyut);
  const cerceve = document.createElement('iframe');
  cerceve.setAttribute('aria-hidden', 'true');
  cerceve.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(cerceve);
  const belge = cerceve.contentDocument!;
  belge.open();
  belge.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Etiket</title><style>@page{size:${g}mm ${y}mm;margin:0}html,body{margin:0}`
    + `.sayfa{page-break-after:always;break-after:page}${ETIKET_CSS}</style></head><body>`
    + etiketler.map((e) => `<div class="sayfa">${etiketHtml(e)}</div>`).join('') + '</body></html>');
  belge.close();
  const w = cerceve.contentWindow!;
  const kaldir = () => setTimeout(() => cerceve.remove(), 500);
  w.addEventListener('afterprint', kaldir);
  setTimeout(() => { w.focus(); w.print(); setTimeout(kaldir, 60_000); }, 50);
}
