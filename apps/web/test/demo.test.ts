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

  it('sipariş akışı: taslak, onay, kısmi sevk stoğu düşer', async () => {
    await api.giris('kadikoy@ornek.test', 'demo');
    const once = (await api.stok('f-kadikoy')).find((x) => x.depoId === 'd-kdk' && x.urunId === 'u1')!.miktar;
    const s = await api.siparisEkle('f-kadikoy', { tur: 'satis', cariId: 'c5', depoId: 'd-kdk', satirlar: [{ urunId: 'u1', miktar: 20, birimFiyat: 30, iskontoOrani: 0 }] });
    expect(s.no).toMatch(/^SS-\d{4}-00002$/);
    await expect(api.siparisTeslim('f-kadikoy', s.id, { satirlar: [{ satirId: s.satirlar[0].id, miktar: 5 }] })).rejects.toMatchObject({ durum: 409 });
    await api.siparisOnayla('f-kadikoy', s.id);
    const t = await api.siparisTeslim('f-kadikoy', s.id, { satirlar: [{ satirId: s.satirlar[0].id, miktar: 5 }] });
    expect(t.durum).toBe('kismi');
    expect((await api.stok('f-kadikoy')).find((x) => x.depoId === 'd-kdk' && x.urunId === 'u1')!.miktar).toBe(once - 5);
    await expect(api.siparisEkle('f-kadikoy', { tur: 'satinalma', cariId: 'c5', depoId: 'd-kdk', satirlar: [{ urunId: 'u1', miktar: 1, birimFiyat: 1, iskontoOrani: 0 }] }))
      .rejects.toMatchObject({ durum: 400 });
  });

  it('teslim edilen sipariş faturalanır, e-Fatura XML üretilir ve cari borçlanır', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const once = (await api.cari('f-merkez', 'c3')).bakiye;
    // Açık sevkiyattaki miktar doğrudan teslim edilemez
    await expect(api.siparisTeslim('f-merkez', 'sp2', { satirlar: [{ satirId: 'sp2-1', miktar: 100 }] })).rejects.toMatchObject({ durum: 400 });
    await api.sevkiyatIptal('f-merkez', 'sv2');
    await api.siparisTeslim('f-merkez', 'sp2', { satirlar: [{ satirId: 'sp2-1', miktar: 100 }] });
    const f = await api.siparisFaturala('f-merkez', 'sp2', {});
    expect(f.senaryo).toBe('TICARIFATURA');
    expect(f.genelToplam).toBe(2424);
    expect(f.no).toMatch(/^ORB\d{4}00000000\d$/);
    expect((await api.cari('f-merkez', 'c3')).bakiye).toBe(once + 2424);
    expect(await api.faturaXml('f-merkez', f.id)).toContain('<cbc:PayableAmount currencyID="TRY">2424.00</cbc:PayableAmount>');
    await expect(api.siparisFaturala('f-merkez', 'sp2', {})).rejects.toMatchObject({ durum: 409 });
    expect((await api.faturaGonder('f-merkez', f.id)).durum).toBe('gonderildi');
    expect((await api.faturaDurum('f-merkez', f.id)).durum).toBe('kabul');
  });

  it('sevkiyat: topla, yola çıkar, e-İrsaliye gönder, teslim et', async () => {
    await api.giris('merkez@ornek.test', 'demo');
    const tl = await api.toplamaListesi('f-merkez');
    expect(tl.map((x) => x.rafReyon)).toEqual(['K1-A-01', 'S1-A-01']);
    await api.sevkiyatTopla('f-merkez', 'sv2', [{ satirId: 'sv2-1', toplanan: 390 }, { satirId: 'sv2-2', toplanan: 1000 }]);
    await expect(api.sevkiyatYolaCikar('f-merkez', 'sv2', { soforTckn: '12345678901' })).rejects.toMatchObject({ durum: 400 });
    const y = await api.sevkiyatYolaCikar('f-merkez', 'sv2', {});
    expect(y).toMatchObject({ durum: 'yolda', irsaliyeNo: 'ORI2026000000003', eDurum: 'hazir', plaka: '34DWN101' });
    expect(await api.irsaliyeXml('f-merkez', 'sv2')).toContain('<cbc:DeliveredQuantity unitCode="C62">390</cbc:DeliveredQuantity>');
    const sp = await api.siparis('f-merkez', 'sp2');
    expect(sp.durum).toBe('kismi');
    expect((await api.irsaliyeGonder('f-merkez', 'sv2')).eDurum).toBe('gonderildi');
    expect((await api.sevkiyatTeslim('f-merkez', 'sv2', 'Zeynep Ak')).durum).toBe('teslim_edildi');
    // Kalan 10 köfte yeniden planlanır
    const yeni = await api.sevkiyatPlanla('f-merkez', 'sp2', {});
    expect(yeni.satirlar.map((x) => x.miktar)).toEqual([10]);
  });
});
