import { describe, expect, it } from 'vitest';
import { devreyeAlmaAdimlari, devreyeAlmaOzeti } from './devreyeAlma.js';

const bos = { depoSayisi: 0, urunler: [], cariler: [], finansHesaplari: [], fiyatGrubuSayisi: 0, aracSayisi: 0 };

describe('devreye alma', () => {
  it('boş firmada zorunlu adımlar eksik görünür', () => {
    const a = devreyeAlmaAdimlari(bos);
    expect(a.find((x) => x.kod === 'depo')!.durum).toBe('eksik');
    expect(a.find((x) => x.kod === 'hesap-plani')!.durum).toBe('eksik');
    expect(devreyeAlmaOzeti(a)).toMatchObject({ hazir: false, tamam: 0 });
    expect(a.every((x) => x.aciklama && x.rota && x.detay)).toBe(true);
  });
  it('kısmen yapılanlar kısmi, tamamlananlar yapıldı sayılır', () => {
    const a = devreyeAlmaAdimlari({ ...bos, depoSayisi: 1,
      urunler: [{ aktif: true, satisFiyati: 10, toplamStok: 5 }, { aktif: true, satisFiyati: null, toplamStok: 0 }] });
    expect(a.find((x) => x.kod === 'depo')!.durum).toBe('tamam');
    const f = a.find((x) => x.kod === 'urun-fiyat')!;
    expect(f.durum).toBe('kismi');
    expect(f.detay).toBe('2 satılan üründen 1 tanesinin satış fiyatı yok');
  });
});
