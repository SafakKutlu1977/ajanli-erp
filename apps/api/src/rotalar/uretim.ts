/**
 * Üretim: reçeteler, üretim fişleri, üretim kayıtları (karekodlu etiket), taşıyıcılar (SSCC),
 * üretimin tamamlanması (stok, lot/SKT, maliyet ve muhasebe), geri alma, rapor ve izlenebilirlik.
 *
 * Kurallar @erp/ortak/uretim'dedir. Tamamlama tek transaction'dır: malzemeler tüketim deposundan
 * düşer (lot takipli malzemede FEFO), mamul üretim maliyetiyle üretim deposuna girer, muhasebe fişi
 * oluşur. Eksi stok engeli stok modülündeki gibi geçerlidir.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  ALIS_HAREKETLERI, ETIKET_BOYUTLARI, KAREKOD_TIPLERI, VARSAYILAN_URETIM_AYARI, gs1Coz, lotNoUret, ortalamaBirimMaliyet, receteHatasi,
  receteIhtiyaci, seriNoUret, sktHesapla, ssccOlustur, tasiyiciEtiketi, TASIYICI_TIPLERI, kgCarpani, tasiyiciDoldu, tasiyiciSigmaHatasi, toleransDurumu, uretilebilirMiktar, uretimAyariHatasi, uretimEtiketi,
  uretimFisNo, uretimMaliyeti, type UretimAyari,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import type { Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { hareketYaz, urunKontrol } from './stok.js';
import { kaynakFisiniSil, otomatikMuhasebe } from './muhasebe.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const metin = (en: number) => z.preprocess(bos, z.string().trim().max(en).optional());
const uuidOps = z.preprocess(bos, z.string().uuid().optional());
const tarihOps = z.preprocess(bos, z.string().date().optional());
const zamanOps = z.preprocess(bos, z.string().datetime({ offset: true, local: true }).optional());
const sayiOps = z.preprocess(bos, z.coerce.number().nonnegative().optional());
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const y4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

const receteGirdisi = z.object({
  kod: z.string().trim().min(1, 'Reçete kodu girilmeli').max(30),
  ad: z.string().trim().min(2, 'Reçete adı en az 2 karakter olmalı').max(150),
  urunId: z.string().uuid(),
  miktar: z.coerce.number().positive('Reçete miktarı sıfırdan büyük olmalı'),
  depoId: uuidOps, tuketimDepoId: uuidOps,
  uretimGrubu: metin(60),
  birimIsletmeGideri: z.preprocess(bos, z.coerce.number().nonnegative().default(0)),
  rafOmruGun: z.preprocess(bos, z.coerce.number().int().min(1).max(3650).optional()),
  kgBazli: z.boolean().default(false), tasiyiciZorunlu: z.boolean().default(false), tasiyiciTanimId: uuidOps,
  qrOlustur: z.boolean().default(true), satilamaz: z.boolean().default(false), sablon: z.boolean().default(false), aktif: z.boolean().default(true),
  aciklama: metin(500),
  satirlar: z.array(z.object({
    urunId: z.string().uuid(), miktar: z.coerce.number().positive('Malzeme miktarı sıfırdan büyük olmalı'),
    tolerans: z.preprocess(bos, z.coerce.number().min(0).max(100).default(0)), sabit: z.boolean().default(false), aciklama: metin(250),
  })).min(1, 'Reçetede en az bir malzeme olmalı').max(300),
});

const fisGirdisi = z.object({
  receteId: z.string().uuid(),
  planlananMiktar: z.coerce.number().positive('Üretim miktarı sıfırdan büyük olmalı'),
  tarih: tarihOps, depoId: uuidOps, tuketimDepoId: uuidOps,
  planlananBaslangic: zamanOps, planlananBitis: zamanOps,
  uretimTarihi: tarihOps, skt: tarihOps, lotNo: z.preprocess(bos, z.string().trim().max(20).regex(/^[!"%&'()*+,\-./0-9:;<=>?A-Z_a-z]+$/, 'Lot numarası yalnızca harf, rakam ve - . / gibi GS1 karakterleri içermeli').optional()),
  birimIsletmeGideri: sayiOps, ekGider: sayiOps, personel: metin(120), aciklama: metin(500),
  /** Hemen üretime başla. */
  baslat: z.boolean().default(false),
  /** Hızlı üretim: planlanan miktarı tek kayıtla üret ve tamamla. */
  tamamla: z.boolean().default(false),
});
const fisGuncelle = fisGirdisi.omit({ receteId: true, baslat: true, tamamla: true }).partial().extend({
  satirlar: z.array(z.object({ id: z.string().uuid(), miktar: z.coerce.number().nonnegative() })).max(300).optional(),
});
const kayitGirdisi = z.object({
  miktar: z.coerce.number().positive('Miktar sıfırdan büyük olmalı'),
  dara: sayiOps,
  /** Aynı miktarla art arda kaç kayıt (etiket) açılacak. */
  adet: z.preprocess(bos, z.coerce.number().int().min(1).max(500).default(1)),
  personel: metin(120),
  tasiyiciId: uuidOps,
  /** Kaydı taşıyıcısız gir (açık taşıyıcı olsa da). */
  tasiyicisiz: z.boolean().default(false),
});
const tanimGirdisi = z.object({
  kod: z.string().trim().min(1, 'Taşıyıcı kodu girilmeli').max(30),
  ad: z.string().trim().min(2, 'Taşıyıcı adı en az 2 karakter olmalı').max(100),
  tip: z.enum(TASIYICI_TIPLERI).default('palet'),
  dara: z.preprocess(bos, z.coerce.number().min(0).max(10_000).default(0)),
  kapasiteAdet: z.preprocess(bos, z.coerce.number().int().min(1).optional()),
  kapasiteKg: z.preprocess(bos, z.coerce.number().positive().optional()),
  aktif: z.boolean().default(true),
  aciklama: metin(500),
});
const TANIM_ALANLARI = `t.id, t.kod, t.ad, t.tip, t.dara::float8 AS dara, t.kapasite_adet AS "kapasiteAdet", t.kapasite_kg::float8 AS "kapasiteKg", t.aktif, t.aciklama,
  (SELECT count(*) FROM erp.uretim_tasiyici x WHERE x.tanim_id = t.id)::int AS "kullanimSayisi"`;
const tamamlaGirdisi = z.object({
  /** Kayıt yoksa üretilen miktar (boşsa planlanan). */
  uretilen: z.preprocess(bos, z.coerce.number().positive().optional()),
  satirlar: z.array(z.object({ id: z.string().uuid(), miktar: z.coerce.number().nonnegative() })).max(300).optional(),
  ekGider: sayiOps,
});
const ayarGirdisi = z.object({
  gs1FirmaOneki: z.preprocess(bos, z.string().trim().nullable().default(null)),
  ssccUzanti: z.coerce.number().int().min(0).max(9).default(0),
  karekodTipi: z.enum(KAREKOD_TIPLERI).default('gs1datamatrix'),
  dijitalLinkAlanAdi: z.string().trim().max(200).default('https://id.gs1.org'),
  etiketBoyutu: z.enum(ETIKET_BOYUTLARI).default('100x70'),
  firmaBilgisi: z.boolean().default(true),
  toleransEngelle: z.boolean().default(false),
});

// ------------------------------------------------------------------ Yardımcılar

export async function uretimAyari(tx: TxSql, firmaId: string): Promise<UretimAyari> {
  const [a] = await tx`SELECT gs1_firma_oneki AS "gs1FirmaOneki", sscc_uzanti AS "ssccUzanti", karekod_tipi AS "karekodTipi",
      dijital_link_alan_adi AS "dijitalLinkAlanAdi", etiket_boyutu AS "etiketBoyutu", firma_bilgisi AS "firmaBilgisi", tolerans_engelle AS "toleransEngelle"
    FROM erp.uretim_ayar WHERE firma_id = ${firmaId}`;
  return a ? { ...VARSAYILAN_URETIM_AYARI, ...(a as UretimAyari) } : { ...VARSAYILAN_URETIM_AYARI };
}

async function depoDenetle(tx: TxSql, firmaId: string, depoId: string) {
  const [d] = await tx`SELECT id FROM erp.depo WHERE id = ${depoId} AND firma_id = ${firmaId} AND aktif`;
  if (!d) throw bulunamadi('Depo');
}

async function tanimDenetle(tx: TxSql, firmaId: string, id: string) {
  const [t] = await tx`SELECT id FROM erp.uretim_tasiyici_tanim WHERE id = ${id} AND firma_id = ${firmaId}`;
  if (!t) throw bulunamadi('Taşıyıcı tanımı');
}

/** Firmanın diğer aktif reçeteleri: mamul → bileşenler (döngü denetimi için). */
async function receteAgaci(tx: TxSql, firmaId: string, haricId?: string): Promise<Map<string, string[]>> {
  const r = await tx`SELECT r.urun_id, array_agg(s.urun_id) AS bilesenler FROM erp.uretim_recete r JOIN erp.uretim_recete_satir s ON s.recete_id = r.id
    WHERE r.firma_id = ${firmaId} AND r.aktif ${haricId ? tx`AND r.id <> ${haricId}` : tx``} GROUP BY r.urun_id`;
  const m = new Map<string, string[]>();
  for (const x of r) m.set(x.urun_id, [...(m.get(x.urun_id) ?? []), ...x.bilesenler]);
  return m;
}

/** Bileşenlerin birim maliyeti: firmadaki alış/giriş hareketlerinin ağırlıklı ortalaması, yoksa kartın TL alış fiyatı. */
async function birimMaliyetler(tx: TxSql, firmaId: string, urunIdler: string[]): Promise<Map<string, number>> {
  if (!urunIdler.length) return new Map();
  const g = await tx`SELECT urun_id, miktar::float8, birim_maliyet::float8 AS "birimMaliyet" FROM erp.stok_hareket
    WHERE firma_id = ${firmaId} AND urun_id = ANY(${urunIdler}::uuid[]) AND yon = 1 AND tur = ANY(${ALIS_HAREKETLERI as unknown as string[]}) AND birim_maliyet IS NOT NULL`;
  const k = await tx`SELECT urun_id, alis_fiyati::float8 AS f FROM erp.urun_fiyat_ayar WHERE firma_id = ${firmaId} AND urun_id = ANY(${urunIdler}::uuid[]) AND coalesce(alis_doviz, 'TRY') = 'TRY'`;
  const kart = new Map(k.map((x) => [x.urun_id as string, x.f as number | null]));
  return new Map(urunIdler.map((id) => [id, ortalamaBirimMaliyet(g.filter((x) => x.urun_id === id) as never, kart.get(id))]));
}

async function stoklar(tx: TxSql, depoId: string, urunIdler: string[]): Promise<Map<string, number>> {
  const r = await tx`SELECT urun_id, coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket
    WHERE depo_id = ${depoId} AND urun_id = ANY(${urunIdler}::uuid[]) GROUP BY urun_id`;
  return new Map(r.map((x) => [x.urun_id as string, x.m as number]));
}

const RECETE_ALANLARI = `r.id, r.kod, r.ad, r.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.barkod,
  r.miktar::float8 AS miktar, r.depo_id AS "depoId", d.ad AS "depoAdi", r.tuketim_depo_id AS "tuketimDepoId", td.ad AS "tuketimDepoAdi",
  r.uretim_grubu AS "uretimGrubu", r.birim_isletme_gideri::float8 AS "birimIsletmeGideri", r.raf_omru_gun AS "rafOmruGun",
  r.kg_bazli AS "kgBazli", r.tasiyici_zorunlu AS "tasiyiciZorunlu", r.qr_olustur AS "qrOlustur", r.satilamaz, r.sablon, r.aktif, r.aciklama,
  r.tasiyici_tanim_id AS "tasiyiciTanimId", tt.ad AS "tasiyiciTanimAdi",
  r.olusturma_zamani AS "olusturmaZamani", r.guncelleme_zamani AS "guncellemeZamani"`;
const RECETE_JOIN = `FROM erp.uretim_recete r JOIN erp.urun u ON u.id = r.urun_id
  LEFT JOIN erp.depo d ON d.id = r.depo_id LEFT JOIN erp.depo td ON td.id = r.tuketim_depo_id
  LEFT JOIN erp.uretim_tasiyici_tanim tt ON tt.id = r.tasiyici_tanim_id`;

interface ReceteSatirKaydi { id: string; sira: number; urunId: string; urunKodu: string; urunAdi: string; birim: string; miktar: number; tolerans: number; sabit: boolean; aciklama: string | null; lotTakibi: boolean }
interface ReceteKaydi {
  id: string; kod: string; ad: string; urunId: string; urunKodu: string; urunAdi: string; birim: string; barkod: string | null; miktar: number;
  depoId: string | null; tuketimDepoId: string | null; birimIsletmeGideri: number; rafOmruGun: number | null; qrOlustur: boolean; aktif: boolean;
}

async function receteOku(tx: TxSql, firmaId: string, id: string) {
  const [r] = await tx<ReceteKaydi[]>`SELECT ${tx.unsafe(RECETE_ALANLARI)} ${tx.unsafe(RECETE_JOIN)} WHERE r.id = ${id} AND r.firma_id = ${firmaId}`;
  if (!r) throw bulunamadi('Reçete');
  const satirlar = await tx<ReceteSatirKaydi[]>`SELECT s.id, s.sira, s.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim,
      s.miktar::float8 AS miktar, s.tolerans::float8 AS tolerans, s.sabit, s.aciklama, u.lot_takibi AS "lotTakibi"
    FROM erp.uretim_recete_satir s JOIN erp.urun u ON u.id = s.urun_id WHERE s.recete_id = ${id} ORDER BY s.sira`;
  const maliyet = await birimMaliyetler(tx, firmaId, satirlar.map((s) => s.urunId));
  const depo = r.tuketimDepoId ?? r.depoId;
  const stok = depo ? await stoklar(tx, depo, satirlar.map((s) => s.urunId)) : new Map<string, number>();
  const sat = satirlar.map((s) => ({ ...s, birimMaliyet: maliyet.get(s.urunId) ?? 0, stok: depo ? (stok.get(s.urunId) ?? 0) : null }));
  const m = uretimMaliyeti({ satirlar: sat.map((s) => ({ miktar: s.miktar, birimMaliyet: s.birimMaliyet })), uretilen: r.miktar, birimIsletmeGideri: r.birimIsletmeGideri });
  const [k] = await tx`SELECT count(*)::int AS n FROM erp.uretim_fis WHERE recete_id = ${id}`;
  return { ...r, satirlar: sat, tahminiMaliyet: m, fisSayisi: k.n as number,
    uretilebilir: depo ? uretilebilirMiktar({ miktar: r.miktar, satirlar: sat }, stok) : null };
}

async function receteYaz(tx: TxSql, firmaId: string, receteId: string, satirlar: z.infer<typeof receteGirdisi>['satirlar']) {
  await tx`DELETE FROM erp.uretim_recete_satir WHERE recete_id = ${receteId}`;
  for (const s of satirlar) await urunKontrol(tx, s.urunId);
  await tx`INSERT INTO erp.uretim_recete_satir ${tx(satirlar.map((s, i) => ({
    recete_id: receteId, firma_id: firmaId, sira: i + 1, urun_id: s.urunId, miktar: s.miktar, tolerans: s.tolerans, sabit: s.sabit, aciklama: s.aciklama ?? null,
  })))}`;
}

const FIS_ALANLARI = `f.id, f.no, f.tarih::text, f.durum, f.recete_id AS "receteId", r.kod AS "receteKodu", r.ad AS "receteAdi",
  f.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.barkod,
  f.depo_id AS "depoId", d.ad AS "depoAdi", f.tuketim_depo_id AS "tuketimDepoId", td.ad AS "tuketimDepoAdi",
  f.planlanan_miktar::float8 AS "planlananMiktar", f.uretilen_miktar::float8 AS "uretilenMiktar",
  f.planlanan_baslangic AS "planlananBaslangic", f.planlanan_bitis AS "planlananBitis", f.uretim_tarihi::text AS "uretimTarihi", f.skt::text,
  f.lot_no AS "lotNo", f.birim_isletme_gideri::float8 AS "birimIsletmeGideri", f.ek_gider::float8 AS "ekGider",
  f.malzeme_maliyeti::float8 AS "malzemeMaliyeti", f.gider_toplami::float8 AS "giderToplami", f.toplam_maliyet::float8 AS "toplamMaliyet",
  f.birim_maliyet::float8 AS "birimMaliyet", f.personel, f.aciklama, f.baslama_zamani AS "baslamaZamani", f.tamamlanma_zamani AS "tamamlanmaZamani",
  f.olusturma_zamani AS "olusturmaZamani",
  (SELECT count(*) FROM erp.uretim_kayit k WHERE k.fis_id = f.id)::int AS "kayitSayisi",
  coalesce((SELECT sum(k.miktar) FROM erp.uretim_kayit k WHERE k.fis_id = f.id), 0)::float8 AS "kayitMiktari"`;
const FIS_JOIN = `FROM erp.uretim_fis f JOIN erp.uretim_recete r ON r.id = f.recete_id JOIN erp.urun u ON u.id = f.urun_id
  JOIN erp.depo d ON d.id = f.depo_id JOIN erp.depo td ON td.id = f.tuketim_depo_id`;

type FisSatiri = { id: string; urunId: string; urunKodu: string; urunAdi: string; lotTakibi: boolean; planlanan: number; miktar: number; tolerans: number; sabit: boolean; birimMaliyet: number | null };

async function fisGetir(tx: TxSql, firmaId: string, id: string, kilitle = false) {
  const [f] = await tx`SELECT ${tx.unsafe(FIS_ALANLARI)}, r.kg_bazli AS "kgBazli", r.tasiyici_zorunlu AS "tasiyiciZorunlu", r.qr_olustur AS "qrOlustur",
      r.satilamaz, r.miktar::float8 AS "receteMiktari", r.tasiyici_tanim_id AS "tasiyiciTanimId", u.lot_takibi AS "lotTakibi", u.skt_takibi AS "sktTakibi"
    ${tx.unsafe(FIS_JOIN)} WHERE f.id = ${id} AND f.firma_id = ${firmaId} ${kilitle ? tx`FOR UPDATE OF f` : tx``}`;
  if (!f) throw bulunamadi('Üretim fişi');
  return f as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

async function fisSatirlari(tx: TxSql, fisId: string): Promise<FisSatiri[]> {
  return await tx`SELECT s.id, s.sira, s.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, u.lot_takibi AS "lotTakibi",
      s.planlanan::float8 AS planlanan, s.miktar::float8 AS miktar, s.tolerans::float8 AS tolerans, s.sabit, s.birim_maliyet::float8 AS "birimMaliyet"
    FROM erp.uretim_fis_satir s JOIN erp.urun u ON u.id = s.urun_id WHERE s.fis_id = ${fisId} ORDER BY s.sira` as unknown as FisSatiri[];
}

/** Kaydın etiket bilgisi (GS1 karekod ya da iç karekod). */
function etiketYap(f: Record<string, any>, k: { seriNo: string; miktar: number }, ayar: UretimAyari) { // eslint-disable-line @typescript-eslint/no-explicit-any
  return uretimEtiketi({ barkod: f.barkod, urunKodu: f.urunKodu, birim: f.birim, miktar: k.miktar, lotNo: f.lotNo, seriNo: k.seriNo,
    uretimTarihi: f.uretimTarihi, skt: f.skt, satilamaz: f.satilamaz, ayar });
}

async function fisDetay(tx: TxSql, firmaId: string, id: string) {
  const f = await fisGetir(tx, firmaId, id);
  const ayar = await uretimAyari(tx, firmaId);
  const satirlar = await fisSatirlari(tx, id);
  const maliyet = await birimMaliyetler(tx, firmaId, satirlar.map((s) => s.urunId));
  const stok = await stoklar(tx, f.tuketimDepoId, satirlar.map((s) => s.urunId));
  const kayitlar = await tx`SELECT k.id, k.sira, k.seri_no AS "seriNo", k.miktar::float8 AS miktar, k.dara::float8 AS dara, k.tasiyici_id AS "tasiyiciId",
      t.sscc, k.personel, k.karekod, k.basim_sayisi AS "basimSayisi", k.olusturma_zamani AS zaman
    FROM erp.uretim_kayit k LEFT JOIN erp.uretim_tasiyici t ON t.id = k.tasiyici_id WHERE k.fis_id = ${id} ORDER BY k.sira`;
  const tasiyicilar = await tx`SELECT t.id, t.sira, t.sscc, t.kapali, t.olusturma_zamani AS zaman, t.tanim_id AS "tanimId", tt.kod AS "tanimKodu", tt.ad AS "tanimAdi",
      coalesce(tt.tip, 'palet') AS tip, t.dara::float8 AS dara, t.kapasite_adet AS "kapasiteAdet", t.kapasite_kg::float8 AS "kapasiteKg",
      coalesce((SELECT sum(k.miktar) FROM erp.uretim_kayit k WHERE k.tasiyici_id = t.id), 0)::float8 AS miktar,
      coalesce((SELECT sum(k.dara) FROM erp.uretim_kayit k WHERE k.tasiyici_id = t.id), 0)::float8 AS "kayitDarasi",
      (SELECT count(*) FROM erp.uretim_kayit k WHERE k.tasiyici_id = t.id)::int AS "kayitSayisi"
    FROM erp.uretim_tasiyici t LEFT JOIN erp.uretim_tasiyici_tanim tt ON tt.id = t.tanim_id WHERE t.fis_id = ${id} ORDER BY t.sira`;
  const carpan = kgCarpani(f.birim);
  const hareketler = await tx`SELECT h.id, h.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, h.depo_id AS "depoId", d.ad AS "depoAdi",
      h.tur, h.yon, h.miktar::float8 AS miktar, h.birim_maliyet::float8 AS "birimMaliyet", h.lot_no AS "lotNo", h.skt::text, h.tarih
    FROM erp.stok_hareket h JOIN erp.urun u ON u.id = h.urun_id JOIN erp.depo d ON d.id = h.depo_id
    WHERE h.uretim_fis_id = ${id} ORDER BY h.yon DESC, u.kod, h.skt NULLS LAST, h.lot_no`;
  const [m] = await tx`SELECT id, no FROM erp.muhasebe_fis WHERE firma_id = ${firmaId} AND kaynak_tur = 'uretim' AND kaynak_id = ${id}`;
  const uretilen = f.durum === 'tamamlandi' ? f.uretilenMiktar : (f.kayitMiktari || f.planlananMiktar);
  const oran = f.planlananMiktar > 0 ? uretilen / f.planlananMiktar : 1;
  return {
    ...f, ayar,
    satirlar: satirlar.map((s) => {
      const beklenen = y4(s.sabit ? s.planlanan : s.planlanan * oran);
      const gercek = f.durum === 'tamamlandi' ? s.miktar : beklenen;
      return { ...s, beklenen, miktar: f.durum === 'tamamlandi' ? s.miktar : beklenen, birimMaliyet: s.birimMaliyet ?? maliyet.get(s.urunId) ?? 0,
        stok: stok.get(s.urunId) ?? 0, toleransDurumu: toleransDurumu(beklenen, gercek, s.tolerans) };
    }),
    kayitlar: kayitlar.map((k) => ({ ...k, etiket: etiketYap(f, k as never, ayar) })),
    tasiyicilar: tasiyicilar.map(({ kayitDarasi, ...t }) => {
      const daraKg = y4(t.dara + kayitDarasi);
      return { ...t, daraToplami: daraKg, brutKg: carpan ? y4(t.miktar * carpan + daraKg) : null,
        etiket: tasiyiciEtiketi({ sscc: t.sscc, barkod: f.barkod, birim: f.birim, toplamMiktar: t.miktar, kayitSayisi: t.kayitSayisi, lotNo: f.lotNo, skt: f.skt,
          uretimTarihi: f.uretimTarihi, daraKg }) };
    }),
    hareketler,
    muhasebeFisId: m?.id ?? null, muhasebeFisNo: m?.no ?? null,
  };
}

/** FEFO: lot takipli malzemenin tüketimini son kullanma tarihi en yakın lotlardan dağıtır. */
async function lotDagit(tx: TxSql, firmaId: string, depoId: string, urunId: string, miktar: number) {
  const lotlar = await tx`SELECT lot_no AS "lotNo", skt::text, miktar::float8 AS miktar FROM erp.stok_parti_bakiye
    WHERE firma_id = ${firmaId} AND depo_id = ${depoId} AND urun_id = ${urunId} AND lot_no IS NOT NULL AND miktar > 0 ORDER BY skt NULLS LAST, lot_no`;
  const r: { lotNo: string | null; skt: string | null; miktar: number }[] = [];
  let kalan = miktar;
  for (const l of lotlar) {
    if (kalan <= 1e-9) break;
    const al = Math.min(kalan, l.miktar);
    r.push({ lotNo: l.lotNo, skt: l.skt, miktar: y4(al) });
    kalan = y4(kalan - al);
  }
  if (kalan > 1e-9) r.push({ lotNo: null, skt: null, miktar: kalan });
  return r;
}

async function sonrakiSira(tx: TxSql, firmaId: string, yil: number) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`uretim:${firmaId}:${yil}`}, 0))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.uretim_fis WHERE firma_id = ${firmaId} AND extract(year FROM tarih) = ${yil}`;
  return sira as number;
}

interface TasiyiciDurumu { id: string; kapali: boolean; kapasiteAdet: number | null; kapasiteKg: number | null; adet: number; kg: number }
/** Taşıyıcının doluluğu (kg: ağırlık birimli üründe net kg). */
const TASIYICI_DURUM = `SELECT t.id, t.kapali, t.kapasite_adet AS "kapasiteAdet", t.kapasite_kg::float8 AS "kapasiteKg",
    (SELECT count(*) FROM erp.uretim_kayit k WHERE k.tasiyici_id = t.id)::int AS adet,
    coalesce((SELECT sum(k.miktar) * coalesce(CASE upper(u.birim) WHEN 'KG' THEN 1 WHEN 'GR' THEN 0.001 WHEN 'TON' THEN 1000 END, 0)
      FROM erp.uretim_kayit k WHERE k.tasiyici_id = t.id), 0)::float8 AS kg
  FROM erp.uretim_tasiyici t JOIN erp.uretim_fis f ON f.id = t.fis_id JOIN erp.urun u ON u.id = f.urun_id`;
async function tasiyiciDurumu(tx: TxSql, fisId: string, tasiyiciId: string) {
  const [t] = await tx<TasiyiciDurumu[]>`${tx.unsafe(TASIYICI_DURUM)} WHERE t.id = ${tasiyiciId} AND t.fis_id = ${fisId}`;
  return t;
}
async function doluysaKapat(tx: TxSql, fisId: string, tasiyiciId: string) {
  const t = await tasiyiciDurumu(tx, fisId, tasiyiciId);
  if (t && !t.kapali && tasiyiciDoldu(t, t)) await tx`UPDATE erp.uretim_tasiyici SET kapali = true WHERE id = ${tasiyiciId}`;
}

/** Fişe yeni taşıyıcı açar: SSCC verilir, tanımın darası ve kapasitesi saklanır. */
async function tasiyiciAc(tx: TxSql, yetki: Yetki, firmaId: string, fisId: string, ayar: UretimAyari, tanimId?: string) {
  if (!ayar.gs1FirmaOneki) throw new IsHatasi(409, 'ayar_eksik', 'SSCC için Üretim ayarlarında GS1 firma ön ekini girin.');
  let tanim: { id: string; dara: number; kapasiteAdet: number | null; kapasiteKg: number | null } | undefined;
  if (tanimId) {
    [tanim] = await tx<{ id: string; dara: number; kapasiteAdet: number | null; kapasiteKg: number | null }[]>`SELECT id, dara::float8 AS dara, kapasite_adet AS "kapasiteAdet", kapasite_kg::float8 AS "kapasiteKg"
      FROM erp.uretim_tasiyici_tanim WHERE id = ${tanimId} AND firma_id = ${firmaId} AND aktif`;
    if (!tanim) throw bulunamadi('Taşıyıcı tanımı');
  }
  const [a] = await tx`UPDATE erp.uretim_ayar SET sscc_sira = sscc_sira + 1 WHERE firma_id = ${firmaId} RETURNING sscc_sira::float8 AS s`;
  const sscc = ssccOlustur(ayar.gs1FirmaOneki, a.s, ayar.ssccUzanti);
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.uretim_tasiyici WHERE fis_id = ${fisId}`;
  const [t] = await tx`INSERT INTO erp.uretim_tasiyici (firma_id, fis_id, sira, sscc, tanim_id, dara, kapasite_adet, kapasite_kg)
    VALUES (${firmaId}, ${fisId}, ${sira}, ${sscc}, ${tanim?.id ?? null}, ${tanim?.dara ?? 0}, ${tanim?.kapasiteAdet ?? null}, ${tanim?.kapasiteKg ?? null}) RETURNING id`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'uretim_tasiyici', kayitId: t.id, sonraki: { fisId, sscc, tanimId: tanim?.id ?? null } });
  return t.id as string;
}

async function kayitEkle(tx: TxSql, yetki: Yetki, firmaId: string, id: string, g: z.infer<typeof kayitGirdisi>) {
  const f = await fisGetir(tx, firmaId, id, true);
  if (f.durum === 'planlandi') await tx`UPDATE erp.uretim_fis SET durum = 'uretimde', baslama_zamani = now(), guncelleme_zamani = now() WHERE id = ${id}`;
  else if (f.durum !== 'uretimde') throw new IsHatasi(409, 'gecersiz_durum', 'Yalnızca planlanan ya da üretimdeki fişe üretim kaydı girilir.');
  const ayar = await uretimAyari(tx, firmaId);
  const carpan = kgCarpani(f.birim);
  const kg = carpan ? g.miktar * carpan : undefined;
  let secili: TasiyiciDurumu | undefined;
  if (g.tasiyiciId) {
    secili = await tasiyiciDurumu(tx, id, g.tasiyiciId);
    if (!secili) throw bulunamadi('Taşıyıcı');
    if (secili.kapali) throw new IsHatasi(409, 'gecersiz_durum', 'Taşıyıcı kapatılmış; yeni taşıyıcı açın.');
    const h = tasiyiciSigmaHatasi(secili, secili, { adet: g.adet, kg: kg != null ? kg * g.adet : undefined });
    if (h) throw new IsHatasi(409, 'tasiyici_dolu', h);
  }
  if (f.tasiyiciZorunlu && g.tasiyicisiz) throw new IsHatasi(409, 'tasiyici_gerekli', 'Bu reçetede taşıyıcı zorunlu.');
  const [{ son }] = await tx`SELECT coalesce(max(sira), 0) AS son FROM erp.uretim_kayit WHERE fis_id = ${id}`;
  const eklenen = [];
  for (let i = 1; i <= g.adet; i++) {
    const sira = son + i;
    const seriNo = seriNoUret(f.lotNo, sira);
    const etiket = etiketYap(f, { seriNo, miktar: g.miktar }, ayar);
    // Taşıyıcı: seçilen; yoksa sığan son açık taşıyıcı; o da yoksa reçetenin taşıyıcı tanımıyla yenisi açılır.
    let tasiyiciId: string | null = null;
    if (secili) tasiyiciId = secili.id;
    else if (!g.tasiyicisiz) {
      const acik = await tx<TasiyiciDurumu[]>`${tx.unsafe(TASIYICI_DURUM)} WHERE t.fis_id = ${id} AND NOT t.kapali ORDER BY t.sira DESC`;
      let t = acik.find((x) => !tasiyiciSigmaHatasi(x, x, { adet: 1, kg }));
      if (!t && (f.tasiyiciTanimId || f.tasiyiciZorunlu) && ayar.gs1FirmaOneki) {
        await tasiyiciAc(tx, yetki, firmaId, id, ayar, f.tasiyiciTanimId ?? undefined);
        [t] = await tx<TasiyiciDurumu[]>`${tx.unsafe(TASIYICI_DURUM)} WHERE t.fis_id = ${id} AND NOT t.kapali ORDER BY t.sira DESC LIMIT 1`;
      }
      tasiyiciId = t?.id ?? null;
    }
    if (f.tasiyiciZorunlu && !tasiyiciId) throw new IsHatasi(409, 'tasiyici_gerekli', 'Bu reçetede taşıyıcı zorunlu: önce taşıyıcı (palet) açın.');
    const [k] = await tx`INSERT INTO erp.uretim_kayit (firma_id, fis_id, sira, seri_no, miktar, dara, tasiyici_id, personel, karekod, olusturan)
      VALUES (${firmaId}, ${id}, ${sira}, ${seriNo}, ${g.miktar}, ${g.dara ?? 0}, ${tasiyiciId}, ${g.personel ?? f.personel ?? null}, ${etiket.icerik}, ${yetki.kullaniciId})
      RETURNING id, sira, seri_no AS "seriNo", miktar::float8 AS miktar`;
    eklenen.push({ ...(k as { id: string; sira: number; seriNo: string; miktar: number }), etiket });
    if (tasiyiciId) await doluysaKapat(tx, id, tasiyiciId);
  }
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'uretim_kayit', kayitId: eklenen[0].id,
    sonraki: { fisId: id, no: f.no, adet: g.adet, miktar: g.miktar, seriler: eklenen.map((k) => k.seriNo) }, olay: 'UretimKaydiOlustu' });
  return eklenen;
}

/** Üretimi tamamlar: stok hareketleri, maliyet ve muhasebe. */
async function tamamla(tx: TxSql, yetki: Yetki, firmaId: string, id: string, g: z.infer<typeof tamamlaGirdisi>) {
  const f = await fisGetir(tx, firmaId, id, true);
  if (!['planlandi', 'uretimde'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu fiş tamamlanabilir durumda değil.');
  const ayar = await uretimAyari(tx, firmaId);
  const uretilen = f.kayitSayisi > 0 ? f.kayitMiktari : (g.uretilen ?? f.planlananMiktar);
  if (f.kayitSayisi > 0 && g.uretilen && Math.abs(g.uretilen - f.kayitMiktari) > 1e-6) {
    throw new IsHatasi(409, 'gecersiz_girdi', `Üretim kayıtlarının toplamı ${f.kayitMiktari}; üretilen miktar kayıtlardan gelir.`);
  }
  const satirlar = await fisSatirlari(tx, id);
  const oran = uretilen / f.planlananMiktar;
  const elle = new Map((g.satirlar ?? []).map((s) => [s.id, s.miktar]));
  for (const k of elle.keys()) if (!satirlar.some((s) => s.id === k)) throw bulunamadi('Fiş satırı');
  const maliyet = await birimMaliyetler(tx, firmaId, satirlar.map((s) => s.urunId));
  const uyarilar: string[] = [];
  const tuketim = satirlar.map((s) => {
    const beklenen = y4(s.sabit ? s.planlanan : s.planlanan * oran);
    const miktar = y4(elle.get(s.id) ?? beklenen);
    const td = toleransDurumu(beklenen, miktar, s.tolerans);
    if (td !== 'uygun') uyarilar.push(`${s.urunKodu} ${s.urunAdi}: ${miktar} tüketildi, beklenen ${beklenen} (tolerans %${s.tolerans}, ${td === 'fazla' ? 'fazla' : 'eksik'}).`);
    return { ...s, miktar, birimMaliyet: maliyet.get(s.urunId) ?? 0 };
  });
  if (uyarilar.length && ayar.toleransEngelle) throw new IsHatasi(409, 'tolerans_disi', `Tolerans dışı tüketim: ${uyarilar.join(' ')}`);
  const ekGider = g.ekGider ?? f.ekGider;
  const m = uretimMaliyeti({ satirlar: tuketim, uretilen, birimIsletmeGideri: f.birimIsletmeGideri, ekGider });
  const [{ z }] = await tx`SELECT ((${f.tarih}::date + (now() AT TIME ZONE 'Europe/Istanbul')::time) AT TIME ZONE 'Europe/Istanbul')::text AS z`;
  const aciklama = `${f.no} ${f.receteKodu}`;
  for (const s of tuketim) {
    await tx`UPDATE erp.uretim_fis_satir SET miktar = ${s.miktar}, birim_maliyet = ${s.birimMaliyet} WHERE id = ${s.id}`;
    if (s.miktar <= 0) continue;
    const urun = await urunKontrol(tx, s.urunId);
    const parcalar = s.lotTakibi ? await lotDagit(tx, firmaId, f.tuketimDepoId, s.urunId, s.miktar) : [{ lotNo: null, skt: null, miktar: s.miktar }];
    for (const p of parcalar) {
      await hareketYaz(tx, yetki, firmaId, { depoId: f.tuketimDepoId, urun, tur: 'uretim_cikis', yon: -1, miktar: p.miktar, birimMaliyet: s.birimMaliyet,
        lotNo: p.lotNo, skt: p.skt, belgeNo: f.no, aciklama, uretimFisId: id, tarih: z });
    }
  }
  const mamul = await urunKontrol(tx, f.urunId);
  await hareketYaz(tx, yetki, firmaId, { depoId: f.depoId, urun: mamul, tur: 'uretim_giris', yon: 1, miktar: uretilen, birimMaliyet: m.birimMaliyet,
    lotNo: f.lotNo, skt: f.skt, belgeNo: f.no, aciklama, uretimFisId: id, tarih: z });
  await tx`UPDATE erp.uretim_fis SET durum = 'tamamlandi', uretilen_miktar = ${uretilen}, ek_gider = ${ekGider}, malzeme_maliyeti = ${m.malzeme},
      gider_toplami = ${m.gider}, toplam_maliyet = ${m.toplam}, birim_maliyet = ${m.birimMaliyet}, baslama_zamani = coalesce(baslama_zamani, now()),
      tamamlanma_zamani = now(), guncelleme_zamani = now()
    WHERE id = ${id}`;
  await tx`UPDATE erp.uretim_tasiyici SET kapali = true WHERE fis_id = ${id}`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_fis', kayitId: id,
    sonraki: { no: f.no, durum: 'tamamlandi', urunId: f.urunId, uretilen, lotNo: f.lotNo, skt: f.skt, maliyet: m }, olay: 'UretimTamamlandi' });
  await otomatikMuhasebe(tx, yetki, firmaId, 'uretim', id);
  return uyarilar;
}

// ------------------------------------------------------------------ Rotalar

export async function uretimRotalari(app: FastifyInstance): Promise<void> {
  const oku = (istek: FastifyRequest) => { const p = firmaParam.parse(istek.params); firmaIzniGerekli(istek.yetki, p.firmaId, 'stok.oku'); return p.firmaId; };
  const yaz = (istek: FastifyRequest) => { const p = idParam.partial({ id: true }).parse(istek.params); return { firmaId: p.firmaId, id: p.id!, yetki: firmaIzniGerekli(istek.yetki, p.firmaId, 'stok.yaz') }; };
  const P = '/firmalar/:firmaId/uretim';

  // ------------------------------------------------------------ Ayarlar
  app.get(`${P}/ayar`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => uretimAyari(tx, firmaId));
  });
  app.put(`${P}/ayar`, async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const a = ayarGirdisi.parse(istek.body) as UretimAyari;
    const h = uretimAyariHatasi(a);
    if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
    return app.baglamla(istek, async (tx) => {
      await tx`INSERT INTO erp.uretim_ayar (firma_id, gs1_firma_oneki, sscc_uzanti, karekod_tipi, dijital_link_alan_adi, etiket_boyutu, firma_bilgisi, tolerans_engelle, guncelleyen)
        VALUES (${firmaId}, ${a.gs1FirmaOneki}, ${a.ssccUzanti}, ${a.karekodTipi}, ${a.dijitalLinkAlanAdi}, ${a.etiketBoyutu}, ${a.firmaBilgisi}, ${a.toleransEngelle}, ${yetki.kullaniciId})
        ON CONFLICT (firma_id) DO UPDATE SET gs1_firma_oneki = EXCLUDED.gs1_firma_oneki, sscc_uzanti = EXCLUDED.sscc_uzanti, karekod_tipi = EXCLUDED.karekod_tipi,
          dijital_link_alan_adi = EXCLUDED.dijital_link_alan_adi, etiket_boyutu = EXCLUDED.etiket_boyutu, firma_bilgisi = EXCLUDED.firma_bilgisi,
          tolerans_engelle = EXCLUDED.tolerans_engelle, guncelleyen = EXCLUDED.guncelleyen, guncelleme_zamani = now()`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_ayar', kayitId: firmaId, sonraki: a });
      return uretimAyari(tx, firmaId);
    });
  });

  // ------------------------------------------------------------ Reçeteler
  app.get(`${P}/receteler`, async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ hepsi: z.enum(['0', '1']).optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`SELECT ${tx.unsafe(RECETE_ALANLARI)},
        (SELECT count(*) FROM erp.uretim_recete_satir s WHERE s.recete_id = r.id)::int AS "satirSayisi",
        (SELECT count(*) FROM erp.uretim_fis f WHERE f.recete_id = r.id)::int AS "fisSayisi"
      ${tx.unsafe(RECETE_JOIN)} WHERE r.firma_id = ${firmaId} ${q.hepsi === '1' ? tx`` : tx`AND r.aktif`} ORDER BY r.kod`);
  });
  app.get(`${P}/receteler/:id`, async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => receteOku(tx, firmaId, id));
  });
  /** Reçeteyle belirli miktar üretim için ihtiyaç listesi, eksikler ve tahmini maliyet. */
  app.get(`${P}/receteler/:id/ihtiyac`, async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    const q = z.object({ miktar: z.coerce.number().positive(), depoId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const r = await receteOku(tx, firmaId, id);
      const depo = q.depoId ?? r.tuketimDepoId ?? r.depoId;
      const stok = depo ? await stoklar(tx, depo, r.satirlar.map((s) => s.urunId)) : new Map<string, number>();
      const ihtiyac = receteIhtiyaci(r, q.miktar);
      const satirlar = r.satirlar.map((s, i) => {
        const ist = ihtiyac[i]; const eldeki = stok.get(s.urunId) ?? 0;
        return { urunId: s.urunId, urunKodu: s.urunKodu, urunAdi: s.urunAdi, birim: s.birim, miktar: ist.miktar, alt: ist.alt, ust: ist.ust, sabit: ist.sabit,
          stok: eldeki, eksik: Math.max(0, y4(ist.miktar - eldeki)), birimMaliyet: s.birimMaliyet, tutar: Math.round(ist.miktar * s.birimMaliyet * 100) / 100 };
      });
      return { depoId: depo, miktar: q.miktar, satirlar, uretilebilir: uretilebilirMiktar(r, stok),
        maliyet: uretimMaliyeti({ satirlar, uretilen: q.miktar, birimIsletmeGideri: r.birimIsletmeGideri }) };
    });
  });
  app.post(`${P}/receteler`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = receteGirdisi.parse(istek.body);
    const r = await app.baglamla(istek, async (tx) => {
      await urunKontrol(tx, g.urunId);
      for (const d of [g.depoId, g.tuketimDepoId]) if (d) await depoDenetle(tx, firmaId, d);
      if (g.tasiyiciTanimId) await tanimDenetle(tx, firmaId, g.tasiyiciTanimId);
      const h = receteHatasi(g, await receteAgaci(tx, firmaId));
      if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
      const [var_] = await tx`SELECT 1 FROM erp.uretim_recete WHERE firma_id = ${firmaId} AND kod = ${g.kod}`;
      if (var_) throw new IsHatasi(409, 'cakisma', `${g.kod} kodlu reçete zaten var.`);
      const [x] = await tx`INSERT INTO erp.uretim_recete (firma_id, kod, ad, urun_id, miktar, depo_id, tuketim_depo_id, uretim_grubu, birim_isletme_gideri,
          raf_omru_gun, kg_bazli, tasiyici_zorunlu, qr_olustur, satilamaz, sablon, aktif, aciklama, tasiyici_tanim_id, olusturan)
        VALUES (${firmaId}, ${g.kod}, ${g.ad}, ${g.urunId}, ${g.miktar}, ${g.depoId ?? null}, ${g.tuketimDepoId ?? null}, ${g.uretimGrubu ?? null}, ${g.birimIsletmeGideri},
          ${g.rafOmruGun ?? null}, ${g.kgBazli}, ${g.tasiyiciZorunlu}, ${g.qrOlustur}, ${g.satilamaz}, ${g.sablon}, ${g.aktif}, ${g.aciklama ?? null}, ${g.tasiyiciTanimId ?? null}, ${yetki.kullaniciId})
        RETURNING id`;
      await receteYaz(tx, firmaId, x.id, g.satirlar);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'uretim_recete', kayitId: x.id, sonraki: g });
      return receteOku(tx, firmaId, x.id);
    });
    return yanit.code(201).send(r);
  });
  app.put(`${P}/receteler/:id`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    const g = receteGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const once = await receteOku(tx, firmaId, id);
      await urunKontrol(tx, g.urunId);
      for (const d of [g.depoId, g.tuketimDepoId]) if (d) await depoDenetle(tx, firmaId, d);
      if (g.tasiyiciTanimId) await tanimDenetle(tx, firmaId, g.tasiyiciTanimId);
      const h = receteHatasi(g, await receteAgaci(tx, firmaId, id));
      if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
      if (once.fisSayisi > 0 && g.urunId !== once.urunId) throw new IsHatasi(409, 'gecersiz_durum', 'Üretim fişi olan reçetenin mamulü değiştirilemez; yeni reçete açın.');
      const [var_] = await tx`SELECT 1 FROM erp.uretim_recete WHERE firma_id = ${firmaId} AND kod = ${g.kod} AND id <> ${id}`;
      if (var_) throw new IsHatasi(409, 'cakisma', `${g.kod} kodlu reçete zaten var.`);
      await tx`UPDATE erp.uretim_recete SET kod = ${g.kod}, ad = ${g.ad}, urun_id = ${g.urunId}, miktar = ${g.miktar}, depo_id = ${g.depoId ?? null},
          tuketim_depo_id = ${g.tuketimDepoId ?? null}, uretim_grubu = ${g.uretimGrubu ?? null}, birim_isletme_gideri = ${g.birimIsletmeGideri},
          raf_omru_gun = ${g.rafOmruGun ?? null}, kg_bazli = ${g.kgBazli}, tasiyici_zorunlu = ${g.tasiyiciZorunlu}, qr_olustur = ${g.qrOlustur},
          satilamaz = ${g.satilamaz}, sablon = ${g.sablon}, aktif = ${g.aktif}, aciklama = ${g.aciklama ?? null}, tasiyici_tanim_id = ${g.tasiyiciTanimId ?? null},
          guncelleme_zamani = now()
        WHERE id = ${id}`;
      await receteYaz(tx, firmaId, id, g.satirlar);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_recete', kayitId: id, onceki: once, sonraki: g });
      return receteOku(tx, firmaId, id);
    });
  });
  app.delete(`${P}/receteler/:id`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const once = await receteOku(tx, firmaId, id);
      if (once.fisSayisi > 0) throw new IsHatasi(409, 'kullaniliyor', `Bu reçeteyle ${once.fisSayisi} üretim fişi var; silinemez, pasife alın.`);
      await tx`DELETE FROM erp.uretim_recete WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'uretim_recete', kayitId: id, onceki: once });
      return { silindi: true };
    });
  });

  // ------------------------------------------------------------ Üretim fişleri
  app.get(`${P}/fisler`, async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ durum: z.enum(['planlandi', 'uretimde', 'tamamlandi', 'iptal']).optional(), receteId: uuidOps, baslangic: tarihOps, bitis: tarihOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`SELECT ${tx.unsafe(FIS_ALANLARI)} ${tx.unsafe(FIS_JOIN)}
      WHERE f.firma_id = ${firmaId}
        ${q.durum ? tx`AND f.durum = ${q.durum}` : tx``} ${q.receteId ? tx`AND f.recete_id = ${q.receteId}` : tx``}
        ${q.baslangic ? tx`AND f.tarih >= ${q.baslangic}` : tx``} ${q.bitis ? tx`AND f.tarih <= ${q.bitis}` : tx``}
      ORDER BY f.tarih DESC, f.sira DESC`);
  });
  app.get(`${P}/fisler/:id`, async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, (tx) => fisDetay(tx, firmaId, id));
  });

  app.post(`${P}/fisler`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = fisGirdisi.parse(istek.body);
    const r = await app.baglamla(istek, async (tx) => {
      const r = await receteOku(tx, firmaId, g.receteId);
      if (!r.aktif) throw new IsHatasi(409, 'gecersiz_durum', 'Pasif reçeteyle üretim yapılamaz.');
      const depoId = g.depoId ?? r.depoId;
      if (!depoId) throw new IsHatasi(400, 'gecersiz_girdi', 'Üretim deposu seçilmeli.');
      const tuketimDepoId = g.tuketimDepoId ?? r.tuketimDepoId ?? depoId;
      await depoDenetle(tx, firmaId, depoId);
      await depoDenetle(tx, firmaId, tuketimDepoId);
      const tarih = g.tarih ?? bugunIst();
      const uretimTarihi = g.uretimTarihi ?? tarih;
      const skt = g.skt ?? sktHesapla(uretimTarihi, r.rafOmruGun);
      if (skt && skt < uretimTarihi) throw new IsHatasi(400, 'gecersiz_girdi', 'Son kullanma tarihi üretim tarihinden önce olamaz.');
      const [u] = await tx`SELECT skt_takibi FROM erp.urun WHERE id = ${r.urunId}`;
      if (u?.skt_takibi && !skt) throw new IsHatasi(400, 'gecersiz_girdi', `${r.urunKodu} SKT takipli: son kullanma tarihi girin ya da reçeteye raf ömrü yazın.`);
      const yil = Number(tarih.slice(0, 4));
      const sira = await sonrakiSira(tx, firmaId, yil);
      const no = uretimFisNo(yil, sira);
      const lotNo = g.lotNo ?? lotNoUret(uretimTarihi, sira);
      const [f] = await tx`INSERT INTO erp.uretim_fis (firma_id, sira, no, tarih, recete_id, urun_id, depo_id, tuketim_depo_id, planlanan_miktar,
          planlanan_baslangic, planlanan_bitis, uretim_tarihi, skt, lot_no, birim_isletme_gideri, ek_gider, personel, aciklama, olusturan)
        VALUES (${firmaId}, ${sira}, ${no}, ${tarih}, ${r.id}, ${r.urunId}, ${depoId}, ${tuketimDepoId}, ${g.planlananMiktar},
          ${g.planlananBaslangic ?? null}, ${g.planlananBitis ?? null}, ${uretimTarihi}, ${skt}, ${lotNo}, ${g.birimIsletmeGideri ?? r.birimIsletmeGideri},
          ${g.ekGider ?? 0}, ${g.personel ?? null}, ${g.aciklama ?? null}, ${yetki.kullaniciId})
        RETURNING id`;
      const ihtiyac = receteIhtiyaci(r, g.planlananMiktar);
      await tx`INSERT INTO erp.uretim_fis_satir ${tx(r.satirlar.map((s, i) => ({
        fis_id: f.id, firma_id: firmaId, sira: i + 1, urun_id: s.urunId, planlanan: ihtiyac[i].miktar, miktar: ihtiyac[i].miktar, tolerans: s.tolerans, sabit: s.sabit,
      })))}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'uretim_fis', kayitId: f.id, sonraki: { no, receteId: r.id, planlananMiktar: g.planlananMiktar, lotNo }, olay: 'UretimFisiOlustu' });
      let uyarilar: string[] = [];
      if (g.tamamla) {
        if (r.qrOlustur) await kayitEkle(tx, yetki, firmaId, f.id, { miktar: g.planlananMiktar, adet: 1, personel: g.personel, tasiyicisiz: false });
        uyarilar = await tamamla(tx, yetki, firmaId, f.id, { uretilen: r.qrOlustur ? undefined : g.planlananMiktar });
      } else if (g.baslat) {
        await tx`UPDATE erp.uretim_fis SET durum = 'uretimde', baslama_zamani = now() WHERE id = ${f.id}`;
      }
      return { ...(await fisDetay(tx, firmaId, f.id)), uyarilar };
    });
    return yanit.code(201).send(r);
  });

  app.put(`${P}/fisler/:id`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    const g = fisGuncelle.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Tamamlanan ya da iptal edilen fiş düzenlenemez.');
      if (g.lotNo && g.lotNo !== f.lotNo && f.kayitSayisi > 0) throw new IsHatasi(409, 'gecersiz_durum', 'Etiketi basılmış üretim kaydı varken lot numarası değiştirilemez.');
      if (f.kayitSayisi > 0 && ((g.skt && g.skt !== f.skt) || (g.uretimTarihi && g.uretimTarihi !== f.uretimTarihi))) {
        throw new IsHatasi(409, 'gecersiz_durum', 'Etiketi basılmış üretim kaydı varken üretim tarihi ve SKT değiştirilemez; kayıtları silip yeniden girin.');
      }
      for (const d of [g.depoId, g.tuketimDepoId]) if (d) await depoDenetle(tx, firmaId, d);
      const uretimTarihi = g.uretimTarihi ?? f.uretimTarihi;
      const skt = g.skt === undefined ? f.skt : g.skt;
      if (skt && skt < uretimTarihi) throw new IsHatasi(400, 'gecersiz_girdi', 'Son kullanma tarihi üretim tarihinden önce olamaz.');
      const planlanan = g.planlananMiktar ?? f.planlananMiktar;
      await tx`UPDATE erp.uretim_fis SET tarih = ${g.tarih ?? f.tarih}, depo_id = ${g.depoId ?? f.depoId}, tuketim_depo_id = ${g.tuketimDepoId ?? f.tuketimDepoId},
          planlanan_miktar = ${planlanan}, planlanan_baslangic = ${g.planlananBaslangic ?? f.planlananBaslangic}, planlanan_bitis = ${g.planlananBitis ?? f.planlananBitis},
          uretim_tarihi = ${uretimTarihi}, skt = ${skt}, lot_no = ${g.lotNo ?? f.lotNo}, birim_isletme_gideri = ${g.birimIsletmeGideri ?? f.birimIsletmeGideri},
          ek_gider = ${g.ekGider ?? f.ekGider}, personel = ${g.personel ?? f.personel}, aciklama = ${g.aciklama ?? f.aciklama}, guncelleme_zamani = now()
        WHERE id = ${id}`;
      if (g.planlananMiktar && g.planlananMiktar !== f.planlananMiktar) {
        const r = await receteOku(tx, firmaId, f.receteId);
        const ihtiyac = receteIhtiyaci({ miktar: r.miktar, satirlar: r.satirlar }, planlanan);
        for (const [i, s] of r.satirlar.entries()) {
          await tx`UPDATE erp.uretim_fis_satir SET planlanan = ${ihtiyac[i].miktar}, miktar = ${ihtiyac[i].miktar} WHERE fis_id = ${id} AND urun_id = ${s.urunId}`;
        }
      }
      for (const s of g.satirlar ?? []) await tx`UPDATE erp.uretim_fis_satir SET miktar = ${s.miktar} WHERE id = ${s.id} AND fis_id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_fis', kayitId: id, onceki: f, sonraki: g });
      return fisDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/fisler/:id/baslat`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (f.durum !== 'planlandi') throw new IsHatasi(409, 'gecersiz_durum', 'Yalnızca planlanan fiş üretime alınır.');
      await tx`UPDATE erp.uretim_fis SET durum = 'uretimde', baslama_zamani = now(), guncelleme_zamani = now() WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_fis', kayitId: id, sonraki: { durum: 'uretimde' } });
      return fisDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/fisler/:id/kayitlar`, async (istek, yanit) => {
    const { firmaId, id, yetki } = yaz(istek);
    const g = kayitGirdisi.parse(istek.body);
    const r = await app.baglamla(istek, async (tx) => ({ eklenen: await kayitEkle(tx, yetki, firmaId, id, g), fis: await fisDetay(tx, firmaId, id) }));
    return yanit.code(201).send(r);
  });
  app.delete(`${P}/fisler/:id/kayitlar/:kayitId`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    const { kayitId } = z.object({ kayitId: z.string().uuid() }).parse(istek.params);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (f.durum !== 'uretimde' && f.durum !== 'planlandi') throw new IsHatasi(409, 'gecersiz_durum', 'Tamamlanan fişin kaydı silinemez; önce üretimi geri alın.');
      const [k] = await tx`DELETE FROM erp.uretim_kayit WHERE id = ${kayitId} AND fis_id = ${id} RETURNING seri_no`;
      if (!k) throw bulunamadi('Üretim kaydı');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'uretim_kayit', kayitId, onceki: { fisId: id, seriNo: k.seri_no } });
      return fisDetay(tx, firmaId, id);
    });
  });
  /** Kaydı başka bir taşıyıcıya atar (ya da taşıyıcıdan çıkarır). */
  app.put(`${P}/fisler/:id/kayitlar/:kayitId`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    const { kayitId } = z.object({ kayitId: z.string().uuid() }).parse(istek.params);
    const { tasiyiciId } = z.object({ tasiyiciId: z.string().uuid().nullable() }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (f.durum !== 'uretimde' && f.durum !== 'planlandi') throw new IsHatasi(409, 'gecersiz_durum', 'Tamamlanan fişin kaydı taşınamaz; önce üretimi geri alın.');
      const [k] = await tx`SELECT id, miktar::float8 AS miktar, tasiyici_id AS "tasiyiciId" FROM erp.uretim_kayit WHERE id = ${kayitId} AND fis_id = ${id}`;
      if (!k) throw bulunamadi('Üretim kaydı');
      if (k.tasiyiciId === tasiyiciId) return fisDetay(tx, firmaId, id);
      if (!tasiyiciId && f.tasiyiciZorunlu) throw new IsHatasi(409, 'tasiyici_gerekli', 'Bu reçetede taşıyıcı zorunlu.');
      if (tasiyiciId) {
        const t = await tasiyiciDurumu(tx, id, tasiyiciId);
        if (!t) throw bulunamadi('Taşıyıcı');
        if (t.kapali) throw new IsHatasi(409, 'gecersiz_durum', 'Kapalı taşıyıcıya kayıt eklenemez; önce taşıyıcıyı açın.');
        const carpan = kgCarpani(f.birim);
        const h = tasiyiciSigmaHatasi(t, t, { adet: 1, kg: carpan ? k.miktar * carpan : undefined });
        if (h) throw new IsHatasi(409, 'tasiyici_dolu', h);
      }
      await tx`UPDATE erp.uretim_kayit SET tasiyici_id = ${tasiyiciId} WHERE id = ${kayitId}`;
      if (tasiyiciId) await doluysaKapat(tx, id, tasiyiciId);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_kayit', kayitId, onceki: { tasiyiciId: k.tasiyiciId }, sonraki: { tasiyiciId } });
      return fisDetay(tx, firmaId, id);
    });
  });
  app.post(`${P}/fisler/:id/kayitlar/:kayitId/basim`, async (istek) => {
    const { firmaId, id } = yaz(istek);
    const { kayitId } = z.object({ kayitId: z.string().uuid() }).parse(istek.params);
    return app.baglamla(istek, async (tx) => {
      const [k] = await tx`UPDATE erp.uretim_kayit SET basim_sayisi = basim_sayisi + 1 WHERE id = ${kayitId} AND fis_id = ${id} AND firma_id = ${firmaId} RETURNING basim_sayisi`;
      if (!k) throw bulunamadi('Üretim kaydı');
      return { basimSayisi: k.basim_sayisi as number };
    });
  });

  app.post(`${P}/fisler/:id/tasiyicilar`, async (istek, yanit) => {
    const { firmaId, id, yetki } = yaz(istek);
    const r = await app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Tamamlanan fişe taşıyıcı açılmaz.');
      const { tanimId } = z.object({ tanimId: uuidOps }).parse(istek.body ?? {});
      await tasiyiciAc(tx, yetki, firmaId, id, await uretimAyari(tx, firmaId), tanimId ?? f.tasiyiciTanimId ?? undefined);
      return fisDetay(tx, firmaId, id);
    });
    return yanit.code(201).send(r);
  });
  app.post(`${P}/fisler/:id/tasiyicilar/:tasiyiciId/kapat`, async (istek) => {
    const { firmaId, id } = yaz(istek);
    const { tasiyiciId } = z.object({ tasiyiciId: z.string().uuid() }).parse(istek.params);
    return app.baglamla(istek, async (tx) => {
      const [t] = await tx`UPDATE erp.uretim_tasiyici SET kapali = true WHERE id = ${tasiyiciId} AND fis_id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!t) throw bulunamadi('Taşıyıcı');
      return fisDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/fisler/:id/tasiyicilar/:tasiyiciId/ac`, async (istek) => {
    const { firmaId, id } = yaz(istek);
    const { tasiyiciId } = z.object({ tasiyiciId: z.string().uuid() }).parse(istek.params);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (!['planlandi', 'uretimde'].includes(f.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Tamamlanan fişin taşıyıcısı açılamaz.');
      const [t] = await tx`UPDATE erp.uretim_tasiyici SET kapali = false WHERE id = ${tasiyiciId} AND fis_id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!t) throw bulunamadi('Taşıyıcı');
      return fisDetay(tx, firmaId, id);
    });
  });

  // ------------------------------------------------------------ Taşıyıcı tanımları
  app.get(`${P}/tasiyici-tanimlari`, async (istek) => {
    const firmaId = oku(istek);
    const { hepsi } = z.object({ hepsi: z.string().optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM erp.uretim_tasiyici_tanim t
      WHERE t.firma_id = ${firmaId} ${hepsi ? tx`` : tx`AND t.aktif`} ORDER BY t.kod`);
  });
  const tanimOku = async (tx: TxSql, firmaId: string, id: string) => {
    const [t] = await tx`SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM erp.uretim_tasiyici_tanim t WHERE t.id = ${id} AND t.firma_id = ${firmaId}`;
    if (!t) throw bulunamadi('Taşıyıcı tanımı');
    return t;
  };
  app.post(`${P}/tasiyici-tanimlari`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = tanimGirdisi.parse(istek.body);
    const r = await app.baglamla(istek, async (tx) => {
      const [var_] = await tx`SELECT 1 FROM erp.uretim_tasiyici_tanim WHERE firma_id = ${firmaId} AND kod = ${g.kod}`;
      if (var_) throw new IsHatasi(409, 'cakisma', `${g.kod} kodlu taşıyıcı zaten var.`);
      const [x] = await tx`INSERT INTO erp.uretim_tasiyici_tanim (firma_id, kod, ad, tip, dara, kapasite_adet, kapasite_kg, aktif, aciklama)
        VALUES (${firmaId}, ${g.kod}, ${g.ad}, ${g.tip}, ${g.dara}, ${g.kapasiteAdet ?? null}, ${g.kapasiteKg ?? null}, ${g.aktif}, ${g.aciklama ?? null}) RETURNING id`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'uretim_tasiyici_tanim', kayitId: x.id, sonraki: g });
      return tanimOku(tx, firmaId, x.id);
    });
    return yanit.code(201).send(r);
  });
  app.put(`${P}/tasiyici-tanimlari/:id`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    const g = tanimGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const once = await tanimOku(tx, firmaId, id);
      const [var_] = await tx`SELECT 1 FROM erp.uretim_tasiyici_tanim WHERE firma_id = ${firmaId} AND kod = ${g.kod} AND id <> ${id}`;
      if (var_) throw new IsHatasi(409, 'cakisma', `${g.kod} kodlu taşıyıcı zaten var.`);
      await tx`UPDATE erp.uretim_tasiyici_tanim SET kod = ${g.kod}, ad = ${g.ad}, tip = ${g.tip}, dara = ${g.dara}, kapasite_adet = ${g.kapasiteAdet ?? null},
        kapasite_kg = ${g.kapasiteKg ?? null}, aktif = ${g.aktif}, aciklama = ${g.aciklama ?? null}, guncelleme_zamani = now() WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_tasiyici_tanim', kayitId: id, onceki: once, sonraki: g });
      return tanimOku(tx, firmaId, id);
    });
  });
  app.delete(`${P}/tasiyici-tanimlari/:id`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const once = await tanimOku(tx, firmaId, id);
      const [r] = await tx`SELECT count(*)::int AS n FROM erp.uretim_recete WHERE tasiyici_tanim_id = ${id}`;
      if (once.kullanimSayisi > 0 || r.n > 0) throw new IsHatasi(409, 'kullaniliyor', 'Bu taşıyıcı tanımı kullanılmış ya da reçeteye bağlı; silinemez, pasife alın.');
      await tx`DELETE FROM erp.uretim_tasiyici_tanim WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'uretim_tasiyici_tanim', kayitId: id, onceki: once });
      return { silindi: true };
    });
  });

  app.post(`${P}/fisler/:id/tamamla`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    const g = tamamlaGirdisi.parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const uyarilar = await tamamla(tx, yetki, firmaId, id, g);
      return { ...(await fisDetay(tx, firmaId, id)), uyarilar };
    });
  });

  /** Tamamlanan üretimi geri alır: hareketler ve muhasebe fişi silinir; mamul stokta kalmadıysa engellenir. */
  app.post(`${P}/fisler/:id/geri-al`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (f.durum !== 'tamamlandi') throw new IsHatasi(409, 'gecersiz_durum', 'Yalnızca tamamlanan üretim geri alınır.');
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${f.depoId + ':' + f.urunId}, 0))`;
      const [b] = await tx`SELECT coalesce(sum(yon * miktar), 0)::float8 AS m FROM erp.stok_hareket WHERE depo_id = ${f.depoId} AND urun_id = ${f.urunId}`;
      if (b.m + 1e-9 < f.uretilenMiktar) {
        throw new IsHatasi(409, 'yetersiz_stok', `Üretilen ${f.uretilenMiktar} ${f.birim} ${f.urunAdi} depoda yok (kalan ${b.m}); satılmış ya da kullanılmış üretim geri alınamaz.`);
      }
      const [w] = await tx`SELECT 1 FROM erp.wms_hareket h WHERE h.depo_id = ${f.depoId} AND h.urun_id = ${f.urunId} AND h.lot_no = ${f.lotNo} LIMIT 1`;
      if (w) throw new IsHatasi(409, 'gecersiz_durum', 'Bu lot depo yönetiminde lokasyona yerleştirilmiş; önce yerleştirmeyi geri alın.');
      await kaynakFisiniSil(tx, firmaId, 'uretim', id);
      await tx`DELETE FROM erp.stok_hareket WHERE uretim_fis_id = ${id}`;
      await tx`UPDATE erp.uretim_fis SET durum = 'uretimde', uretilen_miktar = 0, malzeme_maliyeti = NULL, gider_toplami = NULL, toplam_maliyet = NULL,
          birim_maliyet = NULL, tamamlanma_zamani = NULL, guncelleme_zamani = now() WHERE id = ${id}`;
      await tx`UPDATE erp.uretim_fis_satir SET birim_maliyet = NULL WHERE fis_id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_fis', kayitId: id, onceki: { durum: 'tamamlandi' }, sonraki: { durum: 'uretimde' }, olay: 'UretimGeriAlindi' });
      return fisDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/fisler/:id/iptal`, async (istek) => {
    const { firmaId, id, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const f = await fisGetir(tx, firmaId, id, true);
      if (f.durum === 'tamamlandi') throw new IsHatasi(409, 'gecersiz_durum', 'Tamamlanan üretim iptal edilemez; önce geri alın.');
      if (f.durum === 'iptal') throw new IsHatasi(409, 'gecersiz_durum', 'Fiş zaten iptal.');
      await tx`UPDATE erp.uretim_fis SET durum = 'iptal', guncelleme_zamani = now() WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'uretim_fis', kayitId: id, sonraki: { durum: 'iptal' } });
      return fisDetay(tx, firmaId, id);
    });
  });

  // ------------------------------------------------------------ Rapor ve izlenebilirlik
  app.get(`${P}/rapor`, async (istek) => {
    const firmaId = oku(istek);
    const q = z.object({ baslangic: tarihOps, bitis: tarihOps }).parse(istek.query);
    const bitis = q.bitis ?? bugunIst();
    const baslangic = q.baslangic ?? `${bitis.slice(0, 7)}-01`;
    return app.baglamla(istek, async (tx) => {
      const urunler = await tx`SELECT f.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim, count(*)::int AS "fisSayisi",
          sum(f.planlanan_miktar)::float8 AS planlanan, sum(f.uretilen_miktar)::float8 AS uretilen, sum(f.malzeme_maliyeti)::float8 AS malzeme,
          sum(f.gider_toplami)::float8 AS gider, sum(f.toplam_maliyet)::float8 AS toplam,
          CASE WHEN sum(f.uretilen_miktar) > 0 THEN (sum(f.toplam_maliyet) / sum(f.uretilen_miktar))::float8 END AS "birimMaliyet",
          (SELECT count(*) FROM erp.uretim_kayit k JOIN erp.uretim_fis x ON x.id = k.fis_id WHERE x.urun_id = f.urun_id AND x.firma_id = ${firmaId}
             AND x.durum = 'tamamlandi' AND x.tarih BETWEEN ${baslangic} AND ${bitis})::int AS "etiketSayisi"
        FROM erp.uretim_fis f JOIN erp.urun u ON u.id = f.urun_id
        WHERE f.firma_id = ${firmaId} AND f.durum = 'tamamlandi' AND f.tarih BETWEEN ${baslangic} AND ${bitis}
        GROUP BY f.urun_id, u.kod, u.ad, u.birim ORDER BY sum(f.toplam_maliyet) DESC NULLS LAST`;
      const tuketim = await tx`SELECT s.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim,
          sum(s.planlanan * CASE WHEN s.sabit OR f.planlanan_miktar = 0 THEN 1 ELSE f.uretilen_miktar / f.planlanan_miktar END)::float8 AS beklenen,
          sum(s.miktar)::float8 AS miktar, sum(s.miktar * coalesce(s.birim_maliyet, 0))::float8 AS tutar
        FROM erp.uretim_fis_satir s JOIN erp.uretim_fis f ON f.id = s.fis_id JOIN erp.urun u ON u.id = s.urun_id
        WHERE f.firma_id = ${firmaId} AND f.durum = 'tamamlandi' AND f.tarih BETWEEN ${baslangic} AND ${bitis}
        GROUP BY s.urun_id, u.kod, u.ad, u.birim ORDER BY sum(s.miktar * coalesce(s.birim_maliyet, 0)) DESC`;
      const [d] = await tx`SELECT count(*) FILTER (WHERE durum = 'planlandi')::int AS planlandi, count(*) FILTER (WHERE durum = 'uretimde')::int AS uretimde,
          count(*) FILTER (WHERE durum = 'tamamlandi' AND tarih BETWEEN ${baslangic} AND ${bitis})::int AS tamamlandi
        FROM erp.uretim_fis WHERE firma_id = ${firmaId}`;
      return { baslangic, bitis, durumlar: d, urunler, tuketim: tuketim.map((t) => ({ ...t, sapma: Math.round((t.miktar - t.beklenen) * 10000) / 10000 })) };
    });
  });

  /** Lot, seri no ya da okutulan GS1 karekodundan üretimi bulur: fiş, kayıt, tüketilen malzeme lotları. */
  app.get(`${P}/izlenebilirlik`, async (istek) => {
    const firmaId = oku(istek);
    const { kod } = z.object({ kod: z.string().trim().min(1).max(500) }).parse(istek.query);
    const gs1 = gs1Coz(kod);
    const seri = gs1?.seri ?? kod;
    const lot = gs1?.lot ?? kod;
    return app.baglamla(istek, async (tx) => {
      const [k] = await tx`SELECT id, fis_id FROM erp.uretim_kayit WHERE firma_id = ${firmaId} AND (seri_no = ${seri} OR karekod = ${kod}) LIMIT 1`;
      const [f] = k ? [{ id: k.fis_id }] : await tx`SELECT id FROM erp.uretim_fis WHERE firma_id = ${firmaId} AND (lot_no = ${lot} OR no = ${kod}) ORDER BY tarih DESC LIMIT 1`;
      if (!f) return { bulundu: false, kod };
      const fis = await fisDetay(tx, firmaId, f.id) as Awaited<ReturnType<typeof fisDetay>> & { urunId: string; lotNo: string };
      const sonraki = await tx`SELECT h.tur, h.yon, h.miktar::float8 AS miktar, h.tarih, h.belge_no AS "belgeNo", d.ad AS "depoAdi"
        FROM erp.stok_hareket h JOIN erp.depo d ON d.id = h.depo_id
        WHERE h.firma_id = ${firmaId} AND h.urun_id = ${fis.urunId} AND h.lot_no = ${fis.lotNo} AND (h.uretim_fis_id IS DISTINCT FROM ${f.id})
        ORDER BY h.tarih`;
      return { bulundu: true, kod, kayitId: k?.id ?? null, fis, sonrakiHareketler: sonraki };
    });
  });
}
