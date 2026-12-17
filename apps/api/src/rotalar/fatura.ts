import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { satirTutari, siparisToplamlari } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { faturaNo, ublFaturaXml } from '@erp/ortak';
import {
  coz, entegratorOlustur, sifrele, sifrelemeHazir, type Entegrator, type EntegratorAyari, type GonderimSonucu,
} from '../efatura/entegrator.js';

export type EntegratorFabrikasi = (ayar: EntegratorAyari) => Entegrator;

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bosuNullYap = (v: unknown) => (v === '' ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

const BASLIK = `fa.id, fa.yon, fa.senaryo, fa.tip, fa.no, fa.ettn, fa.tarih::text AS tarih, to_char(fa.saat, 'HH24:MI:SS') AS saat,
  fa.cari_id AS "cariId", c.unvan AS "cariUnvan", c.vergi_no AS "cariVergiNo", fa.siparis_id AS "siparisId", s.no AS "siparisNo",
  fa.para_birimi AS "paraBirimi", fa.ara_toplam::float8 AS "araToplam", fa.kdv_toplam::float8 AS "kdvToplam",
  fa.genel_toplam::float8 AS "genelToplam", fa.aciklama, fa.durum, fa.entegrator, fa.entegrator_mesaj AS "entegratorMesaj",
  fa.gonderim_zamani AS "gonderimZamani"`;

async function faturaDetay(tx: TxSql, firmaId: string, id: string) {
  const [f] = await tx`SELECT ${tx.unsafe(BASLIK)} FROM erp.fatura fa
    JOIN erp.cari c ON c.id = fa.cari_id LEFT JOIN erp.siparis s ON s.id = fa.siparis_id
    WHERE fa.id = ${id} AND fa.firma_id = ${firmaId}`;
  if (!f) throw bulunamadi('Fatura');
  const satirlar = await tx`
    SELECT fs.id, fs.sira, fs.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", fs.birim,
           fs.miktar::float8 AS miktar, fs.birim_fiyat::float8 AS "birimFiyat", fs.iskonto_orani::float8 AS "iskontoOrani",
           fs.kdv_orani AS "kdvOrani", fs.tutar::float8 AS tutar
    FROM erp.fatura_satir fs JOIN erp.urun u ON u.id = fs.urun_id WHERE fs.fatura_id = ${id} ORDER BY fs.sira`;
  return { ...f, satirlar };
}

/** Firmanın entegratör ayarı; parola burada çözülür ve yalnızca bellekte kalır. */
export async function entegratorGetir(tx: TxSql, firmaId: string): Promise<EntegratorAyari> {
  const [a] = await tx`SELECT saglayici, kullanici, parola_sifreli, test_ortami, gonderici_etiket FROM erp.entegrator_ayar WHERE firma_id = ${firmaId}`;
  if (!a) throw new IsHatasi(409, 'entegrator_yok', 'Önce Fatura ayarlarından entegratör seçin.');
  return { saglayici: a.saglayici, kullanici: a.kullanici, parola: a.parola_sifreli ? coz(a.parola_sifreli) : null,
    testOrtami: a.test_ortami, gondericiEtiket: a.gonderici_etiket } as EntegratorAyari;
}

export function faturaRotalari(fabrika: EntegratorFabrikasi = entegratorOlustur) {
  return async (app: FastifyInstance): Promise<void> => {
    // ------------------------------------------------------------ Fatura bilgileri ve entegratör
    app.get('/firmalar/:firmaId/fatura-ayarlari', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
      return app.baglamla(istek, async (tx) => {
        const [f] = await tx`SELECT unvan, vergi_no AS "vergiNo", vergi_dairesi AS "vergiDairesi", adres, il, ilce,
          fatura_on_eki AS "faturaOnEki", irsaliye_on_eki AS "irsaliyeOnEki" FROM erp.firma WHERE id = ${firmaId}`;
        const [e] = await tx`SELECT saglayici, kullanici, test_ortami AS "testOrtami", gonderici_etiket AS "gondericiEtiket",
          parola_sifreli IS NOT NULL AS "parolaKayitli" FROM erp.entegrator_ayar WHERE firma_id = ${firmaId}`;
        return { firma: f, entegrator: e ?? null, sifrelemeHazir: sifrelemeHazir() };
      });
    });

    app.put('/firmalar/:firmaId/fatura-ayarlari', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      const g = z.object({
        vergiDairesi: z.string().trim().min(2).max(100),
        adres: z.string().trim().min(3).max(500),
        il: z.string().trim().min(2).max(50),
        ilce: z.string().trim().min(2).max(50),
        faturaOnEki: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3}$/, 'Ön ek 3 harf ya da rakam olmalı'),
        irsaliyeOnEki: z.preprocess(bosuNullYap, z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3}$/, 'İrsaliye ön eki 3 harf ya da rakam olmalı').optional()),
        entegrator: z.object({
          saglayici: z.enum(['test', 'edm', 'izibiz']),
          kullanici: z.preprocess(bosuNullYap, z.string().trim().max(100).optional()),
          parola: z.preprocess(bosuNullYap, z.string().max(200).optional()),
          testOrtami: z.boolean().default(true),
          gondericiEtiket: z.preprocess(bosuNullYap, z.string().trim().regex(/^urn:mail:.+@.+$/, 'Etiket urn:mail:...@... biçiminde olmalı').optional()),
        }),
      }).parse(istek.body);
      if (g.entegrator.parola && !sifrelemeHazir()) {
        throw new IsHatasi(503, 'sifreleme_yok', 'Sunucuda ENTEGRATOR_ANAHTAR tanımlı olmadığı için parola kaydedilemez.');
      }
      await app.baglamla(istek, async (tx) => {
        const [once] = await tx`SELECT fatura_on_eki FROM erp.firma WHERE id = ${firmaId}`;
        if (once?.fatura_on_eki && once.fatura_on_eki !== g.faturaOnEki) {
          const [{ var: kesildi }] = await tx`SELECT EXISTS (SELECT 1 FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = 'satis') AS var`;
          if (kesildi) throw new IsHatasi(409, 'cakisma', 'Fatura kesildikten sonra ön ek değiştirilemez.');
        }
        if (g.irsaliyeOnEki && g.irsaliyeOnEki === g.faturaOnEki) {
          throw new IsHatasi(400, 'gecersiz_girdi', 'İrsaliye ön eki fatura ön ekinden farklı olmalı.');
        }
        const [ir] = await tx`SELECT irsaliye_on_eki FROM erp.firma WHERE id = ${firmaId}`;
        if (ir?.irsaliye_on_eki && ir.irsaliye_on_eki !== (g.irsaliyeOnEki ?? null)) {
          const [{ var: kesildi }] = await tx`SELECT EXISTS (SELECT 1 FROM erp.sevkiyat WHERE firma_id = ${firmaId} AND irsaliye_no IS NOT NULL) AS var`;
          if (kesildi) throw new IsHatasi(409, 'cakisma', 'İrsaliye düzenlendikten sonra ön ek değiştirilemez.');
        }
        await tx`UPDATE erp.firma SET vergi_dairesi = ${g.vergiDairesi}, adres = ${g.adres}, il = ${g.il}, ilce = ${g.ilce},
          fatura_on_eki = ${g.faturaOnEki}, irsaliye_on_eki = ${g.irsaliyeOnEki ?? null} WHERE id = ${firmaId}`;
        const e = g.entegrator;
        await tx`
          INSERT INTO erp.entegrator_ayar (firma_id, saglayici, kullanici, parola_sifreli, test_ortami, gonderici_etiket)
          VALUES (${firmaId}, ${e.saglayici}, ${e.kullanici ?? null}, ${e.parola ? sifrele(e.parola) : null}, ${e.testOrtami}, ${e.gondericiEtiket ?? null})
          ON CONFLICT (firma_id) DO UPDATE SET saglayici = excluded.saglayici, kullanici = excluded.kullanici,
            parola_sifreli = coalesce(excluded.parola_sifreli, erp.entegrator_ayar.parola_sifreli),
            test_ortami = excluded.test_ortami, gonderici_etiket = excluded.gonderici_etiket, guncelleme = now()`;
        // Parola denetim kaydına yazılmaz.
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'entegrator_ayar', kayitId: firmaId,
          sonraki: { ...g, entegrator: { ...e, parola: e.parola ? '***' : undefined } } });
      });
      return { tamam: true };
    });

    // ------------------------------------------------------------ Siparişten fatura
    app.post('/firmalar/:firmaId/siparisler/:id/faturala', async (istek, yanit) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      const g = z.object({
        tarih: z.preprocess(bosuNullYap, z.string().date().optional()),
        aciklama: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
        belgeNo: z.preprocess(bosuNullYap, z.string().trim().max(30).optional()),
      }).parse(istek.body ?? {});
      const sonuc = await app.baglamla(istek, (tx) => siparistenFatura(tx, yetki, firmaId, id, g));
      return yanit.status(201).send(sonuc);
    });

    app.get('/firmalar/:firmaId/faturalar', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const f = z.object({ yon: z.enum(['satis', 'alis']).optional() }).parse(istek.query);
      firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
      return app.baglamla(istek, (tx) => tx`
        SELECT ${tx.unsafe(BASLIK)} FROM erp.fatura fa
        JOIN erp.cari c ON c.id = fa.cari_id LEFT JOIN erp.siparis s ON s.id = fa.siparis_id
        WHERE fa.firma_id = ${firmaId} ${f.yon ? tx`AND fa.yon = ${f.yon}` : tx``}
        ORDER BY fa.tarih DESC, fa.sira DESC LIMIT 500`);
    });

    app.get('/firmalar/:firmaId/faturalar/:id', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
      return app.baglamla(istek, (tx) => faturaDetay(tx, firmaId, id));
    });

    app.get('/firmalar/:firmaId/faturalar/:id/xml', async (istek, yanit) => {
      const { firmaId, id } = idParam.parse(istek.params);
      firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
      const [f] = await app.baglamla(istek, (tx) => tx`SELECT no, xml FROM erp.fatura WHERE id = ${id} AND firma_id = ${firmaId}`);
      if (!f?.xml) throw bulunamadi('Fatura XML');
      return yanit.type('application/xml; charset=utf-8').header('content-disposition', `attachment; filename="${f.no}.xml"`).send(f.xml);
    });

    // ------------------------------------------------------------ Entegratöre gönderim
    const sonucuYaz = (istek: Parameters<typeof app.baglamla>[0], yetki: Yetki, firmaId: string, id: string, s: GonderimSonucu, ad: string) =>
      app.baglamla(istek, async (tx) => {
        await tx`UPDATE erp.fatura SET durum = ${s.durum}, entegrator = ${ad}, entegrator_mesaj = ${s.mesaj},
          gonderim_zamani = coalesce(gonderim_zamani, now()) WHERE id = ${id}`;
        await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'fatura', kayitId: id,
          sonraki: { durum: s.durum, mesaj: s.mesaj }, olay: s.durum === 'hata' ? 'FaturaGonderimHatasi' : 'FaturaDurumuDegisti' });
        return faturaDetay(tx, firmaId, id);
      });

    app.post('/firmalar/:firmaId/faturalar/:id/gonder', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      // 1) Kilitle ve "gönderiliyor" yap; ağ çağrısı transaction dışında yapılır.
      const hazir = await app.baglamla(istek, async (tx) => {
        const [f] = await tx`SELECT fa.id, fa.yon, fa.durum, fa.senaryo, fa.no, fa.ettn, fa.xml, c.vergi_no, c.efatura_etiket, fi.vergi_no AS gvkn
          FROM erp.fatura fa JOIN erp.cari c ON c.id = fa.cari_id JOIN erp.firma fi ON fi.id = fa.firma_id
          WHERE fa.id = ${id} AND fa.firma_id = ${firmaId} FOR UPDATE OF fa`;
        if (!f) throw bulunamadi('Fatura');
        if (f.yon !== 'satis' || f.senaryo === 'KAGIT') throw new IsHatasi(409, 'gecersiz_durum', 'Yalnızca e-Fatura ve e-Arşiv satış faturaları gönderilir.');
        if (!['kesildi', 'hata'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu fatura zaten gönderildi.');
        const ayar = await entegratorGetir(tx, firmaId);
        await tx`UPDATE erp.fatura SET durum = 'gonderiliyor' WHERE id = ${id}`;
        return { f, ayar };
      });
      const entegrator = fabrika(hazir.ayar);
      let s: GonderimSonucu;
      try {
        s = await entegrator.gonder({
          xml: hazir.f.xml, ettn: hazir.f.ettn, no: hazir.f.no, senaryo: hazir.f.senaryo, gondericiVkn: hazir.f.gvkn,
          gondericiEtiket: hazir.ayar.gondericiEtiket, aliciVkn: hazir.f.vergi_no, aliciEtiket: hazir.f.efatura_etiket,
        });
      } catch (e) {
        s = { durum: 'hata', mesaj: (e as Error).message };
      }
      return sonucuYaz(istek, yetki, firmaId, id, s, entegrator.ad);
    });

    app.post('/firmalar/:firmaId/faturalar/:id/durum', async (istek) => {
      const { firmaId, id } = idParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      const hazir = await app.baglamla(istek, async (tx) => {
        const [f] = await tx`SELECT durum, senaryo, ettn FROM erp.fatura WHERE id = ${id} AND firma_id = ${firmaId}`;
        if (!f) throw bulunamadi('Fatura');
        if (!['gonderildi', 'gonderiliyor'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Durumu sorgulanacak bir gönderim yok.');
        return { f, ayar: await entegratorGetir(tx, firmaId) };
      });
      const entegrator = fabrika(hazir.ayar);
      const s = await entegrator.durumSorgula({ ettn: hazir.f.ettn, senaryo: hazir.f.senaryo });
      return sonucuYaz(istek, yetki, firmaId, id, s, entegrator.ad);
    });
  };
}

interface SatirKaydi {
  id: string; urun_id: string; urun_kodu: string; urun_adi: string; birim: string; miktar: number;
  teslim_miktar: number; fatura_miktar: number; birim_fiyat: number; iskonto_orani: number; kdv_orani: number;
}

/** Siparişin teslim edilip henüz faturalanmamış miktarlarını faturalar. */
async function siparistenFatura(tx: TxSql, yetki: Yetki, firmaId: string, siparisId: string,
  g: { tarih?: string; aciklama?: string; belgeNo?: string }) {
  const [s] = await tx`SELECT id, tur, no, tarih::text AS tarih, cari_id, durum FROM erp.siparis
    WHERE id = ${siparisId} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!s) throw bulunamadi('Sipariş');
  if (s.durum === 'iptal' || s.durum === 'taslak') throw new IsHatasi(409, 'gecersiz_durum', 'Önce sipariş onaylanıp teslim edilmeli.');
  const satirlar = (await tx<SatirKaydi[]>`
    SELECT ss.id, ss.urun_id, u.kod AS urun_kodu, u.ad AS urun_adi, u.birim, ss.miktar::float8 AS miktar,
           ss.teslim_miktar::float8 AS teslim_miktar, ss.fatura_miktar::float8 AS fatura_miktar,
           ss.birim_fiyat::float8 AS birim_fiyat, ss.iskonto_orani::float8 AS iskonto_orani, ss.kdv_orani
    FROM erp.siparis_satir ss JOIN erp.urun u ON u.id = ss.urun_id WHERE ss.siparis_id = ${siparisId} ORDER BY ss.sira`)
    .map((x) => ({ ...x, faturalanacak: Math.round((x.teslim_miktar - x.fatura_miktar) * 1000) / 1000 }))
    .filter((x) => x.faturalanacak > 0);
  if (!satirlar.length) throw new IsHatasi(409, 'gecersiz_durum', 'Faturalanacak teslimat yok. Önce sevk ya da mal kabul yapın.');

  const satis = s.tur === 'satis';
  const [firma] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, fatura_on_eki FROM erp.firma WHERE id = ${firmaId}`;
  const [cari] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, eposta, telefon, efatura_mukellefi, efatura_etiket
    FROM erp.cari WHERE id = ${s.cari_id}`;
  if (satis) {
    if (!firma.fatura_on_eki || !firma.adres || !firma.vergi_dairesi) {
      throw new IsHatasi(409, 'fatura_ayari_yok', 'Önce Fatura ayarlarından adres, vergi dairesi ve fatura ön ekini girin.');
    }
    if (!cari.vergi_no) throw new IsHatasi(400, 'gecersiz_girdi', 'Carinin vergi ya da TC kimlik numarası eksik.');
  } else if (!g.belgeNo) {
    throw new IsHatasi(400, 'gecersiz_girdi', 'Alış faturası için tedarikçinin fatura numarasını girin.');
  }

  const hesap = satirlar.map((x) => ({ miktar: x.faturalanacak, birimFiyat: x.birim_fiyat, iskontoOrani: x.iskonto_orani, kdvOrani: x.kdv_orani }));
  const t = siparisToplamlari(hesap);
  const yon = satis ? 'satis' : 'alis';
  const senaryo = cari.efatura_mukellefi ? 'TICARIFATURA' : satis ? 'EARSIVFATURA' : 'KAGIT';
  const tarih = g.tarih ?? bugunIst();
  const saat = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });

  // Satış faturası numarası seri içinde boşluksuz ilerler.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':fatura:' + yon}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = ${yon}`;
  const no = satis ? faturaNo(firma.fatura_on_eki, Number(tarih.slice(0, 4)), sira) : g.belgeNo!;
  const [fa] = await tx`
    INSERT INTO erp.fatura (firma_id, yon, senaryo, sira, no, cari_id, siparis_id, tarih, saat, ara_toplam, kdv_toplam, genel_toplam, aciklama, olusturan)
    VALUES (${firmaId}, ${yon}, ${senaryo}, ${sira}, ${no}, ${s.cari_id}, ${siparisId}, ${tarih}, ${saat},
            ${t.araToplam}, ${t.kdvToplam}, ${t.genelToplam}, ${g.aciklama ?? null}, ${yetki.kullaniciId})
    RETURNING id, ettn`;
  const faturaSatirlari = satirlar.map((x, i) => ({
    fatura_id: fa.id, firma_id: firmaId, sira: i + 1, urun_id: x.urun_id, siparis_satir_id: x.id, miktar: x.faturalanacak,
    birim: x.birim, birim_fiyat: x.birim_fiyat, iskonto_orani: x.iskonto_orani, kdv_orani: x.kdv_orani,
    tutar: satirTutari({ miktar: x.faturalanacak, birimFiyat: x.birim_fiyat, iskontoOrani: x.iskonto_orani, kdvOrani: x.kdv_orani }),
  }));
  await tx`INSERT INTO erp.fatura_satir ${tx(faturaSatirlari)}`;
  for (const x of satirlar) await tx`UPDATE erp.siparis_satir SET fatura_miktar = fatura_miktar + ${x.faturalanacak} WHERE id = ${x.id}`;

  if (satis) {
    const xml = ublFaturaXml({
      senaryo: senaryo as 'TICARIFATURA' | 'EARSIVFATURA', tip: 'SATIS', no, ettn: fa.ettn, tarih, saat, paraBirimi: 'TRY',
      notlar: [g.aciklama, `Sipariş: ${s.no}`].filter(Boolean) as string[], siparis: { no: s.no, tarih: s.tarih },
      satici: { vknTckn: firma.vergi_no, unvan: firma.unvan, vergiDairesi: firma.vergi_dairesi, adres: firma.adres, il: firma.il, ilce: firma.ilce },
      alici: { vknTckn: cari.vergi_no, unvan: cari.unvan, vergiDairesi: cari.vergi_dairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce,
        eposta: cari.eposta, telefon: cari.telefon },
      satirlar: satirlar.map((x, i) => ({ sira: i + 1, urunKodu: x.urun_kodu, urunAdi: x.urun_adi, miktar: x.faturalanacak, birim: x.birim,
        birimFiyat: x.birim_fiyat, iskontoOrani: x.iskonto_orani, kdvOrani: x.kdv_orani, tutar: faturaSatirlari[i].tutar })),
    });
    await tx`UPDATE erp.fatura SET xml = ${xml} WHERE id = ${fa.id}`;
  }

  // Cari hesaba işle: satışta müşteri borçlanır, alışta tedarikçi alacaklanır.
  await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, olusturan, fatura_id)
    VALUES (${firmaId}, ${s.cari_id}, ${tarih}, 'fatura', ${no}, ${`${s.no} siparişinin faturası`},
            ${satis ? t.genelToplam : 0}, ${satis ? 0 : t.genelToplam}, ${yetki.kullaniciId}, ${fa.id})`;
  const d = await faturaDetay(tx, firmaId, fa.id);
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'fatura', kayitId: fa.id, sonraki: { ...d, satirlar: undefined }, olay: 'FaturaKesildi' });
  return d;
}
