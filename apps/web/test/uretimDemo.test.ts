import { beforeEach, describe, expect, it } from 'vitest';
import { drawingSVG, gs1_128, gs1datamatrix, gs1qrcode, qrcode } from 'bwip-js/browser';
import { gs1Coz } from '@erp/ortak';
import { demoApi } from '../src/api/demo';
import { gs1128Bolumleri, karekodSvg } from '../src/bilesenler/Etiket';

const F = 'f-merkez';
const cizim = { gs1datamatrix, gs1qrcode, qrcode };

// Önizlemedeki üretim modülü sunucudaki kuralları uygular; etiket içerikleri gerçek karekoda çizilebilmeli.
describe('demo üretim', () => {
  let api: ReturnType<typeof demoApi>;
  beforeEach(async () => { api = demoApi(); api.sifirla(); await api.giris('merkez@ornek.test', 'demo'); });

  it('örnek reçeteler ve fişler kurulur; tamamlanan fiş stok, maliyet ve muhasebe yazar', async () => {
    const receteler = await api.receteler(F);
    expect(receteler.map((r) => r.kod)).toEqual(['RCT.0001', 'RCT.0002']);
    const fisler = await api.uretimFisleri(F);
    expect(fisler.map((f) => f.durum).sort()).toEqual(['planlandi', 'tamamlandi', 'uretimde']);
    const tamam = await api.uretimFisi(F, fisler.find((f) => f.durum === 'tamamlandi')!.id);
    expect(tamam.uretilenMiktar).toBe(100);
    expect(tamam.kayitlar).toHaveLength(3);
    expect(tamam.muhasebeFisId).toBeTruthy();
    expect(tamam.hareketler.filter((h) => h.yon === 1)).toMatchObject([{ tur: 'uretim_giris', miktar: 100, lotNo: tamam.lotNo }]);
    // Kıyma FEFO: son kullanma tarihi yakın parti (KY261201) önce
    const kiyma = tamam.hareketler.filter((h) => h.urunKodu === 'HAM-005');
    expect(kiyma[0].lotNo).toBe('KY261201');
    expect(tamam.birimMaliyet).toBeGreaterThan(0);
  });

  it('kg bazlı üretim kaydı GS1 karekod üretir, tamamlanınca mamul lotuyla stoğa girer', async () => {
    const f = (await api.uretimFisleri(F)).find((x) => x.durum === 'uretimde')!;
    const r = await api.uretimKaydiEkle(F, f.id, { miktar: 25.03, dara: 1.2 });
    const e = r.eklenen[0].etiket;
    expect(e).toMatchObject({ sembol: 'gs1datamatrix', gs1: true });
    expect(e.icerik).toContain('(3103)025030');
    expect(gs1Coz(e.icerik)).toMatchObject({ lot: f.lotNo, seri: r.eklenen[0].seriNo, netKg: 25.03 });
    expect(karekodSvg(e.sembol, e.icerik).svg).toMatch(/^<svg/);
    const son = await api.uretimTamamla(F, f.id);
    expect(son.durum).toBe('tamamlandi');
    expect(son.uretilenMiktar).toBeCloseTo(25.12 + 24.86 + 25.03, 3);
    const izle = await api.uretimIzle(F, r.eklenen[0].seriNo);
    expect(izle).toMatchObject({ bulundu: true, kayitId: r.eklenen[0].id });
    await expect(api.uretimGeriAl(F, f.id)).resolves.toMatchObject({ durum: 'uretimde' });
  });

  it('bütün örnek etiketler ve taşıyıcı SSCC etiketi barkod kütüphanesiyle çizilir', async () => {
    for (const o of await api.uretimFisleri(F)) {
      const f = await api.uretimFisi(F, o.id);
      for (const k of f.kayitlar) expect(() => cizim[k.etiket.sembol]({ bcid: k.etiket.sembol, text: k.etiket.icerik }, drawingSVG())).not.toThrow();
      for (const t of f.tasiyicilar) {
        expect(t.etiket.hatalar).toEqual([]);
        for (const b of gs1128Bolumleri(t.etiket.alanlar)) expect(() => gs1_128({ bcid: 'gs1-128', text: b }, drawingSVG())).not.toThrow();
      }
    }
  });

  it('taşıyıcı tanımları: kasa kapasitesi dolunca kapanır, kayıt taşınır, brüt ağırlık basılır', async () => {
    const tanimlar = await api.tasiyiciTanimlari(F);
    expect(tanimlar.map((t) => t.kod)).toEqual(['KS-01', 'PL-01', 'PL-02']);
    const kasa = tanimlar.find((t) => t.kod === 'KS-01')!;
    const f = (await api.uretimFisleri(F)).find((x) => x.durum === 'uretimde')!;
    let d = await api.uretimTasiyiciAc(F, f.id, kasa.id);
    const t = d.tasiyicilar.at(-1)!;
    expect(t).toMatchObject({ tanimKodu: 'KS-01', tip: 'kasa', kapali: false, kapasiteAdet: 4 });
    for (let i = 0; i < 4; i++) d = (await api.uretimKaydiEkle(F, f.id, { miktar: 5, dara: 0.2, tasiyiciId: t.id })).fis;
    const dolu = d.tasiyicilar.find((x) => x.id === t.id)!;
    expect(dolu).toMatchObject({ kapali: true, kayitSayisi: 4, miktar: 20 });
    expect(dolu.brutKg).toBeCloseTo(20 + 4 * 0.2 + 1.8, 3);
    expect(dolu.etiket.metin).toContain('(3303)022600');
    await expect(api.uretimKaydiEkle(F, f.id, { miktar: 5, tasiyiciId: t.id })).rejects.toBeTruthy();
    const k = d.kayitlar.find((x) => x.tasiyiciId === t.id)!;
    d = await api.uretimKaydiTasi(F, f.id, k.id, null);
    expect(d.kayitlar.find((x) => x.id === k.id)!.tasiyiciId).toBeNull();
    expect((await api.tasiyiciTanimlari(F)).find((x) => x.id === kasa.id)!.kullanimSayisi).toBe(1);
    await expect(api.tasiyiciTanimSil(F, kasa.id)).rejects.toMatchObject({ durum: 409 });
  });

  it('hızlı üretim, yetersiz stok ve Digital Link ayarı', async () => {
    const r = (await api.receteler(F)).find((x) => x.kod === 'RCT.0001')!;
    await expect(api.uretimFisiOlustur(F, { receteId: r.id, planlananMiktar: 100000, tamamla: true })).rejects.toMatchObject({ durum: 409 });
    const a = await api.uretimAyar(F);
    await api.uretimAyarKaydet(F, { ...a, karekodTipi: 'dijitalLink' });
    const f = await api.uretimFisiOlustur(F, { receteId: r.id, planlananMiktar: 10, tamamla: true });
    expect(f.durum).toBe('tamamlandi');
    expect(f.kayitlar[0].etiket.sembol).toBe('qrcode');
    expect(f.kayitlar[0].etiket.icerik).toMatch(/^https:\/\/id\.gs1\.org\/01\/\d{14}\/10\//);
  });
});
