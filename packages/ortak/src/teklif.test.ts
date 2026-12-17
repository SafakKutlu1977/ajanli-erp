import { describe, expect, it } from 'vitest';
import { belgeAyarHatasi, teklifBelgeHtml, teklifHtml, tutarYaziyla } from './teklif.js';

const t = {
  no: 'TKL-2026-00001', tarih: '2026-12-17', gecerlilikTarihi: '2026-12-31', cariUnvan: 'Ali <Gıda>', araToplam: 900, kdvToplam: 90, genelToplam: 990,
  satirlar: [{ urunKodu: 'A1', urunAdi: 'Köfte', birim: 'ADET', miktar: 100, birimFiyat: 10, iskontoOrani: 10, kdvOrani: 10, tutar: 900 }],
};
const logo = 'data:image/png;base64,iVBORw0KGgo=';

describe('teklif belgesi', () => {
  it('tutarı yazıyla yazar', () => {
    expect(tutarYaziyla(1250.5)).toBe('binikiyüzelliTürkLirasıellikuruş');
    expect(tutarYaziyla(1001001)).toBe('birmilyonbinbirTürkLirası');
    expect(tutarYaziyla(0)).toBe('sıfırTürkLirası');
  });
  it('A4 belgede logo, renk, iskonto ve KDV kırılımı; kaçış yapılır; güvensiz logo ve renk atılır', () => {
    const h = teklifBelgeHtml(t, { unvan: 'Dawn', logo, belgeRengi: '#123456', teklifKosullari: 'Nakliye dahil' }, { hazirlayan: 'Şafak' });
    expect(h).toContain(`<img src="${logo}"`);
    expect(h).toContain('#123456');
    expect(h).toContain('Ali &lt;Gıda&gt;');
    expect(h).toContain('İskonto');
    expect(h).toContain('KDV %10');
    expect(h).toContain('dokuzyüzdoksanTürkLirası');
    expect(h).toContain('Nakliye dahil');
    const k = teklifBelgeHtml(t, { unvan: 'X', logo: 'data:image/svg+xml;base64,PHN2Zz4=', belgeRengi: 'red;}body{x' });
    expect(k).not.toContain('svg+xml');
    expect(k).not.toContain('red;}');
    expect(teklifHtml(t, { unvan: 'Dawn', logo })).toContain('<img');
  });
  it('belge ayarlarını denetler', () => {
    expect(belgeAyarHatasi({ logo, belgeRengi: '#aabbcc', eposta: 'a@b.co', iban: 'TR12 0006 4000 0011 2345 6789 01' })).toBeNull();
    expect(belgeAyarHatasi({ logo: 'data:image/svg+xml;base64,AAA=' })).not.toBeNull();
    expect(belgeAyarHatasi({ belgeRengi: 'kırmızı' })).not.toBeNull();
    expect(belgeAyarHatasi({ iban: 'DE89' })).not.toBeNull();
  });
});
