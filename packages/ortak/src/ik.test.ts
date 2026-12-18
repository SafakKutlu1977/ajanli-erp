import { describe, expect, it } from 'vitest';
import {
  asgariUcretGvIstisnasi, bordroAktarimEsle, bordroAktarimSatiriDogrula, bordroGunu, bordroHesapla, bordroParametreleri, bordroToplami,
  ibanGecerliMi, ikFisi, izinDurumu, izinGunuSay, kidemTavani, pdksHesapla, resmiTatiller, tcknGecerliMi, yillikIzinHaklari, yillikTablo,
} from './ik.js';
import { HesapCozucu, VARSAYILAN_MUHASEBE_AYARI, standartHesapPlani } from './muhasebe.js';

describe('bordro hesabı (2026)', () => {
  it('asgari ücretlide net 28.075,50 TL, vergiler istisnayla sıfır', () => {
    const b = bordroHesapla({ donem: '2026-01', gun: 30, ucretTipi: 'brut', ucret: 33030, sgkDurumu: 'normal' });
    expect(b.sgkIsci).toBe(4624.2);
    expect(b.issizlikIsci).toBe(330.3);
    expect(b.gvMatrahi).toBe(28075.5);
    expect(b.hesaplananGv).toBe(4211.33);
    expect(b.gelirVergisi).toBe(0);
    expect(b.damgaVergisi).toBe(0);
    expect(b.net).toBe(28075.5);
    expect(b.sgkIsveren).toBe(7184.03);
    expect(b.maliyet).toBeCloseTo(33030 + 7184.03 + 660.6, 1);
  });

  it('asgari ücret GV istisnası dilim değişince artar (Temmuz bölünür, Ağustos 5.615,10)', () => {
    const p = bordroParametreleri(2026);
    expect(asgariUcretGvIstisnasi(1, p)).toBe(4211.33);
    expect(asgariUcretGvIstisnasi(7, p)).toBe(4537.75);
    expect(asgariUcretGvIstisnasi(8, p)).toBe(5615.1);
  });

  it('kümülatif matrahla vergi dilimi atlar; net ücretten brüt bulunur', () => {
    const b = bordroHesapla({ donem: '2026-06', gun: 30, ucretTipi: 'brut', ucret: 80000, sgkDurumu: 'normal', kumulatifMatrah: 180000 });
    const matrah = 80000 * 0.85;
    expect(b.gvMatrahi).toBe(matrah);
    expect(b.hesaplananGv).toBeCloseTo(10000 * 0.15 + (matrah - 10000) * 0.2, 2);
    expect(b.gelirVergisi).toBeCloseTo(b.hesaplananGv - 4211.33, 2);
    const n = bordroHesapla({ donem: '2026-03', gun: 30, ucretTipi: 'net', ucret: 50000, sgkDurumu: 'normal' });
    expect(n.net).toBeCloseTo(50000, 1);
    expect(n.brut).toBeGreaterThan(50000);
  });

  it('SGK tavanı, emekli (SGDP), teşvik, eksik gün, fazla mesai ve kesinti', () => {
    const t = bordroHesapla({ donem: '2026-02', gun: 30, ucretTipi: 'brut', ucret: 400000, sgkDurumu: 'normal' });
    expect(t.sgkMatrahi).toBe(297270);
    const e = bordroHesapla({ donem: '2026-02', gun: 30, ucretTipi: 'brut', ucret: 40000, sgkDurumu: 'emekli' });
    expect(e.sgkIsci).toBe(3000);
    expect(e.issizlikIsci).toBe(0);
    const ts = bordroHesapla({ donem: '2026-02', gun: 30, ucretTipi: 'brut', ucret: 40000, sgkDurumu: 'normal', tesvik: true });
    expect(ts.tesvikTutari).toBe(2000);
    const y = bordroHesapla({ donem: '2026-02', gun: 15, ucretTipi: 'brut', ucret: 60000, sgkDurumu: 'normal', fazlaMesaiSaat: 10,
      ekOdemeler: [{ ad: 'Yemek', tutar: 3000, sgk: false, gv: false, dv: false }], kesintiler: [{ ad: 'Avans', tutar: 5000 }] });
    expect(y.asilUcret).toBe(30000);
    expect(y.fazlaMesai).toBe(4000);
    expect(y.brut).toBe(37000);
    expect(y.sgkMatrahi).toBe(34000);
    expect(y.odenecek).toBe(y.net - 5000);
  });

  it('bordro günü giriş/çıkış ve ücretsiz izinle', () => {
    expect(bordroGunu('2026-01', '2020-01-01', null)).toBe(30);
    expect(bordroGunu('2026-02', '2026-02-16', null)).toBe(13);
    expect(bordroGunu('2026-03', '2020-01-01', '2026-03-10')).toBe(10);
    expect(bordroGunu('2026-03', '2020-01-01', null, 4)).toBe(26);
    expect(bordroGunu('2026-03', '2026-04-01', null)).toBe(0);
  });
});

describe('izin ve tatiller', () => {
  it('2026 dini bayramları ve izin gününden düşen tatiller', () => {
    const t = resmiTatiller(2026);
    expect(t.find((x) => x.tarih === '2026-03-20')?.ad).toContain('Ramazan');
    expect(t.find((x) => x.tarih === '2026-05-26')?.yarim).toBe(true);
    expect(resmiTatiller(2027).find((x) => x.tarih === '2027-05-19')?.ad).toContain('Gençlik');
    // 18-24 Mayıs 2026: pazar hariç 6 gün, 19 Mayıs tatil → 5.
    expect(izinGunuSay('2026-05-18', '2026-05-24', t)).toBe(5);
    expect(izinGunuSay('2026-05-18', '2026-05-24', t, false)).toBe(4);
  });

  it('yıllık izin hakkı kıdeme ve yaşa göre', () => {
    const h = yillikIzinHaklari('2015-03-01', '1990-01-01', '2026-12-01');
    expect(h.map((x) => x.gun)).toEqual([14, 14, 14, 14, 14, 20, 20, 20, 20, 20, 20]);
    expect(yillikIzinHaklari('2020-01-01', '1970-01-01', '2026-12-01')[0].gun).toBe(20);
    const d = izinDurumu('2023-06-01', null, '2026-12-01', 10);
    expect(d).toMatchObject({ hakEdilen: 42, kalan: 32, kidem: 3, sonrakiHakTarihi: '2027-06-01', sonrakiHakGun: 14 });
  });
  it('kıdem tavanı tarihe göre', () => {
    expect(kidemTavani('2026-03-01')).toBe(64948.77);
    expect(kidemTavani('2026-09-01')).toBe(73729.87);
  });
});

describe('PDKS', () => {
  it('vardiyaya göre geç kalma ve fazla mesai, gece vardiyası', () => {
    const v = { baslangic: '08:00', bitis: '16:30', mola: 30 };
    expect(pdksHesapla('08:15', '18:00', v)).toMatchObject({ calisma: 555, gecKalma: 15, fazlaMesai: 75 });
    expect(pdksHesapla('22:00', '06:30', { baslangic: '22:00', bitis: '06:30', mola: 30 })).toMatchObject({ calisma: 480, gecKalma: 0, fazlaMesai: 0 });
  });
});

describe('kimlik ve aktarım', () => {
  it('TCKN ve IBAN denetimi', () => {
    expect(tcknGecerliMi('10000000146')).toBe(true);
    expect(tcknGecerliMi('12345678901')).toBe(false);
    expect(ibanGecerliMi('TR33 0006 1005 1978 6457 8413 26')).toBe(true);
    expect(ibanGecerliMi('TR33 0006 1005 1978 6457 8413 27')).toBe(false);
  });
  it('başka programın bordro sütunlarını eşler ve eksik kalemleri tamamlar', () => {
    const e = bordroAktarimEsle(['TC Kimlik No', 'Adı Soyadı', 'Prim Günü', 'Toplam Brüt', 'SGK İşçi Payı', 'İşsizlik İşçi Payı', 'Gelir Vergisi', 'Damga Vergisi', 'Net Ücret']);
    expect(e).toMatchObject({ tckn: 'TC Kimlik No', adSoyad: 'Adı Soyadı', gun: 'Prim Günü', brut: 'Toplam Brüt', sgkIsci: 'SGK İşçi Payı', net: 'Net Ücret' });
    const r = bordroAktarimSatiriDogrula({ tckn: '10000000146', brut: '40.000,00', sgkIsci: '5.600,00', issizlikIsci: '400,00', gelirVergisi: '889,67', damgaVergisi: '52,90', net: '33.057,43' });
    expect(r.hatalar).toEqual([]);
    expect(r.veri).toMatchObject({ gun: 30, sgkMatrahi: 40000, gvMatrahi: 34000, odenecek: 33057.43 });
    const k = bordroAktarimSatiriDogrula({ tckn: '10000000146', brut: '40000', net: '30000' });
    expect(k.uyarilar.length).toBe(1);
    expect(bordroAktarimSatiriDogrula({ brut: '1' }).hatalar[0]).toContain('sicil');
  });
});

describe('İK muhasebe fişi ve raporlar', () => {
  const c = () => new HesapCozucu(new Map(standartHesapPlani().map((h) => [h.kod, h])), VARSAYILAN_MUHASEBE_AYARI, new Map());
  it('tahakkuk fişi denk ve doğru hesaplara', () => {
    const b = bordroHesapla({ donem: '2026-01', gun: 30, ucretTipi: 'brut', ucret: 60000, sgkDurumu: 'normal', tesvik: true, kesintiler: [{ ad: 'Avans', tutar: 1000 }] });
    const t = ikFisi({ tur: 'tahakkuk', no: 'IKT-2026-00001', tarih: '2026-01-31', donem: '2026-01', toplam: bordroToplami([b]) }, c());
    expect(t.hatalar).toEqual([]);
    const h = (k: string) => t.satirlar.filter((s) => s.hesapKodu === k).reduce((x, s) => x + s.borc - s.alacak, 0);
    expect(h('770.01')).toBeCloseTo(b.maliyet, 2);
    expect(-h('335.01')).toBeCloseTo(b.odenecek, 2);
    expect(-h('336.01')).toBe(1000);
    const o = ikFisi({ tur: 'odeme', no: 'IKO-2026-00001', tarih: '2026-02-05', donem: '2026-01', toplam: bordroToplami([b]), odemeHesabi: 'banka' }, c());
    expect(o.satirlar.map((s) => s.hesapKodu)).toEqual(['335.01', '102.01']);
  });
  it('yıllık tablo personel × ay', () => {
    const s = (donem: string, brut: number) => ({ ...bordroHesapla({ donem, gun: 30, ucretTipi: 'brut', ucret: brut, sgkDurumu: 'normal' }), personelId: 'p1', personelKod: '1', adSoyad: 'A' });
    const t = yillikTablo([s('2026-01', 40000), s('2026-02', 42000)], 'brut');
    expect(t[0].aylar.slice(0, 3)).toEqual([40000, 42000, 0]);
    expect(t[0].toplam).toBe(82000);
  });
});
