import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { IsHatasi, bulunamadi, yasak } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';

/**
 * Sekmeli stok kartı. Kart iki tür bilgi taşır:
 *  - Ürüne ait olanlar (ana alanlar, birimler, barkodlar): ürünün sahibi
 *    düzenler; ortak üründe yalnızca merkez.
 *  - Firmaya ait olanlar (fiyatlar, depo ayarları, tedarikçiler,
 *    alternatifler): her firma kendi değerini tutar, ortak üründe de.
 */

const BIRIM = z.enum(['ADET', 'KG', 'GR', 'LT', 'ML', 'PAKET', 'KOLI', 'PORSIYON']);
const KDV = z.coerce.number().pipe(z.union([z.literal(0), z.literal(1), z.literal(10), z.literal(20)]));
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const metin = (n: number) => z.preprocess(bos, z.string().trim().max(n).optional());
const sayi = z.coerce.number().nonnegative();
const tarih = z.preprocess(bos, z.string().date().optional());

export const HESAP_TURLERI = ['ticari_mal', 'hammadde', 'yari_mamul', 'mamul', 'sarf', 'hizmet', 'demirbas'] as const;

const kartGirdisi = z.object({
  kod: z.string().trim().min(1).max(30),
  ad: z.string().trim().min(2).max(250),
  kisaAd: metin(60),
  digerAd: metin(250),
  barkod: metin(50),
  birim: BIRIM.default('ADET'),
  kdvOrani: KDV.default(20),
  alisKdv: KDV.default(20),
  iadeKdv: KDV.default(20),
  otvOrani: sayi.default(0),
  kritikStok: sayi.default(0),
  optimumStok: sayi.default(0),
  tedarikGun: z.coerce.number().int().nonnegative().default(0),
  tuketimGun: z.coerce.number().int().nonnegative().default(0),
  marka: metin(100),
  model: metin(100),
  kategori1: metin(100),
  kategori2: metin(100),
  kategori3: metin(100),
  hesapTuru: z.enum(HESAP_TURLERI).default('ticari_mal'),
  gtipNo: metin(20),
  mensei: metin(60),
  rafReyon: metin(50),
  lotTakibi: z.boolean().default(false),
  sktTakibi: z.boolean().default(false),
  seriTakibi: z.boolean().default(false),
  bakiyeKontrolu: z.boolean().default(true),
  iadeGun: z.coerce.number().int().nonnegative().default(0),
  iadeEdilemez: z.boolean().default(false),
  posKodu: metin(30),
  posaGitsin: z.boolean().default(false),
  teraziUrunu: z.boolean().default(false),
  teraziCarpani: z.coerce.number().positive().default(1),
  aciklama: metin(4000),
  ekAciklama: metin(4000),
  ozelAlanlar: z.record(z.string().trim().min(1).max(50), z.string().max(500)).default({})
    .refine((o) => Object.keys(o).length <= 30, 'En fazla 30 özel alan tanımlanabilir'),
  aktif: z.boolean().default(true),
  ortak: z.boolean().default(false),

  birimler: z.array(z.object({ birim: BIRIM, carpan: z.coerce.number().positive() })).max(8).default([]),
  barkodlar: z.array(z.object({ barkod: z.string().trim().min(1).max(50), birim: BIRIM.default('ADET') })).max(50).default([]),
  fiyatlar: z.array(z.object({
    tur: z.enum(['satis', 'alis']),
    liste: z.string().trim().min(1).max(50).default('Genel'),
    birim: BIRIM.default('ADET'),
    fiyat: sayi,
    paraBirimi: z.enum(['TRY', 'USD', 'EUR']).default('TRY'),
    kdvDahil: z.boolean().default(false),
    baslangic: tarih,
    bitis: tarih,
    ortak: z.boolean().default(false),
  })).max(100).default([]),
  depolar: z.array(z.object({
    depoId: z.string().uuid(),
    asgari: sayi.default(0),
    azami: z.preprocess(bos, sayi.optional()),
    raf: metin(50),
  })).max(100).default([]),
  tedarikciler: z.array(z.object({
    cariId: z.string().uuid(),
    tedarikciUrunKodu: metin(50),
    tedarikGun: z.coerce.number().int().nonnegative().default(0),
    fiyat: z.preprocess(bos, sayi.optional()),
    varsayilan: z.boolean().default(false),
  })).max(50).default([]),
  alternatifler: z.array(z.string().uuid()).max(50).default([]),
  /** Düzenlemede: kartın okunduğu andaki sürüm; arada başkası kaydettiyse 409. */
  guncelleme: z.string().optional(),
});
type Kart = z.infer<typeof kartGirdisi>;

const firmaParam = z.object({ firmaId: z.string().uuid() });
const kartParam = z.object({ firmaId: z.string().uuid(), id: z.string().uuid() });

const KART_ALANLARI = `u.id, u.kod, u.ad, u.kisa_ad AS "kisaAd", u.diger_ad AS "digerAd", u.barkod, u.birim,
  u.kdv_orani AS "kdvOrani", u.alis_kdv AS "alisKdv", u.iade_kdv AS "iadeKdv", u.otv_orani::float8 AS "otvOrani",
  u.kritik_stok::float8 AS "kritikStok", u.optimum_stok::float8 AS "optimumStok",
  u.tedarik_gun AS "tedarikGun", u.tuketim_gun AS "tuketimGun", u.marka, u.model,
  u.kategori1, u.kategori2, u.kategori3, u.hesap_turu AS "hesapTuru", u.gtip_no AS "gtipNo", u.mensei,
  u.raf_reyon AS "rafReyon", u.lot_takibi AS "lotTakibi", u.skt_takibi AS "sktTakibi", u.seri_takibi AS "seriTakibi",
  u.bakiye_kontrolu AS "bakiyeKontrolu", u.iade_gun AS "iadeGun", u.iade_edilemez AS "iadeEdilemez",
  u.pos_kodu AS "posKodu", u.posa_gitsin AS "posaGitsin", u.terazi_urunu AS "teraziUrunu",
  u.terazi_carpani::float8 AS "teraziCarpani", u.aciklama, u.ek_aciklama AS "ekAciklama",
  u.ozel_alanlar AS "ozelAlanlar", u.aktif, u.ortak, u.firma_id AS "sahipFirmaId",
  to_char(u.guncelleme AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS guncelleme`;

/** Kartın tamamını (alt sekmelerle) firma gözünden okur. */
async function kartOku(tx: TxSql, firmaId: string, id: string, merkezYetkili: boolean) {
  const [u] = await tx<Record<string, unknown>[]>`SELECT ${tx.unsafe(KART_ALANLARI)} FROM erp.urun u WHERE u.id = ${id}`;
  if (!u) throw bulunamadi('Ürün');
  const [birimler, barkodlar, fiyatlar, tavsiye, depolar, tedarikciler, alternatifler] = await Promise.all([
    tx`SELECT birim, carpan::float8 AS carpan FROM erp.urun_birim WHERE urun_id = ${id} ORDER BY carpan`,
    tx`SELECT barkod, birim FROM erp.urun_barkod WHERE urun_id = ${id} ORDER BY barkod`,
    tx`SELECT tur, liste, birim, fiyat::float8 AS fiyat, para_birimi AS "paraBirimi", kdv_dahil AS "kdvDahil",
              baslangic::text, bitis::text, ortak
       FROM erp.urun_fiyat WHERE urun_id = ${id} AND firma_id = ${firmaId} ORDER BY tur DESC, liste, baslangic NULLS FIRST`,
    tx`SELECT p.tur, p.liste, p.birim, p.fiyat::float8 AS fiyat, p.para_birimi AS "paraBirimi", p.kdv_dahil AS "kdvDahil",
              p.baslangic::text, p.bitis::text
       FROM erp.urun_fiyat p
       WHERE p.urun_id = ${id} AND p.ortak AND p.firma_id <> ${firmaId} ORDER BY p.tur DESC, p.liste`,
    // Firmanın tüm depoları: ayar satırı olmasa da bakiyesiyle listelenir.
    tx`SELECT d.id AS "depoId", d.ad AS "depoAdi", (ud.depo_id IS NOT NULL) AS "ayarli",
              coalesce(ud.asgari, 0)::float8 AS asgari, ud.azami::float8 AS azami, ud.raf,
              coalesce((SELECT b.miktar FROM erp.stok_bakiye b WHERE b.depo_id = d.id AND b.urun_id = ${id}), 0)::float8 AS miktar
       FROM erp.depo d LEFT JOIN erp.urun_depo ud ON ud.depo_id = d.id AND ud.urun_id = ${id}
       WHERE d.firma_id = ${firmaId} AND d.aktif ORDER BY d.kod`,
    tx`SELECT t.cari_id AS "cariId", c.unvan AS "cariAdi", t.tedarikci_urun_kodu AS "tedarikciUrunKodu",
              t.tedarik_gun AS "tedarikGun", t.fiyat::float8 AS fiyat, t.varsayilan
       FROM erp.urun_tedarikci t JOIN erp.cari c ON c.id = t.cari_id
       WHERE t.urun_id = ${id} AND t.firma_id = ${firmaId} ORDER BY t.varsayilan DESC, c.unvan`,
    tx`SELECT a.alternatif_id AS id, x.kod, x.ad
       FROM erp.urun_alternatif a JOIN erp.urun x ON x.id = a.alternatif_id
       WHERE a.urun_id = ${id} AND a.firma_id = ${firmaId} ORDER BY x.kod`,
  ]);
  const duzenlenebilir = u.sahipFirmaId === firmaId && (!u.ortak || merkezYetkili);
  return { ...u, duzenlenebilir, birimler, barkodlar, fiyatlar, tavsiyeFiyatlar: tavsiye, depolar, tedarikciler, alternatifler };
}

function tutarlilikDenetle(k: Kart) {
  const hata = (m: string) => new IsHatasi(400, 'gecersiz_girdi', m);
  const birimSet = new Set<string>([k.birim]);
  for (const b of k.birimler) {
    if (birimSet.has(b.birim)) throw hata(`${b.birim} birimi birden fazla kez ya da ana birim olarak tanımlanmış.`);
    birimSet.add(b.birim);
  }
  const barkodSet = new Set<string>(k.barkod ? [k.barkod] : []);
  for (const b of k.barkodlar) {
    if (barkodSet.has(b.barkod)) throw hata(`${b.barkod} barkodu kartta birden fazla kez geçiyor.`);
    if (!birimSet.has(b.birim)) throw hata(`${b.barkod} barkodunun birimi (${b.birim}) kartta tanımlı değil.`);
    barkodSet.add(b.barkod);
  }
  for (const f of k.fiyatlar) {
    if (!birimSet.has(f.birim)) throw hata(`${f.liste} fiyatının birimi (${f.birim}) kartta tanımlı değil.`);
    if (f.baslangic && f.bitis && f.bitis < f.baslangic) throw hata(`${f.liste} fiyatında bitiş tarihi başlangıçtan önce.`);
  }
  if (new Set(k.depolar.map((d) => d.depoId)).size !== k.depolar.length) throw hata('Bir depo birden fazla kez girilmiş.');
  for (const d of k.depolar) {
    if (d.azami !== undefined && d.azami < d.asgari) throw hata('Depo azami stoğu asgari stoktan küçük olamaz.');
  }
  if (new Set(k.tedarikciler.map((t) => t.cariId)).size !== k.tedarikciler.length) throw hata('Bir tedarikçi birden fazla kez girilmiş.');
  if (k.tedarikciler.filter((t) => t.varsayilan).length > 1) throw hata('Yalnızca bir varsayılan tedarikçi seçilebilir.');
}

/** Ürüne ait alanları ve alt tabloları yazar (sahip firma). */
async function urunKisminiYaz(tx: TxSql, id: string, sahipFirmaId: string, k: Kart) {
  const tumBarkodlar = [...(k.barkod ? [k.barkod] : []), ...k.barkodlar.map((b) => b.barkod)];
  if (tumBarkodlar.length) {
    const [cakisan] = await tx`
      SELECT x.barkod, u.kod FROM (
        SELECT barkod, id AS urun_id FROM erp.urun WHERE firma_id = ${sahipFirmaId} AND barkod = ANY(${tumBarkodlar})
        UNION ALL
        SELECT barkod, urun_id FROM erp.urun_barkod WHERE firma_id = ${sahipFirmaId} AND barkod = ANY(${tumBarkodlar})
      ) x JOIN erp.urun u ON u.id = x.urun_id
      WHERE x.urun_id <> ${id} LIMIT 1`;
    if (cakisan) throw new IsHatasi(409, 'cakisma', `${cakisan.barkod} barkodu ${cakisan.kod} kodlu üründe kullanılıyor.`);
  }
  await tx`
    UPDATE erp.urun SET
      kod = ${k.kod}, ad = ${k.ad}, kisa_ad = ${k.kisaAd ?? null}, diger_ad = ${k.digerAd ?? null},
      barkod = ${k.barkod ?? null}, birim = ${k.birim}, kdv_orani = ${k.kdvOrani}, alis_kdv = ${k.alisKdv},
      iade_kdv = ${k.iadeKdv}, otv_orani = ${k.otvOrani}, kritik_stok = ${k.kritikStok}, optimum_stok = ${k.optimumStok},
      tedarik_gun = ${k.tedarikGun}, tuketim_gun = ${k.tuketimGun}, marka = ${k.marka ?? null}, model = ${k.model ?? null},
      kategori1 = ${k.kategori1 ?? null}, kategori2 = ${k.kategori2 ?? null}, kategori3 = ${k.kategori3 ?? null},
      hesap_turu = ${k.hesapTuru}, gtip_no = ${k.gtipNo ?? null}, mensei = ${k.mensei ?? null},
      raf_reyon = ${k.rafReyon ?? null}, lot_takibi = ${k.lotTakibi}, skt_takibi = ${k.sktTakibi},
      seri_takibi = ${k.seriTakibi}, bakiye_kontrolu = ${k.bakiyeKontrolu}, iade_gun = ${k.iadeGun},
      iade_edilemez = ${k.iadeEdilemez}, pos_kodu = ${k.posKodu ?? null}, posa_gitsin = ${k.posaGitsin},
      terazi_urunu = ${k.teraziUrunu}, terazi_carpani = ${k.teraziCarpani}, aciklama = ${k.aciklama ?? null},
      ek_aciklama = ${k.ekAciklama ?? null}, ozel_alanlar = ${tx.json(k.ozelAlanlar)}, aktif = ${k.aktif},
      guncelleme = clock_timestamp()
    WHERE id = ${id}`;
  await tx`DELETE FROM erp.urun_birim WHERE urun_id = ${id}`;
  if (k.birimler.length) {
    await tx`INSERT INTO erp.urun_birim ${tx(k.birimler.map((b) => ({ urun_id: id, birim: b.birim, carpan: b.carpan })))}`;
  }
  await tx`DELETE FROM erp.urun_barkod WHERE urun_id = ${id}`;
  if (k.barkodlar.length) {
    await tx`INSERT INTO erp.urun_barkod ${tx(k.barkodlar.map((b) => ({ firma_id: sahipFirmaId, urun_id: id, barkod: b.barkod, birim: b.birim })))}`;
  }
}

/** Firmaya ait sekmeleri yazar (fiyat, depo, tedarikçi, alternatif). */
async function firmaKisminiYaz(tx: TxSql, yetki: Yetki, firmaId: string, id: string, k: Kart, birimler: Set<string>) {
  for (const f of k.fiyatlar) {
    if (!birimler.has(f.birim)) throw new IsHatasi(400, 'gecersiz_girdi', `${f.liste} fiyatının birimi (${f.birim}) kartta tanımlı değil.`);
  }
  if (k.fiyatlar.some((f) => f.ortak)) {
    const [f] = await tx`SELECT tur FROM erp.firma WHERE id = ${firmaId}`;
    if (f?.tur !== 'merkez' || !yetki.merkezYetkili) {
      throw new IsHatasi(403, 'yasak', 'Ağ geneline tavsiye fiyatı yalnızca merkez yayınlayabilir.');
    }
  }
  if (k.depolar.length) {
    const ids = k.depolar.map((d) => d.depoId);
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.depo WHERE id = ANY(${ids}::uuid[]) AND firma_id = ${firmaId}`;
    if (n !== ids.length) throw bulunamadi('Depo');
  }
  if (k.tedarikciler.length) {
    const ids = k.tedarikciler.map((t) => t.cariId);
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.cari WHERE id = ANY(${ids}::uuid[]) AND firma_id = ${firmaId}
                              AND tur IN ('tedarikci', 'her_ikisi')`;
    if (n !== ids.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Tedarikçi listesinde bu firmaya ait olmayan ya da tedarikçi olmayan cari var.');
  }
  const alternatifler = [...new Set(k.alternatifler)].filter((a) => a !== id);
  if (alternatifler.length) {
    const [{ n }] = await tx`SELECT count(*)::int AS n FROM erp.urun WHERE id = ANY(${alternatifler}::uuid[]) AND (firma_id = ${firmaId} OR ortak)`;
    if (n !== alternatifler.length) throw bulunamadi('Alternatif ürün');
  }

  await tx`DELETE FROM erp.urun_fiyat WHERE urun_id = ${id} AND firma_id = ${firmaId}`;
  if (k.fiyatlar.length) {
    await tx`INSERT INTO erp.urun_fiyat ${tx(k.fiyatlar.map((f) => ({
      ag_id: yetki.agId, firma_id: firmaId, urun_id: id, ortak: f.ortak, tur: f.tur, liste: f.liste, birim: f.birim,
      fiyat: f.fiyat, para_birimi: f.paraBirimi, kdv_dahil: f.kdvDahil, baslangic: f.baslangic ?? null, bitis: f.bitis ?? null,
    })))}`;
  }
  await tx`DELETE FROM erp.urun_depo WHERE urun_id = ${id} AND firma_id = ${firmaId}`;
  if (k.depolar.length) {
    await tx`INSERT INTO erp.urun_depo ${tx(k.depolar.map((d) => ({
      firma_id: firmaId, urun_id: id, depo_id: d.depoId, asgari: d.asgari, azami: d.azami ?? null, raf: d.raf ?? null,
    })))}`;
  }
  await tx`DELETE FROM erp.urun_tedarikci WHERE urun_id = ${id} AND firma_id = ${firmaId}`;
  if (k.tedarikciler.length) {
    await tx`INSERT INTO erp.urun_tedarikci ${tx(k.tedarikciler.map((t) => ({
      firma_id: firmaId, urun_id: id, cari_id: t.cariId, tedarikci_urun_kodu: t.tedarikciUrunKodu ?? null,
      tedarik_gun: t.tedarikGun, fiyat: t.fiyat ?? null, varsayilan: t.varsayilan,
    })))}`;
  }
  await tx`DELETE FROM erp.urun_alternatif WHERE urun_id = ${id} AND firma_id = ${firmaId}`;
  if (alternatifler.length) {
    await tx`INSERT INTO erp.urun_alternatif ${tx(alternatifler.map((a) => ({ firma_id: firmaId, urun_id: id, alternatif_id: a })))}`;
  }
}

export async function urunRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/urunler/:id', async (istek) => {
    const { firmaId, id } = kartParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.oku');
    return app.baglamla(istek, async (tx) => {
      const [u] = await tx`SELECT 1 FROM erp.urun WHERE id = ${id} AND (firma_id = ${firmaId} OR ortak)`;
      if (!u) throw bulunamadi('Ürün');
      return kartOku(tx, firmaId, id, yetki.merkezYetkili);
    });
  });

  app.post('/firmalar/:firmaId/urunler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const k = kartGirdisi.parse(istek.body);
    if (k.ortak && !yetki.merkezYetkili) throw yasak();
    tutarlilikDenetle(k);
    const kart = await app.baglamla(istek, async (tx) => {
      if (k.ortak) {
        const [f] = await tx`SELECT tur FROM erp.firma WHERE id = ${firmaId}`;
        if (f?.tur !== 'merkez') throw new IsHatasi(400, 'gecersiz_girdi', 'Ortak ürün yalnızca merkez firmada tanımlanır.');
      }
      const [{ id }] = await tx`
        INSERT INTO erp.urun (ag_id, firma_id, ortak, kod, ad) VALUES (${yetki.agId}, ${firmaId}, ${k.ortak}, ${k.kod}, ${k.ad})
        RETURNING id`;
      await urunKisminiYaz(tx, id, firmaId, k);
      await firmaKisminiYaz(tx, yetki, firmaId, id, k, new Set([k.birim, ...k.birimler.map((b) => b.birim)]));
      const tam = await kartOku(tx, firmaId, id, yetki.merkezYetkili);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'urun', kayitId: id, sonraki: tam, olay: 'UrunOlusturuldu' });
      return tam;
    });
    return yanit.status(201).send(kart);
  });

  app.put('/firmalar/:firmaId/urunler/:id', async (istek) => {
    const { firmaId, id } = kartParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'stok.yaz');
    const k = kartGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      // FOR UPDATE yerine danışma kilidi: franchise, merkezin ortak ürününü kilitleyemez (RLS).
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'urun:' + id}, 0))`;
      const [u] = await tx`
        SELECT firma_id, ortak, birim, to_char(guncelleme AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS guncelleme
        FROM erp.urun WHERE id = ${id} AND (firma_id = ${firmaId} OR ortak)`;
      if (!u) throw bulunamadi('Ürün');
      if (k.guncelleme && k.guncelleme !== u.guncelleme) {
        throw new IsHatasi(409, 'eski_surum', 'Kart siz açtıktan sonra başka biri tarafından değiştirildi. Yenileyip tekrar deneyin.');
      }
      const onceki: Record<string, unknown> = await kartOku(tx, firmaId, id, yetki.merkezYetkili);
      let birimler: Set<string>;
      if (onceki.duzenlenebilir) {
        if (k.ortak !== u.ortak) throw new IsHatasi(400, 'gecersiz_girdi', 'Ürünün ortak/yerel durumu sonradan değiştirilemez.');
        tutarlilikDenetle(k);
        await urunKisminiYaz(tx, id, firmaId, k);
        birimler = new Set([k.birim, ...k.birimler.map((b) => b.birim)]);
      } else {
        // Merkezin ortak ürünü: franchise yalnızca kendi fiyat, depo, tedarikçi ve alternatiflerini yazar.
        birimler = new Set([onceki.birim as string, ...(onceki.birimler as unknown as { birim: string }[]).map((b) => b.birim)]);
      }
      await firmaKisminiYaz(tx, yetki, firmaId, id, k, birimler);
      const sonraki = await kartOku(tx, firmaId, id, yetki.merkezYetkili);
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'guncelle', tablo: 'urun', kayitId: id, onceki, sonraki, olay: 'UrunGuncellendi',
      });
      return sonraki;
    });
  });
}
