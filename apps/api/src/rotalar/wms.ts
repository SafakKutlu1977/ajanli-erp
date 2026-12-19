/**
 * Depo yönetimi (WMS): lokasyonlar, lokasyon stokları, barkod çözümü, mal kabul, yerleştirme,
 * toplama (dalga), sayım, adres değiştirme ve ikmal görevleri.
 *
 * Depo toplam stoğu erp.stok_hareket'te kalır; WMS defteri (erp.wms_hareket) o stoğun depo içinde
 * hangi gözde durduğunu tutar. Değişmez kural: bir depodaki lokasyon miktarları toplamı depo
 * stoğunu aşamaz (yerleşmemiş miktar >= 0). Sayım farkı istenirse stok sayım evrakıyla depo
 * stoğuna ve muhasebeye yansır.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  DEPOLAMA_TIPLERI, dolulukOzeti, gs1Coz, ikmalOnerileri, lokasyonKodu, lokasyonKoduGecerli, sayimFarklari, takipHatasi, tekrarlananSeriler,
  toplamaTahsisi, topluLokasyonlar, wmsGorevNo, yerlestirmeEngeli, yerlestirmeOner, yurumeSirasinaDiz,
  type LokasyonTipi, type TahsisStogu, type WmsGorevTuru, type WmsHareketTuru, type YerlestirmeLokasyonu,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, izinVarMi, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { evrakAc, evrakSatirlariniYaz } from './evrak.js';
import { otomatikMuhasebe } from './muhasebe.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const metin = (en: number) => z.preprocess(bos, z.string().trim().max(en).optional());
const uuidOps = z.preprocess(bos, z.string().uuid().optional());
const tarihOps = z.preprocess(bos, z.string().date().optional());
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const y3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const TIPLER = ['raf', 'zemin', 'kabul', 'sevk', 'karantina', 'iade'] as const;

const lokasyonGirdisi = z.object({
  depoId: z.string().uuid(),
  kod: metin(30),
  bolge: z.string().trim().min(1, 'Bölge girilmeli').max(10),
  koridor: metin(10), raf: metin(10), seviye: metin(10), goz: metin(10),
  tip: z.enum(TIPLER).default('raf'),
  kapasite: z.preprocess(bos, z.coerce.number().positive().optional()),
  karisikUrun: z.boolean().default(false),
  toplamaSirasi: z.preprocess(bos, z.coerce.number().int().nonnegative().optional()),
  aktif: z.boolean().default(true),
});
const aralik = z.tuple([z.coerce.number().int().nonnegative(), z.coerce.number().int().nonnegative()]);
const topluGirdi = z.object({
  depoId: z.string().uuid(), bolge: z.string().trim().min(1).max(10),
  koridor: aralik, raf: aralik, seviye: aralik.optional(), goz: aralik.optional(), hane: z.coerce.number().int().min(1).max(4).default(2),
  tip: z.enum(TIPLER).default('raf'), kapasite: z.preprocess(bos, z.coerce.number().positive().optional()), karisikUrun: z.boolean().default(false),
});
const kalemGirdisi = z.object({
  urunId: z.string().uuid(), miktar: z.coerce.number().positive(),
  lotNo: metin(50), skt: tarihOps, seriNo: metin(50),
});

export interface WmsHareketGirdisi {
  depoId: string; lokasyonId: string; urunId: string; lotNo?: string | null; skt?: string | null; seriNo?: string | null;
  miktar: number; tur: WmsHareketTuru; gorevId?: string | null; gorevSatirId?: string | null; sevkiyatId?: string | null;
  irsaliyeId?: string | null; aciklama?: string | null;
}

// ------------------------------------------------------------------ Yardımcılar

/** Depo stoğu - lokasyonlardaki toplam = henüz bir göze yerleşmemiş miktar. */
export async function yerlesmemisMiktar(tx: TxSql, depoId: string, urunId: string): Promise<number> {
  const [r] = await tx`SELECT
      coalesce((SELECT sum(yon * miktar) FROM erp.stok_hareket WHERE depo_id = ${depoId} AND urun_id = ${urunId}), 0)::float8 AS depo,
      coalesce((SELECT sum(miktar) FROM erp.wms_hareket WHERE depo_id = ${depoId} AND urun_id = ${urunId}), 0)::float8 AS yerli`;
  return y3(r.depo - r.yerli);
}

async function lokasyonGetir(tx: TxSql, firmaId: string, id: string) {
  const [l] = await tx<{ id: string; depo_id: string; kod: string; tip: LokasyonTipi; aktif: boolean; kapasite: number | null; karisik_urun: boolean }[]>`
    SELECT id, depo_id, kod, tip, aktif, kapasite::float8 AS kapasite, karisik_urun FROM erp.wms_lokasyon WHERE id = ${id} AND firma_id = ${firmaId}`;
  if (!l) throw bulunamadi('Lokasyon');
  return l;
}

/** Yerleştirme önerisi ve kapasite denetimi için lokasyonların içeriği. */
async function yerlestirmeLokasyonlari(tx: TxSql, depoId: string, idler?: string[]): Promise<YerlestirmeLokasyonu[]> {
  const l = await tx`SELECT l.id, l.kod, l.tip, l.aktif, l.bolge, l.koridor, l.raf, l.seviye, l.toplama_sirasi AS "toplamaSirasi",
      l.kapasite::float8 AS kapasite, l.karisik_urun AS "karisikUrun", su.urun_id AS "sabitUrunId",
      coalesce((SELECT json_agg(json_build_object('urunId', b.urun_id, 'lotNo', b.lot_no, 'miktar', b.miktar::float8))
                FROM erp.wms_bakiye b WHERE b.lokasyon_id = l.id AND b.miktar > 0), '[]') AS icerik,
      coalesce((SELECT sum(s.miktar - s.gerceklesen) FROM erp.wms_gorev_satir s JOIN erp.wms_gorev g ON g.id = s.gorev_id
                WHERE s.hedef_lokasyon_id = l.id AND g.durum IN ('acik', 'devam') AND g.tur IN ('yerlestirme', 'transfer') AND s.durum = 'bekliyor'), 0)::float8 AS gelecek
    FROM erp.wms_lokasyon l LEFT JOIN erp.wms_lokasyon_urun su ON su.lokasyon_id = l.id
    WHERE l.depo_id = ${depoId} ${idler ? tx`AND l.id = ANY(${idler}::uuid[])` : tx``}`;
  return l as unknown as YerlestirmeLokasyonu[];
}

/** Depodaki özel alan (mal kabul / sevk); yoksa açılır. */
export async function ozelLokasyon(tx: TxSql, yetki: Yetki, firmaId: string, depoId: string, tip: 'kabul' | 'sevk'): Promise<string> {
  const [v] = await tx`SELECT id FROM erp.wms_lokasyon WHERE depo_id = ${depoId} AND tip = ${tip} AND aktif ORDER BY kod LIMIT 1`;
  if (v) return v.id;
  const temel = tip === 'kabul' ? 'KABUL' : 'SEVK';
  let kod = temel;
  for (let i = 2; (await tx`SELECT 1 FROM erp.wms_lokasyon WHERE depo_id = ${depoId} AND kod = ${kod}`).length; i++) kod = `${temel}${i}`;
  const [l] = await tx`INSERT INTO erp.wms_lokasyon (firma_id, depo_id, kod, bolge, tip, karisik_urun)
    VALUES (${firmaId}, ${depoId}, ${kod}, ${temel}, ${tip}, true) RETURNING id`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_lokasyon', kayitId: l.id, sonraki: { kod, tip } });
  return l.id;
}

/** Lokasyon defterine yazar. Çıkışta gözdeki (ürün/lot/seri) miktarı, girişte seri tekilliğini denetler. */
export async function wmsYaz(tx: TxSql, yetki: Yetki, firmaId: string, h: WmsHareketGirdisi): Promise<void> {
  const lot = h.lotNo ?? ''; const seri = h.seriNo ?? '';
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`wms:${h.lokasyonId}:${h.urunId}`}, 0))`;
  if (h.miktar < 0) {
    const [b] = await tx`SELECT coalesce(sum(miktar), 0)::float8 AS m FROM erp.wms_hareket
      WHERE lokasyon_id = ${h.lokasyonId} AND urun_id = ${h.urunId} AND lot_no = ${lot} AND seri_no = ${seri}`;
    if (b.m + h.miktar < -1e-9) {
      const [x] = await tx`SELECT l.kod, u.ad FROM erp.wms_lokasyon l, erp.urun u WHERE l.id = ${h.lokasyonId} AND u.id = ${h.urunId}`;
      throw new IsHatasi(409, 'yetersiz_stok', `${x.kod} gözünde ${x.ad}${lot ? ` (lot ${lot})` : ''}${seri ? ` (seri ${seri})` : ''} için ${b.m} var, ${-h.miktar} alınmak isteniyor.`);
    }
  } else if (seri) {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`wms-seri:${h.urunId}:${seri}`}, 0))`;
    const [b] = await tx`SELECT coalesce(sum(miktar), 0)::float8 AS m FROM erp.wms_hareket WHERE firma_id = ${firmaId} AND urun_id = ${h.urunId} AND seri_no = ${seri}`;
    if (b.m + h.miktar > 1 + 1e-9) throw new IsHatasi(409, 'cakisma', `${seri} seri numarası zaten depoda.`);
  }
  await tx`INSERT INTO erp.wms_hareket (firma_id, depo_id, lokasyon_id, urun_id, lot_no, skt, seri_no, miktar, tur, gorev_id, gorev_satir_id,
      sevkiyat_id, irsaliye_id, aciklama, olusturan)
    VALUES (${firmaId}, ${h.depoId}, ${h.lokasyonId}, ${h.urunId}, ${lot}, ${h.skt ?? null}, ${seri}, ${h.miktar}, ${h.tur}, ${h.gorevId ?? null},
      ${h.gorevSatirId ?? null}, ${h.sevkiyatId ?? null}, ${h.irsaliyeId ?? null}, ${h.aciklama ?? null}, ${yetki.kullaniciId})`;
}

/** Yerleşmemiş stoktan lokasyona giriş yapılabilir mi? */
async function yerlesmemisYeterli(tx: TxSql, depoId: string, urunId: string, miktar: number) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${depoId + ':' + urunId}, 0))`;
  const m = await yerlesmemisMiktar(tx, depoId, urunId);
  if (m + 1e-9 < miktar) {
    const [u] = await tx`SELECT ad FROM erp.urun WHERE id = ${urunId}`;
    throw new IsHatasi(409, 'yetersiz_stok', `${u?.ad ?? 'Ürün'} için depoda yerleşmemiş ${Math.max(0, m)} var, ${miktar} yerleştirilmek isteniyor.`);
  }
}

async function urunTakip(tx: TxSql, urunId: string) {
  const [u] = await tx`SELECT id, kod, ad, lot_takibi AS "lotTakibi", skt_takibi AS "sktTakibi", seri_takibi AS "seriTakibi" FROM erp.urun WHERE id = ${urunId}`;
  if (!u) throw bulunamadi('Ürün');
  return u as { id: string; kod: string; ad: string; lotTakibi: boolean; sktTakibi: boolean; seriTakibi: boolean };
}

async function gorevAc(tx: TxSql, yetki: Yetki, firmaId: string, g: { depoId: string; tur: WmsGorevTuru; irsaliyeId?: string | null; korSayim?: boolean; stogaYansit?: boolean; aciklama?: string | null; oncelik?: number; atanan?: string | null }) {
  const yil = Number(bugunIst().slice(0, 4));
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`wms-gorev:${firmaId}:${g.tur}:${yil}`}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.wms_gorev
    WHERE firma_id = ${firmaId} AND tur = ${g.tur} AND extract(year FROM olusturma_zamani AT TIME ZONE 'Europe/Istanbul') = ${yil}`;
  const [r] = await tx`INSERT INTO erp.wms_gorev (firma_id, depo_id, tur, sira, no, irsaliye_id, kor_sayim, stoga_yansit, aciklama, oncelik, atanan, olusturan)
    VALUES (${firmaId}, ${g.depoId}, ${g.tur}, ${sira}, ${wmsGorevNo(g.tur, yil, sira)}, ${g.irsaliyeId ?? null}, ${g.korSayim ?? false},
            ${g.stogaYansit ?? false}, ${g.aciklama ?? null}, ${g.oncelik ?? 2}, ${g.atanan ?? null}, ${yetki.kullaniciId})
    RETURNING id, no`;
  return r as { id: string; no: string };
}

async function satirlariYaz(tx: TxSql, firmaId: string, gorevId: string, satirlar: {
  urunId: string; lotNo?: string | null; skt?: string | null; seriNo?: string | null; kaynak?: string | null; hedef?: string | null; miktar: number;
  sistem?: number | null; sevkiyatSatirId?: string | null; kod?: string | null; toplamaSirasi?: number | null;
}[]) {
  if (!satirlar.length) return;
  await tx`INSERT INTO erp.wms_gorev_satir ${tx(satirlar.map((s, i) => ({
    gorev_id: gorevId, firma_id: firmaId, sira: i + 1, urun_id: s.urunId, lot_no: s.lotNo || null, skt: s.skt ?? null, seri_no: s.seriNo || null,
    kaynak_lokasyon_id: s.kaynak ?? null, hedef_lokasyon_id: s.hedef ?? null, miktar: s.miktar, sistem_miktar: s.sistem ?? null,
    sevkiyat_satir_id: s.sevkiyatSatirId ?? null,
  })))}`;
}

/** Yerleştirme önerisini satıra çevirir; yer kalmazsa hedefi boş satır açılır. */
async function yerlestirmeSatirlari(tx: TxSql, depoId: string, kalemler: { urunId: string; miktar: number; lotNo?: string | null; skt?: string | null; seriNo?: string | null; kaynak?: string | null }[]) {
  const lok = await yerlestirmeLokasyonlari(tx, depoId);
  const r: Parameters<typeof satirlariYaz>[3] = [];
  for (const k of kalemler) {
    const o = yerlestirmeOner(k.urunId, k.miktar, lok, k.lotNo);
    for (const x of o.oneriler) {
      r.push({ ...k, hedef: x.lokasyonId, miktar: x.miktar });
      // Sonraki kalemlerin önerisi bu yerleşimi görsün.
      lok.find((l) => l.id === x.lokasyonId)!.icerik.push({ urunId: k.urunId, lotNo: k.lotNo, miktar: x.miktar });
    }
    if (o.kalan > 0) r.push({ ...k, hedef: null, miktar: o.kalan });
  }
  return r;
}

// ------------------------------------------------------------------ Görev detayı

export async function gorevDetay(tx: TxSql, firmaId: string, id: string) {
  const [g] = await tx`SELECT g.id, g.no, g.tur, g.durum, g.depo_id AS "depoId", d.ad AS "depoAdi", g.oncelik, g.atanan,
      g.irsaliye_id AS "irsaliyeId", i.no AS "irsaliyeNo", c.unvan AS "irsaliyeCari", g.kor_sayim AS "korSayim", g.stoga_yansit AS "stogaYansit",
      g.stok_evrak_id AS "stokEvrakId", e.no AS "stokEvrakNo", g.aciklama, g.olusturma_zamani AS "olusturmaZamani",
      g.baslama_zamani AS "baslamaZamani", g.tamamlanma_zamani AS "tamamlanmaZamani"
    FROM erp.wms_gorev g JOIN erp.depo d ON d.id = g.depo_id
    LEFT JOIN erp.irsaliye i ON i.id = g.irsaliye_id LEFT JOIN erp.cari c ON c.id = i.cari_id
    LEFT JOIN erp.stok_evrak e ON e.id = g.stok_evrak_id
    WHERE g.id = ${id} AND g.firma_id = ${firmaId}`;
  if (!g) throw bulunamadi('Görev');
  const satirlar = await tx`SELECT s.id, s.sira, s.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.barkod,
      s.lot_no AS "lotNo", s.skt::text AS skt, s.seri_no AS "seriNo",
      s.kaynak_lokasyon_id AS "kaynakLokasyonId", kl.kod AS "kaynakKod", s.hedef_lokasyon_id AS "hedefLokasyonId", hl.kod AS "hedefKod",
      coalesce(kl.toplama_sirasi, hl.toplama_sirasi) AS "toplamaSirasi",
      s.miktar::float8 AS miktar, s.gerceklesen::float8 AS gerceklesen,
      ${g.korSayim && g.durum !== 'tamamlandi' ? tx`NULL::float8` : tx`s.sistem_miktar::float8`} AS "sistemMiktar", s.sayilan::float8 AS sayilan,
      s.sevkiyat_satir_id AS "sevkiyatSatirId", sv.no AS "sevkiyatNo", c.unvan AS "cariUnvan", s.durum, s.islem_zamani AS "islemZamani"
    FROM erp.wms_gorev_satir s JOIN erp.urun u ON u.id = s.urun_id
    LEFT JOIN erp.wms_lokasyon kl ON kl.id = s.kaynak_lokasyon_id LEFT JOIN erp.wms_lokasyon hl ON hl.id = s.hedef_lokasyon_id
    LEFT JOIN erp.sevkiyat_satir ss ON ss.id = s.sevkiyat_satir_id LEFT JOIN erp.sevkiyat sv ON sv.id = ss.sevkiyat_id
    LEFT JOIN erp.cari c ON c.id = sv.cari_id
    WHERE s.gorev_id = ${id} ORDER BY s.sira`;
  const sevkiyatlar = await tx`SELECT sv.id, sv.no, sv.durum, c.unvan AS "cariUnvan" FROM erp.wms_gorev_sevkiyat gs
    JOIN erp.sevkiyat sv ON sv.id = gs.sevkiyat_id JOIN erp.cari c ON c.id = sv.cari_id WHERE gs.gorev_id = ${id} ORDER BY sv.no`;
  const sirali = g.tur === 'toplama' || g.tur === 'sayim'
    ? yurumeSirasinaDiz(satirlar.map((s) => ({ ...s, kod: (s.kaynakKod ?? s.hedefKod) as string | null })))
    : satirlar;
  const toplam = (f: (s: Record<string, unknown>) => number) => y3(satirlar.reduce((t, s) => t + f(s), 0));
  return {
    ...g, satirlar: sirali, sevkiyatlar,
    ozet: { satir: satirlar.length, tamam: satirlar.filter((s) => s.durum !== 'bekliyor').length, miktar: toplam((s) => s.miktar as number), gerceklesen: toplam((s) => s.gerceklesen as number) },
  };
}

async function gorevKilitle(tx: TxSql, firmaId: string, id: string) {
  const [g] = await tx<{ id: string; no: string; tur: WmsGorevTuru; durum: string; depo_id: string; stoga_yansit: boolean; irsaliye_id: string | null }[]>`
    SELECT id, no, tur, durum, depo_id, stoga_yansit, irsaliye_id FROM erp.wms_gorev WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!g) throw bulunamadi('Görev');
  return g;
}
const acikGerekli = (g: { durum: string }) => {
  if (!['acik', 'devam'].includes(g.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Görev kapanmış; işlem yapılamaz.');
};

// ------------------------------------------------------------------ Sevkiyat bağlantıları

/** Sevkiyat yola çıkınca sevk alanında onun için bekleyen mal lokasyon defterinden düşülür. */
export async function wmsSevkCikisi(tx: TxSql, yetki: Yetki, firmaId: string, sevkiyatId: string): Promise<void> {
  const r = await tx`SELECT depo_id, lokasyon_id, urun_id, lot_no, min(skt)::text AS skt, seri_no, sum(miktar)::float8 AS m
    FROM erp.wms_hareket WHERE sevkiyat_id = ${sevkiyatId} GROUP BY depo_id, lokasyon_id, urun_id, lot_no, seri_no HAVING sum(miktar) > 0`;
  for (const x of r) {
    await wmsYaz(tx, yetki, firmaId, { depoId: x.depo_id, lokasyonId: x.lokasyon_id, urunId: x.urun_id, lotNo: x.lot_no, skt: x.skt, seriNo: x.seri_no,
      miktar: -x.m, tur: 'sevk', sevkiyatId, aciklama: 'Sevkiyat yola çıktı' });
  }
}

/** Sevkiyat elle toplanmak istenirse: açık WMS toplama görevi varsa engellenir. */
export async function wmsToplamaEngeli(tx: TxSql, sevkiyatId: string): Promise<void> {
  const [g] = await tx`SELECT g.no FROM erp.wms_gorev_sevkiyat gs JOIN erp.wms_gorev g ON g.id = gs.gorev_id
    WHERE gs.sevkiyat_id = ${sevkiyatId} AND g.durum IN ('acik', 'devam') LIMIT 1`;
  if (g) throw new IsHatasi(409, 'gecersiz_durum', `Bu sevkiyatın açık depo toplama görevi var (${g.no}). Toplamayı görevden yapın ya da görevi iptal edin.`);
}

/**
 * Sevkiyat iptal edilince: sevk alanına toplanmış mal geldiği göze geri konur (göz bilinmiyorsa
 * yerleşmemiş stoğa döner), açık toplama görevlerinden sevkiyatın satırları çıkarılır.
 */
export async function wmsSevkIptali(tx: TxSql, yetki: Yetki, firmaId: string, sevkiyatId: string): Promise<void> {
  const staged = await tx`SELECT depo_id, lokasyon_id, urun_id, lot_no, min(skt)::text AS skt, seri_no, sum(miktar)::float8 AS m
    FROM erp.wms_hareket WHERE sevkiyat_id = ${sevkiyatId} GROUP BY depo_id, lokasyon_id, urun_id, lot_no, seri_no HAVING sum(miktar) > 0`;
  for (const x of staged) {
    const ortak = { depoId: x.depo_id, urunId: x.urun_id, lotNo: x.lot_no, skt: x.skt, seriNo: x.seri_no, sevkiyatId };
    await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: x.lokasyon_id, miktar: -x.m, tur: 'iade', aciklama: 'Sevkiyat iptal edildi' });
    let kalan = x.m;
    const kaynaklar = await tx`SELECT s.kaynak_lokasyon_id AS lok, sum(s.gerceklesen)::float8 AS m FROM erp.wms_gorev_satir s
      JOIN erp.sevkiyat_satir ss ON ss.id = s.sevkiyat_satir_id
      WHERE ss.sevkiyat_id = ${sevkiyatId} AND s.urun_id = ${x.urun_id} AND coalesce(s.lot_no, '') = ${x.lot_no} AND coalesce(s.seri_no, '') = ${x.seri_no}
        AND s.kaynak_lokasyon_id IS NOT NULL AND s.gerceklesen > 0
      GROUP BY s.kaynak_lokasyon_id`;
    for (const k of kaynaklar) {
      const m = y3(Math.min(kalan, k.m));
      if (m <= 0) continue;
      await wmsYaz(tx, { ...yetki }, firmaId, { ...ortak, sevkiyatId: null, lokasyonId: k.lok, miktar: m, tur: 'iade', aciklama: 'Sevkiyat iptali: göze geri kondu' });
      kalan = y3(kalan - m);
    }
  }
  const acik = await tx`SELECT s.id, s.gorev_id, s.gerceklesen::float8 AS g FROM erp.wms_gorev_satir s JOIN erp.wms_gorev gv ON gv.id = s.gorev_id
    JOIN erp.sevkiyat_satir ss ON ss.id = s.sevkiyat_satir_id WHERE ss.sevkiyat_id = ${sevkiyatId} AND gv.durum IN ('acik', 'devam')`;
  for (const s of acik) {
    if (s.g > 0) await tx`UPDATE erp.wms_gorev_satir SET miktar = gerceklesen, durum = 'eksik' WHERE id = ${s.id}`;
    else await tx`DELETE FROM erp.wms_gorev_satir WHERE id = ${s.id}`;
  }
  for (const gid of new Set(acik.map((s) => s.gorev_id as string))) {
    await tx`DELETE FROM erp.wms_gorev_sevkiyat WHERE gorev_id = ${gid} AND sevkiyat_id = ${sevkiyatId}`;
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.wms_gorev_satir WHERE gorev_id = ${gid} AND durum = 'bekliyor'`;
    const [{ t }] = await tx`SELECT count(*)::int AS t FROM erp.wms_gorev_satir WHERE gorev_id = ${gid}`;
    if (!t) await tx`UPDATE erp.wms_gorev SET durum = 'iptal', tamamlanma_zamani = now() WHERE id = ${gid}`;
    else if (!n) await toplamaTamamla(tx, yetki, firmaId, gid);
  }
}

/** Toplama görevini kapatır: toplanan miktarlar sevkiyat satırına yazılır, sevkiyat "toplandı" olur. */
async function toplamaTamamla(tx: TxSql, yetki: Yetki, firmaId: string, gorevId: string) {
  const r = await tx`SELECT ss.id, ss.sevkiyat_id, sum(s.gerceklesen)::float8 AS m FROM erp.wms_gorev_satir s
    JOIN erp.sevkiyat_satir ss ON ss.id = s.sevkiyat_satir_id WHERE s.gorev_id = ${gorevId} GROUP BY ss.id, ss.sevkiyat_id`;
  const sevkiyatlar = new Set<string>();
  for (const x of r) {
    const [sv] = await tx`SELECT durum FROM erp.sevkiyat WHERE id = ${x.sevkiyat_id} FOR UPDATE`;
    if (!sv || !['planlandi', 'toplandi'].includes(sv.durum)) continue;
    await tx`UPDATE erp.sevkiyat_satir SET toplanan = least(miktar, ${x.m}) WHERE id = ${x.id}`;
    sevkiyatlar.add(x.sevkiyat_id);
  }
  for (const id of sevkiyatlar) {
    const [{ toplam }] = await tx`SELECT coalesce(sum(toplanan), 0)::float8 AS toplam FROM erp.sevkiyat_satir WHERE sevkiyat_id = ${id}`;
    if (toplam <= 0) continue;
    await tx`UPDATE erp.sevkiyat SET durum = 'toplandi' WHERE id = ${id}`;
    await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'sevkiyat', kayitId: id, sonraki: { durum: 'toplandi', wmsGorevId: gorevId }, olay: 'SevkiyatToplandi' });
  }
  await tx`UPDATE erp.wms_gorev SET durum = 'tamamlandi', tamamlanma_zamani = now() WHERE id = ${gorevId}`;
}

/** İrsaliye iptalinden önce: WMS mal kabulü yapılmışsa engellenir. */
export async function wmsIrsaliyeIptalEngeli(tx: TxSql, irsaliyeId: string): Promise<void> {
  const [g] = await tx`SELECT no FROM erp.wms_gorev WHERE irsaliye_id = ${irsaliyeId} AND durum <> 'iptal'`;
  if (g) throw new IsHatasi(409, 'gecersiz_durum', `Bu irsaliyenin depo mal kabulü yapılmış (${g.no}). Önce mal kabul görevini iptal edin.`);
}

// ------------------------------------------------------------------ Rotalar

export async function wmsRotalari(app: FastifyInstance): Promise<void> {
  const oku = (istek: FastifyRequest) => { const p = firmaParam.parse(istek.params); firmaIzniGerekli(istek.yetki, p.firmaId, 'stok.oku'); return p.firmaId; };
  const yaz = (istek: FastifyRequest) => { const p = firmaParam.parse(istek.params); return { firmaId: p.firmaId, yetki: firmaIzniGerekli(istek.yetki, p.firmaId, 'stok.yaz') }; };
  const depoDenetle = async (tx: TxSql, firmaId: string, depoId: string) => {
    const [d] = await tx`SELECT id FROM erp.depo WHERE id = ${depoId} AND firma_id = ${firmaId} AND aktif`;
    if (!d) throw bulunamadi('Depo');
  };
  const P = '/firmalar/:firmaId/wms';

  // ------------------------------------------------------------ Lokasyonlar
  app.get(`${P}/lokasyonlar`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT l.id, l.depo_id AS "depoId", d.ad AS "depoAdi", l.kod, l.bolge, l.koridor, l.raf, l.seviye, l.goz, l.tip,
             l.kapasite::float8 AS kapasite, l.karisik_urun AS "karisikUrun", l.toplama_sirasi AS "toplamaSirasi", l.aktif,
             coalesce((SELECT sum(b.miktar) FROM erp.wms_bakiye b WHERE b.lokasyon_id = l.id), 0)::float8 AS miktar,
             (SELECT count(DISTINCT b.urun_id) FROM erp.wms_bakiye b WHERE b.lokasyon_id = l.id AND b.miktar > 0)::int AS "urunSayisi",
             su.urun_id AS "sabitUrunId", su_u.kod AS "sabitUrunKodu", su_u.ad AS "sabitUrunAdi", su.asgari::float8 AS "sabitAsgari", su.azami::float8 AS "sabitAzami"
      FROM erp.wms_lokasyon l JOIN erp.depo d ON d.id = l.depo_id
      LEFT JOIN erp.wms_lokasyon_urun su ON su.lokasyon_id = l.id LEFT JOIN erp.urun su_u ON su_u.id = su.urun_id
      WHERE l.firma_id = ${firmaId} ${f.depoId ? tx`AND l.depo_id = ${f.depoId}` : tx``}
      ORDER BY d.kod, l.kod`);
  });

  const lokasyonKaydet = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = lokasyonGirdisi.parse(istek.body);
    const kod = (g.kod ?? lokasyonKodu(g)).toLocaleUpperCase('tr');
    if (!lokasyonKoduGecerli(kod)) throw new IsHatasi(400, 'gecersiz_girdi', 'Lokasyon kodu yalnızca harf, rakam ve tire içerebilir (ör. A-01-02-3).');
    return app.baglamla(istek, async (tx) => {
      await depoDenetle(tx, firmaId, g.depoId);
      const deger = { depo_id: g.depoId, kod, bolge: g.bolge.toLocaleUpperCase('tr'), koridor: g.koridor ?? null, raf: g.raf ?? null, seviye: g.seviye ?? null,
        goz: g.goz ?? null, tip: g.tip, kapasite: g.kapasite ?? null, karisik_urun: g.karisikUrun, toplama_sirasi: g.toplamaSirasi ?? null, aktif: g.aktif };
      if (id) {
        const once = await lokasyonGetir(tx, firmaId, id);
        if (once.depo_id !== g.depoId) throw new IsHatasi(400, 'gecersiz_girdi', 'Lokasyonun deposu değiştirilemez.');
        const [{ m }] = await tx`SELECT coalesce(sum(miktar), 0)::float8 AS m FROM erp.wms_bakiye WHERE lokasyon_id = ${id}`;
        if (m > 0 && !g.aktif) throw new IsHatasi(409, 'gecersiz_durum', `${once.kod} gözünde ${m} birim mal var; boşaltmadan pasife alınamaz.`);
        if (m > 0 && g.kapasite != null && g.kapasite < m) throw new IsHatasi(409, 'gecersiz_durum', `Gözde ${m} birim var; kapasite bundan küçük olamaz.`);
        await tx`UPDATE erp.wms_lokasyon SET ${tx(deger)} WHERE id = ${id}`;
      }
      const [l] = id ? [{ id }] : await tx`INSERT INTO erp.wms_lokasyon ${tx({ ...deger, firma_id: firmaId })} RETURNING id`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'wms_lokasyon', kayitId: l.id, sonraki: deger });
      return { id: l.id, ...g, kod };
    });
  };
  app.post(`${P}/lokasyonlar`, async (istek, yanit) => yanit.status(201).send(await lokasyonKaydet(istek)));
  app.put(`${P}/lokasyonlar/:id`, async (istek) => { const { id } = idParam.parse(istek.params); return lokasyonKaydet(istek, id); });

  app.post(`${P}/lokasyonlar/toplu`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = topluGirdi.parse(istek.body);
    let adresler;
    try { adresler = topluLokasyonlar(g); } catch (e) { throw new IsHatasi(400, 'gecersiz_girdi', (e as Error).message); }
    const sonuc = await app.baglamla(istek, async (tx) => {
      await depoDenetle(tx, firmaId, g.depoId);
      const mevcut = new Set((await tx`SELECT kod FROM erp.wms_lokasyon WHERE depo_id = ${g.depoId}`).map((r) => r.kod as string));
      const yeni = adresler.map((a) => ({ ...a, kod: lokasyonKodu(a) })).filter((a) => !mevcut.has(a.kod));
      if (yeni.length) {
        await tx`INSERT INTO erp.wms_lokasyon ${tx(yeni.map((a) => ({
          firma_id: firmaId, depo_id: g.depoId, kod: a.kod, bolge: a.bolge, koridor: a.koridor ?? null, raf: a.raf ?? null, seviye: a.seviye ?? null,
          goz: a.goz ?? null, tip: g.tip, kapasite: g.kapasite ?? null, karisik_urun: g.karisikUrun,
        })))}`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_lokasyon', kayitId: g.depoId, sonraki: { toplu: yeni.length, bolge: g.bolge } });
      return { eklenen: yeni.length, mevcut: adresler.length - yeni.length };
    });
    return yanit.status(201).send(sonuc);
  });

  app.put(`${P}/lokasyonlar/:id/sabit-urun`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ urunId: z.preprocess(bos, z.string().uuid().optional()), asgari: z.coerce.number().nonnegative().default(0), azami: z.coerce.number().positive().optional() })
      .refine((x) => !x.urunId || (x.azami != null && x.asgari <= x.azami), 'Azami miktar girilmeli ve asgariden küçük olmamalı.').parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const l = await lokasyonGetir(tx, firmaId, id);
      if (!DEPOLAMA_TIPLERI.includes(l.tip)) throw new IsHatasi(400, 'gecersiz_girdi', 'Yalnızca raf ve zemin gözleri bir ürüne ayrılabilir.');
      await tx`DELETE FROM erp.wms_lokasyon_urun WHERE lokasyon_id = ${id}`;
      if (g.urunId) {
        const [u] = await tx`SELECT id FROM erp.urun WHERE id = ${g.urunId}`;
        if (!u) throw bulunamadi('Ürün');
        const [baska] = await tx`SELECT 1 FROM erp.wms_bakiye WHERE lokasyon_id = ${id} AND urun_id <> ${g.urunId} AND miktar > 0 LIMIT 1`;
        if (baska) throw new IsHatasi(409, 'gecersiz_durum', `${l.kod} gözünde başka ürün var; önce boşaltın.`);
        await tx`INSERT INTO erp.wms_lokasyon_urun (lokasyon_id, firma_id, urun_id, asgari, azami) VALUES (${id}, ${firmaId}, ${g.urunId}, ${g.asgari}, ${g.azami!})`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'wms_lokasyon_urun', kayitId: id, sonraki: g });
      return { lokasyonId: id, ...g };
    });
  });

  // ------------------------------------------------------------ Stok ve defter
  app.get(`${P}/stok`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps, lokasyonId: uuidOps, urunId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT b.depo_id AS "depoId", d.ad AS "depoAdi", b.lokasyon_id AS "lokasyonId", l.kod AS "lokasyonKodu", l.tip AS "lokasyonTipi",
             b.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, nullif(b.lot_no, '') AS "lotNo", b.skt::text AS skt,
             nullif(b.seri_no, '') AS "seriNo", b.miktar::float8 AS miktar,
             (SELECT gs.sevkiyat_id FROM erp.wms_hareket gs WHERE gs.lokasyon_id = b.lokasyon_id AND gs.urun_id = b.urun_id AND gs.sevkiyat_id IS NOT NULL
               AND gs.lot_no = b.lot_no AND gs.seri_no = b.seri_no GROUP BY gs.sevkiyat_id HAVING sum(gs.miktar) > 0 LIMIT 1) AS "sevkiyatId"
      FROM erp.wms_bakiye b JOIN erp.depo d ON d.id = b.depo_id JOIN erp.wms_lokasyon l ON l.id = b.lokasyon_id JOIN erp.urun u ON u.id = b.urun_id
      WHERE b.firma_id = ${firmaId}
        ${f.depoId ? tx`AND b.depo_id = ${f.depoId}` : tx``} ${f.lokasyonId ? tx`AND b.lokasyon_id = ${f.lokasyonId}` : tx``}
        ${f.urunId ? tx`AND b.urun_id = ${f.urunId}` : tx``}
      ORDER BY l.kod, u.kod, b.skt NULLS LAST LIMIT 5000`);
  });

  /** Depo stoğu ile lokasyon toplamını karşılaştırır: yerleşmemiş (+) ve fazla lokasyon kaydı (-). */
  app.get(`${P}/mutabakat`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: z.string().uuid() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      WITH depo AS (SELECT urun_id, sum(yon * miktar) AS m FROM erp.stok_hareket WHERE depo_id = ${f.depoId} GROUP BY urun_id),
           lok AS (SELECT urun_id, sum(miktar) AS m FROM erp.wms_hareket WHERE depo_id = ${f.depoId} GROUP BY urun_id)
      SELECT u.id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.raf_reyon AS "rafReyon",
             coalesce(depo.m, 0)::float8 AS "depoMiktari", coalesce(lok.m, 0)::float8 AS "lokasyonMiktari",
             (coalesce(depo.m, 0) - coalesce(lok.m, 0))::float8 AS fark
      FROM depo FULL JOIN lok ON lok.urun_id = depo.urun_id JOIN erp.urun u ON u.id = coalesce(depo.urun_id, lok.urun_id)
      WHERE ${firmaId}::uuid IS NOT NULL AND coalesce(depo.m, 0) <> coalesce(lok.m, 0)
      ORDER BY u.kod`);
  });

  app.get(`${P}/hareketler`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps, lokasyonId: uuidOps, urunId: uuidOps, gorevId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT h.id, h.zaman, h.tur, h.depo_id AS "depoId", l.kod AS "lokasyonKodu", h.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi",
             nullif(h.lot_no, '') AS "lotNo", h.skt::text AS skt, nullif(h.seri_no, '') AS "seriNo", h.miktar::float8 AS miktar,
             g.no AS "gorevNo", sv.no AS "sevkiyatNo", i.no AS "irsaliyeNo", h.aciklama, k.ad_soyad AS kullanici
      FROM erp.wms_hareket h JOIN erp.wms_lokasyon l ON l.id = h.lokasyon_id JOIN erp.urun u ON u.id = h.urun_id
      LEFT JOIN erp.wms_gorev g ON g.id = h.gorev_id LEFT JOIN erp.sevkiyat sv ON sv.id = h.sevkiyat_id LEFT JOIN erp.irsaliye i ON i.id = h.irsaliye_id
      LEFT JOIN erp.kullanici k ON k.id = h.olusturan
      WHERE h.firma_id = ${firmaId}
        ${f.depoId ? tx`AND h.depo_id = ${f.depoId}` : tx``} ${f.lokasyonId ? tx`AND h.lokasyon_id = ${f.lokasyonId}` : tx``}
        ${f.urunId ? tx`AND h.urun_id = ${f.urunId}` : tx``} ${f.gorevId ? tx`AND h.gorev_id = ${f.gorevId}` : tx``}
      ORDER BY h.zaman DESC, h.id LIMIT 1000`);
  });

  /** El terminali: okutulan barkod lokasyon mu, ürün mü (GS1 lot/SKT/seri ile), seri numarası mı? */
  app.get(`${P}/barkod`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: z.string().uuid(), kod: z.string().trim().min(1).max(200) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const kod = f.kod.toLocaleUpperCase('tr');
      const [l] = await tx`SELECT id, kod, tip, aktif FROM erp.wms_lokasyon WHERE depo_id = ${f.depoId} AND kod = ${kod}`;
      if (l) return { tur: 'lokasyon', lokasyon: l };
      const gs1 = gs1Coz(f.kod);
      const barkod = gs1?.barkod ?? f.kod;
      const urunBul = async (b: string) => {
        const [u] = await tx`SELECT u.id, u.kod, u.ad, u.birim, u.lot_takibi AS "lotTakibi", u.skt_takibi AS "sktTakibi", u.seri_takibi AS "seriTakibi"
          FROM erp.urun u WHERE (u.firma_id = ${firmaId} OR u.ortak) AND u.aktif AND (u.barkod = ${b} OR u.kod = ${b}
            OR EXISTS (SELECT 1 FROM erp.urun_barkod x WHERE x.urun_id = u.id AND x.barkod = ${b})
            OR EXISTS (SELECT 1 FROM erp.urun_varyant v WHERE v.urun_id = u.id AND v.barkod = ${b}))
          LIMIT 1`;
        return u;
      };
      const u = (await urunBul(barkod)) ?? (gs1?.gtin ? await urunBul(gs1.gtin) : undefined);
      if (u) return { tur: 'urun', urun: u, lotNo: gs1?.lot ?? null, skt: gs1?.skt ?? null, seriNo: gs1?.seri ?? null, miktar: gs1?.miktar ?? null };
      const [s] = await tx`SELECT b.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", b.lokasyon_id AS "lokasyonId", l.kod AS "lokasyonKodu",
          nullif(b.lot_no, '') AS "lotNo", b.skt::text AS skt
        FROM erp.wms_bakiye b JOIN erp.urun u ON u.id = b.urun_id JOIN erp.wms_lokasyon l ON l.id = b.lokasyon_id
        WHERE b.depo_id = ${f.depoId} AND b.seri_no = ${f.kod} AND b.miktar > 0 LIMIT 1`;
      if (s) return { tur: 'seri', seriNo: f.kod, ...s };
      throw new IsHatasi(404, 'bulunamadi', `"${f.kod}" ne lokasyon ne de ürün barkodu olarak bulunamadı.`);
    });
  });

  // ------------------------------------------------------------ Mal kabul
  app.get(`${P}/mal-kabul`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps, hepsi: z.enum(['0', '1']).optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT i.id, i.no, i.yon, i.evrak_turu AS "evrakTuru", i.tarih::text, i.belge_no AS "belgeNo", i.depo_id AS "depoId", d.ad AS "depoAdi",
             c.unvan AS "cariUnvan", (SELECT count(*)::int FROM erp.irsaliye_satir s WHERE s.irsaliye_id = i.id) AS "satirSayisi",
             (SELECT coalesce(sum(s.miktar), 0)::float8 FROM erp.irsaliye_satir s WHERE s.irsaliye_id = i.id) AS "toplamMiktar",
             g.id AS "gorevId", g.no AS "gorevNo", g.durum AS "gorevDurumu"
      FROM erp.irsaliye i JOIN erp.depo d ON d.id = i.depo_id JOIN erp.cari c ON c.id = i.cari_id
      LEFT JOIN erp.wms_gorev g ON g.irsaliye_id = i.id AND g.durum <> 'iptal'
      WHERE i.firma_id = ${firmaId} AND NOT i.iptal AND (i.yon = 'alis' AND i.evrak_turu = 'toptan_alis' OR i.evrak_turu = 'satis_iade')
        ${f.depoId ? tx`AND i.depo_id = ${f.depoId}` : tx``}
        ${f.hepsi === '1' ? tx`` : tx`AND (g.id IS NULL OR g.durum IN ('acik', 'devam'))`}
      ORDER BY i.tarih DESC, i.no DESC LIMIT 300`);
  });

  app.get(`${P}/mal-kabul/:id`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const firmaId = oku(istek);
    return app.baglamla(istek, async (tx) => {
      const [i] = await tx`SELECT i.id, i.no, i.tarih::text, i.depo_id AS "depoId", d.ad AS "depoAdi", c.unvan AS "cariUnvan", i.belge_no AS "belgeNo"
        FROM erp.irsaliye i JOIN erp.depo d ON d.id = i.depo_id JOIN erp.cari c ON c.id = i.cari_id WHERE i.id = ${id} AND i.firma_id = ${firmaId}`;
      if (!i) throw bulunamadi('İrsaliye');
      const satirlar = await tx`SELECT s.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.barkod,
          u.lot_takibi AS "lotTakibi", u.skt_takibi AS "sktTakibi", u.seri_takibi AS "seriTakibi", sum(s.miktar)::float8 AS miktar
        FROM erp.irsaliye_satir s JOIN erp.urun u ON u.id = s.urun_id WHERE s.irsaliye_id = ${id}
        GROUP BY s.urun_id, u.kod, u.ad, u.birim, u.barkod, u.lot_takibi, u.skt_takibi, u.seri_takibi ORDER BY min(s.sira)`;
      return { ...i, satirlar };
    });
  });

  /**
   * Mal kabul: irsaliyedeki mal sayılarak (lot, SKT, seri numarasıyla) mal kabul alanına alınır ve
   * önerilen gözlere yerleştirme görevi açılır. Sayılan miktar irsaliyeden azsa fark görevde görünür.
   */
  app.post(`${P}/mal-kabul`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ irsaliyeId: z.string().uuid(), lokasyonId: uuidOps, satirlar: z.array(kalemGirdisi).max(2000).optional(), atanan: metin(100) }).parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      const [i] = await tx`SELECT id, no, depo_id, iptal, yon, evrak_turu FROM erp.irsaliye WHERE id = ${g.irsaliyeId} AND firma_id = ${firmaId} FOR UPDATE`;
      if (!i) throw bulunamadi('İrsaliye');
      if (i.iptal) throw new IsHatasi(409, 'gecersiz_durum', 'İptal edilmiş irsaliyenin mal kabulü yapılmaz.');
      if (!((i.yon === 'alis' && i.evrak_turu === 'toptan_alis') || i.evrak_turu === 'satis_iade')) throw new IsHatasi(400, 'gecersiz_girdi', 'Mal kabul yalnızca alış ve satış iade irsaliyelerinden yapılır.');
      const [var_] = await tx`SELECT no FROM erp.wms_gorev WHERE irsaliye_id = ${i.id} AND durum <> 'iptal'`;
      if (var_) throw new IsHatasi(409, 'cakisma', `Bu irsaliyenin mal kabulü zaten yapıldı (${var_.no}).`);
      const irs = await tx`SELECT urun_id, sum(miktar)::float8 AS m FROM erp.irsaliye_satir WHERE irsaliye_id = ${i.id} GROUP BY urun_id`;
      const beklenen = new Map(irs.map((r) => [r.urun_id as string, r.m as number]));
      const kalemler: z.infer<typeof kalemGirdisi>[] = g.satirlar ?? irs.map((r) => ({ urunId: r.urun_id as string, miktar: r.m as number }));
      if (!kalemler.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Kabul edilecek satır yok.');
      const tekrar = tekrarlananSeriler(kalemler);
      if (tekrar.length) throw new IsHatasi(400, 'gecersiz_girdi', `Aynı seri numarası iki kez okutuldu: ${tekrar.join(', ')}`);
      const sayilan = new Map<string, number>();
      for (const k of kalemler) {
        if (!beklenen.has(k.urunId)) throw new IsHatasi(400, 'gecersiz_girdi', 'İrsaliyede olmayan ürün kabul edilemez.');
        const u = await urunTakip(tx, k.urunId);
        const h = takipHatasi(u, k);
        if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
        sayilan.set(k.urunId, y3((sayilan.get(k.urunId) ?? 0) + k.miktar));
      }
      for (const [u, m] of sayilan) {
        if (m > (beklenen.get(u) ?? 0) + 1e-9) {
          const [x] = await tx`SELECT ad FROM erp.urun WHERE id = ${u}`;
          throw new IsHatasi(400, 'gecersiz_girdi', `${x.ad}: irsaliyede ${beklenen.get(u)} var, ${m} kabul edilemez. Fazla gelen mal için ayrı irsaliye girin.`);
        }
        await yerlesmemisYeterli(tx, i.depo_id, u, m);
      }
      let kabulLok = g.lokasyonId;
      if (kabulLok) {
        const l = await lokasyonGetir(tx, firmaId, kabulLok);
        if (l.depo_id !== i.depo_id || !l.aktif) throw new IsHatasi(400, 'gecersiz_girdi', 'Mal kabul alanı irsaliyenin deposunda ve aktif olmalı.');
      } else kabulLok = await ozelLokasyon(tx, yetki, firmaId, i.depo_id, 'kabul');
      const gv = await gorevAc(tx, yetki, firmaId, { depoId: i.depo_id, tur: 'yerlestirme', irsaliyeId: i.id, atanan: g.atanan,
        aciklama: `${i.no} mal kabulü` });
      for (const k of kalemler) {
        await wmsYaz(tx, yetki, firmaId, { depoId: i.depo_id, lokasyonId: kabulLok, urunId: k.urunId, lotNo: k.lotNo, skt: k.skt, seriNo: k.seriNo,
          miktar: k.miktar, tur: 'kabul', gorevId: gv.id, irsaliyeId: i.id, aciklama: `${i.no} mal kabul` });
      }
      const satirlar = await yerlestirmeSatirlari(tx, i.depo_id, kalemler.map((k) => ({ ...k, kaynak: kabulLok })));
      await satirlariYaz(tx, firmaId, gv.id, satirlar);
      const farklar = [...beklenen].map(([u, m]) => ({ urunId: u, beklenen: m, sayilan: sayilan.get(u) ?? 0 })).filter((x) => Math.abs(x.beklenen - x.sayilan) > 1e-9);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_gorev', kayitId: gv.id, sonraki: { irsaliye: i.no, farklar }, olay: 'MalKabulYapildi' });
      return { ...(await gorevDetay(tx, firmaId, gv.id)), kabulFarklari: farklar };
    });
    return yanit.status(201).send(sonuc);
  });

  // ------------------------------------------------------------ Görevler
  app.get(`${P}/gorevler`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ tur: z.string().optional(), durum: z.string().optional(), depoId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT g.id, g.no, g.tur, g.durum, g.depo_id AS "depoId", d.ad AS "depoAdi", g.oncelik, g.atanan, g.aciklama, i.no AS "irsaliyeNo",
             g.olusturma_zamani AS "olusturmaZamani", g.tamamlanma_zamani AS "tamamlanmaZamani",
             (SELECT count(*)::int FROM erp.wms_gorev_satir s WHERE s.gorev_id = g.id) AS "satirSayisi",
             (SELECT count(*)::int FROM erp.wms_gorev_satir s WHERE s.gorev_id = g.id AND s.durum <> 'bekliyor') AS "tamamSatir",
             (SELECT coalesce(sum(s.miktar), 0)::float8 FROM erp.wms_gorev_satir s WHERE s.gorev_id = g.id) AS miktar,
             (SELECT string_agg(sv.no, ', ' ORDER BY sv.no) FROM erp.wms_gorev_sevkiyat gs JOIN erp.sevkiyat sv ON sv.id = gs.sevkiyat_id WHERE gs.gorev_id = g.id) AS sevkiyatlar
      FROM erp.wms_gorev g JOIN erp.depo d ON d.id = g.depo_id LEFT JOIN erp.irsaliye i ON i.id = g.irsaliye_id
      WHERE g.firma_id = ${firmaId}
        ${f.tur ? tx`AND g.tur = ANY(${f.tur.split(',')}::text[])` : tx``}
        ${f.durum ? tx`AND g.durum = ANY(${f.durum.split(',')}::text[])` : tx``}
        ${f.depoId ? tx`AND g.depo_id = ${f.depoId}` : tx``}
      ORDER BY (g.durum IN ('acik', 'devam')) DESC, g.oncelik, g.olusturma_zamani DESC LIMIT 500`);
  });

  app.get(`${P}/gorevler/:id`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => gorevDetay(tx, firmaId, id));
  });

  app.put(`${P}/gorevler/:id`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ atanan: metin(100), oncelik: z.coerce.number().int().min(1).max(3).optional(), aciklama: metin(500) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const gv = await gorevKilitle(tx, firmaId, id);
      acikGerekli(gv);
      await tx`UPDATE erp.wms_gorev SET atanan = ${g.atanan ?? null}, oncelik = coalesce(${g.oncelik ?? null}, oncelik), aciklama = coalesce(${g.aciklama ?? null}, aciklama) WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'wms_gorev', kayitId: id, sonraki: g });
      return gorevDetay(tx, firmaId, id);
    });
  });

  /** Yerleşmemiş stoktan (açılış, stok fişi girişi…) yerleştirme görevi. */
  app.post(`${P}/gorevler/yerlestirme`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ depoId: z.string().uuid(), satirlar: z.array(kalemGirdisi).min(1).max(2000), atanan: metin(100) }).parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      await depoDenetle(tx, firmaId, g.depoId);
      const tekrar = tekrarlananSeriler(g.satirlar);
      if (tekrar.length) throw new IsHatasi(400, 'gecersiz_girdi', `Aynı seri numarası iki kez girildi: ${tekrar.join(', ')}`);
      const toplam = new Map<string, number>();
      for (const k of g.satirlar) {
        const h = takipHatasi(await urunTakip(tx, k.urunId), k);
        if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
        toplam.set(k.urunId, y3((toplam.get(k.urunId) ?? 0) + k.miktar));
      }
      for (const [u, m] of toplam) await yerlesmemisYeterli(tx, g.depoId, u, m);
      const gv = await gorevAc(tx, yetki, firmaId, { depoId: g.depoId, tur: 'yerlestirme', atanan: g.atanan, aciklama: 'Yerleşmemiş stoğun yerleştirilmesi' });
      await satirlariYaz(tx, firmaId, gv.id, await yerlestirmeSatirlari(tx, g.depoId, g.satirlar));
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_gorev', kayitId: gv.id, sonraki: g });
      return gorevDetay(tx, firmaId, gv.id);
    });
    return yanit.status(201).send(sonuc);
  });

  /** Toplanmayı bekleyen sevkiyatlar (WMS görevi olmayan planlanmış sevkiyatlar). */
  app.get(`${P}/toplanacak`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT sv.id, sv.no, sv.plan_tarihi::text AS "planTarihi", sv.depo_id AS "depoId", d.ad AS "depoAdi", c.unvan AS "cariUnvan", s.no AS "siparisNo",
             (SELECT count(*)::int FROM erp.sevkiyat_satir x WHERE x.sevkiyat_id = sv.id) AS "satirSayisi",
             (SELECT coalesce(sum(x.miktar), 0)::float8 FROM erp.sevkiyat_satir x WHERE x.sevkiyat_id = sv.id) AS "toplamMiktar"
      FROM erp.sevkiyat sv JOIN erp.depo d ON d.id = sv.depo_id JOIN erp.cari c ON c.id = sv.cari_id JOIN erp.siparis s ON s.id = sv.siparis_id
      WHERE sv.firma_id = ${firmaId} AND sv.durum = 'planlandi' ${f.depoId ? tx`AND sv.depo_id = ${f.depoId}` : tx``}
        AND NOT EXISTS (SELECT 1 FROM erp.wms_gorev_sevkiyat gs JOIN erp.wms_gorev g ON g.id = gs.gorev_id WHERE gs.sevkiyat_id = sv.id AND g.durum IN ('acik', 'devam'))
      ORDER BY sv.plan_tarihi, sv.sira`);
  });

  /**
   * Toplama (dalga) görevi: seçilen sevkiyatların satırları için lokasyon stoğundan FEFO tahsis yapılır,
   * satırlar yürüme sırasına dizilir. Açık başka toplama görevlerinde ayrılan miktar tekrar ayrılmaz.
   * Lokasyonda yetmeyen kısım kaynak gözü boş satır olarak açılır (yerleşmemiş stoktan toplanır).
   */
  app.post(`${P}/gorevler/toplama`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ sevkiyatIdler: z.array(z.string().uuid()).min(1).max(100), atanan: metin(100), oncelik: z.coerce.number().int().min(1).max(3).optional() }).parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      const sv = await tx`SELECT id, no, depo_id, durum FROM erp.sevkiyat WHERE id = ANY(${g.sevkiyatIdler}::uuid[]) AND firma_id = ${firmaId} ORDER BY plan_tarihi, sira FOR UPDATE`;
      if (sv.length !== new Set(g.sevkiyatIdler).size) throw bulunamadi('Sevkiyat');
      const depoId = sv[0].depo_id as string;
      if (sv.some((s) => s.depo_id !== depoId)) throw new IsHatasi(400, 'gecersiz_girdi', 'Tek toplama görevindeki sevkiyatlar aynı depodan olmalı.');
      for (const s of sv) {
        if (s.durum !== 'planlandi') throw new IsHatasi(409, 'gecersiz_durum', `${s.no} toplama için uygun durumda değil.`);
        await wmsToplamaEngeli(tx, s.id);
      }
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`wms-toplama:${depoId}`}, 0))`;
      const stok = await tx`SELECT b.lokasyon_id AS "lokasyonId", l.kod, l.tip, l.bolge, l.koridor, l.raf, l.seviye, l.toplama_sirasi AS "toplamaSirasi",
          b.urun_id AS "urunId", nullif(b.lot_no, '') AS "lotNo", b.skt::text AS skt, nullif(b.seri_no, '') AS "seriNo", b.miktar::float8 AS miktar,
          coalesce((SELECT sum(s.miktar - s.gerceklesen) FROM erp.wms_gorev_satir s JOIN erp.wms_gorev gv ON gv.id = s.gorev_id
                    WHERE gv.durum IN ('acik', 'devam') AND gv.tur IN ('toplama', 'transfer') AND s.durum = 'bekliyor' AND s.kaynak_lokasyon_id = b.lokasyon_id
                      AND s.urun_id = b.urun_id AND coalesce(s.lot_no, '') = b.lot_no AND coalesce(s.seri_no, '') = b.seri_no), 0)::float8 AS ayrilan
        FROM erp.wms_bakiye b JOIN erp.wms_lokasyon l ON l.id = b.lokasyon_id
        WHERE b.depo_id = ${depoId} AND b.miktar > 0 AND l.aktif`;
      const satirlar = await tx`SELECT x.id, x.urun_id, x.miktar::float8 AS miktar FROM erp.sevkiyat_satir x
        WHERE x.sevkiyat_id = ANY(${g.sevkiyatIdler}::uuid[]) ORDER BY x.sevkiyat_id, x.sira`;
      const bugun = bugunIst();
      const yeni: Parameters<typeof satirlariYaz>[3] = [];
      for (const x of satirlar) {
        const urunStogu = (stok as unknown as (TahsisStogu & { urunId: string })[]).filter((s) => s.urunId === x.urun_id);
        const t = toplamaTahsisi(x.miktar, urunStogu, bugun);
        for (const a of t.satirlar) {
          yeni.push({ urunId: x.urun_id, lotNo: a.lotNo, skt: a.skt, seriNo: a.seriNo, kaynak: a.lokasyonId, miktar: a.miktar, sevkiyatSatirId: x.id,
            kod: a.kod, toplamaSirasi: urunStogu.find((s) => s.lokasyonId === a.lokasyonId)?.toplamaSirasi });
          const s = urunStogu.find((s) => s.lokasyonId === a.lokasyonId && s.lotNo === a.lotNo && s.seriNo === a.seriNo)!;
          s.ayrilan = (s.ayrilan ?? 0) + a.miktar;
        }
        if (t.eksik > 0) yeni.push({ urunId: x.urun_id, kaynak: null, miktar: t.eksik, sevkiyatSatirId: x.id, kod: null });
      }
      const gv = await gorevAc(tx, yetki, firmaId, { depoId, tur: 'toplama', atanan: g.atanan, oncelik: g.oncelik,
        aciklama: sv.length > 1 ? `Dalga toplama: ${sv.length} sevkiyat` : `${sv[0].no} toplama` });
      await tx`INSERT INTO erp.wms_gorev_sevkiyat ${tx(sv.map((s) => ({ gorev_id: gv.id, sevkiyat_id: s.id, firma_id: firmaId })))}`;
      await satirlariYaz(tx, firmaId, gv.id, yurumeSirasinaDiz(yeni));
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_gorev', kayitId: gv.id, sonraki: { sevkiyatlar: sv.map((s) => s.no) }, olay: 'ToplamaGoreviAcildi' });
      return gorevDetay(tx, firmaId, gv.id);
    });
    return yanit.status(201).send(sonuc);
  });

  /** Lokasyon sayımı: seçilen gözlerin (ya da bölgenin, ürünün) sistem miktarları anlık görüntüyle alınır. */
  app.post(`${P}/gorevler/sayim`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({
      depoId: z.string().uuid(), lokasyonIdler: z.array(z.string().uuid()).max(2000).optional(), bolge: metin(10), urunId: uuidOps,
      korSayim: z.boolean().default(true), stogaYansit: z.boolean().default(false), atanan: metin(100),
    }).parse(istek.body);
    if (g.stogaYansit && !izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'Stoğa yansıtmak için stok yazma yetkisi gerekir.');
    const sonuc = await app.baglamla(istek, async (tx) => {
      await depoDenetle(tx, firmaId, g.depoId);
      const lok = await tx`SELECT id FROM erp.wms_lokasyon WHERE depo_id = ${g.depoId} AND aktif
        ${g.lokasyonIdler?.length ? tx`AND id = ANY(${g.lokasyonIdler}::uuid[])` : tx``} ${g.bolge ? tx`AND bolge = ${g.bolge.toLocaleUpperCase('tr')}` : tx``}`;
      if (!lok.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Sayılacak lokasyon bulunamadı.');
      const ids = lok.map((l) => l.id as string);
      const b = await tx`SELECT b.lokasyon_id, l.kod, l.toplama_sirasi AS "toplamaSirasi", b.urun_id, nullif(b.lot_no, '') AS lot_no, b.skt::text AS skt,
          nullif(b.seri_no, '') AS seri_no, b.miktar::float8 AS m
        FROM erp.wms_bakiye b JOIN erp.wms_lokasyon l ON l.id = b.lokasyon_id
        WHERE b.lokasyon_id = ANY(${ids}::uuid[]) AND b.miktar > 0 ${g.urunId ? tx`AND b.urun_id = ${g.urunId}` : tx``}`;
      if (!b.length && g.urunId) throw new IsHatasi(400, 'gecersiz_girdi', 'Seçilen ürün bu lokasyonlarda yok.');
      const gv = await gorevAc(tx, yetki, firmaId, { depoId: g.depoId, tur: 'sayim', korSayim: g.korSayim, stogaYansit: g.stogaYansit, atanan: g.atanan,
        aciklama: g.bolge ? `${g.bolge} bölgesi sayımı` : `${ids.length} lokasyon sayımı` });
      await satirlariYaz(tx, firmaId, gv.id, yurumeSirasinaDiz(b.map((x) => ({
        urunId: x.urun_id, lotNo: x.lot_no, skt: x.skt, seriNo: x.seri_no, kaynak: x.lokasyon_id, miktar: x.m, sistem: x.m, kod: x.kod, toplamaSirasi: x.toplamaSirasi,
      }))));
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_gorev', kayitId: gv.id, sonraki: { lokasyon: ids.length } });
      return gorevDetay(tx, firmaId, gv.id);
    });
    return yanit.status(201).send(sonuc);
  });

  /** Sayım girişi: satırların sayılan miktarı; sistemde olmayan bulunan mal yeni satır olarak eklenir. */
  app.post(`${P}/gorevler/:id/sayim`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ satirlar: z.array(z.object({
      satirId: uuidOps, lokasyonId: uuidOps, urunId: uuidOps, lotNo: metin(50), skt: tarihOps, seriNo: metin(50), sayilan: z.coerce.number().nonnegative(),
    })).min(1).max(2000) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const gv = await gorevKilitle(tx, firmaId, id);
      acikGerekli(gv);
      if (gv.tur !== 'sayim') throw new IsHatasi(400, 'gecersiz_girdi', 'Bu bir sayım görevi değil.');
      for (const s of g.satirlar) {
        if (s.satirId) {
          const [r] = await tx`UPDATE erp.wms_gorev_satir SET sayilan = ${s.sayilan}, gerceklesen = ${s.sayilan}, durum = 'tamam', islem_zamani = now()
            WHERE id = ${s.satirId} AND gorev_id = ${id} RETURNING id`;
          if (!r) throw bulunamadi('Görev satırı');
        } else {
          if (!s.lokasyonId || !s.urunId) throw new IsHatasi(400, 'gecersiz_girdi', 'Bulunan mal için lokasyon ve ürün okutulmalı.');
          const l = await lokasyonGetir(tx, firmaId, s.lokasyonId);
          if (l.depo_id !== gv.depo_id) throw new IsHatasi(400, 'gecersiz_girdi', 'Lokasyon görevin deposunda değil.');
          const u = await urunTakip(tx, s.urunId);
          if (s.sayilan > 0) { const h = takipHatasi(u, { ...s, miktar: u.seriTakibi ? 1 : s.sayilan }); if (h) throw new IsHatasi(400, 'gecersiz_girdi', h); }
          const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.wms_gorev_satir WHERE gorev_id = ${id}`;
          await tx`INSERT INTO erp.wms_gorev_satir (gorev_id, firma_id, sira, urun_id, lot_no, skt, seri_no, kaynak_lokasyon_id, miktar, sistem_miktar, sayilan, gerceklesen, durum, islem_zamani)
            VALUES (${id}, ${firmaId}, ${sira}, ${s.urunId}, ${s.lotNo ?? null}, ${s.skt ?? null}, ${s.seriNo ?? null}, ${s.lokasyonId}, 0, 0, ${s.sayilan}, ${s.sayilan}, 'tamam', now())`;
        }
      }
      await tx`UPDATE erp.wms_gorev SET durum = 'devam', baslama_zamani = coalesce(baslama_zamani, now()) WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'wms_gorev', kayitId: id, sonraki: { sayim: g.satirlar.length } });
      return gorevDetay(tx, firmaId, id);
    });
  });

  /**
   * Görev satırını onaylar (el terminalinde okutma): yerleştirme ve adres değişikliğinde kaynak gözden
   * hedef göze, toplamada kaynak gözden sevk alanına taşır. Okutulan göz önerilenden farklı olabilir.
   */
  app.post(`${P}/gorevler/:id/satirlar/:satirId/onay`, async (istek) => {
    const p = idParam.extend({ satirId: z.string().uuid() }).parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ miktar: z.coerce.number().positive(), lokasyonId: uuidOps, lotNo: metin(50), seriNo: metin(50), skt: tarihOps }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const gv = await gorevKilitle(tx, firmaId, p.id);
      acikGerekli(gv);
      if (gv.tur === 'sayim') throw new IsHatasi(400, 'gecersiz_girdi', 'Sayım satırları sayım girişinden kaydedilir.');
      const [s] = await tx`SELECT s.id, s.urun_id, s.lot_no, s.skt::text AS skt, s.seri_no, s.kaynak_lokasyon_id, s.hedef_lokasyon_id, s.miktar::float8 AS miktar,
          s.gerceklesen::float8 AS gerceklesen, s.durum, s.sevkiyat_satir_id, ss.sevkiyat_id, u.ad, u.seri_takibi, u.lot_takibi, u.skt_takibi
        FROM erp.wms_gorev_satir s JOIN erp.urun u ON u.id = s.urun_id LEFT JOIN erp.sevkiyat_satir ss ON ss.id = s.sevkiyat_satir_id
        WHERE s.id = ${p.satirId} AND s.gorev_id = ${p.id} FOR UPDATE OF s`;
      if (!s) throw bulunamadi('Görev satırı');
      if (s.durum !== 'bekliyor') throw new IsHatasi(409, 'gecersiz_durum', 'Bu satır zaten kapandı.');
      const kalan = y3(s.miktar - s.gerceklesen);
      if (g.miktar > kalan + 1e-9) throw new IsHatasi(400, 'gecersiz_girdi', `${s.ad} için en fazla ${kalan} onaylanabilir.`);
      let lot: string | null = g.lotNo ?? s.lot_no; const seri: string | null = g.seriNo ?? s.seri_no; let skt: string | null = g.skt ?? s.skt;
      const ortak = { depoId: gv.depo_id, urunId: s.urun_id as string, gorevId: gv.id, gorevSatirId: s.id as string };

      if (gv.tur === 'toplama') {
        const kaynak = g.lokasyonId ?? s.kaynak_lokasyon_id;
        if (kaynak) {
          const l = await lokasyonGetir(tx, firmaId, kaynak);
          if (l.depo_id !== gv.depo_id) throw new IsHatasi(400, 'gecersiz_girdi', 'Okutulan göz görevin deposunda değil.');
          if (kaynak !== s.kaynak_lokasyon_id || (g.lotNo && g.lotNo !== s.lot_no)) {
            // Farklı gözden/lottan toplama: o gözdeki lot ve SKT bilgisi kullanılır.
            const [b] = await tx`SELECT nullif(lot_no, '') AS lot, skt::text AS skt FROM erp.wms_bakiye WHERE lokasyon_id = ${kaynak} AND urun_id = ${s.urun_id}
              ${g.lotNo ? tx`AND lot_no = ${g.lotNo}` : tx``} ${seri ? tx`AND seri_no = ${seri}` : tx``} AND miktar > 0 ORDER BY skt NULLS LAST LIMIT 1`;
            if (!b) throw new IsHatasi(409, 'yetersiz_stok', `${l.kod} gözünde ${s.ad} yok.`);
            lot = b.lot; skt = b.skt;
          }
          await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: kaynak, lotNo: lot, skt, seriNo: seri, miktar: -g.miktar, tur: 'toplama' });
        } else {
          await yerlesmemisYeterli(tx, gv.depo_id, s.urun_id, g.miktar);
        }
        const sevk = await ozelLokasyon(tx, yetki, firmaId, gv.depo_id, 'sevk');
        await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: sevk, lotNo: lot, skt, seriNo: seri, miktar: g.miktar, tur: 'toplama', sevkiyatId: s.sevkiyat_id });
        await tx`UPDATE erp.wms_gorev_satir SET kaynak_lokasyon_id = ${kaynak ?? null}, lot_no = ${lot}, skt = ${skt}, seri_no = ${seri} WHERE id = ${s.id}`;
      } else {
        // yerleştirme / transfer
        const hedef = g.lokasyonId ?? s.hedef_lokasyon_id;
        if (!hedef) throw new IsHatasi(400, 'gecersiz_girdi', 'Hedef gözü okutun.');
        const [hl] = await yerlestirmeLokasyonlari(tx, gv.depo_id, [hedef]);
        if (!hl) throw new IsHatasi(400, 'gecersiz_girdi', 'Okutulan göz görevin deposunda değil.');
        // Bu satırın kendi bekleyen miktarı "gelecek" içinde sayıldığı için düşülür.
        if (hedef === s.hedef_lokasyon_id) hl.gelecek = Math.max(0, (hl.gelecek ?? 0) - kalan);
        if (!DEPOLAMA_TIPLERI.includes(hl.tip) && hl.tip !== 'karantina' && hl.tip !== 'iade') throw new IsHatasi(400, 'gecersiz_girdi', `${hl.kod} bir depolama gözü değil.`);
        const engel = yerlestirmeEngeli(hl, s.urun_id, g.miktar);
        if (engel) throw new IsHatasi(409, 'gecersiz_durum', engel);
        if (s.seri_takibi && !seri) throw new IsHatasi(400, 'gecersiz_girdi', `${s.ad} seri numaralı: seri numarasını okutun.`);
        if (s.kaynak_lokasyon_id) await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: s.kaynak_lokasyon_id, lotNo: lot, skt, seriNo: seri, miktar: -g.miktar, tur: gv.tur === 'transfer' ? 'transfer' : 'yerlestirme' });
        else await yerlesmemisYeterli(tx, gv.depo_id, s.urun_id, g.miktar);
        await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: hedef, lotNo: lot, skt, seriNo: seri, miktar: g.miktar, tur: gv.tur === 'transfer' ? 'transfer' : 'yerlestirme' });
        if (hedef !== s.hedef_lokasyon_id) {
          // Önerilenden farklı göze konan kısım ayrı satır olur; kalan öneride kalır.
          if (g.miktar < kalan - 1e-9) {
            await tx`UPDATE erp.wms_gorev_satir SET miktar = miktar - ${g.miktar} WHERE id = ${s.id}`;
            const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.wms_gorev_satir WHERE gorev_id = ${gv.id}`;
            await tx`INSERT INTO erp.wms_gorev_satir (gorev_id, firma_id, sira, urun_id, lot_no, skt, seri_no, kaynak_lokasyon_id, hedef_lokasyon_id, miktar, gerceklesen, durum, islem_zamani)
              VALUES (${gv.id}, ${firmaId}, ${sira}, ${s.urun_id}, ${lot}, ${skt}, ${seri}, ${s.kaynak_lokasyon_id}, ${hedef}, ${g.miktar}, ${g.miktar}, 'tamam', now())`;
            await tx`UPDATE erp.wms_gorev SET durum = 'devam', baslama_zamani = coalesce(baslama_zamani, now()) WHERE id = ${gv.id}`;
            return gorevDetay(tx, firmaId, gv.id);
          }
          await tx`UPDATE erp.wms_gorev_satir SET hedef_lokasyon_id = ${hedef} WHERE id = ${s.id}`;
        }
      }
      const yeniG = y3(s.gerceklesen + g.miktar);
      await tx`UPDATE erp.wms_gorev_satir SET gerceklesen = ${yeniG}, durum = ${yeniG >= s.miktar - 1e-9 ? 'tamam' : 'bekliyor'}, islem_zamani = now() WHERE id = ${s.id}`;
      await tx`UPDATE erp.wms_gorev SET durum = 'devam', baslama_zamani = coalesce(baslama_zamani, now()) WHERE id = ${gv.id}`;
      // Son satır da onaylanınca görev kendiliğinden kapanır.
      const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.wms_gorev_satir WHERE gorev_id = ${gv.id} AND durum = 'bekliyor'`;
      if (!n) await gorevuKapat(tx, yetki, firmaId, gv);
      return gorevDetay(tx, firmaId, gv.id);
    });
  });

  const gorevuKapat = async (tx: TxSql, yetki: Yetki, firmaId: string, gv: Awaited<ReturnType<typeof gorevKilitle>>, yerlesmemisSifirla = false) => {
    if (gv.tur === 'toplama') return toplamaTamamla(tx, yetki, firmaId, gv.id);
    if (gv.tur === 'sayim') {
      const satirlar = await tx`SELECT s.id, s.kaynak_lokasyon_id AS lok, s.urun_id, coalesce(s.lot_no, '') AS lot, s.skt::text AS skt, coalesce(s.seri_no, '') AS seri,
          s.sayilan::float8 AS sayilan,
          coalesce((SELECT sum(h.miktar) FROM erp.wms_hareket h WHERE h.lokasyon_id = s.kaynak_lokasyon_id AND h.urun_id = s.urun_id
                    AND h.lot_no = coalesce(s.lot_no, '') AND h.seri_no = coalesce(s.seri_no, '')), 0)::float8 AS guncel
        FROM erp.wms_gorev_satir s WHERE s.gorev_id = ${gv.id}`;
      const farklar = sayimFarklari(satirlar.map((s) => ({ urunId: s.urun_id, lotNo: s.lot || null, sistem: s.guncel, sayilan: s.sayilan })));
      // Yerleşmemiş miktar göz farkları yazılmadan önce alınır (göz düzeltmesi bu miktarı değiştirmez).
      if (gv.stoga_yansit && yerlesmemisSifirla) {
        // Sayılan ürünlerin hiçbir göze yerleşmemiş miktarı da yok sayılır: depo stoğu gözlerdeki toplama eşitlenir.
        for (const u of new Set(satirlar.filter((s) => s.sayilan != null).map((s) => s.urun_id as string))) {
          const y = y3(await yerlesmemisMiktar(tx, gv.depo_id, u));
          if (Math.abs(y) > 1e-9) farklar.push({ urunId: u, lotNo: null, fark: -y });
        }
      }
      for (const s of satirlar) {
        if (s.sayilan == null) continue;
        const fark = y3(s.sayilan - s.guncel);
        if (Math.abs(fark) < 1e-9) continue;
        await wmsYaz(tx, yetki, firmaId, { depoId: gv.depo_id, lokasyonId: s.lok, urunId: s.urun_id, lotNo: s.lot, skt: s.skt, seriNo: s.seri, miktar: fark,
          tur: 'sayim', gorevId: gv.id, gorevSatirId: s.id, aciklama: `${gv.no} sayım farkı` });
      }
      if (gv.stoga_yansit && farklar.length) {
        const g = { tur: 'sayim' as const, depoId: gv.depo_id, belgeNo: gv.no, aciklama: `${gv.no} lokasyon sayımı farkı`,
          satirlar: farklar.map((f) => ({ urunId: f.urunId, miktar: Math.abs(f.fark), yon: (f.fark > 0 ? 1 : -1) as 1 | -1, lotNo: f.lotNo ?? undefined })) };
        const ev = await evrakAc(tx, yetki, firmaId, g);
        await evrakSatirlariniYaz(tx, yetki, firmaId, ev.id, g as never);
        await otomatikMuhasebe(tx, yetki, firmaId, 'stok', ev.id);
        await tx`UPDATE erp.wms_gorev SET stok_evrak_id = ${ev.id} WHERE id = ${gv.id}`;
      } else {
        // Lokasyon farkı depo stoğuna yansımadıysa toplam depo stoğunu aşmamalı.
        for (const u of new Set(farklar.filter((f) => f.fark > 0).map((f) => f.urunId))) {
          if ((await yerlesmemisMiktar(tx, gv.depo_id, u)) < -1e-9) {
            const [x] = await tx`SELECT ad FROM erp.urun WHERE id = ${u}`;
            throw new IsHatasi(409, 'yetersiz_stok', `${x.ad} sayımda depo stoğundan fazla çıktı. "Farkı stoğa yansıt" seçeneğiyle tamamlayın ya da sayımı düzeltin.`);
          }
        }
      }
    }
    await tx`UPDATE erp.wms_gorev SET durum = 'tamamlandi', tamamlanma_zamani = now() WHERE id = ${gv.id}`;
  };

  /** Görevi kapatır. Bekleyen satır varsa `eksikKapat` ile eksik olarak kapatılır (mal kaynakta kalır). */
  app.post(`${P}/gorevler/:id/tamamla`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ eksikKapat: z.boolean().default(false), stogaYansit: z.boolean().optional(), yerlesmemisSifirla: z.boolean().default(false) }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const gv = await gorevKilitle(tx, firmaId, id);
      acikGerekli(gv);
      if (g.stogaYansit !== undefined && gv.tur === 'sayim') { await tx`UPDATE erp.wms_gorev SET stoga_yansit = ${g.stogaYansit} WHERE id = ${id}`; gv.stoga_yansit = g.stogaYansit; }
      const bekleyen = await tx`SELECT id, gerceklesen::float8 AS g FROM erp.wms_gorev_satir WHERE gorev_id = ${id} AND durum = 'bekliyor'`;
      if (bekleyen.length && gv.tur !== 'sayim') {
        if (!g.eksikKapat) throw new IsHatasi(409, 'gecersiz_durum', `${bekleyen.length} satır henüz onaylanmadı. Eksik olarak kapatmak için onay verin.`);
        await tx`UPDATE erp.wms_gorev_satir SET durum = 'eksik' WHERE gorev_id = ${id} AND durum = 'bekliyor'`;
      }
      if (gv.tur === 'sayim' && bekleyen.length && !g.eksikKapat) throw new IsHatasi(409, 'gecersiz_durum', `${bekleyen.length} satır sayılmadı. Sayılmayanları farksız kabul etmek için onay verin.`);
      if (gv.tur === 'sayim' && bekleyen.length) await tx`UPDATE erp.wms_gorev_satir SET durum = 'eksik' WHERE gorev_id = ${id} AND durum = 'bekliyor'`;
      await gorevuKapat(tx, yetki, firmaId, gv, gv.tur === 'sayim' && g.yerlesmemisSifirla);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'wms_gorev', kayitId: id, sonraki: { durum: 'tamamlandi', eksik: bekleyen.length }, olay: 'WmsGoreviTamamlandi' });
      return gorevDetay(tx, firmaId, id);
    });
  });

  /** Görevi iptal eder; yapılmış taşımalar ters kayıtla geri alınır (mal sonradan kullanıldıysa engellenir). */
  app.post(`${P}/gorevler/:id/iptal`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const gv = await gorevKilitle(tx, firmaId, id);
      acikGerekli(gv);
      const h = await tx`SELECT depo_id, lokasyon_id, urun_id, lot_no, min(skt)::text AS skt, seri_no, sevkiyat_id, sum(miktar)::float8 AS m
        FROM erp.wms_hareket WHERE gorev_id = ${id} GROUP BY depo_id, lokasyon_id, urun_id, lot_no, seri_no, sevkiyat_id HAVING sum(miktar) <> 0
        ORDER BY sum(miktar) DESC`;
      // Önce girişler geri alınır (çıkış), sonra çıkışlar (giriş): böylece seri tekilliği korunur.
      for (const x of h) {
        await wmsYaz(tx, yetki, firmaId, { depoId: x.depo_id, lokasyonId: x.lokasyon_id, urunId: x.urun_id, lotNo: x.lot_no, skt: x.skt, seriNo: x.seri_no,
          miktar: -x.m, tur: 'duzeltme', gorevId: id, sevkiyatId: x.sevkiyat_id, aciklama: `${gv.no} iptal edildi` });
      }
      await tx`UPDATE erp.wms_gorev SET durum = 'iptal', tamamlanma_zamani = now() WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'wms_gorev', kayitId: id, onceki: { durum: gv.durum }, sonraki: { durum: 'iptal' } });
      return gorevDetay(tx, firmaId, id);
    });
  });

  // ------------------------------------------------------------ Adres değiştirme ve ikmal
  app.post(`${P}/transfer`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ kaynakLokasyonId: z.string().uuid(), hedefLokasyonId: z.string().uuid(), urunId: z.string().uuid(), miktar: z.coerce.number().positive(),
      lotNo: metin(50), seriNo: metin(50), aciklama: metin(500) }).refine((x) => x.kaynakLokasyonId !== x.hedefLokasyonId, 'Kaynak ve hedef göz aynı olamaz.').parse(istek.body);
    await app.baglamla(istek, async (tx) => {
      const k = await lokasyonGetir(tx, firmaId, g.kaynakLokasyonId);
      const [h] = await yerlestirmeLokasyonlari(tx, k.depo_id, [g.hedefLokasyonId]);
      if (!h) throw new IsHatasi(400, 'gecersiz_girdi', 'Hedef göz aynı depoda olmalı.');
      const engel = yerlestirmeEngeli(h, g.urunId, g.miktar);
      if (engel) throw new IsHatasi(409, 'gecersiz_durum', engel);
      const [b] = await tx`SELECT skt::text AS skt, sevkiyat_id FROM erp.wms_hareket WHERE lokasyon_id = ${k.id} AND urun_id = ${g.urunId}
        AND lot_no = ${g.lotNo ?? ''} AND seri_no = ${g.seriNo ?? ''} ORDER BY zaman DESC LIMIT 1`;
      if (k.tip === 'sevk' && b?.sevkiyat_id) throw new IsHatasi(409, 'gecersiz_durum', 'Sevk alanında sevkiyat için bekleyen mal taşınamaz; sevkiyatı iptal edin.');
      const ortak = { depoId: k.depo_id, urunId: g.urunId, lotNo: g.lotNo, seriNo: g.seriNo, skt: b?.skt ?? null, tur: 'transfer' as const, aciklama: g.aciklama ?? null };
      await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: k.id, miktar: -g.miktar });
      await wmsYaz(tx, yetki, firmaId, { ...ortak, lokasyonId: h.id, miktar: g.miktar });
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_hareket', kayitId: k.id, sonraki: g });
    });
    return yanit.status(201).send({ tamam: true });
  });

  const ikmalHesapla = async (tx: TxSql, depoId: string) => {
    const gozler = await tx`SELECT su.lokasyon_id AS "lokasyonId", l.kod, su.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi",
        su.asgari::float8 AS asgari, su.azami::float8 AS azami,
        coalesce((SELECT sum(b.miktar) FROM erp.wms_bakiye b WHERE b.lokasyon_id = su.lokasyon_id AND b.urun_id = su.urun_id), 0)::float8 AS mevcut,
        coalesce((SELECT sum(s.miktar - s.gerceklesen) FROM erp.wms_gorev_satir s JOIN erp.wms_gorev g ON g.id = s.gorev_id
                  WHERE s.hedef_lokasyon_id = su.lokasyon_id AND g.durum IN ('acik', 'devam') AND s.durum = 'bekliyor'), 0)::float8 AS gelecek
      FROM erp.wms_lokasyon_urun su JOIN erp.wms_lokasyon l ON l.id = su.lokasyon_id JOIN erp.urun u ON u.id = su.urun_id
      WHERE l.depo_id = ${depoId} AND l.aktif`;
    const stok = await tx`SELECT b.urun_id AS "urunId", b.lokasyon_id AS "lokasyonId", l.kod, l.tip, l.bolge, l.koridor, l.raf, l.seviye,
        l.toplama_sirasi AS "toplamaSirasi", nullif(b.lot_no, '') AS "lotNo", b.skt::text AS skt, nullif(b.seri_no, '') AS "seriNo", b.miktar::float8 AS miktar,
        coalesce((SELECT sum(s.miktar - s.gerceklesen) FROM erp.wms_gorev_satir s JOIN erp.wms_gorev gv ON gv.id = s.gorev_id
                  WHERE gv.durum IN ('acik', 'devam') AND s.durum = 'bekliyor' AND s.kaynak_lokasyon_id = b.lokasyon_id AND s.urun_id = b.urun_id
                    AND coalesce(s.lot_no, '') = b.lot_no AND coalesce(s.seri_no, '') = b.seri_no AND gv.tur IN ('toplama', 'transfer')), 0)::float8 AS ayrilan
      FROM erp.wms_bakiye b JOIN erp.wms_lokasyon l ON l.id = b.lokasyon_id WHERE b.depo_id = ${depoId} AND b.miktar > 0 AND l.aktif`;
    const oneriler = ikmalOnerileri(gozler as never, stok as never, bugunIst());
    return oneriler.map((o) => {
      const gz = gozler.find((x) => x.lokasyonId === o.hedefLokasyonId)!;
      return { ...o, urunKodu: gz.urunKodu, urunAdi: gz.urunAdi, mevcut: gz.mevcut, asgari: gz.asgari, azami: gz.azami };
    });
  };

  app.get(`${P}/ikmal`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: z.string().uuid() }).parse(istek.query);
    return app.baglamla(istek, async (tx) => { await depoDenetle(tx, firmaId, f.depoId); return ikmalHesapla(tx, f.depoId); });
  });

  app.post(`${P}/ikmal`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ depoId: z.string().uuid(), atanan: metin(100) }).parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      await depoDenetle(tx, firmaId, g.depoId);
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`wms-toplama:${g.depoId}`}, 0))`;
      const o = await ikmalHesapla(tx, g.depoId);
      if (!o.length) throw new IsHatasi(409, 'gecersiz_durum', 'İkmal gereken toplama gözü yok.');
      const gv = await gorevAc(tx, yetki, firmaId, { depoId: g.depoId, tur: 'transfer', atanan: g.atanan, oncelik: 1, aciklama: `İkmal: ${o.length} toplama gözü` });
      await satirlariYaz(tx, firmaId, gv.id, yurumeSirasinaDiz(o.flatMap((x) => x.kaynaklar.map((k) => ({
        urunId: x.urunId, lotNo: k.lotNo, skt: k.skt, seriNo: k.seriNo, kaynak: k.lokasyonId, hedef: x.hedefLokasyonId, miktar: k.miktar, kod: k.kod,
      })))));
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'wms_gorev', kayitId: gv.id, sonraki: { ikmal: o.length } });
      return gorevDetay(tx, firmaId, gv.id);
    });
    return yanit.status(201).send(sonuc);
  });

  // ------------------------------------------------------------ Özet
  app.get(`${P}/ozet`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const dk = f.depoId ? tx`AND depo_id = ${f.depoId}` : tx``;
      const lok = await tx`SELECT l.tip, l.aktif, l.kapasite::float8 AS kapasite,
          coalesce((SELECT sum(b.miktar) FROM erp.wms_bakiye b WHERE b.lokasyon_id = l.id), 0)::float8 AS miktar
        FROM erp.wms_lokasyon l WHERE l.firma_id = ${firmaId} ${f.depoId ? tx`AND l.depo_id = ${f.depoId}` : tx``}`;
      const gorev = await tx`SELECT tur, count(*)::int AS n FROM erp.wms_gorev WHERE firma_id = ${firmaId} AND durum IN ('acik', 'devam') ${dk} GROUP BY tur`;
      const [skt] = await tx`SELECT count(*) FILTER (WHERE skt < current_date)::int AS gecen, count(*) FILTER (WHERE skt >= current_date AND skt <= current_date + 30)::int AS yaklasan
        FROM erp.wms_bakiye WHERE firma_id = ${firmaId} AND miktar > 0 AND skt IS NOT NULL ${dk}`;
      const [yer] = await tx`
        WITH d AS (SELECT depo_id, urun_id, sum(yon * miktar) AS m FROM erp.stok_hareket WHERE firma_id = ${firmaId} ${dk} GROUP BY depo_id, urun_id),
             l AS (SELECT depo_id, urun_id, sum(miktar) AS m FROM erp.wms_hareket WHERE firma_id = ${firmaId} ${dk} GROUP BY depo_id, urun_id)
        SELECT count(*) FILTER (WHERE coalesce(d.m, 0) - coalesce(l.m, 0) > 0)::int AS yerlesmemis,
               count(*) FILTER (WHERE coalesce(d.m, 0) - coalesce(l.m, 0) < 0)::int AS fazla
        FROM d FULL JOIN l ON l.depo_id = d.depo_id AND l.urun_id = d.urun_id
        WHERE EXISTS (SELECT 1 FROM erp.wms_lokasyon x WHERE x.depo_id = coalesce(d.depo_id, l.depo_id))`;
      const [kabul] = await tx`SELECT count(*)::int AS n FROM erp.irsaliye i WHERE i.firma_id = ${firmaId} AND NOT i.iptal
        AND (i.yon = 'alis' AND i.evrak_turu = 'toptan_alis' OR i.evrak_turu = 'satis_iade') AND i.tarih >= current_date - 30
        ${f.depoId ? tx`AND i.depo_id = ${f.depoId}` : tx``}
        AND NOT EXISTS (SELECT 1 FROM erp.wms_gorev g WHERE g.irsaliye_id = i.id AND g.durum <> 'iptal')`;
      const [toplanacak] = await tx`SELECT count(*)::int AS n FROM erp.sevkiyat sv WHERE sv.firma_id = ${firmaId} AND sv.durum = 'planlandi'
        ${f.depoId ? tx`AND sv.depo_id = ${f.depoId}` : tx``}
        AND NOT EXISTS (SELECT 1 FROM erp.wms_gorev_sevkiyat gs JOIN erp.wms_gorev g ON g.id = gs.gorev_id WHERE gs.sevkiyat_id = sv.id AND g.durum IN ('acik', 'devam'))`;
      return {
        doluluk: dolulukOzeti(lok as never), acikGorev: Object.fromEntries(gorev.map((g) => [g.tur, g.n])),
        sktGecen: skt.gecen, sktYaklasan: skt.yaklasan, yerlesmemisUrun: yer.yerlesmemis, fazlaKayit: yer.fazla,
        bekleyenKabul: kabul.n, toplanacakSevkiyat: toplanacak.n,
      };
    });
  });
}
