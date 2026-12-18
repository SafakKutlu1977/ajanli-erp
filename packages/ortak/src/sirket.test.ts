import { describe, expect, it } from 'vitest';
import { adresBirlestir, sirketBilgileriHatasi, sirketKunyeTemizle } from './sirket.js';

describe('şirket bilgileri', () => {
  it('adres parçaları tek satıra birleşir', () => {
    expect(adresBirlestir({ mahalle: 'ORHANTEPE MAH.', cadde: 'ÇINAR CAD.', binaAdi: 'ERDOĞAN APT.', binaNo: '13 B', postaKodu: '34865' }))
      .toBe('ORHANTEPE MAH. ÇINAR CAD. ERDOĞAN APT. No:13 B 34865');
    expect(adresBirlestir({})).toBeNull();
  });
  it('künye doğrulanır, bilinmeyen alanlar atılır', () => {
    const k = sirketKunyeTemizle({ kisaAd: ' Acaip ', mersisNo: '0473078324900001', efaturaPk: 'urn:mail:pk@ornek.com', bilinmeyen: 'x', ozelAlanlar: { 'Şube sayısı': '12' } });
    expect(k).toEqual({ kisaAd: 'Acaip', mersisNo: '0473078324900001', efaturaPk: 'urn:mail:pk@ornek.com', ozelAlanlar: { 'Şube sayısı': '12' } });
    expect(() => sirketKunyeTemizle({ mersisNo: '123' })).toThrow(/MERSİS/);
    expect(() => sirketKunyeTemizle({ postaKodu: '3486' })).toThrow(/Posta/);
    expect(() => sirketKunyeTemizle({ efaturaGb: 'pk@ornek.com' })).toThrow(/urn:mail/);
    expect(() => sirketKunyeTemizle({ earsivImza: { tckn: '12345678901' } })).toThrow(/kimlik/);
    expect(() => sirketKunyeTemizle({ dokumanlar: [{ ad: 'a.pdf', veri: 'javascript:alert(1)' }] })).toThrow(/geçersiz/);
  });
  it('vergi no yalnızca değiştiğinde kontrol hanesiyle denetlenir', () => {
    const g = { unvan: 'Örnek A.Ş.', vergiNo: '1111111111', vergiDairesi: null, il: null, ilce: null, telefon: null, eposta: null, web: null, iban: null, logo: null, kunye: {} };
    expect(sirketBilgileriHatasi(g, '1111111111')).toBeNull();
    expect(sirketBilgileriHatasi(g, '2222222222')).toMatch(/kontrol hanesi/);
    expect(sirketBilgileriHatasi({ ...g, unvan: '' })).toMatch(/zorunlu/);
  });
});
