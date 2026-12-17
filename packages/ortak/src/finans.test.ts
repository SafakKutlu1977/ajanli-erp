import { describe, expect, it } from 'vitest';
import { acikKalemler, babsHesapla, basitEvrakSatirlari, cariBelgeTuru, finansEvrakHatasi, finansEvrakNo, vadeDilimi, type SatirCozumu, type FinansSatirGirdisi } from './finans.js';

const kayit: Record<string, SatirCozumu> = {
  kasa: { hesap: { tur: 'kasa', ad: 'Merkez kasa', aktif: true } },
  banka: { hesap: { tur: 'banka', ad: 'Ziraat', aktif: true } },
  pos: { hesap: { tur: 'pos', ad: 'POS', aktif: true } },
  c1: { cari: { ad: 'Ali', aktif: true, aday: false } },
  aday: { cari: { ad: 'Aday', aktif: true, aday: true } },
  cek1: { cek: { no: 'A100', yon: 'alinan', durum: 'portfoy', tutar: 500 } },
  cek2: { cek: { no: 'A101', yon: 'alinan', durum: 'tahsil', tutar: 300 } },
  cek3: { cek: { no: 'V1', yon: 'verilen', durum: 'portfoy', tutar: 700 } },
};
const coz = (s: FinansSatirGirdisi) => kayit[s.hesapId ?? s.cariId ?? s.cekId ?? ''] ?? (s.yeniCek ? {} : undefined);

describe('finans evrak denetimi', () => {
  it('kasa tahsilatını kabul eder, ters yönü reddeder', () => {
    expect(finansEvrakHatasi('kasa_tahsilat', basitEvrakSatirlari('kasa_tahsilat', { hesapId: 'kasa', cariId: 'c1', tutar: 100 }), coz)).toBeNull();
    expect(finansEvrakHatasi('kasa_odeme', basitEvrakSatirlari('kasa_odeme', { hesapId: 'kasa', cariId: 'c1', tutar: 100 }), coz)).toBeNull();
    expect(finansEvrakHatasi('kasa_tahsilat', [{ cariId: 'c1', borc: 100, alacak: 0 }, { hesapId: 'kasa', borc: 0, alacak: 100 }], coz)).toMatch(/borç tarafına cari yazılamaz/);
    expect(finansEvrakHatasi('banka_gelen', basitEvrakSatirlari('banka_gelen', { hesapId: 'kasa', cariId: 'c1', tutar: 100 }), coz)).toMatch(/banka hesabı/);
  });
  it('dengesiz evrağı, adayı ve eksik bağı reddeder', () => {
    expect(finansEvrakHatasi('mahsup', [{ cariId: 'c1', borc: 100, alacak: 0 }, { hesapId: 'banka', borc: 0, alacak: 90 }], coz)).toMatch(/dengede değil/);
    expect(finansEvrakHatasi('kasa_tahsilat', basitEvrakSatirlari('kasa_tahsilat', { hesapId: 'kasa', cariId: 'aday', tutar: 1 }), coz)).toMatch(/cari adayı/);
    expect(finansEvrakHatasi('mahsup', [{ borc: 1, alacak: 0 }, { cariId: 'c1', borc: 0, alacak: 1 }], coz)).toMatch(/yalnızca biri/);
    expect(finansEvrakHatasi('virman', basitEvrakSatirlari('virman', { hesapId: 'kasa', karsiHesapId: 'kasa', tutar: 5 }), coz)).toMatch(/farklı/);
    expect(finansEvrakHatasi('virman', basitEvrakSatirlari('virman', { hesapId: 'kasa', karsiHesapId: 'banka', tutar: 5 }), coz)).toBeNull();
  });
  it('çek kurallarını uygular', () => {
    const yeni = { tur: 'cek' as const, no: 'X1', banka: 'Ziraat', vade: '2027-01-31' };
    expect(finansEvrakHatasi('cek_giris', [{ yeniCek: yeni, borc: 500, alacak: 0 }, { cariId: 'c1', borc: 0, alacak: 500 }], coz)).toBeNull();
    expect(finansEvrakHatasi('cek_tahsil', [{ hesapId: 'banka', borc: 500, alacak: 0 }, { cekId: 'cek1', borc: 0, alacak: 500 }], coz)).toBeNull();
    expect(finansEvrakHatasi('cek_tahsil', [{ hesapId: 'banka', borc: 400, alacak: 0 }, { cekId: 'cek1', borc: 0, alacak: 400 }], coz)).toMatch(/çek\/senet tutarıyla/);
    expect(finansEvrakHatasi('cek_tahsil', [{ hesapId: 'banka', borc: 300, alacak: 0 }, { cekId: 'cek2', borc: 0, alacak: 300 }], coz)).toMatch(/tahsil edildi/);
    expect(finansEvrakHatasi('cek_odeme', [{ cekId: 'cek3', borc: 700, alacak: 0 }, { hesapId: 'banka', borc: 0, alacak: 700 }], coz)).toBeNull();
    expect(finansEvrakHatasi('cek_cikis', [{ cariId: 'c1', borc: 1200, alacak: 0 }, { cekId: 'cek1', borc: 0, alacak: 500 }, { yeniCek: { ...yeni, banka: undefined }, borc: 0, alacak: 700 }], coz)).toBeNull();
  });
  it('numara ve belge türü', () => {
    expect(finansEvrakNo('kasa_tahsilat', 2026, 7)).toBe('KT-2026-00007');
    expect(cariBelgeTuru('kasa_tahsilat', 0)).toBe('tahsilat');
    expect(cariBelgeTuru('banka_giden', 10)).toBe('odeme');
    expect(cariBelgeTuru('cek_giris', 0)).toBe('cek');
  });
});

describe('vade analizi', () => {
  it('ödemeleri en eski vadeye FIFO dağıtır', () => {
    const k = acikKalemler([
      { id: 'f1', cariId: 'c', tarih: '2026-10-01', vade: '2026-10-31', borc: 1000, alacak: 0 },
      { id: 'f2', cariId: 'c', tarih: '2026-11-01', vade: '2026-12-31', borc: 500, alacak: 0 },
      { id: 't1', cariId: 'c', tarih: '2026-11-15', vade: null, borc: 0, alacak: 1200 },
      { id: 'x', cariId: 'd', tarih: '2026-11-15', vade: null, borc: 0, alacak: 200 },
    ], '2026-12-17');
    expect(k).toEqual([
      { id: 'x', cariId: 'd', tarih: '2026-11-15', vade: '2026-11-15', yon: 'alacak', tutar: 200, kalan: 200, gun: 32 },
      { id: 'f2', cariId: 'c', tarih: '2026-11-01', vade: '2026-12-31', yon: 'borc', tutar: 500, kalan: 300, gun: -14 },
    ]);
    expect(vadeDilimi(-3)).toBe('gelmedi');
    expect(vadeDilimi(45)).toBe('g60');
    expect(vadeDilimi(120)).toBe('g90ustu');
  });
});

describe('Ba-Bs', () => {
  it('ay ve cari bazında KDV hariç toplar', () => {
    const r = babsHesapla([
      { cariId: 'a', yon: 'satis', tarih: '2026-12-01', matrah: 3000 },
      { cariId: 'a', yon: 'satis', tarih: '2026-12-10', matrah: 2500 },
      { cariId: 'a', yon: 'satis', tarih: '2026-11-10', matrah: 9000 },
      { cariId: 'b', yon: 'alis', tarih: '2026-12-10', matrah: 100 },
      { cariId: 'b', yon: 'alis', tarih: '2026-12-11', matrah: 9000, iptal: true },
    ], '2026-12');
    expect(r).toEqual([
      { cariId: 'b', form: 'Ba', belgeSayisi: 1, matrah: 100, esikUstu: false },
      { cariId: 'a', form: 'Bs', belgeSayisi: 2, matrah: 5500, esikUstu: true },
    ]);
  });
});
