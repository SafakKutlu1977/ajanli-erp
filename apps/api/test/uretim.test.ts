import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eanKontrolHanesi, gs1Coz } from '@erp/ortak';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
const k: Record<string, string> = {};
const govde = '869000000006';
const GTIN = govde + eanKontrolHanesi(govde);

beforeAll(async () => {
  o = await testOrtamiKur();
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
  k.depo = (await o.admin`SELECT id FROM erp.depo WHERE kod = 'ANA'`)[0].id;
  k.ekmek = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-002'`)[0].id;
  k.cheddar = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-003'`)[0].id;
  k.patates = (await o.admin`SELECT id FROM erp.urun WHERE kod = 'HAM-004'`)[0].id;
  const [ag] = await o.admin`SELECT ag_id FROM erp.firma WHERE id = ${o.veri.merkezId}`;
  const [m] = await o.admin`INSERT INTO erp.urun (ag_id, firma_id, ortak, kod, ad, birim, kdv_orani, skt_takibi, barkod, muhasebe_kodu)
    VALUES (${ag.ag_id}, ${o.veri.merkezId}, false, 'MAM-001', 'Patatesli köfte harcı', 'KG', 1, true, ${GTIN}, '152.01') RETURNING id`;
  k.mamul = m.id;
  // Patates lot takipli: iki lot, SKT'si yakın olan önce tüketilmeli (FEFO).
  await o.admin`UPDATE erp.urun SET lot_takibi = true WHERE id = ${k.patates}`;
  await o.admin`DELETE FROM erp.stok_hareket WHERE urun_id = ${k.patates} AND depo_id = ${k.depo}`;
  await o.admin`INSERT INTO erp.stok_hareket (firma_id, depo_id, urun_id, tur, yon, miktar, birim_maliyet, lot_no, skt) VALUES
    (${o.veri.merkezId}, ${k.depo}, ${k.patates}, 'giris', 1, 30, 40, 'P-GEC', '2027-03-01'),
    (${o.veri.merkezId}, ${k.depo}, ${k.patates}, 'giris', 1, 20, 50, 'P-ERKEN', '2027-01-15')`;
});
afterAll(() => o?.kapat());

const u = (s: string) => `/firmalar/${o.veri.merkezId}/uretim${s}`;
const stok = async (urun: string) =>
  (await o.admin`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${k.depo} AND urun_id = ${urun}`)[0].m as number;
const recete = () => ({
  kod: 'RCT.0001', ad: 'Köfte harcı 25 kg', urunId: k.mamul, miktar: 25, depoId: k.depo, rafOmruGun: 30, birimIsletmeGideri: 2,
  satirlar: [
    { urunId: k.patates, miktar: 20, tolerans: 5 },
    { urunId: k.cheddar, miktar: 10 },
    { urunId: k.ekmek, miktar: 2, sabit: true },
  ],
});

describe('üretim', () => {
  it('reçete: kayıt, kod çakışması, döngü ve ihtiyaç listesi', async () => {
    const r = await o.istek(merkez, 'POST', u('/receteler'), recete());
    expect(r.statusCode, r.body).toBe(201);
    k.recete = r.json().id;
    expect(r.json()).toMatchObject({ kod: 'RCT.0001', urunKodu: 'MAM-001', fisSayisi: 0 });
    expect(r.json().satirlar.map((s: { urunId: string; birimMaliyet: number }) => s.birimMaliyet)).toEqual([44, 2.1, 6.2]);
    expect((await o.istek(merkez, 'POST', u('/receteler'), recete())).statusCode).toBe(409);
    // Patates, köfte harcından üretilemez: döngü.
    const dongu = await o.istek(merkez, 'POST', u('/receteler'), { kod: 'RCT.0002', ad: 'Döngü', urunId: k.patates, miktar: 1, satirlar: [{ urunId: k.mamul, miktar: 1 }] });
    expect(dongu.statusCode).toBe(400);
    expect(dongu.json().mesaj ?? dongu.body).toMatch(/döngü/);
    const i = (await o.istek(merkez, 'GET', u(`/receteler/${k.recete}/ihtiyac?miktar=50`))).json();
    expect(i.satirlar.map((s: { miktar: number; stok: number }) => [s.miktar, s.stok])).toEqual([[40, 50], [20, await stok(k.cheddar)], [2, await stok(k.ekmek)]]);
    expect(i.uretilebilir).toBe(62.5);
    expect(i.maliyet).toMatchObject({ malzeme: 1814.4, gider: 100, toplam: 1914.4 });
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/uretim/receteler/${k.recete}`)).statusCode).toBe(404);
  });

  it('üretim fişi: lot, SKT, taşıyıcı (SSCC) ve karekodlu üretim kayıtları', async () => {
    const r = await o.istek(merkez, 'POST', u('/fisler'), { receteId: k.recete, planlananMiktar: 50, tarih: '2026-12-18' });
    expect(r.statusCode, r.body).toBe(201);
    const f = r.json();
    k.fis = f.id;
    expect(f).toMatchObject({ no: 'URT-2026-00001', durum: 'planlandi', lotNo: '2612180001', uretimTarihi: '2026-12-18', skt: '2027-01-17' });
    expect(f.satirlar.map((s: { planlanan: number }) => s.planlanan)).toEqual([40, 20, 2]);

    expect((await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/tasiyicilar`))).statusCode).toBe(409);
    expect((await o.istek(merkez, 'PUT', u('/ayar'), { gs1FirmaOneki: '869000', karekodTipi: 'gs1datamatrix', etiketBoyutu: '100x70' })).statusCode).toBe(200);
    const t = await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/tasiyicilar`));
    expect(t.statusCode, t.body).toBe(201);
    const sscc = t.json().tasiyicilar[0].sscc;
    expect(sscc).toMatch(/^0869000\d{10}\d$/);

    const kr = await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/kayitlar`), { miktar: 25, adet: 2, personel: 'Ali Usta' });
    expect(kr.statusCode, kr.body).toBe(201);
    const { eklenen, fis } = kr.json();
    expect(fis.durum).toBe('uretimde');
    expect(eklenen.map((x: { seriNo: string }) => x.seriNo)).toEqual(['2612180001-001', '2612180001-002']);
    expect(eklenen[0].etiket).toMatchObject({ sembol: 'gs1datamatrix', gs1: true, uyarilar: [] });
    expect(eklenen[0].etiket.icerik).toBe(`(01)0${GTIN}(11)261218(17)270117(3103)025000(10)2612180001(21)2612180001-001`);
    expect(gs1Coz(eklenen[1].etiket.icerik)).toMatchObject({ barkod: GTIN, lot: '2612180001', seri: '2612180001-002', netKg: 25 });
    expect(fis.kayitlar.every((x: { sscc: string }) => x.sscc === sscc)).toBe(true);
    expect(fis.tasiyicilar[0]).toMatchObject({ miktar: 50, kayitSayisi: 2 });
    expect(fis.tasiyicilar[0].etiket.metin).toBe(`(00)${sscc}(02)0${GTIN}(11)261218(17)270117(3103)050000(37)2(10)2612180001`);
    // Etiket basılmışken lot / SKT değişmez.
    expect((await o.istek(merkez, 'PUT', u(`/fisler/${k.fis}`), { lotNo: 'YENI' })).statusCode).toBe(409);
  });

  it('tamamlama: FEFO tüketim, mamul maliyetle ve lotla girer, muhasebe fişi oluşur', async () => {
    const d = (await o.istek(merkez, 'GET', u(`/fisler/${k.fis}`))).json();
    const patatesSatiri = d.satirlar.find((s: { urunId: string }) => s.urunId === k.patates);
    const r = await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/tamamla`), { satirlar: [{ id: patatesSatiri.id, miktar: 41 }] });
    expect(r.statusCode, r.body).toBe(200);
    const f = r.json();
    expect(f.uyarilar).toEqual([]);
    expect(f).toMatchObject({ durum: 'tamamlandi', uretilenMiktar: 50 });
    // 41 × 44 + 20 × 2,1 + 2 × 6,2 = 1858,4; gider 50 × 2 = 100
    expect(f).toMatchObject({ malzemeMaliyeti: 1858.4, giderToplami: 100, toplamMaliyet: 1958.4, birimMaliyet: 39.168 });
    const cikis = f.hareketler.filter((h: { urunId: string; yon: number }) => h.urunId === k.patates && h.yon === -1);
    expect(cikis.map((h: { lotNo: string; miktar: number }) => [h.lotNo, h.miktar])).toEqual([['P-ERKEN', 20], ['P-GEC', 21]]);
    const giris = f.hareketler.find((h: { yon: number }) => h.yon === 1);
    expect(giris).toMatchObject({ urunId: k.mamul, tur: 'uretim_giris', miktar: 50, lotNo: '2612180001', skt: '2027-01-17', birimMaliyet: 39.168 });
    expect(await stok(k.mamul)).toBe(50);
    expect(await stok(k.patates)).toBe(9);
    expect(f.muhasebeFisNo).toMatch(/^MF-2026-/);
    const satirlar = await o.admin`SELECT s.hesap_kodu, s.borc::float8, s.alacak::float8 FROM erp.muhasebe_fis_satir s WHERE s.fis_id = ${f.muhasebeFisId}`;
    const bakiye = (kod: string) => satirlar.filter((s) => s.hesap_kodu === kod).reduce((t, s) => t + s.borc - s.alacak, 0);
    expect(bakiye('152.01')).toBeCloseTo(1958.4, 2);
    expect(bakiye('711.01')).toBeCloseTo(-1858.4, 2);
    expect(bakiye('731.01')).toBeCloseTo(-100, 2);
    expect(bakiye('710.01')).toBeCloseTo(1858.4, 2);
    // Mamul maliyeti envanter/maliyet analizinde alış maliyeti gibi kullanılır.
    const env = await o.istek(merkez, 'GET', `/firmalar/${o.veri.merkezId}/raporlar/stok-envanteri?depoId=${k.depo}`);
    expect(env.statusCode, env.body).toBe(200);
    const satir = (env.json().satirlar as { urunId: string; miktar: number; sonAlis: number }[]).find((x) => x.urunId === k.mamul);
    expect(satir).toMatchObject({ miktar: 50, sonAlis: 39.168 });
    expect((await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/kayitlar`), { miktar: 1 })).statusCode).toBe(409);
  });

  it('izlenebilirlik: okutulan karekoddan fiş, kayıt ve tüketilen lotlar', async () => {
    const d = (await o.istek(merkez, 'GET', u(`/fisler/${k.fis}`))).json();
    const r = await o.istek(merkez, 'GET', u(`/izlenebilirlik?kod=${encodeURIComponent(d.kayitlar[1].karekod)}`));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ bulundu: true, kayitId: d.kayitlar[1].id, fis: { no: 'URT-2026-00001' } });
    expect((await o.istek(merkez, 'GET', u('/izlenebilirlik?kod=2612180001'))).json().fis.id).toBe(k.fis);
    expect((await o.istek(merkez, 'GET', u('/izlenebilirlik?kod=YOK-123'))).json().bulundu).toBe(false);
  });

  it('geri alma: stok ve muhasebe geri döner; mamul kullanıldıysa engellenir', async () => {
    let r = await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/geri-al`));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ durum: 'uretimde', muhasebeFisId: null, hareketler: [] });
    expect(await stok(k.patates)).toBe(50);
    expect(await stok(k.mamul)).toBe(0);
    r = await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/tamamla`), {});
    expect(r.statusCode, r.body).toBe(200);
    expect(await stok(k.patates)).toBe(10);
    const c = await o.istek(merkez, 'POST', `/firmalar/${o.veri.merkezId}/stok/hareketler`, { depoId: k.depo, urunId: k.mamul, tur: 'cikis', miktar: 5 });
    expect(c.statusCode, c.body).toBeLessThan(300);
    r = await o.istek(merkez, 'POST', u(`/fisler/${k.fis}/geri-al`));
    expect(r.statusCode).toBe(409);
  });

  it('hızlı üretim, yetersiz stok, tolerans engeli, iptal ve rapor', async () => {
    const h = await o.istek(merkez, 'POST', u('/fisler'), { receteId: k.recete, planlananMiktar: 5, tamamla: true });
    expect(h.statusCode, h.body).toBe(201);
    expect(h.json()).toMatchObject({ durum: 'tamamlandi', uretilenMiktar: 5, kayitSayisi: 1 });
    // 10 kg patates kaldı (5 kg'lık üretim 4 kg harcadı → 6 kg): 25 kg üretim için 20 kg gerekir.
    const y = await o.istek(merkez, 'POST', u('/fisler'), { receteId: k.recete, planlananMiktar: 25, tamamla: true });
    expect(y.statusCode).toBe(409);
    expect(y.json().kod).toBe('yetersiz_stok');

    await o.istek(merkez, 'PUT', u('/ayar'), { gs1FirmaOneki: '869000', toleransEngelle: true });
    const f = (await o.istek(merkez, 'POST', u('/fisler'), { receteId: k.recete, planlananMiktar: 5 })).json();
    const satir = f.satirlar.find((s: { urunId: string }) => s.urunId === k.patates);
    const t = await o.istek(merkez, 'POST', u(`/fisler/${f.id}/tamamla`), { satirlar: [{ id: satir.id, miktar: 5 }] });
    expect(t.statusCode).toBe(409);
    expect(t.json().kod).toBe('tolerans_disi');
    expect((await o.istek(merkez, 'POST', u(`/fisler/${f.id}/iptal`))).json().durum).toBe('iptal');

    const rp = (await o.istek(merkez, 'GET', u('/rapor?baslangic=2026-01-01&bitis=2026-12-31'))).json();
    expect(rp.urunler[0]).toMatchObject({ urunKodu: 'MAM-001', fisSayisi: 2, uretilen: 55, etiketSayisi: 3 });
    expect(rp.tuketim.find((x: { urunId: string }) => x.urunId === k.patates).miktar).toBe(44);
    expect((await o.istek(merkez, 'GET', u('/fisler?durum=tamamlandi'))).json()).toHaveLength(2);
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/uretim/fisler`)).json()).toEqual([]);
  });

  it('kullanılan reçete silinmez', async () => {
    expect((await o.istek(merkez, 'DELETE', u(`/receteler/${k.recete}`))).statusCode).toBe(409);
  });

  it('taşıyıcı tanımları: kapasiteyle otomatik kasa açma, kayıt atama ve brüt ağırlık', async () => {
    const kasa = await o.istek(merkez, 'POST', u('/tasiyici-tanimlari'), { kod: 'KS-01', ad: 'Plastik kasa', tip: 'kasa', dara: 1.5, kapasiteAdet: 2 });
    expect(kasa.statusCode, kasa.body).toBe(201);
    expect((await o.istek(merkez, 'POST', u('/tasiyici-tanimlari'), { kod: 'KS-01', ad: 'Tekrar' })).statusCode).toBe(409);
    expect((await o.istek(merkez, 'POST', u('/tasiyici-tanimlari'), { kod: 'X', ad: 'Kutu', tip: 'kutu' })).statusCode).toBe(400);
    const palet = (await o.istek(merkez, 'POST', u('/tasiyici-tanimlari'), { kod: 'PL-01', ad: 'Euro palet', tip: 'palet', dara: 25, kapasiteKg: 500 })).json();
    // Reçetenin varsayılan taşıyıcısı kasa: açık taşıyıcı yoksa kayıt girilince kendiliğinden açılır.
    const rc = await o.istek(merkez, 'PUT', u(`/receteler/${k.recete}`), { ...recete(), tasiyiciTanimId: kasa.json().id });
    expect(rc.statusCode, rc.body).toBe(200);
    expect(rc.json()).toMatchObject({ tasiyiciTanimId: kasa.json().id, tasiyiciTanimAdi: 'Plastik kasa' });
    const f = (await o.istek(merkez, 'POST', u('/fisler'), { receteId: k.recete, planlananMiktar: 100 })).json();
    const kr = await o.istek(merkez, 'POST', u(`/fisler/${f.id}/kayitlar`), { miktar: 20, dara: 0.5, adet: 3 });
    expect(kr.statusCode, kr.body).toBe(201);
    let fis = kr.json().fis;
    expect(fis.tasiyicilar).toHaveLength(2);
    expect(fis.tasiyicilar[0]).toMatchObject({ tanimKodu: 'KS-01', tip: 'kasa', kapali: true, kayitSayisi: 2, miktar: 40, dara: 1.5, kapasiteAdet: 2, brutKg: 42.5 });
    expect(fis.tasiyicilar[0].etiket.metin).toContain('(3103)040000(3303)042500(37)2');
    expect(fis.tasiyicilar[1]).toMatchObject({ kapali: false, kayitSayisi: 1 });
    const [k1, k2] = fis.tasiyicilar;
    // Kapalı ya da dolacak taşıyıcıya kayıt girilmez.
    expect((await o.istek(merkez, 'POST', u(`/fisler/${f.id}/kayitlar`), { miktar: 20, tasiyiciId: k1.id })).statusCode).toBe(409);
    const dolu = await o.istek(merkez, 'POST', u(`/fisler/${f.id}/kayitlar`), { miktar: 20, adet: 2, tasiyiciId: k2.id });
    expect(dolu.statusCode).toBe(409);
    expect(dolu.json().kod).toBe('tasiyici_dolu');
    // Taşıyıcısız kayıt, sonra seçilen taşıyıcıya atanır: kasa dolunca kapanır.
    const ts = (await o.istek(merkez, 'POST', u(`/fisler/${f.id}/kayitlar`), { miktar: 20, tasiyicisiz: true })).json();
    const serbest = ts.fis.kayitlar.find((x: { tasiyiciId: string | null }) => !x.tasiyiciId);
    expect(serbest).toBeTruthy();
    const at = await o.istek(merkez, 'PUT', u(`/fisler/${f.id}/kayitlar/${serbest.id}`), { tasiyiciId: k2.id });
    expect(at.statusCode, at.body).toBe(200);
    fis = at.json();
    expect(fis.tasiyicilar[1]).toMatchObject({ kayitSayisi: 2, kapali: true });
    // Palet açılır, kayıt paletten taşıyıcısıza alınabilir; palet kg kapasitesi denetlenir.
    fis = (await o.istek(merkez, 'POST', u(`/fisler/${f.id}/tasiyicilar`), { tanimId: palet.id })).json();
    const p = fis.tasiyicilar.at(-1);
    expect(p).toMatchObject({ tanimKodu: 'PL-01', dara: 25, kapasiteKg: 500, kapali: false });
    expect((await o.istek(merkez, 'PUT', u(`/fisler/${f.id}/kayitlar/${serbest.id}`), { tasiyiciId: p.id })).json().tasiyicilar.at(-1)).toMatchObject({ kayitSayisi: 1, brutKg: 45 });
    expect((await o.istek(merkez, 'POST', u(`/fisler/${f.id}/kayitlar`), { miktar: 490, tasiyiciId: p.id })).statusCode).toBe(409);
    // Kapalı taşıyıcı yeniden açılabilir.
    expect((await o.istek(merkez, 'POST', u(`/fisler/${f.id}/tasiyicilar/${k1.id}/ac`))).json().tasiyicilar[0].kapali).toBe(false);
    // Kullanılmış tanım silinmez; listede kullanım sayısı görünür, başka firma görmez.
    expect((await o.istek(merkez, 'DELETE', u(`/tasiyici-tanimlari/${kasa.json().id}`))).statusCode).toBe(409);
    const l = (await o.istek(merkez, 'GET', u('/tasiyici-tanimlari'))).json();
    expect(l.map((x: { kod: string; kullanimSayisi: number }) => [x.kod, x.kullanimSayisi])).toEqual([['KS-01', 2], ['PL-01', 1]]);
    expect((await o.istek(kadikoy, 'GET', `/firmalar/${o.veri.kadikoyId}/uretim/tasiyici-tanimlari`)).json()).toEqual([]);
    expect((await o.istek(merkez, 'POST', u(`/fisler/${f.id}/iptal`))).statusCode).toBe(200);
  });
});
