/**
 * Muhasebe: hesap planı, bağlantı kodları, genel bağlantılar, muhasebe fişleri, mizan ve
 * evrakların muhasebeleştirilmesi. Fatura, finans evrakı, stok evrakı ve cari hareket kaydedilince
 * (ayar açıksa) fiş aynı transaction içinde oluşur; hesabı eksik olanlar "bekleyen" listesinde kalır.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  BAGLANTI_ROLLERI, FINANS_EVRAK_TURLERI, HESAP_KODU_DESENI, HesapCozucu, MUH_FIS_TURLERI, VARSAYILAN_MUHASEBE_AYARI,
  cariHareketFisi, faturaFisi, finansFisi, fisHatasi, hesapKoduKarsilastir, mizanHesapla, muhFisNo, satirlariBirlestir,
  standartHesapPlani, stokFisi, ustKod, bordroToplami, ikFisi, uretimFisi, type BordroSonucu, type IkFisTuru,
  type CariMuh, type FaturaMuh, type FinansEvrakTuru, type FisTaslagi, type MuhBaglanti, type MuhFisTuru, type MuhHesap, type MuhKaynakTuru,
  type MuhasebeAyari,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const tarihAlani = z.preprocess(bos, z.string().date().optional());
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const KAYNAK_TURLERI = ['fatura', 'finans', 'stok', 'cari', 'ik', 'uretim'] as const;

// ------------------------------------------------------------------ Ortak yükleyiciler

export async function muhasebeAyari(tx: TxSql, firmaId: string): Promise<MuhasebeAyari> {
  const [a] = await tx`SELECT otomatik, cari_hesap_ac, hesaplar, kdv FROM erp.muhasebe_ayar WHERE firma_id = ${firmaId}`;
  const v = VARSAYILAN_MUHASEBE_AYARI;
  if (!a) return structuredClone(v);
  return {
    otomatik: a.otomatik, cariHesapAc: a.cari_hesap_ac,
    hesaplar: { ...v.hesaplar, ...a.hesaplar },
    kdv: Object.fromEntries(Object.entries(v.kdv).map(([k, x]) => [k, { ...x, ...(a.kdv?.[k] ?? {}) }])),
  };
}

async function cozucuKur(tx: TxSql, firmaId: string) {
  const hesaplar = new Map((await tx`SELECT kod, ad, bakiye_turu AS "bakiyeTuru", aktif FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId}`)
    .map((h) => [h.kod as string, h as unknown as MuhHesap]));
  const baglantilar = new Map((await tx`SELECT id, tur, kod, ad, hesaplar FROM erp.muhasebe_baglanti WHERE firma_id = ${firmaId}`)
    .map((b) => [b.id as string, b as unknown as MuhBaglanti]));
  const ayar = await muhasebeAyari(tx, firmaId);
  return { ayar, yeni: () => new HesapCozucu(hesaplar, ayar, baglantilar) };
}
type Kurulum = Awaited<ReturnType<typeof cozucuKur>>;

const CARI_MUH = `c.id, c.kod, c.unvan, c.tur, c.muhasebe_kodu AS "muhasebeKodu", c.muh_baglanti_id AS "baglantiId"`;
const URUN_MUH = `u.id, u.kod, u.ad, u.muhasebe_kodu AS "muhasebeKodu", u.muh_baglanti_id AS "baglantiId"`;

interface KaynakOzeti { kaynakTur: MuhKaynakTuru; kaynakId: string; no: string; tarih: string; aciklama: string; tutar: number }

/** Kaynak evrakı okuyup fiş taslağına çevirir. */
async function kaynakTaslagi(tx: TxSql, firmaId: string, tur: MuhKaynakTuru, id: string, k: Kurulum): Promise<{ ozet: KaynakOzeti; taslak: FisTaslagi } | undefined> {
  const c = k.yeni();
  if (tur === 'fatura') {
    const [f] = await tx`SELECT fa.id, fa.yon, CASE WHEN fa.tip = 'IADE' THEN 'IADE' ELSE 'SATIS' END AS tip, fa.no,
      fa.evrak_turu AS "evrakTuru", fa.tevkifat_orani::float8 AS "tevkifatOrani", fa.tarih::text, fa.genel_toplam::float8 AS tutar, fa.durum, row_to_json(x) AS cari
      FROM erp.fatura fa JOIN LATERAL (SELECT ${tx.unsafe(CARI_MUH)} FROM erp.cari c WHERE c.id = fa.cari_id) x ON true
      WHERE fa.id = ${id} AND fa.firma_id = ${firmaId}`;
    if (!f) return undefined;
    const satirlar = await tx`SELECT fs.tutar::float8 AS tutar, fs.kdv_orani AS "kdvOrani", row_to_json(x) AS urun
      FROM erp.fatura_satir fs JOIN LATERAL (SELECT ${tx.unsafe(URUN_MUH)} FROM erp.urun u WHERE u.id = fs.urun_id) x ON true
      WHERE fs.fatura_id = ${id} ORDER BY fs.sira`;
    const taslak = faturaFisi({ ...(f as never as FaturaMuh), cari: f.cari as CariMuh, satirlar: satirlar as never }, c);
    return { ozet: { kaynakTur: tur, kaynakId: id, no: f.no, tarih: f.tarih, aciklama: taslak.aciklama, tutar: f.tutar }, taslak };
  }
  if (tur === 'finans') {
    const [e] = await tx`SELECT id, tur, no, tarih::text, aciklama FROM erp.finans_evrak WHERE id = ${id} AND firma_id = ${firmaId}`;
    if (!e) return undefined;
    const satirlar = await tx`SELECT s.borc::float8, s.alacak::float8, s.aciklama,
        CASE WHEN h.id IS NULL THEN NULL ELSE json_build_object('id', h.id, 'tur', h.tur, 'ad', h.ad, 'muhasebeKodu', h.muhasebe_kodu) END AS hesap,
        CASE WHEN c.id IS NULL THEN NULL ELSE json_build_object('id', c.id, 'kod', c.kod, 'unvan', c.unvan, 'tur', c.tur,
          'muhasebeKodu', c.muhasebe_kodu, 'baglantiId', c.muh_baglanti_id) END AS cari,
        CASE WHEN k.id IS NULL THEN NULL ELSE json_build_object('yon', k.yon, 'no', k.no) END AS cek
      FROM erp.finans_satir s LEFT JOIN erp.finans_hesap h ON h.id = s.hesap_id LEFT JOIN erp.cari c ON c.id = s.cari_id
      LEFT JOIN erp.cek_senet k ON k.id = s.cek_id WHERE s.evrak_id = ${id} ORDER BY s.sira`;
    const ad = FINANS_EVRAK_TURLERI[e.tur as FinansEvrakTuru].ad;
    const taslak = finansFisi({ ...e, satirlar } as never, c, ad);
    const tutar = satirlar.reduce((t, s) => t + s.borc, 0);
    return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: taslak.aciklama, tutar }, taslak };
  }
  if (tur === 'stok') {
    const [e] = await tx`SELECT id, tur, no, tarih::text FROM erp.stok_evrak WHERE id = ${id} AND firma_id = ${firmaId}`;
    if (!e) return undefined;
    const satirlar = await tx`SELECT h.yon, h.miktar::float8, coalesce(h.birim_maliyet, 0)::float8 AS "birimMaliyet", row_to_json(x) AS urun
      FROM erp.stok_hareket h JOIN LATERAL (SELECT ${tx.unsafe(URUN_MUH)} FROM erp.urun u WHERE u.id = h.urun_id) x ON true
      WHERE h.evrak_id = ${id} ${e.tur === 'transfer' ? tx`AND h.yon = -1` : tx``} ORDER BY h.olusturma_zamani, h.id`;
    const taslak = stokFisi({ ...e, satirlar } as never, c);
    const tutar = Math.round(satirlar.reduce((t, s) => t + s.miktar * s.birimMaliyet, 0) * 100) / 100;
    return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: taslak.aciklama, tutar }, taslak };
  }
  if (tur === 'ik') {
    const [e] = await tx`SELECT f.id, f.tur, f.no, f.tarih::text, f.tutar::float8 AS tutar, f.odeme_hesabi AS "odemeHesabi", b.donem, b.id AS "bordroId"
      FROM erp.ik_fis f JOIN erp.ik_bordro b ON b.id = f.bordro_id WHERE f.id = ${id} AND f.firma_id = ${firmaId}`;
    if (!e) return undefined;
    const satirlar = await tx`SELECT sonuc FROM erp.ik_bordro_satir WHERE bordro_id = ${e.bordroId}`;
    const taslak = ikFisi({ tur: e.tur as IkFisTuru, no: e.no, tarih: e.tarih, donem: e.donem, odemeHesabi: e.odemeHesabi ?? undefined,
      toplam: bordroToplami(satirlar.map((s) => s.sonuc as BordroSonucu)) }, c);
    return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: taslak.aciklama, tutar: e.tutar }, taslak };
  }
  if (tur === 'uretim') {
    const [e] = await tx`SELECT f.id, f.no, f.tarih::text, f.uretilen_miktar::float8 AS uretilen, coalesce(f.gider_toplami, 0)::float8 AS gider,
        coalesce(f.toplam_maliyet, 0)::float8 AS tutar, f.durum, row_to_json(x) AS urun
      FROM erp.uretim_fis f JOIN LATERAL (SELECT ${tx.unsafe(URUN_MUH)} FROM erp.urun u WHERE u.id = f.urun_id) x ON true
      WHERE f.id = ${id} AND f.firma_id = ${firmaId}`;
    if (!e || e.durum !== 'tamamlandi') return undefined;
    const satirlar = await tx`SELECT s.miktar::float8, coalesce(s.birim_maliyet, 0)::float8 AS "birimMaliyet", row_to_json(x) AS urun
      FROM erp.uretim_fis_satir s JOIN LATERAL (SELECT ${tx.unsafe(URUN_MUH)} FROM erp.urun u WHERE u.id = s.urun_id) x ON true
      WHERE s.fis_id = ${id} ORDER BY s.sira`;
    const taslak = uretimFisi({ no: e.no, tarih: e.tarih, mamul: { urun: e.urun as never, miktar: e.uretilen }, tuketim: satirlar as never, gider: e.gider }, c);
    return { ozet: { kaynakTur: tur, kaynakId: id, no: e.no, tarih: e.tarih, aciklama: taslak.aciklama, tutar: e.tutar }, taslak };
  }
  const [h] = await tx`SELECT h.id, h.belge_turu AS "belgeTuru", h.belge_no AS "belgeNo", h.tarih::text, h.aciklama, h.borc::float8, h.alacak::float8,
      row_to_json(x) AS cari
    FROM erp.cari_hareket h JOIN LATERAL (SELECT ${tx.unsafe(CARI_MUH)} FROM erp.cari c WHERE c.id = h.cari_id) x ON true
    WHERE h.id = ${id} AND h.firma_id = ${firmaId} AND h.fatura_id IS NULL AND h.finans_evrak_id IS NULL`;
  if (!h) return undefined;
  const taslak = cariHareketFisi(h as never, c);
  return { ozet: { kaynakTur: tur, kaynakId: id, no: h.belgeNo ?? '', tarih: h.tarih, aciklama: taslak.aciklama, tutar: h.borc || h.alacak }, taslak };
}

async function fisNumarasi(tx: TxSql, firmaId: string, tur: MuhFisTuru, tarih: string) {
  const yil = Number(tarih.slice(0, 4));
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`muhfis:${firmaId}:${tur}:${yil}`}))`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.muhasebe_fis
    WHERE firma_id = ${firmaId} AND tur = ${tur} AND extract(year FROM tarih) = ${yil}`;
  return { sira: sira as number, no: muhFisNo(tur, yil, sira) };
}

/** Taslağı fiş olarak yazar; gerekiyorsa cariye özel hesap açar ve cari kartına bağlar. */
async function fisYaz(tx: TxSql, yetki: Yetki, firmaId: string, t: FisTaslagi, kaynak?: { tur: MuhKaynakTuru; id: string; no: string }) {
  for (const y of t.yeniHesaplar) {
    await tx`INSERT INTO erp.muhasebe_hesap (firma_id, kod, ad, bakiye_turu) VALUES (${firmaId}, ${y.kod}, ${y.ad}, ${y.bakiyeTuru})
      ON CONFLICT (firma_id, kod) DO NOTHING`;
    await tx`UPDATE erp.cari SET muhasebe_kodu = ${y.kod} WHERE id = ${y.cariId} AND muhasebe_kodu IS NULL`;
  }
  const { sira, no } = await fisNumarasi(tx, firmaId, t.tur, t.tarih);
  const toplam = Math.round(t.satirlar.reduce((x, s) => x + s.borc, 0) * 100) / 100;
  const [f] = await tx`INSERT INTO erp.muhasebe_fis (firma_id, tur, sira, no, tarih, aciklama, kaynak_tur, kaynak_id, kaynak_no, borc, alacak, olusturan)
    VALUES (${firmaId}, ${t.tur}, ${sira}, ${no}, ${t.tarih}, ${t.aciklama.slice(0, 500)}, ${kaynak?.tur ?? null}, ${kaynak?.id ?? null},
            ${kaynak?.no ?? null}, ${toplam}, ${toplam}, ${yetki.kullaniciId})
    RETURNING id, no`;
  await tx`INSERT INTO erp.muhasebe_fis_satir ${tx(t.satirlar.map((s, i) => ({
    fis_id: f.id, firma_id: firmaId, sira: i + 1, hesap_kodu: s.hesapKodu, aciklama: s.aciklama?.slice(0, 500) ?? null, borc: s.borc, alacak: s.alacak,
  })))}`;
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'muhasebe_fis', kayitId: f.id,
    sonraki: { no, tur: t.tur, kaynak, tutar: toplam }, olay: 'MuhasebeFisiOlustu' });
  return f as { id: string; no: string };
}

/** Kaynağı muhasebeleştirir. Döner: oluşan fiş, ya da hatalar / gerekmez. */
async function kaynagiMuhasebelestir(tx: TxSql, yetki: Yetki, firmaId: string, tur: MuhKaynakTuru, id: string, k?: Kurulum) {
  const [var_] = await tx`SELECT id, no FROM erp.muhasebe_fis WHERE firma_id = ${firmaId} AND kaynak_tur = ${tur} AND kaynak_id = ${id}`;
  if (var_) return { fis: var_ as { id: string; no: string }, hatalar: [] as string[] };
  const r = await kaynakTaslagi(tx, firmaId, tur, id, k ?? await cozucuKur(tx, firmaId));
  if (!r) throw bulunamadi('Evrak');
  if (r.taslak.gerekmez) return { gerekmez: true, hatalar: [] as string[] };
  if (r.taslak.hatalar.length) return { hatalar: r.taslak.hatalar };
  return { fis: await fisYaz(tx, yetki, firmaId, r.taslak, { tur, id, no: r.ozet.no }), hatalar: [] as string[] };
}

/**
 * Evrak kaydedilirken çağrılır: firma ayarında otomatik muhasebeleştirme açıksa fişi oluşturur.
 * Hesabı eksik evrak kaydı engellenmez; "Evrak muhasebeleştirme" ekranında bekler.
 */
export async function otomatikMuhasebe(tx: TxSql, yetki: Yetki, firmaId: string, tur: MuhKaynakTuru, id: string): Promise<void> {
  const k = await cozucuKur(tx, firmaId);
  if (!k.ayar.otomatik) return;
  const [plan] = await tx`SELECT 1 FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} LIMIT 1`;
  if (!plan) return;
  await tx.savepoint(async (sp) => { await kaynagiMuhasebelestir(sp as unknown as TxSql, yetki, firmaId, tur, id, k); }).catch(() => undefined);
}

/** Evrak değişince/silinince eski fişi kaldırır (yeniden muhasebeleştirmek için). */
export async function kaynakFisiniSil(tx: TxSql, firmaId: string, tur: MuhKaynakTuru, id: string): Promise<void> {
  await tx`DELETE FROM erp.muhasebe_fis WHERE firma_id = ${firmaId} AND kaynak_tur = ${tur} AND kaynak_id = ${id}`;
}

/** Fişi olmayan kaynaklar. */
async function bekleyenKaynaklar(tx: TxSql, firmaId: string, f: { tur?: MuhKaynakTuru; baslangic?: string; bitis?: string }) {
  const tarih = (alan: string) => tx`${f.baslangic ? tx`AND ${tx(alan)} >= ${f.baslangic}` : tx``} ${f.bitis ? tx`AND ${tx(alan)} <= ${f.bitis}` : tx``}`;
  const yok = (tur: string, alan: string) => tx`NOT EXISTS (SELECT 1 FROM erp.muhasebe_fis m WHERE m.firma_id = ${firmaId} AND m.kaynak_tur = ${tur} AND m.kaynak_id = ${tx(alan)})`;
  const r: { tur: MuhKaynakTuru; id: string; tarih: string }[] = [];
  if (!f.tur || f.tur === 'fatura') r.push(...(await tx`SELECT 'fatura' AS tur, id, tarih::text FROM erp.fatura x WHERE firma_id = ${firmaId} AND durum <> 'iptal' AND ${yok('fatura', 'x.id')} ${tarih('x.tarih')}`) as never[]);
  if (!f.tur || f.tur === 'finans') r.push(...(await tx`SELECT 'finans' AS tur, id, tarih::text FROM erp.finans_evrak x WHERE firma_id = ${firmaId} AND ${yok('finans', 'x.id')} ${tarih('x.tarih')}`) as never[]);
  if (!f.tur || f.tur === 'stok') r.push(...(await tx`SELECT 'stok' AS tur, id, tarih::text FROM erp.stok_evrak x WHERE firma_id = ${firmaId} AND tur <> 'transfer' AND ${yok('stok', 'x.id')} ${tarih('x.tarih')}`) as never[]);
  if (!f.tur || f.tur === 'cari') r.push(...(await tx`SELECT 'cari' AS tur, id, tarih::text FROM erp.cari_hareket x WHERE firma_id = ${firmaId} AND fatura_id IS NULL AND finans_evrak_id IS NULL AND ${yok('cari', 'x.id')} ${tarih('x.tarih')}`) as never[]);
  if (!f.tur || f.tur === 'ik') r.push(...(await tx`SELECT 'ik' AS tur, id, tarih::text FROM erp.ik_fis x WHERE firma_id = ${firmaId} AND ${yok('ik', 'x.id')} ${tarih('x.tarih')}`) as never[]);
  if (!f.tur || f.tur === 'uretim') r.push(...(await tx`SELECT 'uretim' AS tur, id, tarih::text FROM erp.uretim_fis x WHERE firma_id = ${firmaId} AND durum = 'tamamlandi' AND ${yok('uretim', 'x.id')} ${tarih('x.tarih')}`) as never[]);
  return r.sort((a, b) => a.tarih.localeCompare(b.tarih));
}

// ------------------------------------------------------------------ Girdiler

const hesapGirdisi = z.object({
  kod: z.string().trim().regex(HESAP_KODU_DESENI, 'Hesap kodu 3 haneli ana hesap ve noktayla ayrılmış kırılımlardan oluşmalı (ör. 120.01.001)'),
  ad: z.string().trim().min(2).max(200),
  bakiyeTuru: z.enum(['borclu', 'alacakli', 'serbest']).default('serbest'),
  aktif: z.boolean().default(true),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
});
const baglantiGirdisi = z.object({
  tur: z.enum(['stok', 'cari', 'finans']),
  kod: z.string().trim().min(1).max(30),
  ad: z.string().trim().min(2).max(120),
  hesaplar: z.record(z.string().trim().max(60)).default({}),
  aktif: z.boolean().default(true),
});
const ayarGirdisi = z.object({
  otomatik: z.boolean(),
  cariHesapAc: z.boolean(),
  hesaplar: z.record(z.string().trim().max(60)),
  kdv: z.record(z.record(z.string().trim().max(60))),
});
const fisGirdisi = z.object({
  tur: z.enum(['acilis', 'mahsup', 'tahsil', 'tediye', 'kapanis']),
  tarih: tarihAlani,
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  satirlar: z.array(z.object({
    hesapKodu: z.string().trim().min(3),
    aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
    borc: z.coerce.number().nonnegative().default(0),
    alacak: z.coerce.number().nonnegative().default(0),
  })).min(2).max(500),
});

/** Ayar ve bağlantılarda kullanılan kodlar hesap planında olmalı. */
async function kodlariDenetle(tx: TxSql, firmaId: string, kodlar: string[]) {
  const dolu = [...new Set(kodlar.filter(Boolean))];
  if (!dolu.length) return;
  const var_ = new Set((await tx`SELECT kod FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod = ANY(${dolu})`).map((r) => r.kod as string));
  const eksik = dolu.filter((k) => !var_.has(k));
  if (eksik.length) throw new IsHatasi(400, 'gecersiz_girdi', `Hesap planında olmayan kod: ${eksik.join(', ')}`);
}

/** Kart (cari, ürün, kasa/banka) kaydında muhasebe hesabını denetler: planda olmalı ve muavin olmalı. */
export async function kartHesabiDenetle(tx: TxSql, firmaId: string, kod: string | undefined | null) {
  if (!kod) return;
  const [h] = await tx`SELECT kod, ad, EXISTS (SELECT 1 FROM erp.muhasebe_hesap a WHERE a.firma_id = ${firmaId} AND a.kod LIKE ${kod + '.%'}) AS ust
    FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod = ${kod}`;
  if (!h) throw new IsHatasi(400, 'gecersiz_girdi', `${kod} hesap planında yok.`);
  if (h.ust) throw new IsHatasi(400, 'gecersiz_girdi', `${kod} ${h.ad} ana hesap; hareket görebilen alt hesap seçin.`);
}

// ------------------------------------------------------------------ Rotalar

export async function muhasebeRotalari(app: FastifyInstance): Promise<void> {
  // ---- Hesap planı
  app.get('/firmalar/:firmaId/muhasebe/hesaplar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    return app.baglamla(istek, async (tx) => {
      const hesaplar = await tx`SELECT h.id, h.kod, h.ad, h.bakiye_turu AS "bakiyeTuru", h.aktif, h.aciklama FROM erp.muhasebe_hesap h WHERE h.firma_id = ${firmaId}`;
      const toplam = new Map((await tx`SELECT hesap_kodu, borc::float8, alacak::float8 FROM erp.muhasebe_bakiye WHERE firma_id = ${firmaId}`)
        .map((r) => [r.hesap_kodu as string, { borc: r.borc as number, alacak: r.alacak as number }]));
      const mizan = new Map(mizanHesapla(hesaplar as never, toplam).map((m) => [m.kod, m]));
      const ustler = new Set(hesaplar.map((h) => ustKod(h.kod)).filter(Boolean));
      return hesaplar.sort((a, b) => hesapKoduKarsilastir(a.kod, b.kod)).map((h) => {
        const m = mizan.get(h.kod);
        return { ...h, seviye: h.kod.split('.').length, altVar: ustler.has(h.kod), borc: m?.borc ?? 0, alacak: m?.alacak ?? 0, bakiye: (m?.borc ?? 0) - (m?.alacak ?? 0) };
      });
    });
  });

  app.post('/firmalar/:firmaId/muhasebe/hesaplar', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    const g = hesapGirdisi.parse(istek.body);
    return yanit.status(201).send(await app.baglamla(istek, async (tx) => {
      const [var_] = await tx`SELECT 1 FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod = ${g.kod}`;
      if (var_) throw new IsHatasi(409, 'kod_var', `${g.kod} kodlu hesap zaten var.`);
      const ust = ustKod(g.kod);
      if (ust) {
        const [u] = await tx`SELECT kod, ad FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod = ${ust}`;
        if (!u) throw new IsHatasi(400, 'gecersiz_girdi', `Önce üst hesap ${ust} açılmalı.`);
        const [h] = await tx`SELECT count(*)::int AS n FROM erp.muhasebe_fis_satir WHERE firma_id = ${firmaId} AND hesap_kodu = ${ust}`;
        if (h.n) throw new IsHatasi(409, 'hareket_var', `${ust} ${u.ad} hesabında ${h.n} hareket var; hareketli hesaba alt hesap açılamaz.`);
      }
      const [h] = await tx`INSERT INTO erp.muhasebe_hesap (firma_id, kod, ad, bakiye_turu, aktif, aciklama)
        VALUES (${firmaId}, ${g.kod}, ${g.ad}, ${g.bakiyeTuru}, ${g.aktif}, ${g.aciklama ?? null}) RETURNING id, kod, ad`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'muhasebe_hesap', kayitId: h.id, sonraki: g });
      return h;
    }));
  });

  app.put('/firmalar/:firmaId/muhasebe/hesaplar/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    const g = hesapGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [o] = await tx`SELECT id, kod, ad, bakiye_turu, aktif, aciklama FROM erp.muhasebe_hesap WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!o) throw bulunamadi('Hesap');
      if (o.kod !== g.kod) {
        const [alt] = await tx`SELECT 1 FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod LIKE ${o.kod + '.%'} LIMIT 1`;
        if (alt) throw new IsHatasi(409, 'alt_hesap_var', 'Alt hesabı olan hesabın kodu değiştirilemez.');
        const [h] = await tx`SELECT 1 FROM erp.muhasebe_fis_satir WHERE firma_id = ${firmaId} AND hesap_kodu = ${o.kod} LIMIT 1`;
        if (h) throw new IsHatasi(409, 'hareket_var', 'Hareketi olan hesabın kodu değiştirilemez.');
        const ust = ustKod(g.kod);
        if (ust && !(await tx`SELECT 1 FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod = ${ust}`).length) throw new IsHatasi(400, 'gecersiz_girdi', `Önce üst hesap ${ust} açılmalı.`);
      }
      await tx`UPDATE erp.muhasebe_hesap SET kod = ${g.kod}, ad = ${g.ad}, bakiye_turu = ${g.bakiyeTuru}, aktif = ${g.aktif}, aciklama = ${g.aciklama ?? null} WHERE id = ${id}`;
      if (o.kod !== g.kod) {
        for (const t of ['cari', 'urun', 'finans_hesap']) await tx`UPDATE ${tx('erp.' + t)} SET muhasebe_kodu = ${g.kod} WHERE firma_id = ${firmaId} AND muhasebe_kodu = ${o.kod}`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'muhasebe_hesap', kayitId: id, onceki: o, sonraki: g });
      return { id, ...g };
    });
  });

  app.delete('/firmalar/:firmaId/muhasebe/hesaplar/:id', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    await app.baglamla(istek, async (tx) => {
      const [o] = await tx`SELECT id, kod, ad FROM erp.muhasebe_hesap WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!o) throw bulunamadi('Hesap');
      const [alt] = await tx`SELECT 1 FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId} AND kod LIKE ${o.kod + '.%'} LIMIT 1`;
      if (alt) throw new IsHatasi(409, 'alt_hesap_var', `${o.kod} hesabının alt hesapları var; önce onları silin.`);
      const [h] = await tx`SELECT 1 FROM erp.muhasebe_fis_satir WHERE firma_id = ${firmaId} AND hesap_kodu = ${o.kod} LIMIT 1`;
      if (h) throw new IsHatasi(409, 'hareket_var', `${o.kod} hesabının hareketleri var; silinemez, pasife alınabilir.`);
      for (const t of ['cari', 'urun', 'finans_hesap']) await tx`UPDATE ${tx('erp.' + t)} SET muhasebe_kodu = NULL WHERE firma_id = ${firmaId} AND muhasebe_kodu = ${o.kod}`;
      await tx`DELETE FROM erp.muhasebe_hesap WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'muhasebe_hesap', kayitId: id, onceki: o });
    });
    return yanit.status(204).send();
  });

  /** Tekdüzen hesap planına uygun başlangıç planı: olmayan kodlar eklenir, var olanlara dokunulmaz. */
  app.post('/firmalar/:firmaId/muhasebe/hesaplar/standart', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    return app.baglamla(istek, async (tx) => {
      const mevcut = new Set((await tx`SELECT kod FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId}`).map((r) => r.kod as string));
      const yeni = standartHesapPlani().filter((h) => !mevcut.has(h.kod));
      if (yeni.length) await tx`INSERT INTO erp.muhasebe_hesap ${tx(yeni.map((h) => ({ firma_id: firmaId, kod: h.kod, ad: h.ad, bakiye_turu: h.bakiyeTuru })))}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'muhasebe_hesap', kayitId: firmaId, sonraki: { standartPlan: yeni.length } });
      return { eklenen: yeni.length };
    });
  });

  /** Hesap ekstresi (muavin defter): ana hesapta alt hesapların hareketleri de gelir. */
  app.get('/firmalar/:firmaId/muhasebe/hareketler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    const q = z.object({ kod: z.preprocess(bos, z.string().optional()), baslangic: tarihAlani, bitis: tarihAlani, ara: z.preprocess(bos, z.string().optional()) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const kosul = tx`s.firma_id = ${firmaId} ${q.kod ? tx`AND (s.hesap_kodu = ${q.kod} OR s.hesap_kodu LIKE ${q.kod + '.%'})` : tx``}`;
      const [devir] = q.baslangic ? await tx`SELECT coalesce(sum(s.borc), 0)::float8 AS borc, coalesce(sum(s.alacak), 0)::float8 AS alacak
        FROM erp.muhasebe_fis_satir s JOIN erp.muhasebe_fis f ON f.id = s.fis_id WHERE ${kosul} AND f.tarih < ${q.baslangic}` : [{ borc: 0, alacak: 0 }];
      const satirlar = await tx`SELECT s.id, f.id AS "fisId", f.no AS "fisNo", f.tur AS "fisTuru", f.tarih::text, s.hesap_kodu AS "hesapKodu", h.ad AS "hesapAdi",
          s.aciklama, s.borc::float8, s.alacak::float8, f.kaynak_tur AS "kaynakTur", f.kaynak_id AS "kaynakId", f.kaynak_no AS "kaynakNo"
        FROM erp.muhasebe_fis_satir s JOIN erp.muhasebe_fis f ON f.id = s.fis_id
        JOIN erp.muhasebe_hesap h ON h.firma_id = s.firma_id AND h.kod = s.hesap_kodu
        WHERE ${kosul} ${q.baslangic ? tx`AND f.tarih >= ${q.baslangic}` : tx``} ${q.bitis ? tx`AND f.tarih <= ${q.bitis}` : tx``}
          ${q.ara ? tx`AND (s.aciklama ILIKE ${'%' + q.ara + '%'} OR f.no ILIKE ${'%' + q.ara + '%'} OR h.ad ILIKE ${'%' + q.ara + '%'})` : tx``}
        ORDER BY f.tarih, f.olusturma_zamani, s.sira`;
      let bakiye = devir.borc - devir.alacak;
      return { devir: Math.round(bakiye * 100) / 100, satirlar: satirlar.map((s) => ({ ...s, bakiye: Math.round((bakiye += s.borc - s.alacak) * 100) / 100 })) };
    });
  });

  app.get('/firmalar/:firmaId/muhasebe/mizan', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    const q = z.object({ baslangic: tarihAlani, bitis: tarihAlani, seviye: z.coerce.number().int().min(0).max(6).default(0),
      hareketsiz: z.preprocess((v) => v === 'true' || v === '1', z.boolean()).default(false) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const hesaplar = await tx`SELECT kod, ad, bakiye_turu AS "bakiyeTuru" FROM erp.muhasebe_hesap WHERE firma_id = ${firmaId}`;
      const t = await tx`SELECT s.hesap_kodu, sum(s.borc)::float8 AS borc, sum(s.alacak)::float8 AS alacak
        FROM erp.muhasebe_fis_satir s JOIN erp.muhasebe_fis f ON f.id = s.fis_id
        WHERE s.firma_id = ${firmaId} ${q.baslangic ? tx`AND f.tarih >= ${q.baslangic}` : tx``} ${q.bitis ? tx`AND f.tarih <= ${q.bitis}` : tx``}
        GROUP BY s.hesap_kodu`;
      return mizanHesapla(hesaplar as never, new Map(t.map((r) => [r.hesap_kodu as string, { borc: r.borc as number, alacak: r.alacak as number }])), q.seviye, q.hareketsiz);
    });
  });

  // ---- Fişler
  const FIS_ALANLARI = `f.id, f.tur, f.no, f.tarih::text, f.aciklama, f.kaynak_tur AS "kaynakTur", f.kaynak_id AS "kaynakId", f.kaynak_no AS "kaynakNo",
    f.borc::float8 AS tutar, f.olusturma_zamani AS "olusturmaZamani", (SELECT ad_soyad FROM erp.kullanici WHERE id = f.olusturan) AS olusturan`;

  app.get('/firmalar/:firmaId/muhasebe/fisler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    const q = z.object({ tur: z.preprocess(bos, z.enum(['acilis', 'mahsup', 'tahsil', 'tediye', 'kapanis']).optional()),
      kaynakTur: z.preprocess(bos, z.enum([...KAYNAK_TURLERI, 'elle']).optional()), baslangic: tarihAlani, bitis: tarihAlani,
      ara: z.preprocess(bos, z.string().optional()) }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`SELECT ${tx.unsafe(FIS_ALANLARI)} FROM erp.muhasebe_fis f WHERE f.firma_id = ${firmaId}
      ${q.tur ? tx`AND f.tur = ${q.tur}` : tx``}
      ${q.kaynakTur === 'elle' ? tx`AND f.kaynak_tur IS NULL` : q.kaynakTur ? tx`AND f.kaynak_tur = ${q.kaynakTur}` : tx``}
      ${q.baslangic ? tx`AND f.tarih >= ${q.baslangic}` : tx``} ${q.bitis ? tx`AND f.tarih <= ${q.bitis}` : tx``}
      ${q.ara ? tx`AND (f.no ILIKE ${'%' + q.ara + '%'} OR f.aciklama ILIKE ${'%' + q.ara + '%'} OR f.kaynak_no ILIKE ${'%' + q.ara + '%'})` : tx``}
      ORDER BY f.tarih DESC, f.olusturma_zamani DESC`);
  });

  async function fisDetay(tx: TxSql, firmaId: string, id: string) {
    const [f] = await tx`SELECT ${tx.unsafe(FIS_ALANLARI)} FROM erp.muhasebe_fis f WHERE f.id = ${id} AND f.firma_id = ${firmaId}`;
    if (!f) throw bulunamadi('Fiş');
    const satirlar = await tx`SELECT s.sira, s.hesap_kodu AS "hesapKodu", h.ad AS "hesapAdi", s.aciklama, s.borc::float8, s.alacak::float8
      FROM erp.muhasebe_fis_satir s JOIN erp.muhasebe_hesap h ON h.firma_id = s.firma_id AND h.kod = s.hesap_kodu WHERE s.fis_id = ${id} ORDER BY s.sira`;
    return { ...f, satirlar };
  }

  app.get('/firmalar/:firmaId/muhasebe/fisler/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    return app.baglamla(istek, (tx) => fisDetay(tx, firmaId, id));
  });

  /** Elle muhasebe fişi (açılış, mahsup, tahsil, tediye, kapanış). */
  app.post('/firmalar/:firmaId/muhasebe/fisler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    const g = fisGirdisi.parse(istek.body);
    return yanit.status(201).send(await app.baglamla(istek, async (tx) => {
      const k = await cozucuKur(tx, firmaId);
      const c = k.yeni();
      for (const s of g.satirlar) c.muavin(s.hesapKodu, `${s.hesapKodu}`);
      if (c.hatalar.length) throw new IsHatasi(400, 'gecersiz_girdi', c.hatalar.join(' '));
      const satirlar = satirlariBirlestir(g.satirlar.map((s) => ({ ...s, aciklama: s.aciklama ?? g.aciklama })));
      const hata = fisHatasi(satirlar);
      if (hata) throw new IsHatasi(400, 'gecersiz_girdi', hata);
      const f = await fisYaz(tx, yetki, firmaId, { tur: g.tur, tarih: g.tarih ?? bugunIst(), aciklama: g.aciklama ?? MUH_FIS_TURLERI[g.tur].ad, satirlar, yeniHesaplar: [], hatalar: [] });
      return fisDetay(tx, firmaId, f.id);
    }));
  });

  /** Elle fiş silinir; evraktan oluşan fiş silinirse evrak yeniden "bekleyen" olur (muhasebeleştirmeyi geri al). */
  app.delete('/firmalar/:firmaId/muhasebe/fisler/:id', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    await app.baglamla(istek, async (tx) => {
      const d = await fisDetay(tx, firmaId, id);
      await tx`DELETE FROM erp.muhasebe_fis WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'muhasebe_fis', kayitId: id, onceki: d, olay: 'MuhasebeFisiSilindi' });
    });
    return yanit.status(204).send();
  });

  // ---- Evrak muhasebeleştirme
  app.get('/firmalar/:firmaId/muhasebe/bekleyenler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    const q = z.object({ tur: z.preprocess(bos, z.enum(KAYNAK_TURLERI).optional()), baslangic: tarihAlani, bitis: tarihAlani }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const k = await cozucuKur(tx, firmaId);
      const liste = [];
      for (const b of await bekleyenKaynaklar(tx, firmaId, q)) {
        const r = await kaynakTaslagi(tx, firmaId, b.tur, b.id, k);
        if (!r || r.taslak.gerekmez) continue;
        liste.push({ ...r.ozet, fisTuru: r.taslak.tur, hatalar: r.taslak.hatalar, satirlar: r.taslak.satirlar, yeniHesaplar: r.taslak.yeniHesaplar.map((y) => y.kod) });
      }
      return liste;
    });
  });

  app.post('/firmalar/:firmaId/muhasebe/muhasebelestir', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    const g = z.object({ kaynaklar: z.array(z.object({ tur: z.enum(KAYNAK_TURLERI), id: z.string().uuid() })).max(2000).optional() }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const liste = g.kaynaklar ?? (await bekleyenKaynaklar(tx, firmaId, {}));
      const olusan: string[] = [];
      const hatali: { tur: string; id: string; hatalar: string[] }[] = [];
      for (const x of liste) {
        // Her evrak kendi kurulumuyla: bir önceki fişte açılan cari hesapları görülsün.
        const r = await kaynagiMuhasebelestir(tx, yetki, firmaId, x.tur, x.id);
        if (r.fis) olusan.push(r.fis.no); else if (r.hatalar.length) hatali.push({ tur: x.tur, id: x.id, hatalar: r.hatalar });
      }
      return { olusan: olusan.length, fisler: olusan, hatali };
    });
  });

  app.get('/firmalar/:firmaId/muhasebe/kaynak/:tur/:id', async (istek) => {
    const { firmaId, id, tur } = idParam.extend({ tur: z.enum(KAYNAK_TURLERI) }).parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    return app.baglamla(istek, async (tx) => {
      const [f] = await tx`SELECT id, no FROM erp.muhasebe_fis WHERE firma_id = ${firmaId} AND kaynak_tur = ${tur} AND kaynak_id = ${id}`;
      if (f) return { fisId: f.id, fisNo: f.no, hatalar: [] };
      const r = await kaynakTaslagi(tx, firmaId, tur, id, await cozucuKur(tx, firmaId));
      return { fisId: null, fisNo: null, gerekmez: !!r?.taslak.gerekmez, hatalar: r?.taslak.hatalar ?? [] };
    });
  });

  // ---- Bağlantılar ve ayar
  app.get('/firmalar/:firmaId/muhasebe/baglantilar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    const { tur } = z.object({ tur: z.preprocess(bos, z.enum(['stok', 'cari', 'finans']).optional()) }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`SELECT b.id, b.tur, b.kod, b.ad, b.hesaplar, b.aktif,
        (SELECT count(*)::int FROM erp.cari WHERE muh_baglanti_id = b.id) + (SELECT count(*)::int FROM erp.urun WHERE muh_baglanti_id = b.id) AS kullanim
      FROM erp.muhasebe_baglanti b WHERE b.firma_id = ${firmaId} ${tur ? tx`AND b.tur = ${tur}` : tx``} ORDER BY b.tur, b.kod`);
  });

  async function baglantiKaydet(istek: FastifyRequest, id?: string) {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    const g = baglantiGirdisi.parse(istek.body);
    const roller = new Set(BAGLANTI_ROLLERI[g.tur].map((r) => r.ad));
    const hesaplar = Object.fromEntries(Object.entries(g.hesaplar).filter(([r, k]) => roller.has(r) && k));
    return app.baglamla(istek, async (tx) => {
      await kodlariDenetle(tx, firmaId, Object.values(hesaplar));
      const [ayni] = await tx`SELECT id FROM erp.muhasebe_baglanti WHERE firma_id = ${firmaId} AND tur = ${g.tur} AND kod = ${g.kod} AND id <> ${id ?? '00000000-0000-0000-0000-000000000000'}`;
      if (ayni) throw new IsHatasi(409, 'kod_var', `${g.kod} kodlu bağlantı zaten var.`);
      let b;
      if (id) {
        [b] = await tx`UPDATE erp.muhasebe_baglanti SET kod = ${g.kod}, ad = ${g.ad}, hesaplar = ${tx.json(hesaplar)}, aktif = ${g.aktif}
          WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
        if (!b) throw bulunamadi('Bağlantı');
      } else {
        [b] = await tx`INSERT INTO erp.muhasebe_baglanti (firma_id, tur, kod, ad, hesaplar, aktif)
          VALUES (${firmaId}, ${g.tur}, ${g.kod}, ${g.ad}, ${tx.json(hesaplar)}, ${g.aktif}) RETURNING id`;
      }
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'muhasebe_baglanti', kayitId: b.id, sonraki: { ...g, hesaplar } });
      return { id: b.id, ...g, hesaplar };
    });
  }
  app.post('/firmalar/:firmaId/muhasebe/baglantilar', async (istek, yanit) => yanit.status(201).send(await baglantiKaydet(istek)));
  app.put('/firmalar/:firmaId/muhasebe/baglantilar/:id', async (istek) => baglantiKaydet(istek, idParam.parse(istek.params).id));
  app.delete('/firmalar/:firmaId/muhasebe/baglantilar/:id', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    await app.baglamla(istek, async (tx) => {
      const [k] = await tx`SELECT (SELECT count(*)::int FROM erp.cari WHERE muh_baglanti_id = ${id}) + (SELECT count(*)::int FROM erp.urun WHERE muh_baglanti_id = ${id}) AS n`;
      if (k.n) throw new IsHatasi(409, 'kullaniliyor', `Bu bağlantı ${k.n} kartta kullanılıyor; önce kartlardan kaldırın.`);
      const [b] = await tx`DELETE FROM erp.muhasebe_baglanti WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id, kod`;
      if (!b) throw bulunamadi('Bağlantı');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'muhasebe_baglanti', kayitId: id, onceki: b });
    });
    return yanit.status(204).send();
  });

  app.get('/firmalar/:firmaId/muhasebe/ayar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.oku');
    return app.baglamla(istek, (tx) => muhasebeAyari(tx, firmaId));
  });

  app.put('/firmalar/:firmaId/muhasebe/ayar', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'muhasebe.yaz');
    const g = ayarGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const kodlar = [...Object.values(g.hesaplar), ...Object.values(g.kdv).flatMap((x) => Object.values(x))];
      await kodlariDenetle(tx, firmaId, kodlar);
      const onceki = await muhasebeAyari(tx, firmaId);
      await tx`INSERT INTO erp.muhasebe_ayar (firma_id, otomatik, cari_hesap_ac, hesaplar, kdv)
        VALUES (${firmaId}, ${g.otomatik}, ${g.cariHesapAc}, ${tx.json(g.hesaplar)}, ${tx.json(g.kdv)})
        ON CONFLICT (firma_id) DO UPDATE SET otomatik = EXCLUDED.otomatik, cari_hesap_ac = EXCLUDED.cari_hesap_ac,
          hesaplar = EXCLUDED.hesaplar, kdv = EXCLUDED.kdv, guncelleme = now()`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'muhasebe_ayar', kayitId: firmaId, onceki, sonraki: g });
      return muhasebeAyari(tx, firmaId);
    });
  });
}

