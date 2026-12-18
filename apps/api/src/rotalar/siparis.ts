import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { satirTutari, siparisNo, siparisToplamlari, teslimSonrasiDurum, type SiparisTuru } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, izinVarMi, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { depoKontrol } from './stok.js';
import { irsaliyeGirdisi, siparisIrsaliyeleri, siparistenIrsaliye } from './irsaliye.js';
import { fiyatBul } from './fiyat.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const siparisParam = firmaParam.extend({ id: z.string().uuid() });
const bosuNullYap = (v: unknown) => (v === '' ? undefined : v);

export const siparisGirdisi = z.object({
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

export type SiparisGirdisi = z.infer<typeof siparisGirdisi>;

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
  const irsaliyeler = await siparisIrsaliyeleri(tx, firmaId, id);
  const [teklif] = await tx`SELECT id, no FROM erp.teklif WHERE siparis_id = ${id} AND firma_id = ${firmaId}`;
  return { ...s, satirlar, irsaliyeler, teklif: teklif ?? null };
}

function durumGerekli(s: { durum: string }, izinli: string[], islem: string) {
  if (!izinli.includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', `Bu sipariş ${islem} için uygun durumda değil.`);
}

/**
 * Cari, depo ve ürünleri doğrular; fiyatı boş satırlarda carinin fiyat grubunu, yoksa kart fiyatını uygular.
 * Sipariş ve teklif aynı kuralı kullanır.
 */
export async function satirlariHazirla(tx: TxSql, firmaId: string, g: SiparisGirdisi) {
  const [cari] = await tx`SELECT tur, kod, coalesce((kart->>'satisDurumuPasif')::boolean, false) AS "satisPasif" FROM erp.cari WHERE id = ${g.cariId} AND firma_id = ${firmaId} AND aktif`;
  if (!cari) throw bulunamadi('Cari');
  if (g.tur === 'satis' && cari.satisPasif) throw new IsHatasi(409, 'satis_pasif', `${cari.kod} carinin satış durumu pasif; teklif ve satış siparişi açılamaz.`);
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
  return { satirlar, toplam: siparisToplamlari(satirlar) };
}

/** Siparişi numaralayıp kaydeder. Yeni siparişin id'sini döner. */
export async function siparisOlustur(tx: TxSql, yetki: Yetki, firmaId: string, g: SiparisGirdisi, durum: 'taslak' | 'onaylandi' = 'taslak'): Promise<string> {
  const { satirlar, toplam: t } = await satirlariHazirla(tx, firmaId, g);
  // Belge numarası firma ve tür başına sıralıdır.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':siparis:' + g.tur}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.siparis WHERE firma_id = ${firmaId} AND tur = ${g.tur}`;
  const tarih = g.tarih ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const no = siparisNo(g.tur, Number(tarih.slice(0, 4)), sira);
  const [s] = await tx`
    INSERT INTO erp.siparis (firma_id, tur, sira, no, cari_id, depo_id, tarih, teslim_tarihi, aciklama,
                             ara_toplam, kdv_toplam, genel_toplam, olusturan, durum)
    VALUES (${firmaId}, ${g.tur}, ${sira}, ${no}, ${g.cariId}, ${g.depoId}, ${tarih}, ${g.teslimTarihi ?? null},
            ${g.aciklama ?? null}, ${t.araToplam}, ${t.kdvToplam}, ${t.genelToplam}, ${yetki.kullaniciId}, ${durum})
    RETURNING id`;
  await tx`INSERT INTO erp.siparis_satir ${tx(satirlar.map((x, i) => ({
    siparis_id: s.id, firma_id: firmaId, sira: i + 1, urun_id: x.urunId, miktar: x.miktar, birim_fiyat: x.birimFiyat,
    iskonto_orani: x.iskontoOrani, kdv_orani: x.kdvOrani, tutar: satirTutari(x),
  })))}`;
  return s.id as string;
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
      const id = await siparisOlustur(tx, yetki, firmaId, g);
      const d = await detay(tx, firmaId, id);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'siparis', kayitId: id, sonraki: d, olay: 'SiparisOlusturuldu' });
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
  /** Hızlı teslim: siparişten irsaliye oluşturur ve siparişin güncel halini döner. */
  app.post('/firmalar/:firmaId/siparisler/:id/teslim', async (istek) => {
    const { firmaId, id } = siparisParam.parse(istek.params);
    const yetki: Yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'Teslimat için stok yazma yetkisi gerekir.');
    const g = teslimGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const s = await siparisGetir(tx, firmaId, id, true);
      durumGerekli(s, ['onaylandi', 'kismi'], 'teslimat');
      if (!g.satirlar.some((x) => x.miktar > 0)) throw new IsHatasi(400, 'gecersiz_girdi', 'Teslim edilecek miktar girilmedi.');
      // Alışta tedarikçi irsaliye numarası girilmediyse sipariş numarası yazılır.
      await siparistenIrsaliye(tx, yetki, firmaId, id, irsaliyeGirdisi.parse({ ...g, belgeNo: g.belgeNo ?? (s.tur === 'satis' ? undefined : s.no) }));
      return detay(tx, firmaId, id);
    });
  });
}
