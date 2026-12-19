import { beforeEach, describe, expect, it } from 'vitest';
import { demoApi } from '../src/api/demo';

const F = 'f-merkez';

// Önizlemedeki WMS ve TMS, sunucudaki kuralların aynısını uygulamalı.
describe('demo WMS ve TMS', () => {
  let api: ReturnType<typeof demoApi>;
  beforeEach(async () => { api = demoApi(); api.sifirla(); await api.giris('merkez@ornek.test', 'demo'); });

  it('mal kabul: lot zorunlu, kabul alanına alınır, yerleştirme göreviyle göze konur', async () => {
    const ir = await api.siparissizIrsaliye(F, { evrakTuru: 'toptan_alis', cariId: 'c1', depoId: 'd-ana', belgeNo: 'A-1001',
      satirlar: [{ urunId: 'u1', miktar: 200, birimFiyat: 20, iskontoOrani: 0, kdvOrani: 10 }] });
    expect((await api.wmsMalKabulListesi(F)).map((x) => x.id)).toContain(ir.id);
    await expect(api.wmsMalKabul(F, { irsaliyeId: ir.id })).rejects.toMatchObject({ durum: 400 });
    await expect(api.wmsMalKabul(F, { irsaliyeId: ir.id, satirlar: [{ urunId: 'u1', miktar: 250, lotNo: 'L1' }] })).rejects.toMatchObject({ durum: 400 });
    const g = await api.wmsMalKabul(F, { irsaliyeId: ir.id, satirlar: [{ urunId: 'u1', miktar: 180, lotNo: 'L7', skt: '2030-01-31' }] });
    expect(g.kabulFarklari).toEqual([{ urunId: 'u1', beklenen: 200, sayilan: 180 }]);
    expect(g.tur).toBe('yerlestirme');
    const kabul = (await api.wmsStok(F, { depoId: 'd-ana' })).filter((s) => s.lokasyonTipi === 'kabul');
    expect(kabul).toMatchObject([{ urunId: 'u1', lotNo: 'L7', miktar: 180 }]);
    // İrsaliye mal kabul yapılmışken iptal edilemez
    await expect(api.irsaliyeIptal(F, ir.id)).rejects.toMatchObject({ durum: 409 });
    for (const s of g.satirlar.filter((x) => x.hedefLokasyonId)) await api.wmsSatirOnay(F, g.id, s.id, { miktar: s.miktar });
    const son = await api.wmsGorev(F, g.id);
    const bekleyen = son.satirlar.filter((x) => x.durum === 'bekliyor');
    const bitti = bekleyen.length ? await api.wmsGorevTamamla(F, g.id, { eksikKapat: true }) : son;
    expect(bitti.durum).toBe('tamamlandi');
    const raf = (await api.wmsStok(F, { depoId: 'd-ana', urunId: 'u1' })).filter((s) => s.lotNo === 'L7' && s.lokasyonTipi === 'raf');
    expect(raf.reduce((t, s) => t + s.miktar, 0)).toBeGreaterThan(0);
  });

  it('barkod: lokasyon, ürün ve GS1 lot/SKT çözülür', async () => {
    const l = await api.wmsBarkod(F, 'd-ana', 'a-01-01-1');
    expect(l).toMatchObject({ tur: 'lokasyon', lokasyon: { kod: 'A-01-01-1' } });
    expect(await api.wmsBarkod(F, 'd-ana', '(01)08690000000012(17)300131(10)L9')).toMatchObject({ tur: 'urun', urun: { id: 'u1' }, lotNo: 'L9', skt: '2030-01-31' });
    await expect(api.wmsBarkod(F, 'd-ana', 'YOK-123')).rejects.toMatchObject({ durum: 404 });
  });

  it('toplama görevi FEFO ile tahsis eder, sevkiyatı toplar; sevk alanı yola çıkışta boşalır', async () => {
    const g = await api.wmsToplamaGorevi(F, { sevkiyatIdler: ['sv2'] });
    expect(g.sevkiyatlar.map((s) => s.no)).toHaveLength(1);
    expect(g.ozet.miktar).toBe(1400);
    // Açık görev varken elle toplama engellenir
    await expect(api.sevkiyatTopla(F, 'sv2', [{ satirId: 'sv2-1', toplanan: 400 }])).rejects.toMatchObject({ durum: 409 });
    for (const s of g.satirlar) await api.wmsSatirOnay(F, g.id, s.id, { miktar: s.miktar });
    const son = await api.wmsGorev(F, g.id);
    expect(son.durum).toBe('tamamlandi');
    expect((await api.sevkiyat(F, 'sv2')).durum).toBe('toplandi');
    const sevk = () => api.wmsStok(F, { depoId: 'd-ana' }).then((r) => r.filter((s) => s.lokasyonTipi === 'sevk'));
    expect((await sevk()).reduce((t, s) => t + s.miktar, 0)).toBe(1400);
    await api.sevkiyatYolaCikar(F, 'sv2', {});
    expect(await sevk()).toEqual([]);
    expect(await api.wmsMutabakat(F, 'd-ana').then((r) => r.filter((x) => x.fark < 0))).toEqual([]);
  });

  it('sevkiyat iptalinde toplanan mal geldiği göze döner', async () => {
    const once = (await api.wmsStok(F, { depoId: 'd-ana', urunId: 'u1' })).filter((s) => s.lokasyonTipi === 'raf').reduce((t, s) => t + s.miktar, 0);
    const g = await api.wmsToplamaGorevi(F, { sevkiyatIdler: ['sv2'] });
    const s = g.satirlar.find((x) => x.urunId === 'u1' && x.kaynakLokasyonId)!;
    await api.wmsSatirOnay(F, g.id, s.id, { miktar: s.miktar });
    await api.sevkiyatIptal(F, 'sv2');
    const sonra = (await api.wmsStok(F, { depoId: 'd-ana', urunId: 'u1' })).filter((x) => x.lokasyonTipi === 'raf').reduce((t, x) => t + x.miktar, 0);
    expect(sonra).toBe(once);
    expect((await api.wmsGorev(F, g.id)).durum).toBe('tamamlandi');
  });

  it('sayım: fark lokasyona ve istenirse stok sayım evrakıyla depo stoğuna yansır', async () => {
    const stokU = async () => (await api.stok(F)).find((s) => s.depoId === 'd-ana' && s.urunId === 'u1')?.miktar ?? 0;
    const depoOnce = await stokU();
    const g = await api.wmsSayimGorevi(F, { depoId: 'd-ana', bolge: 'A', korSayim: true, stogaYansit: true });
    expect(g.satirlar.every((s) => s.sistemMiktar === null)).toBe(true);
    const u1 = g.satirlar.find((s) => s.urunId === 'u1')!;
    const sistem = (await api.wmsStok(F, { lokasyonId: u1.kaynakLokasyonId! })).find((s) => s.urunId === 'u1')!.miktar;
    await api.wmsSayimGir(F, g.id, g.satirlar.map((s) => ({ satirId: s.id, sayilan: s.id === u1.id ? sistem - 5 : s.miktar })));
    const t = await api.wmsGorevTamamla(F, g.id);
    expect(t.durum).toBe('tamamlandi');
    expect(t.stokEvrakNo).toMatch(/^SAY-/);
    expect(await stokU()).toBe(depoOnce - 5);
  });

  it('sayım: yerleşmemiş stok istenirse sıfırlanır, depo stoğu sayılan miktara eşitlenir', async () => {
    const stokU = async () => (await api.stok(F)).find((s) => s.depoId === 'd-ana' && s.urunId === 'u1')?.miktar ?? 0;
    const yerlesmemis = (await api.wmsMutabakat(F, 'd-ana')).find((x) => x.urunId === 'u1')!.fark;
    expect(yerlesmemis).toBeGreaterThan(0);
    const g = await api.wmsSayimGorevi(F, { depoId: 'd-ana', urunId: 'u1', korSayim: false, stogaYansit: true });
    await api.wmsSayimGir(F, g.id, g.satirlar.map((s) => ({ satirId: s.id, sayilan: 100 })));
    await api.wmsGorevTamamla(F, g.id, { stogaYansit: true, yerlesmemisSifirla: true });
    expect(await stokU()).toBe(100 * g.satirlar.length);
    expect((await api.wmsMutabakat(F, 'd-ana')).find((x) => x.urunId === 'u1')).toBeUndefined();
  });

  it('TMS: sefer planla, sevkiyat sefer dışında yola çıkamaz, çıkış/teslim/dönüş maliyeti dağıtılır', async () => {
    await api.sevkiyatTopla(F, 'sv2', [{ satirId: 'sv2-1', toplanan: 400 }, { satirId: 'sv2-2', toplanan: 1000 }]);
    expect((await api.tmsPlanlanacak(F)).map((x) => x.id)).toContain('sv2');
    const s = await api.tmsSeferOlustur(F, { depoId: 'd-ana', aracId: 'a1', sevkiyatIdler: ['sv2'], tarifeId: 'tr1' });
    expect(s).toMatchObject({ durum: 'planlandi', plaka: '34DWN101', soforAdi: 'Mehmet Demir' });
    expect(s.planlananKm).toBeGreaterThan(0);
    await expect(api.sevkiyatYolaCikar(F, 'sv2', {})).rejects.toMatchObject({ durum: 409 });
    await expect(api.tmsSeferOlustur(F, { depoId: 'd-ana', aracId: 'a2', sevkiyatIdler: ['sv2'] })).rejects.toMatchObject({ kod: 'cakisma' });
    await api.tmsMasrafEkle(F, s.id, { tur: 'otoyol', tutar: 120 });
    const c = await api.tmsSeferCikis(F, s.id, { baslangicKm: 84250 });
    expect(c.durum).toBe('yolda');
    expect(c.duraklar[0].sevkiyatDurumu).toBe('yolda');
    expect(c.duraklar[0].irsaliyeBelgeNo).toBeTruthy();
    expect((await api.tmsTakip(F)).map((x) => x.no)).toEqual([s.no]);
    await expect(api.tmsSeferTamamla(F, s.id, {})).rejects.toMatchObject({ durum: 409 });
    const t = await api.tmsDurakTeslim(F, s.id, c.duraklar[0].id, { teslimAlan: 'Zeynep Ak' });
    expect(t.ilerleme.teslim).toBe(1);
    expect((await api.sevkiyat(F, 'sv2')).durum).toBe('teslim_edildi');
    await expect(api.tmsSeferTamamla(F, s.id, { bitisKm: 100 })).rejects.toMatchObject({ durum: 400 });
    const b = await api.tmsSeferTamamla(F, s.id, { bitisKm: 84290 });
    expect(b).toMatchObject({ durum: 'tamamlandi', kmGercek: 40 });
    expect(b.maliyetToplami).toBe(b.maliyet.toplam);
    expect(b.duraklar[0].maliyetPayi).toBe(b.maliyet.toplam);
    expect((await api.tmsAraclar(F)).find((a) => a.id === 'a1')!.km).toBe(84290);
    const r = await api.tmsMaliyetRaporu(F);
    expect(r.toplam).toMatchObject({ sefer: 1, km: 40, teslimOrani: 100 });
    expect(r.cariler[0]).toMatchObject({ cariId: 'c3', sevkiyat: 1 });
  });

  it('TMS: belgesi geçmiş araç sefere çıkamaz, kapasite aşımı engellenir', async () => {
    const a = (await api.tmsAraclar(F)).find((x) => x.id === 'a2')!;
    const { id: _i, taseronUnvan: _t, soforAdi: _s, aktifSefer: _a, seferSayisi: _n, uyarilar: _u, ...g } = a;
    await api.tmsAracKaydet(F, { ...g, muayeneBitis: '2020-01-01' }, 'a2');
    await expect(api.tmsSeferOlustur(F, { depoId: 'd-ana', aracId: 'a2', sevkiyatIdler: ['sv2'] })).rejects.toMatchObject({ durum: 409 });
    expect((await api.tmsUyarilar(F)).some((u) => u.kaynak === a.plaka && u.durum === 'gecti')).toBe(true);
    await api.tmsAracKaydet(F, { ...g, muayeneBitis: null, kapasiteKg: 1 }, 'a2');
    const u = await api.urun(F, 'u5');
    await api.urunGuncelle(F, 'u5', { ...u, eticaret: { ...u.eticaret, agirlikKg: 0.1 } } as never);
    await expect(api.tmsSeferOlustur(F, { depoId: 'd-ana', aracId: 'a2', sevkiyatIdler: ['sv2'] })).rejects.toMatchObject({ kod: 'kapasite_asimi' });
  });
});
