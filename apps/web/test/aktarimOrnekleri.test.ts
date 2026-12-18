import { test, expect } from 'vitest';
import readXlsxFile from 'read-excel-file/node';
import { otomatikEsle } from '@erp/ortak';
import { sablonXlsx, ornekXlsx, STANDART } from '../src/sayfalar/aktarimOrnekleri';

test('örnek şablonlar okunur ve tüm sütunlar otomatik eşleşir', async () => {
  for (const tur of ['cari', 'urun', 'hesap'] as const) {
    const satirlar = await readXlsxFile(Buffer.from(sablonXlsx(tur)));
    expect(satirlar.length).toBe(STANDART[tur].satirlar.length + 1);
    const esleme = otomatikEsle(tur, satirlar[0].map(String));
    expect(Object.keys(esleme).length).toBe(STANDART[tur].sutunlar.length);
    const ornek = await readXlsxFile(Buffer.from(ornekXlsx(tur, { sutunlar: ['A', 'B'], satirlar: [['x', 1]] })));
    expect(ornek).toEqual([['A', 'B'], ['x', 1]]);
  }
});
