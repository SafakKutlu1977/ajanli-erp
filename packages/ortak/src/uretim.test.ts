import { describe, expect, it } from 'vitest';
import {
  agirlikAi, dijitalLink, gs1EtiketIcerigi, gtin14, icKarekodMetni, lotNoUret, ortalamaBirimMaliyet, receteHatasi, receteIhtiyaci, receteKoduOner,
  seriNoUret, sktHesapla, ssccOlustur, tasiyiciEtiketi, toleransDurumu, uretilebilirMiktar, uretimAyariHatasi, uretimEtiketi, uretimFisNo,
  uretimMaliyeti, VARSAYILAN_URETIM_AYARI, tasiyiciTanimHatasi, tasiyiciSigmaHatasi, tasiyiciDoldu,
} from './uretim.js';
import { gs1Coz } from './wms.js';
import { eanKontrolHanesi } from './barkod.js';
import { HesapCozucu, VARSAYILAN_MUHASEBE_AYARI, standartHesapPlani, uretimFisi } from './muhasebe.js';

const recete = { urunId: 'M', miktar: 25, satirlar: [{ urunId: 'A', miktar: 20, tolerans: 5 }, { urunId: 'B', miktar: 5 }, { urunId: 'Y', miktar: 0.5, sabit: true }] };

describe('üretim reçetesi', () => {
  it('doğrulama: miktar, tekrar, kendisi ve döngü', () => {
    expect(receteHatasi(recete)).toBeNull();
    expect(receteHatasi({ ...recete, miktar: 0 })).toMatch(/Reçete miktarı/);
    expect(receteHatasi({ ...recete, satirlar: [] })).toMatch(/en az bir/);
    expect(receteHatasi({ ...recete, satirlar: [{ urunId: 'M', miktar: 1 }] })).toMatch(/kendi reçetesinde/);
    expect(receteHatasi({ ...recete, satirlar: [{ urunId: 'A', miktar: 1 }, { urunId: 'A', miktar: 2 }] })).toMatch(/iki kez/);
    expect(receteHatasi({ ...recete, satirlar: [{ urunId: 'A', miktar: 1, tolerans: 120 }] })).toMatch(/Tolerans/);
    // B, C'den; C de M'den üretiliyorsa M'nin B'den üretilmesi döngüdür.
    expect(receteHatasi(recete, new Map([['B', ['C']], ['C', ['M']]]))).toMatch(/döngü/);
    expect(receteHatasi(recete, new Map([['B', ['C']], ['C', ['D']]]))).toBeNull();
  });

  it('ihtiyaç ölçeklenir, sabit tüketim değişmez; tolerans aralığı', () => {
    const i = receteIhtiyaci(recete, 50);
    expect(i).toEqual([
      { urunId: 'A', miktar: 40, alt: 38, ust: 42, sabit: false },
      { urunId: 'B', miktar: 10, alt: 10, ust: 10, sabit: false },
      { urunId: 'Y', miktar: 0.5, alt: 0.5, ust: 0.5, sabit: true },
    ]);
    expect(toleransDurumu(40, 41.5, 5)).toBe('uygun');
    expect(toleransDurumu(40, 42.5, 5)).toBe('fazla');
    expect(toleransDurumu(40, 37, 5)).toBe('eksik');
    expect(toleransDurumu(10, 10)).toBe('uygun');
  });

  it('stokla üretilebilir miktar en kısıtlı malzemeye göre', () => {
    expect(uretilebilirMiktar(recete, new Map([['A', 100], ['B', 10], ['Y', 1]]))).toBe(50);
    expect(uretilebilirMiktar(recete, new Map([['A', 100], ['B', 100], ['Y', 0.4]]))).toBe(0);
    expect(uretilebilirMiktar(recete, new Map([['A', 7], ['B', 100], ['Y', 1]]))).toBe(8.75);
  });

  it('kod, numara, lot, seri ve SKT', () => {
    expect(receteKoduOner(['RCT.0002', 'RCT.0011', 'X'])).toBe('RCT.0012');
    expect(receteKoduOner([])).toBe('RCT.0001');
    expect(uretimFisNo(2026, 42)).toBe('URT-2026-00042');
    expect(lotNoUret('2026-12-18', 42)).toBe('2612180042');
    expect(seriNoUret('2612180042', 7)).toBe('2612180042-007');
    expect(sktHesapla('2026-12-18', 31)).toBe('2027-01-18');
    expect(sktHesapla('2026-12-18', null)).toBeNull();
  });
});

describe('üretim maliyeti', () => {
  it('malzeme + işletme gideri + ek gider, birim maliyet', () => {
    expect(uretimMaliyeti({ satirlar: [{ miktar: 40, birimMaliyet: 100 }, { miktar: 10, birimMaliyet: 12.5 }], uretilen: 50, birimIsletmeGideri: 2, ekGider: 75 }))
      .toEqual({ malzeme: 4125, gider: 175, toplam: 4300, birimMaliyet: 86 });
    expect(uretimMaliyeti({ satirlar: [], uretilen: 0 }).birimMaliyet).toBe(0);
  });
  it('ağırlıklı ortalama alış maliyeti, yoksa kart fiyatı', () => {
    expect(ortalamaBirimMaliyet([{ miktar: 100, birimMaliyet: 10 }, { miktar: 300, birimMaliyet: 14 }, { miktar: 50, birimMaliyet: null }])).toBe(13);
    expect(ortalamaBirimMaliyet([], 7.5)).toBe(7.5);
    expect(ortalamaBirimMaliyet([])).toBe(0);
  });
});

describe('GS1 etiket', () => {
  it('GTIN-14 ve ağırlık alanı', () => {
    expect(gtin14('8690000000012')).toBe('08690000000012');
    expect(gtin14('8690000000013')).toBeUndefined();
    expect(gtin14('96385074')).toBe('00000096385074');
    expect(gtin14(null)).toBeUndefined();
    expect(agirlikAi(25)).toEqual({ ai: '3103', deger: '025000' });
    expect(agirlikAi(518.22)).toEqual({ ai: '3103', deger: '518220' });
    expect(agirlikAi(0.125)).toEqual({ ai: '3103', deger: '000125' });
    expect(agirlikAi(1250.5)).toEqual({ ai: '3102', deger: '125050' });
    expect(() => agirlikAi(0)).toThrow();
  });

  it('karekod içeriği GS1 sırasıyla; ham biçim wms çözücüsüyle geri okunur', () => {
    const ic = gs1EtiketIcerigi({ gtin: '8690000000012', uretimTarihi: '2026-12-18', skt: '2027-01-18', lotNo: '2612180042', seriNo: '2612180042-001', netKg: 25 });
    expect(ic.hatalar).toEqual([]);
    expect(ic.metin).toBe('(01)08690000000012(11)261218(17)270118(3103)025000(10)2612180042(21)2612180042-001');
    expect(ic.ham).toBe('01086900000000121126121817270118310302500010' + '2612180042\u001d212612180042-001');
    expect(gs1Coz(ic.metin)).toMatchObject({ barkod: '8690000000012', skt: '2027-01-18', lot: '2612180042', seri: '2612180042-001', netKg: 25 });
    expect(gs1Coz(ic.ham)).toMatchObject({ barkod: '8690000000012', skt: '2027-01-18', lot: '2612180042', seri: '2612180042-001', netKg: 25 });
  });

  it('hatalı girdiler', () => {
    expect(gs1EtiketIcerigi({ lotNo: 'A' }).hatalar).toContain('Etikette GTIN ya da SSCC olmalı.');
    expect(gs1EtiketIcerigi({ gtin: '8690000000013' }).hatalar[0]).toMatch(/GTIN geçersiz/);
    expect(gs1EtiketIcerigi({ gtin: '8690000000012', lotNo: 'ÇİĞ KÖFTE' }).hatalar[0]).toMatch(/GS1 karakter/);
    expect(gs1EtiketIcerigi({ gtin: '8690000000012', lotNo: 'X'.repeat(21) }).hatalar).toHaveLength(1);
    expect(gs1EtiketIcerigi({ gtin: '8690000000012', uretimTarihi: '2027-01-02', skt: '2027-01-01' }).hatalar[0]).toMatch(/önce olamaz/);
    expect(gs1EtiketIcerigi({ gtin: '8690000000012', icerikGtin: '8690000000012' }).hatalar[0]).toMatch(/birlikte/);
  });

  it('SSCC kontrol haneli 18 hane; taşıyıcı etiketi (00)(02)(37)', () => {
    const s = ssccOlustur('8690000', 15, 3);
    expect(s).toHaveLength(18);
    expect(s.slice(0, 17)).toBe('38690000000000015');
    expect(Number(s[17])).toBe(eanKontrolHanesi(s.slice(0, 17)));
    expect(() => ssccOlustur('123', 1)).toThrow();
    expect(() => ssccOlustur('869000012345', 99999)).toThrow();
    const t = tasiyiciEtiketi({ sscc: s, barkod: '8690000000012', birim: 'ADET', toplamMiktar: 48, kayitSayisi: 4, lotNo: 'L1', skt: '2027-01-18' });
    expect(t.hatalar).toEqual([]);
    expect(t.metin).toBe(`(00)${s}(02)08690000000012(17)270118(37)4(10)L1`);
    const kg = tasiyiciEtiketi({ sscc: s, barkod: null, birim: 'KG', toplamMiktar: 100.5, kayitSayisi: 4 });
    expect(kg.metin).toBe(`(00)${s}(3103)100500`);
  });

  it('Digital Link URI', () => {
    expect(dijitalLink({ gtin: '8690000000012', lotNo: 'AB/1', seriNo: '7', skt: '2027-01-18', netKg: 1.5 }))
      .toBe('https://id.gs1.org/01/08690000000012/10/AB%2F1/21/7?17=270118&3103=001500');
    expect(dijitalLink({ gtin: '8690000000012' }, 'https://qr.ornek.com.tr/')).toBe('https://qr.ornek.com.tr/01/08690000000012');
    expect(() => dijitalLink({ lotNo: 'x' })).toThrow();
  });

  it('üretim kaydı etiketi: GS1, iç karekod ve satılamaz', () => {
    const ayar = VARSAYILAN_URETIM_AYARI;
    const kg = uretimEtiketi({ barkod: '8690000000012', urunKodu: '01.0008', birim: 'KG', miktar: 25, lotNo: 'L1', seriNo: 'L1-001', uretimTarihi: '2026-12-18', skt: '2027-01-18', ayar });
    expect(kg).toMatchObject({ sembol: 'gs1datamatrix', gs1: true, uyarilar: [], icerik: '(01)08690000000012(11)261218(17)270118(3103)025000(10)L1(21)L1-001' });
    const adet = uretimEtiketi({ barkod: '8690000000012', urunKodu: 'X', birim: 'ADET', miktar: 12, lotNo: 'L1', ayar: { ...ayar, karekodTipi: 'gs1qrcode' } });
    expect(adet).toMatchObject({ sembol: 'gs1qrcode', icerik: '(01)08690000000012(30)12(10)L1' });
    const dl = uretimEtiketi({ barkod: '8690000000012', urunKodu: 'X', birim: 'ADET', miktar: 1, seriNo: 'S1', ayar: { ...ayar, karekodTipi: 'dijitalLink' } });
    expect(dl).toMatchObject({ sembol: 'qrcode', gs1: true, icerik: 'https://id.gs1.org/01/08690000000012/21/S1' });
    const ic = uretimEtiketi({ barkod: null, urunKodu: '151.001', birim: 'KG', miktar: 423.35, lotNo: 'L2', ayar });
    expect(ic).toMatchObject({ sembol: 'qrcode', gs1: false, icerik: 'DAWN:URUN=151.001;LOT=L2;MIKTAR=423.35 KG' });
    expect(ic.uyarilar[0]).toMatch(/GTIN/);
    const sat = uretimEtiketi({ barkod: '8690000000012', urunKodu: 'A', birim: 'KG', miktar: 1, satilamaz: true, ayar });
    expect(sat).toMatchObject({ gs1: false, uyarilar: [] });
    expect(sat.icerik.endsWith(';SATILAMAZ')).toBe(true);
    expect(icKarekodMetni({ urunKodu: 'K', skt: '2027-01-01', seriNo: 'S' })).toBe('DAWN:URUN=K;SKT=2027-01-01;SERI=S');
  });

  it('ayar doğrulaması', () => {
    expect(uretimAyariHatasi(VARSAYILAN_URETIM_AYARI)).toBeNull();
    expect(uretimAyariHatasi({ ...VARSAYILAN_URETIM_AYARI, gs1FirmaOneki: '86900' })).toMatch(/ön eki/);
    expect(uretimAyariHatasi({ ...VARSAYILAN_URETIM_AYARI, karekodTipi: 'dijitalLink', dijitalLinkAlanAdi: 'http://x' })).toMatch(/Digital Link/);
  });
});

describe('üretim muhasebesi', () => {
  const c = () => new HesapCozucu(new Map(standartHesapPlani().map((h) => [h.kod, h])), structuredClone(VARSAYILAN_MUHASEBE_AYARI), new Map());
  const u = (kod: string, muhasebeKodu: string | null = null) => ({ id: kod, kod, ad: kod, muhasebeKodu, baglantiId: null });
  it('710 / 150, 152 / 711 + 731', () => {
    const t = uretimFisi({ no: 'URT-2026-00001', tarih: '2026-12-18', mamul: { urun: u('M', '152.01'), miktar: 50 },
      tuketim: [{ urun: u('A', '150.01'), miktar: 40, birimMaliyet: 100 }, { urun: u('B', '150.01'), miktar: 10, birimMaliyet: 12.5 }], gider: 175 }, c());
    expect(t.hatalar).toEqual([]);
    const bakiye = (kod: string) => t.satirlar.filter((s) => s.hesapKodu === kod).reduce((x, s) => x + s.borc - s.alacak, 0);
    expect(bakiye('710.01')).toBe(4125);
    expect(bakiye('150.01')).toBe(-4125);
    expect(bakiye('152.01')).toBe(4300);
    expect(bakiye('711.01')).toBe(-4125);
    expect(bakiye('731.01')).toBe(-175);
  });
  it('maliyetsiz üretim muhasebeye etki etmez', () => {
    expect(uretimFisi({ no: 'X', tarih: '2026-12-18', mamul: { urun: u('M'), miktar: 1 }, tuketim: [{ urun: u('A'), miktar: 1, birimMaliyet: 0 }], gider: 0 }, c()).gerekmez).toBe(true);
  });
});

describe('taşıyıcı tanımları', () => {
  it('tanım doğrulaması', () => {
    const t = { kod: 'KS-01', ad: 'Plastik kasa', tip: 'kasa' as const, dara: 1.8, kapasiteAdet: 4, kapasiteKg: 100 };
    expect(tasiyiciTanimHatasi(t)).toBeNull();
    expect(tasiyiciTanimHatasi({ ...t, kod: '' })).toMatch(/kodu/);
    expect(tasiyiciTanimHatasi({ ...t, dara: -1 })).toMatch(/Dara/);
    expect(tasiyiciTanimHatasi({ ...t, kapasiteAdet: 0 })).toMatch(/Adet/);
    expect(tasiyiciTanimHatasi({ ...t, tip: 'kutu' as never })).toMatch(/tipi/);
  });
  it('kapasite: adet ve kg', () => {
    const k = { kapasiteAdet: 4, kapasiteKg: 100 };
    expect(tasiyiciSigmaHatasi(k, { adet: 3, kg: 75 }, { adet: 1, kg: 25 })).toBeNull();
    expect(tasiyiciSigmaHatasi(k, { adet: 4, kg: 75 }, { adet: 1, kg: 1 })).toMatch(/dolu/);
    expect(tasiyiciSigmaHatasi(k, { adet: 1, kg: 80 }, { adet: 1, kg: 25 })).toMatch(/100 kg/);
    // Ağırlık birimi olmayan üründe kg denetlenmez
    expect(tasiyiciSigmaHatasi(k, { adet: 1, kg: 0 }, { adet: 1 })).toBeNull();
    expect(tasiyiciDoldu(k, { adet: 4, kg: 10 })).toBe(true);
    expect(tasiyiciDoldu(k, { adet: 2, kg: 100 })).toBe(true);
    expect(tasiyiciDoldu({ kapasiteAdet: null, kapasiteKg: null }, { adet: 99, kg: 9999 })).toBe(false);
  });
  it('taşıyıcı etiketi brüt ağırlığı (330n) dara ile basar ve okuyucu çözer', () => {
    const barkod = '869000000010' + eanKontrolHanesi('869000000010');
    const e = tasiyiciEtiketi({ sscc: ssccOlustur('8690000', 7), barkod, birim: 'KG', toplamMiktar: 100.25, kayitSayisi: 4, lotNo: 'L1', daraKg: 27.2 });
    expect(e.hatalar).toEqual([]);
    expect(e.alanlar.map((a) => a.ai)).toEqual(['00', '02', '3103', '3303', '37', '10']);
    expect(e.alanlar.find((a) => a.ai === '3303')).toMatchObject({ ad: 'Brüt ağırlık (kg)', deger: '127450' });
    expect(gs1Coz(e.ham)).toMatchObject({ netKg: 100.25, lot: 'L1' });
    expect(gs1Coz(e.metin)).toMatchObject({ netKg: 100.25 });
  });
});
