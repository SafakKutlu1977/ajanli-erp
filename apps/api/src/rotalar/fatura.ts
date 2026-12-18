import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { ebelgeNo, satirTutari, siparisToplamlari, ublNoDegistir, uygunSeriTurleri } from '@erp/ortak';
import { seriSec, sistemNo } from './numaralandirma.js';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { otomatikMuhasebe } from './muhasebe.js';
import { ublFaturaXml } from '@erp/ortak';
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
  fa.gonderim_zamani AS "gonderimZamani", fa.evrak_turu AS "evrakTuru", fa.depo_id AS "depoId", dp.ad AS "depoAdi",
  fa.satis_personeli_id AS "satisPersoneliId", sp.ad AS "satisPersoneli", fa.iade_nedeni_id AS "iadeNedeniId", inn.ad AS "iadeNedeni",
  fa.istisna_kodu AS "istisnaKodu", fa.tevkifat_kodu AS "tevkifatKodu", fa.tevkifat_orani::float8 AS "tevkifatOrani",
  fa.tevkifat_tutari::float8 AS "tevkifatTutari", fa.iade_fatura_no AS "iadeFaturaNo", fa.iade_fatura_tarihi::text AS "iadeFaturaTarihi",
  c.kod AS "cariKodu", fa.ebelge_no AS "ebelgeNo", (SELECT kod FROM erp.ebelge_seri es WHERE es.id = fa.ebelge_seri_id) AS "ebelgeSeri"`;
const BAGLAR = `LEFT JOIN erp.depo dp ON dp.id = fa.depo_id LEFT JOIN erp.satis_tanim sp ON sp.id = fa.satis_personeli_id
  LEFT JOIN erp.satis_tanim inn ON inn.id = fa.iade_nedeni_id`;

export async function faturaDetay(tx: TxSql, firmaId: string, id: string) {
  const [f] = await tx`SELECT ${tx.unsafe(BASLIK)} FROM erp.fatura fa
    JOIN erp.cari c ON c.id = fa.cari_id LEFT JOIN erp.siparis s ON s.id = fa.siparis_id ${tx.unsafe(BAGLAR)}
    WHERE fa.id = ${id} AND fa.firma_id = ${firmaId}`;
  if (!f) throw bulunamadi('Fatura');
  const satirlar = await tx`
    SELECT fs.id, fs.sira, fs.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", fs.birim,
           fs.miktar::float8 AS miktar, fs.birim_fiyat::float8 AS "birimFiyat", fs.iskonto_orani::float8 AS "iskontoOrani",
           fs.kdv_orani AS "kdvOrani", fs.tutar::float8 AS tutar, fs.aciklama
    FROM erp.fatura_satir fs JOIN erp.urun u ON u.id = fs.urun_id WHERE fs.fatura_id = ${id} ORDER BY fs.sira`;
  const irsaliyeler = await tx`SELECT i.id, i.no, i.tarih::text AS tarih FROM erp.irsaliye_fatura x JOIN erp.irsaliye i ON i.id = x.irsaliye_id
    WHERE x.fatura_id = ${id} ORDER BY i.tarih, i.no`;
  return { ...f, satirlar, irsaliyeler };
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
        // Ön ekler seri tanımı yoksa varsayılan seri olur (E-Devlet › Seri tanımları).
        await tx`INSERT INTO erp.ebelge_seri (firma_id, tur, kod, aciklama, varsayilan)
          SELECT ${firmaId}, 'efatura', ${g.faturaOnEki}, 'e-Fatura serisi', true
          WHERE NOT EXISTS (SELECT 1 FROM erp.ebelge_seri WHERE firma_id = ${firmaId} AND (tur = 'efatura' OR kod = ${g.faturaOnEki}))`;
        if (g.irsaliyeOnEki) {
          await tx`INSERT INTO erp.ebelge_seri (firma_id, tur, kod, aciklama, varsayilan)
            SELECT ${firmaId}, 'eirsaliye', ${g.irsaliyeOnEki}, 'e-İrsaliye serisi', true
            WHERE NOT EXISTS (SELECT 1 FROM erp.ebelge_seri WHERE firma_id = ${firmaId} AND (tur = 'eirsaliye' OR kod = ${g.irsaliyeOnEki}))`;
        }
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

    app.post('/firmalar/:firmaId/faturalar/irsaliyelerden', async (istek, yanit) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      const g = z.object({
        irsaliyeIdler: z.array(z.string().uuid()).min(1, 'En az bir irsaliye seçin').max(100),
        tarih: z.preprocess(bosuNullYap, z.string().date().optional()),
        aciklama: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
        belgeNo: z.preprocess(bosuNullYap, z.string().trim().max(30).optional()),
      }).parse(istek.body);
      const sonuc = await app.baglamla(istek, (tx) => irsaliyelerdenFatura(tx, yetki, firmaId, g.irsaliyeIdler, g));
      return yanit.status(201).send(sonuc);
    });

    app.get('/firmalar/:firmaId/faturalar', async (istek) => {
      const { firmaId } = firmaParam.parse(istek.params);
      const f = z.object({ yon: z.enum(['satis', 'alis']).optional(), evrakTuru: z.string().max(30).optional(), haric: z.string().max(30).optional() }).parse(istek.query);
      firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
      return app.baglamla(istek, (tx) => tx`
        SELECT ${tx.unsafe(BASLIK)} FROM erp.fatura fa
        JOIN erp.cari c ON c.id = fa.cari_id LEFT JOIN erp.siparis s ON s.id = fa.siparis_id ${tx.unsafe(BAGLAR)}
        WHERE fa.firma_id = ${firmaId} ${f.yon ? tx`AND fa.yon = ${f.yon}` : tx``}
          ${f.evrakTuru ? tx`AND fa.evrak_turu = ${f.evrakTuru}` : tx``} ${f.haric ? tx`AND fa.evrak_turu <> ${f.haric}` : tx``}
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
      const g = z.object({ seriId: z.string().uuid().optional() }).parse(istek.body ?? {});
      const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
      // 1) Kilitle ve "gönderiliyor" yap; ağ çağrısı transaction dışında yapılır.
      const hazir = await app.baglamla(istek, async (tx) => {
        const [f] = await tx`SELECT fa.id, fa.yon, fa.durum, fa.senaryo, fa.no, fa.ebelge_no, fa.evrak_turu, fa.tarih::text AS tarih, fa.ettn, fa.xml, c.vergi_no, c.efatura_etiket, fi.vergi_no AS gvkn
          FROM erp.fatura fa JOIN erp.cari c ON c.id = fa.cari_id JOIN erp.firma fi ON fi.id = fa.firma_id
          WHERE fa.id = ${id} AND fa.firma_id = ${firmaId} FOR UPDATE OF fa`;
        if (!f) throw bulunamadi('Fatura');
        if (f.yon !== 'satis' || f.senaryo === 'KAGIT') throw new IsHatasi(409, 'gecersiz_durum', 'Yalnızca e-Fatura ve e-Arşiv satış faturaları gönderilir.');
        if (!['kesildi', 'hata'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu fatura zaten gönderildi.');
        const ayar = await entegratorGetir(tx, firmaId);
        // GİB numarası ilk gönderimde seçilen seriden verilir; hatadan sonra yeniden gönderimde aynı numara kalır.
        if (!f.ebelge_no) {
          const turler = uygunSeriTurleri(f.senaryo, f.evrak_turu);
          let seri: { id: string; kod: string } | undefined;
          if (g.seriId) {
            [seri] = await tx`SELECT id, kod FROM erp.ebelge_seri WHERE id = ${g.seriId} AND firma_id = ${firmaId} AND aktif AND tur = ANY(${turler})`;
            if (!seri) throw new IsHatasi(400, 'gecersiz_girdi', 'Seçilen seri bu fatura için kullanılamaz.');
          } else {
            seri = await seriSec(tx, firmaId, turler) ?? (f.senaryo === 'EARSIVFATURA' ? await seriSec(tx, firmaId, ['efatura']) : undefined);
          }
          if (!seri) throw new IsHatasi(409, 'seri_yok', 'Önce E-Devlet › Seri tanımlarından bu belge türü için seri ekleyin.');
          await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':ebelge:' + seri.kod}, 0))`;
          const yil = Number(f.tarih.slice(0, 4));
          const [{ sira }] = await tx`SELECT coalesce(max(substr(ebelge_no, 8)::int), 0) + 1 AS sira FROM erp.fatura
            WHERE firma_id = ${firmaId} AND ebelge_no LIKE ${`${seri.kod}${yil}%`}`;
          f.ebelge_no = ebelgeNo(seri.kod, yil, sira);
          f.xml = ublNoDegistir(f.xml, f.no, f.ebelge_no);
          await tx`UPDATE erp.fatura SET ebelge_no = ${f.ebelge_no}, ebelge_seri_id = ${seri.id}, xml = ${f.xml} WHERE id = ${id}`;
        }
        await tx`UPDATE erp.fatura SET durum = 'gonderiliyor' WHERE id = ${id}`;
        return { f, ayar };
      });
      const entegrator = fabrika(hazir.ayar);
      let s: GonderimSonucu;
      try {
        s = await entegrator.gonder({
          xml: hazir.f.xml, ettn: hazir.f.ettn, no: hazir.f.ebelge_no, senaryo: hazir.f.senaryo, gondericiVkn: hazir.f.gvkn,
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

interface Kalem {
  urunId: string; kod: string; ad: string; birim: string; miktar: number; birimFiyat: number; iskonto: number; kdv: number;
  siparisId: string | null; siparisSatirId: string | null; irsaliyeId?: string; irsaliyeSatirId?: string;
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Siparişin teslim edilip henüz faturalanmamış miktarlarını faturalar; açık irsaliye satırları sırayla kapanır. */
async function siparistenFatura(tx: TxSql, yetki: Yetki, firmaId: string, siparisId: string,
  g: { tarih?: string; aciklama?: string; belgeNo?: string }) {
  const [s] = await tx`SELECT id, tur, no, tarih::text AS tarih, cari_id, durum FROM erp.siparis
    WHERE id = ${siparisId} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!s) throw bulunamadi('Sipariş');
  if (s.durum === 'iptal' || s.durum === 'taslak') throw new IsHatasi(409, 'gecersiz_durum', 'Önce sipariş onaylanıp teslim edilmeli.');
  const satirlar = await tx`
    SELECT ss.id, ss.urun_id, u.kod, u.ad, u.birim, (ss.teslim_miktar - ss.fatura_miktar)::float8 AS acik,
           ss.birim_fiyat::float8 AS birim_fiyat, ss.iskonto_orani::float8 AS iskonto_orani, ss.kdv_orani
    FROM erp.siparis_satir ss JOIN erp.urun u ON u.id = ss.urun_id WHERE ss.siparis_id = ${siparisId} ORDER BY ss.sira`;
  const irSatirlari = await tx`
    SELECT x.id, x.siparis_satir_id, x.irsaliye_id, (x.miktar - x.fatura_miktar)::float8 AS acik
    FROM erp.irsaliye_satir x JOIN erp.irsaliye i ON i.id = x.irsaliye_id
    WHERE i.siparis_id = ${siparisId} AND NOT i.iptal AND x.miktar > x.fatura_miktar
    ORDER BY i.tarih, i.olusturma_zamani, x.sira FOR UPDATE OF x`;
  const kalemler: Kalem[] = [];
  for (const x of satirlar) {
    let kalan = r3(x.acik);
    if (kalan <= 0) continue;
    const temel = { urunId: x.urun_id, kod: x.kod, ad: x.ad, birim: x.birim, birimFiyat: x.birim_fiyat, iskonto: x.iskonto_orani, kdv: x.kdv_orani,
      siparisId, siparisSatirId: x.id };
    for (const ir of irSatirlari.filter((y) => y.siparis_satir_id === x.id)) {
      if (kalan <= 0) break;
      const pay = r3(Math.min(kalan, ir.acik));
      if (pay <= 0) continue;
      kalemler.push({ ...temel, miktar: pay, irsaliyeId: ir.irsaliye_id, irsaliyeSatirId: ir.id });
      kalan = r3(kalan - pay);
    }
    if (kalan > 0) kalemler.push({ ...temel, miktar: kalan });
  }
  if (!kalemler.length) throw new IsHatasi(409, 'gecersiz_durum', 'Faturalanacak teslimat yok. Önce irsaliye oluşturun.');
  return faturaKes(tx, yetki, firmaId, { yon: s.tur === 'satis' ? 'satis' : 'alis', cariId: s.cari_id, siparis: { id: s.id, no: s.no, tarih: s.tarih }, kalemler, g });
}

/** Bir ya da birden çok irsaliyenin faturalanmamış satırlarını tek faturada toplar (aynı cari, aynı yön). */
export async function irsaliyelerdenFatura(tx: TxSql, yetki: Yetki, firmaId: string, irsaliyeIdler: string[],
  g: { tarih?: string; aciklama?: string; belgeNo?: string }) {
  const irsaliyeler = await tx`SELECT id, no, yon, cari_id, siparis_id, iptal, evrak_turu FROM erp.irsaliye
    WHERE id = ANY(${irsaliyeIdler}) AND firma_id = ${firmaId} ORDER BY tarih, olusturma_zamani FOR UPDATE`;
  if (irsaliyeler.length !== new Set(irsaliyeIdler).size) throw bulunamadi('İrsaliye');
  if (irsaliyeler.some((x) => x.iptal)) throw new IsHatasi(409, 'gecersiz_durum', 'İptal edilmiş irsaliye faturalanamaz.');
  if (new Set(irsaliyeler.map((x) => x.cari_id)).size > 1) throw new IsHatasi(400, 'gecersiz_girdi', 'Tek faturada yalnızca aynı carinin irsaliyeleri birleştirilebilir.');
  if (new Set(irsaliyeler.map((x) => x.yon)).size > 1) throw new IsHatasi(400, 'gecersiz_girdi', 'Satış ve alış irsaliyeleri aynı faturada olamaz.');
  // İade irsaliyeleri iade fişine, diğerleri normal faturaya dönüşür; ikisi aynı belgede olamaz.
  const iadeTurleri = ['satis_iade', 'alis_iade'];
  const iade = iadeTurleri.includes(irsaliyeler[0].evrak_turu);
  if (irsaliyeler.some((x) => iadeTurleri.includes(x.evrak_turu) !== iade)) throw new IsHatasi(400, 'gecersiz_girdi', 'İade irsaliyeleri normal irsaliyelerle aynı faturada birleşemez.');
  const siparisIdler = [...new Set(irsaliyeler.map((x) => x.siparis_id as string | null).filter((x): x is string => !!x))];
  if (siparisIdler.length) await tx`SELECT id FROM erp.siparis WHERE id = ANY(${siparisIdler}) ORDER BY id FOR UPDATE`;
  const satirlar = await tx`
    SELECT x.id, x.irsaliye_id, x.siparis_satir_id, ss.siparis_id, x.urun_id, u.kod, u.ad, u.birim,
           (x.miktar - x.fatura_miktar)::float8 AS acik, coalesce(ss.birim_fiyat, x.birim_fiyat)::float8 AS birim_fiyat,
           coalesce(ss.iskonto_orani, x.iskonto_orani)::float8 AS iskonto_orani, coalesce(ss.kdv_orani, x.kdv_orani) AS kdv_orani
    FROM erp.irsaliye_satir x LEFT JOIN erp.siparis_satir ss ON ss.id = x.siparis_satir_id JOIN erp.urun u ON u.id = x.urun_id
    JOIN erp.irsaliye i ON i.id = x.irsaliye_id
    WHERE x.irsaliye_id = ANY(${irsaliyeIdler}) AND x.miktar > x.fatura_miktar
    ORDER BY i.tarih, i.olusturma_zamani, x.sira`;
  const kalemler: Kalem[] = satirlar.map((x) => ({ urunId: x.urun_id, kod: x.kod, ad: x.ad, birim: x.birim, miktar: r3(x.acik),
    birimFiyat: x.birim_fiyat, iskonto: x.iskonto_orani, kdv: x.kdv_orani, siparisId: x.siparis_id, siparisSatirId: x.siparis_satir_id,
    irsaliyeId: x.irsaliye_id, irsaliyeSatirId: x.id }));
  if (!kalemler.length) throw new IsHatasi(409, 'gecersiz_durum', 'Seçilen irsaliyelerin faturalanmamış satırı yok.');
  const siparis = siparisIdler.length === 1 && irsaliyeler.every((x) => x.siparis_id)
    ? (await tx`SELECT id, no, tarih::text AS tarih FROM erp.siparis WHERE id = ${siparisIdler[0]}`)[0] as { id: string; no: string; tarih: string }
    : null;
  const evrakTuru = iade ? (irsaliyeler[0].yon === 'satis' ? 'iade' : 'alis_iade')
    : irsaliyeler.every((x) => x.evrak_turu === 'perakende_satis') ? 'perakende' : undefined;
  return faturaKes(tx, yetki, firmaId, { yon: irsaliyeler[0].yon, cariId: irsaliyeler[0].cari_id, siparis, kalemler, g, evrakTuru });
}

async function faturaKes(tx: TxSql, yetki: Yetki, firmaId: string, k: {
  yon: 'satis' | 'alis'; cariId: string; siparis: { id: string; no: string; tarih: string } | null; kalemler: Kalem[];
  g: { tarih?: string; aciklama?: string; belgeNo?: string };
  /** Varsayılan: satışta toptan, alışta alis. İade irsaliyelerinden 'iade' / 'alis_iade' (iade fişi). */
  evrakTuru?: 'iade' | 'alis_iade' | 'perakende';
}) {
  const { g, kalemler } = k;
  const iade = k.evrakTuru === 'iade' || k.evrakTuru === 'alis_iade';
  if (iade) return iadeFisiKes(tx, yetki, firmaId, { ...k, evrakTuru: k.evrakTuru as 'iade' | 'alis_iade' });
  const satis = k.yon === 'satis';
  const [firma] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, fatura_on_eki FROM erp.firma WHERE id = ${firmaId}`;
  const [cari] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, eposta, telefon, efatura_mukellefi, efatura_etiket
    FROM erp.cari WHERE id = ${k.cariId}`;
  if (satis) {
    if (!firma.fatura_on_eki || !firma.adres || !firma.vergi_dairesi) {
      throw new IsHatasi(409, 'fatura_ayari_yok', 'Önce Fatura ayarlarından adres, vergi dairesi ve fatura ön ekini girin.');
    }
    if (!cari.vergi_no) throw new IsHatasi(400, 'gecersiz_girdi', 'Carinin vergi ya da TC kimlik numarası eksik.');
  } else if (!g.belgeNo) {
    throw new IsHatasi(400, 'gecersiz_girdi', 'Alış faturası için tedarikçinin fatura numarasını girin.');
  }
  const irsaliyeIdler = [...new Set(kalemler.map((x) => x.irsaliyeId).filter((x): x is string => !!x))];
  const irsaliyeNolari = irsaliyeIdler.length
    ? (await tx`SELECT no FROM erp.irsaliye WHERE id = ANY(${irsaliyeIdler}) ORDER BY tarih, no`).map((x) => x.no as string) : [];

  const hesap = kalemler.map((x) => ({ miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskonto, kdvOrani: x.kdv }));
  const t = siparisToplamlari(hesap);
  const senaryo = cari.efatura_mukellefi ? 'TICARIFATURA' : satis ? 'EARSIVFATURA' : 'KAGIT';
  const tarih = g.tarih ?? bugunIst();
  const saat = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });

  // Satış faturası numarası seri içinde boşluksuz ilerler.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':fatura:' + k.yon}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = ${k.yon} AND evrak_turu NOT IN ('iade', 'alis_iade')`;
  const no = satis ? await sistemNo(tx, firmaId, 'satis_fatura', tarih, sira) : g.belgeNo!;
  const [fa] = await tx`
    INSERT INTO erp.fatura (firma_id, yon, senaryo, sira, no, cari_id, siparis_id, tarih, saat, ara_toplam, kdv_toplam, genel_toplam, aciklama, olusturan, evrak_turu)
    VALUES (${firmaId}, ${k.yon}, ${senaryo}, ${sira}, ${no}, ${k.cariId}, ${k.siparis?.id ?? null}, ${tarih}, ${saat},
            ${t.araToplam}, ${t.kdvToplam}, ${t.genelToplam}, ${g.aciklama ?? null}, ${yetki.kullaniciId}, ${satis ? k.evrakTuru ?? 'toptan' : 'alis'})
    RETURNING id, ettn`;
  const faturaSatirlari = kalemler.map((x, i) => ({
    fatura_id: fa.id, firma_id: firmaId, sira: i + 1, urun_id: x.urunId, siparis_satir_id: x.siparisSatirId,
    irsaliye_satir_id: x.irsaliyeSatirId ?? null, miktar: x.miktar,
    birim: x.birim, birim_fiyat: x.birimFiyat, iskonto_orani: x.iskonto, kdv_orani: x.kdv,
    tutar: satirTutari({ miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskonto, kdvOrani: x.kdv }),
  }));
  await tx`INSERT INTO erp.fatura_satir ${tx(faturaSatirlari)}`;
  await kalemleriIsle(tx, kalemler);
  for (const id of irsaliyeIdler) await tx`INSERT INTO erp.irsaliye_fatura (irsaliye_id, fatura_id, firma_id) VALUES (${id}, ${fa.id}, ${firmaId})`;

  const notlar = [g.aciklama, k.siparis ? `Sipariş: ${k.siparis.no}` : null, irsaliyeNolari.length ? `İrsaliye: ${irsaliyeNolari.join(', ')}` : null]
    .filter(Boolean) as string[];
  if (satis) {
    const xml = ublFaturaXml({
      senaryo: senaryo as 'TICARIFATURA' | 'EARSIVFATURA', tip: 'SATIS', no, ettn: fa.ettn, tarih, saat, paraBirimi: 'TRY',
      notlar, siparis: k.siparis ? { no: k.siparis.no, tarih: k.siparis.tarih } : undefined,
      satici: { vknTckn: firma.vergi_no, unvan: firma.unvan, vergiDairesi: firma.vergi_dairesi, adres: firma.adres, il: firma.il, ilce: firma.ilce },
      alici: { vknTckn: cari.vergi_no, unvan: cari.unvan, vergiDairesi: cari.vergi_dairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce,
        eposta: cari.eposta, telefon: cari.telefon },
      satirlar: kalemler.map((x, i) => ({ sira: i + 1, urunKodu: x.kod, urunAdi: x.ad, miktar: x.miktar, birim: x.birim,
        birimFiyat: x.birimFiyat, iskontoOrani: x.iskonto, kdvOrani: x.kdv, tutar: faturaSatirlari[i].tutar })),
    } as never);
    await tx`UPDATE erp.fatura SET xml = ${xml} WHERE id = ${fa.id}`;
  }

  // Cari hesaba işle: satışta müşteri borçlanır, alışta tedarikçi alacaklanır.
  const aciklama = k.siparis ? `${k.siparis.no} siparişinin faturası` : `${irsaliyeNolari.join(', ')} irsaliyelerinin faturası`;
  await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, olusturan, fatura_id)
    VALUES (${firmaId}, ${k.cariId}, ${tarih}, 'fatura', ${no}, ${aciklama},
            ${satis ? t.genelToplam : 0}, ${satis ? 0 : t.genelToplam}, ${yetki.kullaniciId}, ${fa.id})`;
  await otomatikMuhasebe(tx, yetki, firmaId, 'fatura', fa.id);
  const d = await faturaDetay(tx, firmaId, fa.id);
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'fatura', kayitId: fa.id, sonraki: { ...d, satirlar: undefined }, olay: 'FaturaKesildi' });
  return d;
}

/** Fatura kalemlerini sipariş ve irsaliye satırlarına işler (faturalanan miktar). */
async function kalemleriIsle(tx: TxSql, kalemler: Kalem[]) {
  for (const x of kalemler) {
    if (x.siparisSatirId) {
      const [ok] = await tx`UPDATE erp.siparis_satir SET fatura_miktar = fatura_miktar + ${x.miktar}
        WHERE id = ${x.siparisSatirId} AND fatura_miktar + ${x.miktar} <= teslim_miktar + 0.0005 RETURNING id`;
      if (!ok) throw new IsHatasi(409, 'cakisma', `${x.ad} için teslim edilenden fazlası faturalanamaz.`);
    }
    if (x.irsaliyeSatirId) await tx`UPDATE erp.irsaliye_satir SET fatura_miktar = fatura_miktar + ${x.miktar} WHERE id = ${x.irsaliyeSatirId}`;
  }
}

/**
 * İade irsaliyelerinden iade fişi: stok irsaliyede hareket ettiği için burada yalnızca belge, cari ve muhasebe işlenir.
 * Satış iadesinde müşteri alacaklanır, satınalma iadesinde tedarikçi borçlanır. Numara kendi serisindedir (SIF-/SAIF-).
 */
async function iadeFisiKes(tx: TxSql, yetki: Yetki, firmaId: string, k: {
  yon: 'satis' | 'alis'; cariId: string; kalemler: Kalem[]; g: { tarih?: string; aciklama?: string }; evrakTuru: 'iade' | 'alis_iade';
}) {
  const { g, kalemler } = k;
  const satis = k.yon === 'satis';
  const t = siparisToplamlari(kalemler.map((x) => ({ miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskonto, kdvOrani: x.kdv })));
  const tarih = g.tarih ?? bugunIst();
  const saat = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':fatura:' + k.yon}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = ${k.yon} AND evrak_turu = ${k.evrakTuru}`;
  const no = await sistemNo(tx, firmaId, satis ? 'satis_iade' : 'alis_iade', tarih, sira);
  const irsaliyeIdler = [...new Set(kalemler.map((x) => x.irsaliyeId).filter((x): x is string => !!x))];
  const irs = (await tx`SELECT no, belge_no, iade_nedeni_id, depo_id FROM erp.irsaliye WHERE id = ANY(${irsaliyeIdler}) ORDER BY tarih, no`);
  const [fa] = await tx`
    INSERT INTO erp.fatura (firma_id, yon, senaryo, tip, sira, no, cari_id, tarih, saat, ara_toplam, kdv_toplam, genel_toplam, aciklama, olusturan,
      evrak_turu, depo_id, iade_nedeni_id, iade_fatura_no)
    VALUES (${firmaId}, ${k.yon}, 'KAGIT', 'IADE', ${sira}, ${no}, ${k.cariId}, ${tarih}, ${saat}, ${t.araToplam}, ${t.kdvToplam}, ${t.genelToplam},
      ${g.aciklama ?? null}, ${yetki.kullaniciId}, ${k.evrakTuru}, ${irs[0]?.depo_id ?? null}, ${irs[0]?.iade_nedeni_id ?? null}, ${irs[0]?.belge_no ?? null})
    RETURNING id`;
  await tx`INSERT INTO erp.fatura_satir ${tx(kalemler.map((x, i) => ({
    fatura_id: fa.id, firma_id: firmaId, sira: i + 1, urun_id: x.urunId, siparis_satir_id: x.siparisSatirId, irsaliye_satir_id: x.irsaliyeSatirId ?? null,
    miktar: x.miktar, birim: x.birim, birim_fiyat: x.birimFiyat, iskonto_orani: x.iskonto, kdv_orani: x.kdv,
    tutar: satirTutari({ miktar: x.miktar, birimFiyat: x.birimFiyat, iskontoOrani: x.iskonto, kdvOrani: x.kdv }),
  })))}`;
  await kalemleriIsle(tx, kalemler);
  for (const id of irsaliyeIdler) await tx`INSERT INTO erp.irsaliye_fatura (irsaliye_id, fatura_id, firma_id) VALUES (${id}, ${fa.id}, ${firmaId})`;
  await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, olusturan, fatura_id)
    VALUES (${firmaId}, ${k.cariId}, ${tarih}, 'iade', ${no}, ${g.aciklama ?? `${irs.map((x) => x.no).join(', ')} iade irsaliyelerinin fişi`},
            ${satis ? 0 : t.genelToplam}, ${satis ? t.genelToplam : 0}, ${yetki.kullaniciId}, ${fa.id})`;
  await otomatikMuhasebe(tx, yetki, firmaId, 'fatura', fa.id);
  const d = await faturaDetay(tx, firmaId, fa.id);
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'fatura', kayitId: fa.id, sonraki: { ...d, satirlar: undefined }, olay: 'FaturaKesildi' });
  return d;
}
