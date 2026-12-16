import { beforeEach, describe, expect, it } from 'vitest';
import { demoApi } from '../src/api/demo';

// Demo API, önizlemede sunucudaki kuralların aynısını uygulamalı.
describe('demo API', () => {
  let api: ReturnType<typeof demoApi>;
  beforeEach(() => { api = demoApi(); api.sifirla(); });

  it('franchise sahibi yalnızca kendi firmasını görür', async () => {
    await api.giris('kadikoy@ornek.test', 'demo');
    expect((await api.ben()).firmalar.map((f) => f.id)).toEqual(['f-kadikoy']);
    await expect(api.cariler('f-merkez')).rejects.toMatchObject({ durum: 404 });
  });

  it('yanlış parola reddedilir', async () => {
    await expect(api.giris('merkez@ornek.test', 'x')).rejects.toMatchObject({ durum: 401 });
  });

  it('eksi stoğa izin vermez, transfer iki depoyu günceller', async () => {
    await api.giris('kadikoy@ornek.test', 'demo');
    await expect(api.stokHareketEkle('f-kadikoy', { depoId: 'd-kdk', urunId: 'u1', tur: 'cikis', miktar: 99999 }))
      .rejects.toMatchObject({ kod: 'yetersiz_stok' });
    await api.transfer('f-kadikoy', { kaynakDepoId: 'd-kdk', hedefDepoId: 'd-kdk-s', urunId: 'u1', miktar: 34 });
    const stok = await api.stok('f-kadikoy');
    expect(stok.find((s) => s.depoId === 'd-kdk' && s.urunId === 'u1')!.miktar).toBe(200);
    expect(stok.find((s) => s.depoId === 'd-kdk-s' && s.urunId === 'u1')!.miktar).toBe(34);
  });

  it('franchise ortak ürün tanımlayamaz', async () => {
    await api.giris('kadikoy@ornek.test', 'demo');
    await expect(api.urunEkle('f-kadikoy', { kod: 'X', ad: 'X ürün', birim: 'ADET', kdvOrani: 20, kritikStok: 0, lotTakibi: false, sktTakibi: false, ortak: true }))
      .rejects.toMatchObject({ durum: 403 });
  });

  it('cari bakiyesi yürüyen toplamla hesaplanır', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const c = await api.cari('f-merkez', 'c1');
    expect(c.bakiye).toBe(-14400);
    expect(c.hareketler[0].bakiye).toBe(-14400);
  });

  it('önizleme asistanı açıkça işaretlenir, kritik stok ve rapor önerisi verir', async () => {
    await api.giris('kadikoy@ornek.test', 'demo');
    const k = await api.ajanSor('Hangi ürünler kritik seviyede?');
    expect(k.onizleme).toBe(true);
    expect(k.stokUyarilari!.every((u) => u.firma.startsWith('Kadıköy'))).toBe(true);
    const r = await api.ajanSor('ürün bazında fire raporu');
    expect(r.raporOnerisi!.tanim.veriSeti).toBe('stok_hareketleri');
  });
});
