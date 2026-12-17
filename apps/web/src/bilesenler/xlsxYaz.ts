/**
 * Bağımlılıksız, küçük bir .xlsx yazıcı: metin ve sayı hücreleri, kalın başlık satırı,
 * sütun genişlikleri ve birden çok sayfa. Dosya, sıkıştırmasız (stored) bir ZIP olarak üretilir.
 */

export type Hucre = string | number | null | undefined;
export interface Sayfa { ad: string; satirlar: Hucre[][]; genislikler?: number[] }

const kodla = new TextEncoder();

const CRC_TABLO = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLO[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Sıkıştırmasız ZIP arşivi. */
function zip(dosyalar: { ad: string; veri: Uint8Array }[]): Uint8Array {
  const parcalar: Uint8Array[] = [];
  const merkez: Uint8Array[] = [];
  let konum = 0;
  for (const d of dosyalar) {
    const ad = kodla.encode(d.ad);
    const crc = crc32(d.veri);
    const yerel = new DataView(new ArrayBuffer(30));
    yerel.setUint32(0, 0x04034b50, true);
    yerel.setUint16(4, 20, true);
    yerel.setUint16(6, 0x0800, true); // UTF-8 dosya adı
    yerel.setUint16(8, 0, true); // stored
    yerel.setUint16(10, 0, true);
    yerel.setUint16(12, 0x21, true); // 1980-01-01
    yerel.setUint32(14, crc, true);
    yerel.setUint32(18, d.veri.length, true);
    yerel.setUint32(22, d.veri.length, true);
    yerel.setUint16(26, ad.length, true);
    yerel.setUint16(28, 0, true);
    parcalar.push(new Uint8Array(yerel.buffer), ad, d.veri);

    const m = new DataView(new ArrayBuffer(46));
    m.setUint32(0, 0x02014b50, true);
    m.setUint16(4, 20, true);
    m.setUint16(6, 20, true);
    m.setUint16(8, 0x0800, true);
    m.setUint16(10, 0, true);
    m.setUint16(12, 0, true);
    m.setUint16(14, 0x21, true);
    m.setUint32(16, crc, true);
    m.setUint32(20, d.veri.length, true);
    m.setUint32(24, d.veri.length, true);
    m.setUint16(28, ad.length, true);
    m.setUint32(42, konum, true);
    merkez.push(new Uint8Array(m.buffer), ad);
    konum += 30 + ad.length + d.veri.length;
  }
  const merkezBoyu = merkez.reduce((t, p) => t + p.length, 0);
  const son = new DataView(new ArrayBuffer(22));
  son.setUint32(0, 0x06054b50, true);
  son.setUint16(8, dosyalar.length, true);
  son.setUint16(10, dosyalar.length, true);
  son.setUint32(12, merkezBoyu, true);
  son.setUint32(16, konum, true);
  const hepsi = [...parcalar, ...merkez, new Uint8Array(son.buffer)];
  const cikti = new Uint8Array(hepsi.reduce((t, p) => t + p.length, 0));
  let i = 0;
  for (const p of hepsi) { cikti.set(p, i); i += p.length; }
  return cikti;
}

const kacir = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // XML 1.0'da geçersiz kontrol karakterlerini at
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

function sutunHarfi(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function sayfaXml(s: Sayfa): string {
  const genislikler = s.genislikler ?? (s.satirlar[0] ?? []).map((_, i) =>
    Math.min(60, Math.max(10, ...s.satirlar.map((r) => String(r[i] ?? '').length + 2))));
  const cols = genislikler.length
    ? `<cols>${genislikler.map((g, i) => `<col min="${i + 1}" max="${i + 1}" width="${g}" customWidth="1"/>`).join('')}</cols>` : '';
  const satirlar = s.satirlar.map((r, ri) => {
    const hucreler = r.map((h, ci) => {
      if (h === null || h === undefined || h === '') return '';
      const ref = `${sutunHarfi(ci)}${ri + 1}`;
      const stil = ri === 0 ? ' s="1"' : '';
      if (typeof h === 'number' && Number.isFinite(h)) return `<c r="${ref}"${stil}><v>${h}</v></c>`;
      return `<c r="${ref}"${stil} t="inlineStr"><is><t xml:space="preserve">${kacir(String(h))}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}">${hucreler}</row>`;
  }).join('');
  const dondur = s.satirlar.length > 1
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + `${dondur}${cols}<sheetData>${satirlar}</sheetData></worksheet>`;
}

const STILLER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
  + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
  + '<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill></fills>'
  + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
  + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>'
  + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
  + '</styleSheet>';

/** Sayfalardan .xlsx dosyasının baytlarını üretir. İlk sayfanın ilk satırı başlık olarak biçimlenir. */
export function xlsxYaz(sayfalar: Sayfa[]): Uint8Array {
  const sayfaAdi = (a: string) => kacir(a.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
  const dosyalar: { ad: string; veri: string }[] = [
    { ad: '[Content_Types].xml', veri: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + sayfalar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>' },
    { ad: '_rels/.rels', veri: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>' },
    { ad: 'xl/workbook.xml', veri: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + `<sheets>${sayfalar.map((s, i) => `<sheet name="${sayfaAdi(s.ad)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`
      + '</workbook>' },
    { ad: 'xl/_rels/workbook.xml.rels', veri: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sayfalar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sayfalar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + '</Relationships>' },
    { ad: 'xl/styles.xml', veri: STILLER },
    ...sayfalar.map((s, i) => ({ ad: `xl/worksheets/sheet${i + 1}.xml`, veri: sayfaXml(s) })),
  ];
  return zip(dosyalar.map((d) => ({ ad: d.ad, veri: kodla.encode(d.veri) })));
}

interface IndirmeAlani { save(r: { filename: string; data: Blob | ArrayBufferView | string }): Promise<unknown> }

/**
 * Dosyayı kullanıcıya indirir. Claude önizlemesinde platformun indirme izni kullanılır;
 * normal tarayıcıda klasik indirme bağlantısı açılır.
 */
export async function dosyaIndir(ad: string, veri: Uint8Array | string, tur: string): Promise<void> {
  const claude = (window as unknown as { claude?: { use?: (n: string) => Promise<IndirmeAlani | null> } }).claude;
  if (claude?.use) {
    const indirme = await claude.use('downloads').catch(() => null);
    if (indirme) {
      try { await indirme.save({ filename: ad, data: typeof veri === 'string' ? veri : veri.slice() }); return; } catch (e) {
        if ((e as { code?: string }).code === 'declined') return;
        // diğer durumlarda klasik yönteme düş
      }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([veri as BlobPart], { type: tur }));
  a.download = ad;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const XLSX_TURU = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
