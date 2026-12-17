import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { satirTutari, siparisNo, siparisToplamlari, teslimSonrasiDurum, type SiparisTuru } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, izinVarMi, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { depoKontrol, hareketYaz } from './stok.js';
import { fiyatBul } from './fiyat.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const siparisParam = firmaParam.extend({ id: z.string().uuid() });
const bosuNullYap = (v: unknown) => (v === '' ? undefined : v);

const siparisGirdisi = z.object({
  tur: z.enum(['satis', 'satinalma']),
  cariId: z.string().uuid(),
  depoId: z.string().uuid(),
  tarih: z.preprocess(bosuNullYap, z.string().date().optional()),
  teslimTarihi: z.preprocess(bosuNullYap, z.string().date().optional()),
  aciklama: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
  satirlar: z.array(z.object({
    urunId: z.string().uuid(),
    miktar: z.coerce.number().positive(),
    /** Boş bırakılırsa carinin fiyat grubundan, yoksa kartın fiyatından gelir. */
    birimFiyat: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().nonnegative().optional()),
    iskontoOrani: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().min(0).max(100).optional()),
    kdvOrani: z.coerce.number().pipe(z.union([z.literal(0), z.literal(1), z.literal(10), z.literal(20)])).optional(),
  })).min(1, 'En az bir satır girilmeli').max(200),
});

const teslimGirdisi = z.object({
  satirlar: z.array(z.object({ satirId: z.string().uuid(), miktar: z.coerce.number().nonnegative() })).min(1),
  belgeNo: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
});

const BASLIK = `s.id, s.tur, s.no, s.tarih::text AS tarih, s.teslim_tarihi::text AS "teslimTarihi", s.durum, s.aciklama,
  s.cari_id AS "cariId", c.unvan AS "cariUnvan", s.depo_id AS "depoId", d.ad AS "depoAdi",
  s.ara_toplam::float8 AS "araToplam", s.kdv_toplam::float8 AS "kdvToplam", s.genel_toplam::float8 AS "genelToplam",
  s.olusturma_zamani AS "olusturmaZamani"`;

interface SatirKaydi { id: string; urun_id: string; miktar: number; teslim_miktar: number; birim_fiyat: number; iskonto_orani: number; urun_ad: string; kritik_stok: string; kod: string; bakiye_kontrolu: boolean; planli: number }

async function siparisGetir(tx: TxSql, firmaId: string, id: string, kilitle = false) {
  const [s] = await tx`SELECT id, tur, no, durum, depo_id FROM erp.siparis WHERE id = ${id} AND firma_id = ${firmaId}
    ${kilitle ? tx`FOR UPDATE` : tx``}`;
  if (!s) throw bulunamadi('Sipariş');
  return s as { id: string; tur: SiparisTuru; no: string; durum: string; depo_id: string };
}

async function detay(tx: TxSql, firmaId: string, id: string) {
  const [s] = await tx`SELECT ${tx.unsafe(BASLIK)} FROM erp.siparis s
    JOIN erp.cari c ON c.id = s.cari_id JOIN erp.depo d ON d.id = s.depo_id
    WHERE s.id = ${id} AND s.firma_id = ${firmaId}`;
  if (!s) throw bulunamadi('Sipariş');
  const satirlar = await tx`
    SELECT ss.id, ss.sira, ss.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim,
           ss.miktar::float8 AS miktar, ss.birim_fiyat::float8 AS "birimFiyat", ss.iskonto_orani::float8 AS "iskontoOrani",
           ss.kdv_orani AS "kdvOrani", ss.tutar::float8 AS tutar, ss.teslim_miktar::float8 AS "teslimMiktar",
           ss.fatura_miktar::float8 AS "faturaMiktar"
    FROM erp.siparis_satir ss JOIN erp.urun u ON u.id = ss.urun_id
    WHERE ss.siparis_id = ${id} ORDER BY ss.sira`;
  return { ...s, satirlar };
}

function durumGerekli(s: { durum: string }, izinli: string[], islem: string) {
  if (!izinli.includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', `Bu sipariş ${islem} için uygun durumda değil.`);
}

export async function siparisRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/siparisler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const f = z.object({ tur: z.enum(['satis', 'satinalma']).optional(), durum: z.string().optional() }).parse(istek.query);
    firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
    return app.baglamla(istek, (tx) => tx`
      SELECT ${tx.unsafe(BASLIK)},
             coalesce((SELECT sum(teslim_miktar) / nullif(sum(miktar), 0) FROM erp.siparis_satir WHERE siparis_id = s.id), 0)::float8 AS "teslimOrani"
      FROM erp.siparis s JOIN erp.cari c ON c.id = s.cari_id JOIN erp.depo d ON d.id = s.depo_id
      WHERE s.firma_id = ${firmaId}
        ${f.tur ? tx`AND s.tur = ${f.tur}` : tx``}
        ${f.durum ? tx`AND s.durum = ${f.durum}` : tx``}
      ORDER BY s.tarih DESC, s.sira DESC LIMIT 500`);
  });

  app.get('/firmalar/:firmaId/siparisler/:id', async (istek) => {
    const { firmaId, id } = siparisParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
    return app.baglamla(istek, (tx) => detay(tx, firmaId, id));
  });

  app.post('/firmalar/:firmaId/siparisler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    const g = siparisGirdisi.parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      const [cari] = await tx`SELECT tur FROM erp.cari WHERE id = ${g.cariId} AND firma_id = ${firmaId} AND aktif`;
      if (!cari) throw bulunamadi('Cari');
      const uygun = g.tur === 'satis' ? ['musteri', 'her_ikisi'] : ['tedarikci', 'her_ikisi'];
      if (!uygun.includes(cari.tur)) {
        throw new IsHatasi(400, 'gecersiz_girdi', g.tur === 'satis' ? 'Satış siparişi için müşteri seçilmeli.' : 'Satınalma siparişi için tedarikçi seçilmeli.');
      }
      await depoKontrol(tx, firmaId, g.depoId);
      const urunIdler = [...new Set(g.satirlar.map((s) => s.urunId))];
      // Satınalmada kartın alış KDV'si, satışta satış KDV'si varsayılır.
      const urunler = await tx<{ id: string; kdv_orani: number }[]>`
        SELECT id, ${g.tur === 'satis' ? tx`kdv_orani` : tx`alis_kdv AS kdv_orani`} FROM erp.urun WHERE id = ANY(${urunIdler}::uuid[]) AND aktif AND (firma_id = ${firmaId} OR ortak)`;
      if (urunler.length !== urunIdler.length) throw bulunamadi('Ürün');
      const tarihG = g.tarih ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
      const satirlar = [];
      for (const s of g.satirlar) {
        let birimFiyat = s.birimFiyat;
        let iskontoOrani = s.iskontoOrani;
        if (birimFiyat === undefined) {
          const { sonuc } = await fiyatBul(tx, firmaId, { urunId: s.urunId, cariId: g.cariId, tur: g.tur === 'satis' ? 'satis' : 'alis', miktar: s.miktar, tarih: tarihG });
          if (!sonuc) throw new IsHatasi(400, 'gecersiz_girdi', 'Fiyatı tanımlı olmayan ürün için birim fiyat girin.');
          if (sonuc.paraBirimi !== 'TRY') throw new IsHatasi(400, 'gecersiz_girdi', `Ürünün fiyatı ${sonuc.paraBirimi} cinsinden; TL birim fiyatını elle girin.`);
          birimFiyat = sonuc.birimFiyat;
          iskontoOrani ??= sonuc.iskontoOrani;
        }
        satirlar.push({ ...s, birimFiyat: birimFiyat as number, iskontoOrani: iskontoOrani ?? 0, kdvOrani: s.kdvOrani ?? urunler.find((u) => u.id === s.urunId)!.kdv_orani });
      }
      const t = siparisToplamlari(satirlar);

      // Belge numarası firma ve tür başına sıralıdır.
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':siparis:' + g.tur}, 0))`;
      const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.siparis WHERE firma_id = ${firmaId} AND tur = ${g.tur}`;
      const tarih = g.tarih ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
      const no = siparisNo(g.tur, Number(tarih.slice(0, 4)), sira);
      const [s] = await tx`
        INSERT INTO erp.siparis (firma_id, tur, sira, no, cari_id, depo_id, tarih, teslim_tarihi, aciklama,
                                 ara_toplam, kdv_toplam, genel_toplam, olusturan)
        VALUES (${firmaId}, ${g.tur}, ${sira}, ${no}, ${g.cariId}, ${g.depoId}, ${tarih}, ${g.teslimTarihi ?? null},
                ${g.aciklama ?? null}, ${t.araToplam}, ${t.kdvToplam}, ${t.genelToplam}, ${yetki.kullaniciId})
        RETURNING id`;
      await tx`INSERT INTO erp.siparis_satir ${tx(satirlar.map((x, i) => ({
        siparis_id: s.id, firma_id: firmaId, sira: i + 1, urun_id: x.urunId, miktar: x.miktar, birim_fiyat: x.birimFiyat,
        iskonto_orani: x.iskontoOrani, kdv_orani: x.kdvOrani, tutar: satirTutari(x),
      })))}`;
      const d = await detay(tx, firmaId, s.id);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'siparis', kayitId: s.id, sonraki: d, olay: 'SiparisOlusturuldu' });
      return d;
    });
    return yanit.status(201).send(sonuc);
  });

  app.post('/firmalar/:firmaId/siparisler/:id/onayla', async (istek) => {
    const { firmaId, id } = siparisParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    return app.baglamla(istek, async (tx) => {
      const s = await siparisGetir(tx, firmaId, id, true);
      durumGerekli(s, ['taslak'], 'onay');
      await tx`UPDATE erp.siparis SET durum = 'onaylandi' WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'siparis', kayitId: id,
        onceki: { durum: s.durum }, sonraki: { durum: 'onaylandi' }, olay: 'SiparisOnaylandi' });
      return detay(tx, firmaId, id);
    });
  });

  app.post('/firmalar/:firmaId/siparisler/:id/iptal', async (istek) => {
    const { firmaId, id } = siparisParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    return app.baglamla(istek, async (tx) => {
      const s = await siparisGetir(tx, firmaId, id, true);
      durumGerekli(s, ['taslak', 'onaylandi'], 'iptal');
      const [acik] = await tx`SELECT no FROM erp.sevkiyat WHERE siparis_id = ${id} AND durum IN ('planlandi', 'toplandi') LIMIT 1`;
      if (acik) throw new IsHatasi(409, 'gecersiz_durum', `Önce ${acik.no} sevkiyatını iptal edin.`);
      await tx`UPDATE erp.siparis SET durum = 'iptal' WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'siparis', kayitId: id,
        onceki: { durum: s.durum }, sonraki: { durum: 'iptal' }, olay: 'SiparisIptalEdildi' });
      return detay(tx, firmaId, id);
    });
  });

  /** Satışta sevkiyat, satınalmada mal kabul. Kısmi teslim desteklenir. */
  app.post('/firmalar/:firmaId/siparisler/:id/teslim', async (istek) => {
    const { firmaId, id } = siparisParam.parse(istek.params);
    const yetki: Yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'Teslimat için stok yazma yetkisi gerekir.');
    const g = teslimGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const s = await siparisGetir(tx, firmaId, id, true);
      durumGerekli(s, ['onaylandi', 'kismi'], 'teslimat');
      const satirlar = await tx<SatirKaydi[]>`
        SELECT ss.id, ss.urun_id, ss.miktar::float8 AS miktar, ss.teslim_miktar::float8 AS teslim_miktar,
               ss.birim_fiyat::float8 AS birim_fiyat, ss.iskonto_orani::float8 AS iskonto_orani,
               u.ad AS urun_ad, u.kritik_stok, u.kod, u.bakiye_kontrolu,
               coalesce((SELECT sum(x.miktar) FROM erp.sevkiyat_satir x JOIN erp.sevkiyat sv ON sv.id = x.sevkiyat_id
                         WHERE x.siparis_satir_id = ss.id AND sv.durum IN ('planlandi', 'toplandi')), 0)::float8 AS planli
        FROM erp.siparis_satir ss JOIN erp.urun u ON u.id = ss.urun_id WHERE ss.siparis_id = ${id}`;
      let teslimVar = false;
      for (const t of g.satirlar.filter((x) => x.miktar > 0)) {
        const satir = satirlar.find((x) => x.id === t.satirId);
        if (!satir) throw bulunamadi('Sipariş satırı');
        // Açık sevkiyatlara ayrılmış miktar doğrudan teslim edilemez.
        const kalan = Math.round((satir.miktar - satir.teslim_miktar - satir.planli) * 1000) / 1000;
        if (t.miktar > kalan + 1e-9) {
          throw new IsHatasi(400, 'gecersiz_girdi', satir.planli > 0
            ? `${satir.urun_ad} için ${satir.planli} açık sevkiyatta; en fazla ${kalan} teslim edilebilir.`
            : `${satir.urun_ad} için en fazla ${kalan} teslim edilebilir.`);
        }
        const satis = s.tur === 'satis';
        await hareketYaz(tx, yetki, firmaId, {
          depoId: s.depo_id, urun: { id: satir.urun_id, kod: satir.kod, ad: satir.urun_ad, kritik_stok: satir.kritik_stok, bakiye_kontrolu: satir.bakiye_kontrolu },
          tur: satis ? 'sevk' : 'kabul', yon: satis ? -1 : 1, miktar: t.miktar,
          birimMaliyet: satis ? undefined : satir.birim_fiyat * (1 - satir.iskonto_orani / 100),
          belgeNo: g.belgeNo ?? s.no, aciklama: `${s.no} ${satis ? 'sevkiyat' : 'mal kabul'}`, siparisId: id,
        });
        satir.teslim_miktar += t.miktar;
        await tx`UPDATE erp.siparis_satir SET teslim_miktar = ${satir.teslim_miktar} WHERE id = ${satir.id}`;
        teslimVar = true;
      }
      if (!teslimVar) throw new IsHatasi(400, 'gecersiz_girdi', 'Teslim edilecek miktar girilmedi.');
      const durum = teslimSonrasiDurum(satirlar.map((x) => ({ miktar: x.miktar, teslimMiktar: x.teslim_miktar })));
      await tx`UPDATE erp.siparis SET durum = ${durum} WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'siparis', kayitId: id,
        onceki: { durum: s.durum }, sonraki: { durum, teslim: g.satirlar }, olay: 'SiparisTeslimEdildi' });
      return detay(tx, firmaId, id);
    });
  });
}
