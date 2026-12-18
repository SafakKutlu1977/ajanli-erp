import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { grupDenetle } from './fiyat.js';
import { kartHesabiDenetle, otomatikMuhasebe } from './muhasebe.js';
import { cariKartTemizle } from '@erp/ortak';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const cariParam = firmaParam.extend({ cariId: z.string().uuid() });

const bosuNullYap = (v: unknown) => (v === '' ? undefined : v);
const cariGirdisi = z.object({
  kod: z.string().trim().min(1).max(30),
  tur: z.enum(['musteri', 'tedarikci', 'her_ikisi']),
  unvan: z.string().trim().min(2).max(250),
  vergiNo: z.preprocess(bosuNullYap, z.string().regex(/^[0-9]{10,11}$/, 'Vergi no 10, TC kimlik no 11 haneli olmalı').optional()),
  vergiDairesi: z.preprocess(bosuNullYap, z.string().trim().max(100).optional()),
  telefon: z.preprocess(bosuNullYap, z.string().trim().max(30).optional()),
  eposta: z.preprocess(bosuNullYap, z.string().email().optional()),
  adres: z.preprocess(bosuNullYap, z.string().trim().max(500).optional()),
  riskLimiti: z.preprocess(bosuNullYap, z.coerce.number().nonnegative().optional()),
  il: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  ilce: z.preprocess(bosuNullYap, z.string().trim().max(50).optional()),
  efaturaMukellefi: z.boolean().default(false),
  efaturaEtiket: z.preprocess(bosuNullYap, z.string().trim().regex(/^urn:mail:.+@.+$/, 'Etiket urn:mail:...@... biçiminde olmalı').optional()),
  eirsaliyeEtiket: z.preprocess(bosuNullYap, z.string().trim().regex(/^urn:mail:.+@.+$/, 'e-İrsaliye etiketi urn:mail:...@... biçiminde olmalı').optional()),
  satisFiyatGrubuId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
  alisFiyatGrubuId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
  sinif: z.enum(['normal', 'perakende', 'aday']).default('normal'),
  muhasebeKodu: z.preprocess(bosuNullYap, z.string().trim().max(60).optional()),
  muhBaglantiId: z.preprocess(bosuNullYap, z.string().uuid().optional()),
  kart: z.unknown().optional().transform((v, ctx) => {
    try { return cariKartTemizle(v); } catch (e) { ctx.addIssue({ code: 'custom', message: (e as Error).message }); return z.NEVER; }
  }),
});
const muhasebeGirdisi = z.object({
  muhasebeKodu: z.preprocess(bosuNullYap, z.string().trim().max(60).nullable().default(null)),
  muhBaglantiId: z.preprocess(bosuNullYap, z.string().uuid().nullable().default(null)),
});

const hareketGirdisi = z.object({
  tarih: z.string().date().optional(),
  belgeTuru: z.enum(['acilis', 'fatura', 'tahsilat', 'odeme', 'iade', 'duzeltme']),
  belgeNo: z.string().trim().max(50).optional(),
  aciklama: z.string().trim().max(500).optional(),
  borc: z.coerce.number().nonnegative().default(0),
  alacak: z.coerce.number().nonnegative().default(0),
  vade: z.preprocess(bosuNullYap, z.string().date().optional()),
}).refine((h) => (h.borc > 0) !== (h.alacak > 0), 'Borç veya alacaktan yalnızca biri girilmeli');

const CARI_ALANLARI = `c.id, c.kod, c.tur, c.unvan, c.vergi_no AS "vergiNo", c.vergi_dairesi AS "vergiDairesi",
  c.telefon, c.eposta, c.adres, c.risk_limiti::float8 AS "riskLimiti", c.aktif, c.il, c.ilce,
  c.efatura_mukellefi AS "efaturaMukellefi", c.efatura_etiket AS "efaturaEtiket", c.eirsaliye_etiket AS "eirsaliyeEtiket",
  c.satis_fiyat_grubu_id AS "satisFiyatGrubuId", c.alis_fiyat_grubu_id AS "alisFiyatGrubuId",
  (SELECT ad FROM erp.fiyat_grubu WHERE id = c.satis_fiyat_grubu_id) AS "satisFiyatGrubu",
  (SELECT ad FROM erp.fiyat_grubu WHERE id = c.alis_fiyat_grubu_id) AS "alisFiyatGrubu",
  c.sinif, c.muhasebe_kodu AS "muhasebeKodu", c.muh_baglanti_id AS "muhBaglantiId",
  (SELECT ad FROM erp.muhasebe_hesap WHERE firma_id = c.firma_id AND kod = c.muhasebe_kodu) AS "muhasebeHesapAdi",
  (SELECT kod || ' ' || ad FROM erp.muhasebe_baglanti WHERE id = c.muh_baglanti_id) AS "muhBaglanti",
  c.kart, coalesce(b.bakiye, 0)::float8 AS bakiye`;

/** Muhasebe hesabı planda ve muavin olmalı; bağlantı kodu firmaya ve türe ait olmalı. */
export async function muhasebeDenetle(tx: Parameters<typeof kartHesabiDenetle>[0], firmaId: string, kod: string | null | undefined,
  baglantiId: string | null | undefined, tur: 'cari' | 'stok') {
  await kartHesabiDenetle(tx, firmaId, kod);
  if (baglantiId) {
    const [b] = await tx`SELECT tur FROM erp.muhasebe_baglanti WHERE id = ${baglantiId} AND firma_id = ${firmaId}`;
    if (!b || b.tur !== tur) throw new IsHatasi(400, 'gecersiz_girdi', 'Muhasebe bağlantı kodu bulunamadı.');
  }
}

export async function cariRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/cariler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    const { ara, sinif } = z.object({ ara: z.string().optional(), sinif: z.enum(['normal', 'perakende', 'aday']).optional() }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT ${tx.unsafe(CARI_ALANLARI)}
      FROM erp.cari c LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id
      WHERE c.firma_id = ${firmaId} ${sinif ? tx`AND c.sinif = ${sinif}` : tx``}
        ${ara ? tx`AND (c.unvan ILIKE ${'%' + ara + '%'} OR c.kod ILIKE ${'%' + ara + '%'} OR c.vergi_no = ${ara})` : tx``}
      ORDER BY c.kod`);
  });

  app.post('/firmalar/:firmaId/cariler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = cariGirdisi.parse(istek.body);
    const cari = await app.baglamla(istek, async (tx) => {
      await grupDenetle(tx, firmaId, g.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      await muhasebeDenetle(tx, firmaId, g.muhasebeKodu, g.muhBaglantiId, 'cari');
      const [c] = await tx`
        INSERT INTO erp.cari (firma_id, kod, tur, unvan, vergi_no, vergi_dairesi, telefon, eposta, adres, risk_limiti,
                              il, ilce, efatura_mukellefi, efatura_etiket, eirsaliye_etiket, satis_fiyat_grubu_id, alis_fiyat_grubu_id, sinif, muhasebe_kodu, muh_baglanti_id, kart)
        VALUES (${firmaId}, ${g.kod}, ${g.tur}, ${g.unvan}, ${g.vergiNo ?? null}, ${g.vergiDairesi ?? null},
                ${g.telefon ?? null}, ${g.eposta ?? null}, ${g.adres ?? null}, ${g.riskLimiti ?? null},
                ${g.il ?? null}, ${g.ilce ?? null}, ${g.efaturaMukellefi}, ${g.efaturaEtiket ?? null}, ${g.eirsaliyeEtiket ?? null},
                ${g.satisFiyatGrubuId ?? null}, ${g.alisFiyatGrubuId ?? null}, ${g.sinif}, ${g.muhasebeKodu ?? null}, ${g.muhBaglantiId ?? null}, ${tx.json(g.kart as never)})
        RETURNING id`;
      const [tam] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c
        LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${c.id}`;
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'ekle', tablo: 'cari', kayitId: c.id, sonraki: tam, olay: 'CariOlusturuldu',
      });
      return tam;
    });
    return yanit.status(201).send(cari);
  });

  /** Cari kartının bütün bilgilerini günceller (sınıf, aktiflik ve hareketler hariç). */
  app.put('/firmalar/:firmaId/cariler/:cariId', async (istek) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = cariGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [onceki] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c
        LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${cariId} AND c.firma_id = ${firmaId}`;
      if (!onceki) throw bulunamadi('Cari');
      await grupDenetle(tx, firmaId, g.tur, g.satisFiyatGrubuId, g.alisFiyatGrubuId);
      await muhasebeDenetle(tx, firmaId, g.muhasebeKodu, g.muhBaglantiId, 'cari');
      const bagli = (g.kart as Record<string, unknown>).bagliCariId;
      if (bagli) {
        if (bagli === cariId) throw new IsHatasi(400, 'gecersiz_girdi', 'Cari kendisine bağlanamaz.');
        const [b] = await tx`SELECT id FROM erp.cari WHERE id::text = ${String(bagli)} AND firma_id = ${firmaId}`;
        if (!b) throw new IsHatasi(400, 'gecersiz_girdi', 'Bağlı olduğu cari bulunamadı.');
      }
      if (g.kod !== onceki.kod) {
        const [v] = await tx`SELECT 1 FROM erp.cari WHERE firma_id = ${firmaId} AND kod = ${g.kod} AND id <> ${cariId}`;
        if (v) throw new IsHatasi(409, 'kod_kullaniliyor', `${g.kod} kodlu başka bir cari var.`);
      }
      await tx`UPDATE erp.cari SET kod = ${g.kod}, tur = ${g.tur}, unvan = ${g.unvan}, vergi_no = ${g.vergiNo ?? null}, vergi_dairesi = ${g.vergiDairesi ?? null},
          telefon = ${g.telefon ?? null}, eposta = ${g.eposta ?? null}, adres = ${g.adres ?? null}, risk_limiti = ${g.riskLimiti ?? null},
          il = ${g.il ?? null}, ilce = ${g.ilce ?? null}, efatura_mukellefi = ${g.efaturaMukellefi}, efatura_etiket = ${g.efaturaEtiket ?? null},
          eirsaliye_etiket = ${g.eirsaliyeEtiket ?? null}, satis_fiyat_grubu_id = ${g.satisFiyatGrubuId ?? null}, alis_fiyat_grubu_id = ${g.alisFiyatGrubuId ?? null},
          muhasebe_kodu = ${g.muhasebeKodu ?? null}, muh_baglanti_id = ${g.muhBaglantiId ?? null}, kart = ${tx.json(g.kart as never)}
        WHERE id = ${cariId}`;
      const [tam] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${cariId}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'cari', kayitId: cariId, onceki, sonraki: tam, olay: 'CariGuncellendi' });
      return tam;
    });
  });

  app.get('/firmalar/:firmaId/cariler/:cariId', async (istek) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'cari.oku');
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c
        LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${cariId} AND c.firma_id = ${firmaId}`;
      if (!c) throw bulunamadi('Cari');
      const hareketler = await tx`
        SELECT id, tarih::text, belge_turu AS "belgeTuru", belge_no AS "belgeNo", aciklama, vade::text,
               finans_evrak_id AS "finansEvrakId", borc::float8, alacak::float8,
               (sum(borc - alacak) OVER (ORDER BY tarih, olusturma_zamani, id))::float8 AS bakiye
        FROM erp.cari_hareket WHERE cari_id = ${cariId}
        ORDER BY tarih DESC, olusturma_zamani DESC, id DESC`;
      return { ...c, hareketler };
    });
  });

  app.post('/firmalar/:firmaId/cariler/:cariId/hareketler', async (istek, yanit) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = hareketGirdisi.parse(istek.body);
    const h = await app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT id, aktif, sinif FROM erp.cari WHERE id = ${cariId} AND firma_id = ${firmaId}`;
      if (!c) throw bulunamadi('Cari');
      if (!c.aktif) throw new IsHatasi(409, 'pasif', 'Pasif cariye hareket girilemez. Önce cariyi aktif edin.');
      if (c.sinif === 'aday') throw new IsHatasi(409, 'aday', 'Cari adayına hareket girilemez. Önce cari hesaba dönüştürün.');
      const [h] = await tx`
        INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, vade, olusturan)
        VALUES (${firmaId}, ${cariId}, ${g.tarih ?? tx`current_date`}, ${g.belgeTuru}, ${g.belgeNo ?? null},
                ${g.aciklama ?? null}, ${g.borc}, ${g.alacak}, ${g.vade ?? null}, ${yetki.kullaniciId})
        RETURNING id, tarih::text, belge_turu AS "belgeTuru", belge_no AS "belgeNo", aciklama, vade::text, borc::float8, alacak::float8`;
      await otomatikMuhasebe(tx, yetki, firmaId, 'cari', h.id);
      await degisiklikKaydet(tx, yetki, {
        firmaId, islem: 'ekle', tablo: 'cari_hareket', kayitId: h.id, sonraki: { ...h, cariId }, olay: 'CariHareketOlustu',
      });
      return h;
    });
    return yanit.status(201).send(h);
  });

  /** Hareketi olmayan ya da bakiyesi sıfırlanmış, açık siparişi kalmamış cari pasife alınabilir. */
  app.post('/firmalar/:firmaId/cariler/:cariId/aktiflik', async (istek) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const { aktif } = z.object({ aktif: z.boolean() }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT c.id, c.kod, c.aktif, coalesce(b.bakiye, 0)::float8 AS bakiye
        FROM erp.cari c LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${cariId} AND c.firma_id = ${firmaId} FOR UPDATE OF c`;
      if (!c) throw bulunamadi('Cari');
      if (c.aktif === aktif) return { id: cariId, aktif };
      if (!aktif) {
        if (Math.round(c.bakiye * 100) !== 0) {
          const tutar = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(c.bakiye));
          throw new IsHatasi(409, 'bakiye_var', `${c.kod} carinin ${tutar} TL ${c.bakiye > 0 ? 'borç' : 'alacak'} bakiyesi var; pasife alınamaz. Önce tahsilat, ödeme ya da düzeltme fişiyle sıfıra çekin.`);
        }
        const [s] = await tx`SELECT count(*)::int AS n, min(no) AS no FROM erp.siparis
          WHERE cari_id = ${cariId} AND durum IN ('taslak', 'onaylandi', 'kismi')`;
        if (s.n > 0) throw new IsHatasi(409, 'acik_siparis', `${c.kod} carinin ${s.n} açık siparişi var (${s.no}${s.n > 1 ? ' ve diğerleri' : ''}); önce tamamlayın ya da iptal edin.`);
      }
      await tx`UPDATE erp.cari SET aktif = ${aktif} WHERE id = ${cariId}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'cari', kayitId: cariId,
        onceki: { aktif: c.aktif }, sonraki: { aktif }, olay: aktif ? 'CariAktifEdildi' : 'CariPasifeAlindi' });
      return { id: cariId, aktif };
    });
  });

  /** Carinin muhasebe hesabı ve muhasebe bağlantı kodu. */
  app.put('/firmalar/:firmaId/cariler/:cariId/muhasebe', async (istek) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const g = muhasebeGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT id, muhasebe_kodu, muh_baglanti_id FROM erp.cari WHERE id = ${cariId} AND firma_id = ${firmaId}`;
      if (!c) throw bulunamadi('Cari');
      await muhasebeDenetle(tx, firmaId, g.muhasebeKodu, g.muhBaglantiId, 'cari');
      await tx`UPDATE erp.cari SET muhasebe_kodu = ${g.muhasebeKodu}, muh_baglanti_id = ${g.muhBaglantiId} WHERE id = ${cariId}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'cari', kayitId: cariId,
        onceki: { muhasebeKodu: c.muhasebe_kodu, muhBaglantiId: c.muh_baglanti_id }, sonraki: g });
      const [tam] = await tx`SELECT ${tx.unsafe(CARI_ALANLARI)} FROM erp.cari c LEFT JOIN erp.cari_bakiye b ON b.cari_id = c.id WHERE c.id = ${cariId}`;
      return tam;
    });
  });

  /** Cari adayını cari hesaba dönüştürür ya da perakende/normal arasında sınıf değiştirir. Hareketi olan cari adaya çevrilemez. */
  app.post('/firmalar/:firmaId/cariler/:cariId/sinif', async (istek) => {
    const { firmaId, cariId } = cariParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'cari.yaz');
    const { sinif } = z.object({ sinif: z.enum(['normal', 'perakende', 'aday']) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT id, kod, sinif FROM erp.cari WHERE id = ${cariId} AND firma_id = ${firmaId} FOR UPDATE`;
      if (!c) throw bulunamadi('Cari');
      if (sinif === 'aday' && c.sinif !== 'aday') {
        const [h] = await tx`SELECT count(*)::int AS n FROM erp.cari_hareket WHERE cari_id = ${cariId}`;
        if (h.n > 0) throw new IsHatasi(409, 'hareket_var', `${c.kod} carinin hareketi var; cari adayına çevrilemez.`);
      }
      await tx`UPDATE erp.cari SET sinif = ${sinif} WHERE id = ${cariId}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'cari', kayitId: cariId,
        onceki: { sinif: c.sinif }, sonraki: { sinif }, olay: c.sinif === 'aday' && sinif !== 'aday' ? 'CariAdayiDonusturuldu' : 'CariSinifiDegisti' });
      return { id: cariId, sinif };
    });
  });
}
