import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import { IRSALIYE_TURLERI, irsaliyeHatasi, irsaliyeNo, irsaliyeTuru, plakaDuzenle, tcknGecerli, teslimSonrasiDurum, ublIrsaliyeXml, type IrsaliyeTuru, type SiparissizIrsaliyeGirdisi } from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, izinVarMi, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { wmsIrsaliyeIptalEngeli } from './wms.js';
import { depoKontrol, hareketYaz, urunKontrol } from './stok.js';
import { tanimKontrol } from './satis.js';
import { onEkGetir, seriSec } from './numaralandirma.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const saatIst = () => new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export const irsaliyeGirdisi = z.object({
  satirlar: z.array(z.object({ satirId: z.string().uuid(), miktar: z.coerce.number().nonnegative() })).min(1).max(200),
  tarih: z.preprocess(bos, z.string().date().optional()),
  /** Alışta tedarikçinin irsaliye numarası; satışta serbest not. */
  belgeNo: z.preprocess(bos, z.string().trim().max(50).optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  plaka: z.preprocess(bos, z.string().trim().max(15).transform((p, c) => {
    const d = plakaDuzenle(p);
    if (!d) { c.addIssue({ code: 'custom', message: 'Plaka geçersiz (ör. 34 ABC 123)' }); return z.NEVER; }
    return d;
  }).optional()),
  soforAd: z.preprocess(bos, z.string().trim().max(100).optional()),
  soforTckn: z.preprocess(bos, z.string().trim().refine(tcknGecerli, 'T.C. kimlik numarası geçersiz').optional()),
  teslimAdresi: z.preprocess(bos, z.string().trim().max(500).optional()),
});
export type IrsaliyeGirdisi = z.infer<typeof irsaliyeGirdisi>;

/**
 * Sıradaki irsaliye numarası. Satışta firma e-İrsaliye ön eki tanımladıysa GİB biçimi (ön ek + yıl + 9 hane),
 * değilse IRS-2026-00001; alışta AIR-2026-00001 (tedarikçinin numarası belge_no'da tutulur).
 */
export async function irsaliyeNumarasi(tx: TxSql, firmaId: string, yon: 'satis' | 'alis', tarih: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':irsaliye'}, 0))`;
  const yil = tarih.slice(0, 4);
  const [f] = await tx`SELECT irsaliye_on_eki FROM erp.firma WHERE id = ${firmaId}`;
  // e-İrsaliye numarası varsayılan e-İrsaliye serisinden (yoksa ayarlardaki ön ekten); kâğıt irsaliye sistem ön ekiyle.
  const seri = yon === 'satis' ? (await seriSec(tx, firmaId, ['eirsaliye']))?.kod ?? f?.irsaliye_on_eki ?? null : null;
  const onEk: string | null = seri;
  const ic = await onEkGetir(tx, firmaId, yon === 'satis' ? 'irsaliye_satis' : 'irsaliye_alis');
  const kalip = onEk ? `${onEk}${yil}%` : `${ic}-${yil}-%`;
  const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.irsaliye WHERE firma_id = ${firmaId} AND no LIKE ${kalip}`;
  const no = onEk ? irsaliyeNo(onEk, Number(yil), sira) : `${ic}-${yil}-${String(sira).padStart(5, '0')}`;
  return { sira: sira as number, no, gib: !!onEk };
}

interface SatirKaydi {
  id: string; sira: number; urun_id: string; miktar: number; teslim_miktar: number; birim_fiyat: number; iskonto_orani: number;
  urun_ad: string; kod: string; birim: string; kritik_stok: string; bakiye_kontrolu: boolean; planli: number;
}

/**
 * Siparişten irsaliye: seçilen miktarlar stoktan düşer (satış) ya da stoğa girer (alış),
 * sipariş teslim miktarı ve durumu güncellenir. Satışta e-İrsaliye ön eki varsa UBL XML'i üretilir.
 */
export async function siparistenIrsaliye(tx: TxSql, yetki: Yetki, firmaId: string, siparisId: string, g: IrsaliyeGirdisi): Promise<string> {
  if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'İrsaliye için stok yazma yetkisi gerekir.');
  const [s] = await tx`SELECT s.id, s.tur, s.no, s.tarih::text AS tarih, s.durum, s.depo_id, s.cari_id
    FROM erp.siparis s WHERE s.id = ${siparisId} AND s.firma_id = ${firmaId} FOR UPDATE`;
  if (!s) throw bulunamadi('Sipariş');
  if (!['onaylandi', 'kismi'].includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'İrsaliye için sipariş onaylı olmalı.');
  const satis = s.tur === 'satis';
  const tarih = g.tarih ?? bugunIst();
  if (tarih > bugunIst()) throw new IsHatasi(400, 'gecersiz_girdi', 'İrsaliye tarihi ileri bir gün olamaz.');
  if (!satis && !g.belgeNo) throw new IsHatasi(400, 'gecersiz_girdi', 'Mal kabulde tedarikçinin irsaliye numarasını girin.');

  const satirlar = await tx<SatirKaydi[]>`
    SELECT ss.id, ss.sira, ss.urun_id, ss.miktar::float8 AS miktar, ss.teslim_miktar::float8 AS teslim_miktar,
           ss.birim_fiyat::float8 AS birim_fiyat, ss.iskonto_orani::float8 AS iskonto_orani,
           u.ad AS urun_ad, u.kod, u.birim, u.kritik_stok, u.bakiye_kontrolu,
           coalesce((SELECT sum(x.miktar) FROM erp.sevkiyat_satir x JOIN erp.sevkiyat sv ON sv.id = x.sevkiyat_id
                     WHERE x.siparis_satir_id = ss.id AND sv.durum IN ('planlandi', 'toplandi')), 0)::float8 AS planli
    FROM erp.siparis_satir ss JOIN erp.urun u ON u.id = ss.urun_id WHERE ss.siparis_id = ${siparisId} ORDER BY ss.sira`;
  const kalemler = g.satirlar.filter((x) => x.miktar > 0).map((t) => {
    const x = satirlar.find((y) => y.id === t.satirId);
    if (!x) throw bulunamadi('Sipariş satırı');
    const kalan = r3(x.miktar - x.teslim_miktar - x.planli);
    if (t.miktar > kalan + 1e-9) {
      throw new IsHatasi(400, 'gecersiz_girdi', x.planli > 0
        ? `${x.urun_ad} için ${x.planli} açık sevkiyatta; en fazla ${kalan} irsaliyelenebilir.`
        : `${x.urun_ad} için en fazla ${kalan} irsaliyelenebilir.`);
    }
    return { ...x, adet: t.miktar };
  });
  if (!kalemler.length) throw new IsHatasi(400, 'gecersiz_girdi', 'İrsaliyelenecek miktar girilmedi.');

  const { sira, no, gib } = await irsaliyeNumarasi(tx, firmaId, satis ? 'satis' : 'alis', tarih);
  const [cari] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce FROM erp.cari WHERE id = ${s.cari_id}`;
  const [ir] = await tx`
    INSERT INTO erp.irsaliye (firma_id, yon, sira, no, tarih, cari_id, siparis_id, depo_id, belge_no, aciklama,
                              plaka, sofor_ad, sofor_tckn, teslim_adresi, olusturan, evrak_turu)
    VALUES (${firmaId}, ${satis ? 'satis' : 'alis'}, ${sira}, ${no}, ${tarih}, ${s.cari_id}, ${siparisId}, ${s.depo_id},
            ${g.belgeNo ?? null}, ${g.aciklama ?? null}, ${g.plaka ?? null}, ${g.soforAd ?? null}, ${g.soforTckn ?? null},
            ${g.teslimAdresi ?? (satis ? cari.adres : null) ?? null}, ${yetki.kullaniciId}, ${satis ? 'toptan_satis' : 'toptan_alis'})
    RETURNING id, ettn`;
  const zaman = tarih === bugunIst() ? undefined : `${tarih}T12:00:00+03:00`;
  for (const [i, x] of kalemler.entries()) {
    await tx`INSERT INTO erp.irsaliye_satir (irsaliye_id, firma_id, sira, siparis_satir_id, urun_id, miktar)
      VALUES (${ir.id}, ${firmaId}, ${i + 1}, ${x.id}, ${x.urun_id}, ${x.adet})`;
    await hareketYaz(tx, yetki, firmaId, {
      depoId: s.depo_id, urun: { id: x.urun_id, kod: x.kod, ad: x.urun_ad, kritik_stok: x.kritik_stok, bakiye_kontrolu: x.bakiye_kontrolu },
      tur: satis ? 'sevk' : 'kabul', yon: satis ? -1 : 1, miktar: x.adet,
      birimMaliyet: satis ? undefined : x.birim_fiyat * (1 - x.iskonto_orani / 100),
      belgeNo: satis ? no : g.belgeNo ?? no, aciklama: `${s.no} ${satis ? 'sevk irsaliyesi' : 'mal kabul irsaliyesi'} ${no}`,
      siparisId, irsaliyeId: ir.id, tarih: zaman,
    });
    const [ok] = await tx`UPDATE erp.siparis_satir SET teslim_miktar = teslim_miktar + ${x.adet}
      WHERE id = ${x.id} AND teslim_miktar + ${x.adet} <= miktar RETURNING id`;
    if (!ok) throw new IsHatasi(409, 'cakisma', `${x.urun_ad} için sipariş miktarı aşılıyor.`);
  }
  const tum = await tx`SELECT miktar::float8 AS miktar, teslim_miktar::float8 AS "teslimMiktar" FROM erp.siparis_satir WHERE siparis_id = ${siparisId}`;
  await tx`UPDATE erp.siparis SET durum = ${teslimSonrasiDurum(tum as never)} WHERE id = ${siparisId}`;

  if (satis && gib) {
    const [firma] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce FROM erp.firma WHERE id = ${firmaId}`;
    const xml = ublIrsaliyeXml({
      no, ettn: ir.ettn, tarih, saat: saatIst(), notlar: [g.aciklama].filter(Boolean) as string[],
      siparis: { no: s.no, tarih: s.tarih },
      gonderici: { vknTckn: firma.vergi_no, unvan: firma.unvan, vergiDairesi: firma.vergi_dairesi, adres: firma.adres, il: firma.il, ilce: firma.ilce },
      alici: { vknTckn: cari.vergi_no ?? '11111111111', unvan: cari.unvan, vergiDairesi: cari.vergi_dairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
      teslimAdresi: { adres: g.teslimAdresi ?? cari.adres, il: cari.il, ilce: cari.ilce },
      sevk: { tarih, saat: saatIst(), plaka: g.plaka ?? null, sofor: g.soforAd && g.soforTckn ? { ad: g.soforAd, tckn: g.soforTckn } : null },
      satirlar: kalemler.map((x, i) => ({ sira: i + 1, urunKodu: x.kod, urunAdi: x.urun_ad, miktar: x.adet, birim: x.birim, siparisSatirSira: x.sira })),
    });
    await tx`UPDATE erp.irsaliye i SET xml = ${xml}, e_durum = CASE WHEN c.eirsaliye_etiket IS NOT NULL THEN 'hazir' END FROM erp.cari c WHERE c.id = i.cari_id AND i.id = ${ir.id}`;
  }
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'irsaliye', kayitId: ir.id,
    sonraki: { no, siparisId, satirlar: kalemler.map((x) => ({ satirId: x.id, miktar: x.adet })) }, olay: 'IrsaliyeOlusturuldu' });
  return ir.id;
}

const siparissizGirdi = z.object({
  evrakTuru: z.enum(IRSALIYE_TURLERI.map((t) => t.kod) as [IrsaliyeTuru, ...IrsaliyeTuru[]]),
  cariId: z.string().uuid(), depoId: z.string().uuid(),
  tarih: z.preprocess(bos, z.string().date().optional()),
  belgeNo: z.preprocess(bos, z.string().trim().max(50).optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  plaka: z.preprocess(bos, z.string().trim().max(15).optional()),
  soforAd: z.preprocess(bos, z.string().trim().max(100).optional()),
  soforTckn: z.preprocess(bos, z.string().trim().optional()),
  teslimAdresi: z.preprocess(bos, z.string().trim().max(500).optional()),
  iadeNedeniId: z.preprocess(bos, z.string().uuid().optional()),
  personelId: z.preprocess(bos, z.string().uuid().optional()),
  satirlar: z.array(z.object({
    urunId: z.string().uuid(), miktar: z.coerce.number(), birimFiyat: z.coerce.number().default(0),
    iskontoOrani: z.coerce.number().default(0), kdvOrani: z.coerce.number().int().default(20),
  })).min(1).max(200),
});

/**
 * Siparişsiz irsaliye (satış, satış iade, alış, satınalma iade): stok irsaliyeyle hareket eder,
 * satırlar fiyatlı tutulur ve sonradan "irsaliyelerden fatura" ile faturalanır.
 * Çıkış irsaliyeleri firmanın giden serisinden (e-İrsaliye ön eki varsa GİB numarası ve XML) numaralanır.
 */
export async function siparissizIrsaliye(tx: TxSql, yetki: Yetki, firmaId: string, g: SiparissizIrsaliyeGirdisi): Promise<string> {
  if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'İrsaliye için stok yazma yetkisi gerekir.');
  const h = irsaliyeHatasi(g, bugunIst());
  if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
  const t = irsaliyeTuru(g.evrakTuru);
  const [cari] = await tx`SELECT id, kod, unvan, tur, sinif, aktif, vergi_no, vergi_dairesi, adres, il, ilce FROM erp.cari WHERE id = ${g.cariId} AND firma_id = ${firmaId}`;
  if (!cari || !cari.aktif) throw bulunamadi('Cari');
  if (cari.sinif === 'aday') throw new IsHatasi(400, 'gecersiz_girdi', 'Cari adayına irsaliye düzenlenemez; önce cari karta dönüştürün.');
  if (t.cari === 'musteri' && cari.tur === 'tedarikci') throw new IsHatasi(400, 'gecersiz_girdi', `${t.ad} müşteri için düzenlenir; tedarikçi seçildi.`);
  if (t.cari === 'tedarikci' && cari.tur === 'musteri') throw new IsHatasi(400, 'gecersiz_girdi', `${t.ad} tedarikçi için düzenlenir; müşteri seçildi.`);
  await depoKontrol(tx, firmaId, g.depoId);
  await tanimKontrol(tx, firmaId, g.iadeNedeniId, t.yon === 'satis' ? 'iade_nedeni' : 'sa_iade_nedeni', 'İade nedeni');
  await tanimKontrol(tx, firmaId, g.personelId, t.yon === 'satis' ? 'personel' : 'sa_personel', 'Personel');
  const urunler = new Map<string, { id: string; kod: string; ad: string; birim: string; hesap_turu: string; kritik_stok: string; bakiye_kontrolu: boolean }>();
  for (const x of g.satirlar) {
    if (urunler.has(x.urunId)) continue;
    await urunKontrol(tx, x.urunId);
    const [u] = await tx`SELECT id, kod, ad, birim, hesap_turu, kritik_stok, bakiye_kontrolu FROM erp.urun WHERE id = ${x.urunId}`;
    if (u.hesap_turu === 'hizmet') throw new IsHatasi(400, 'gecersiz_girdi', `${u.ad} hizmet kartı; irsaliyeye yalnızca stoklu ürün girer.`);
    urunler.set(x.urunId, u as never);
  }
  const tarih = g.tarih ?? bugunIst();
  const cikis = t.stok === 'cikis';
  const { sira, no, gib } = await irsaliyeNumarasi(tx, firmaId, cikis ? 'satis' : 'alis', tarih);
  const plaka = g.plaka ? plakaDuzenle(g.plaka)! : null;
  const [ir] = await tx`
    INSERT INTO erp.irsaliye (firma_id, yon, evrak_turu, sira, no, tarih, cari_id, siparis_id, depo_id, belge_no, aciklama,
                              plaka, sofor_ad, sofor_tckn, teslim_adresi, iade_nedeni_id, personel_id, olusturan)
    VALUES (${firmaId}, ${t.yon}, ${t.kod}, ${sira}, ${no}, ${tarih}, ${cari.id}, null, ${g.depoId}, ${g.belgeNo ?? null}, ${g.aciklama ?? null},
            ${plaka}, ${g.soforAd ?? null}, ${g.soforTckn ?? null}, ${g.teslimAdresi ?? (cikis ? cari.adres : null) ?? null},
            ${t.iade ? g.iadeNedeniId ?? null : null}, ${g.personelId ?? null}, ${yetki.kullaniciId})
    RETURNING id, ettn`;
  const zaman = tarih === bugunIst() ? undefined : `${tarih}T12:00:00+03:00`;
  for (const [i, x] of g.satirlar.entries()) {
    const u = urunler.get(x.urunId)!;
    await tx`INSERT INTO erp.irsaliye_satir (irsaliye_id, firma_id, sira, siparis_satir_id, urun_id, miktar, birim_fiyat, iskonto_orani, kdv_orani)
      VALUES (${ir.id}, ${firmaId}, ${i + 1}, null, ${u.id}, ${x.miktar}, ${x.birimFiyat}, ${x.iskontoOrani}, ${x.kdvOrani})`;
    if (u.hesap_turu === 'demirbas') continue;
    await hareketYaz(tx, yetki, firmaId, {
      depoId: g.depoId, urun: u, tur: t.iade ? 'iade' : cikis ? 'sevk' : 'kabul', yon: cikis ? -1 : 1, miktar: x.miktar,
      birimMaliyet: !cikis && !t.iade ? x.birimFiyat * (1 - x.iskontoOrani / 100) : undefined,
      belgeNo: cikis ? no : g.belgeNo ?? no, aciklama: `${t.ad} ${no} · ${cari.unvan}`, irsaliyeId: ir.id, tarih: zaman,
    });
  }
  if (cikis && gib) {
    const [firma] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce FROM erp.firma WHERE id = ${firmaId}`;
    const xml = ublIrsaliyeXml({
      no, ettn: ir.ettn, tarih, saat: saatIst(), notlar: [g.aciklama, t.ad].filter(Boolean) as string[],
      gonderici: { vknTckn: firma.vergi_no, unvan: firma.unvan, vergiDairesi: firma.vergi_dairesi, adres: firma.adres, il: firma.il, ilce: firma.ilce },
      alici: { vknTckn: cari.vergi_no ?? '11111111111', unvan: cari.unvan, vergiDairesi: cari.vergi_dairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce },
      teslimAdresi: { adres: g.teslimAdresi ?? cari.adres, il: cari.il, ilce: cari.ilce },
      sevk: { tarih, saat: saatIst(), plaka, sofor: g.soforAd && g.soforTckn ? { ad: g.soforAd, tckn: g.soforTckn } : null },
      satirlar: g.satirlar.map((x, i) => { const u = urunler.get(x.urunId)!; return { sira: i + 1, urunKodu: u.kod, urunAdi: u.ad, miktar: x.miktar, birim: u.birim }; }),
    });
    await tx`UPDATE erp.irsaliye i SET xml = ${xml}, e_durum = CASE WHEN c.eirsaliye_etiket IS NOT NULL THEN 'hazir' END FROM erp.cari c WHERE c.id = i.cari_id AND i.id = ${ir.id}`;
  }
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'irsaliye', kayitId: ir.id,
    sonraki: { no, evrakTuru: t.kod, satirlar: g.satirlar }, olay: 'IrsaliyeOlusturuldu' });
  return ir.id;
}

const DURUM_SQL = `CASE WHEN i.iptal THEN 'iptal'
  WHEN coalesce(t.fatura, 0) = 0 THEN 'acik'
  WHEN t.fatura + 0.0005 >= t.miktar THEN 'faturalandi' ELSE 'kismi' END`;
const ALANLAR = `i.id, i.yon, i.evrak_turu AS "evrakTuru", n.ad AS "iadeNedeni", p.ad AS "personel", i.no, i.tarih::text AS tarih, i.ettn, i.cari_id AS "cariId", c.unvan AS "cariUnvan", c.kod AS "cariKodu",
  i.siparis_id AS "siparisId", s.no AS "siparisNo", i.depo_id AS "depoId", d.ad AS "depoAdi",
  i.sevkiyat_id AS "sevkiyatId", sv.no AS "sevkiyatNo", i.belge_no AS "belgeNo", i.aciklama, i.plaka, i.sofor_ad AS "soforAd",
  i.teslim_adresi AS "teslimAdresi", (i.xml IS NOT NULL) AS "xmlVar", i.iptal,
  CASE WHEN i.sevkiyat_id IS NOT NULL THEN sv.e_durum ELSE i.e_durum END AS "eDurum",
  CASE WHEN i.sevkiyat_id IS NOT NULL THEN sv.entegrator_mesaj ELSE i.entegrator_mesaj END AS "entegratorMesaj",
  coalesce(t.satir, 0)::int AS "satirSayisi", coalesce(t.miktar, 0)::float8 AS "toplamMiktar", coalesce(t.tutar, 0)::float8 AS tutar,
  ${DURUM_SQL} AS durum`;
const KATILIM = `FROM erp.irsaliye i
  JOIN erp.cari c ON c.id = i.cari_id LEFT JOIN erp.siparis s ON s.id = i.siparis_id JOIN erp.depo d ON d.id = i.depo_id
  LEFT JOIN erp.sevkiyat sv ON sv.id = i.sevkiyat_id
  LEFT JOIN erp.satis_tanim n ON n.id = i.iade_nedeni_id LEFT JOIN erp.satis_tanim p ON p.id = i.personel_id
  LEFT JOIN LATERAL (SELECT count(*) AS satir, sum(x.miktar) AS miktar, sum(x.fatura_miktar) AS fatura,
      sum(round(x.miktar * coalesce(ss.birim_fiyat, x.birim_fiyat) * (1 - coalesce(ss.iskonto_orani, x.iskonto_orani) / 100), 2)) AS tutar
    FROM erp.irsaliye_satir x LEFT JOIN erp.siparis_satir ss ON ss.id = x.siparis_satir_id WHERE x.irsaliye_id = i.id) t ON true`;

export async function irsaliyeDetay(tx: TxSql, firmaId: string, id: string) {
  const [i] = await tx`SELECT ${tx.unsafe(ALANLAR)} ${tx.unsafe(KATILIM)} WHERE i.id = ${id} AND i.firma_id = ${firmaId}`;
  if (!i) throw bulunamadi('İrsaliye');
  const satirlar = await tx`
    SELECT x.id, x.sira, x.siparis_satir_id AS "siparisSatirId", x.urun_id AS "urunId", u.kod AS "urunKodu", u.ad AS "urunAdi", u.birim,
           x.miktar::float8 AS miktar, x.fatura_miktar::float8 AS "faturaMiktar", coalesce(ss.birim_fiyat, x.birim_fiyat)::float8 AS "birimFiyat",
           coalesce(ss.iskonto_orani, x.iskonto_orani)::float8 AS "iskontoOrani", coalesce(ss.kdv_orani, x.kdv_orani) AS "kdvOrani",
           round(x.miktar * coalesce(ss.birim_fiyat, x.birim_fiyat) * (1 - coalesce(ss.iskonto_orani, x.iskonto_orani) / 100), 2)::float8 AS tutar
    FROM erp.irsaliye_satir x JOIN erp.urun u ON u.id = x.urun_id LEFT JOIN erp.siparis_satir ss ON ss.id = x.siparis_satir_id
    WHERE x.irsaliye_id = ${id} ORDER BY x.sira`;
  const faturalar = await tx`SELECT f.id, f.no, f.tarih::text AS tarih, f.genel_toplam::float8 AS "genelToplam", f.durum
    FROM erp.irsaliye_fatura x JOIN erp.fatura f ON f.id = x.fatura_id WHERE x.irsaliye_id = ${id} ORDER BY f.tarih, f.no`;
  return { ...i, satirlar, faturalar };
}

export async function siparisIrsaliyeleri(tx: TxSql, firmaId: string, siparisId: string) {
  return tx`SELECT ${tx.unsafe(ALANLAR)} ${tx.unsafe(KATILIM)} WHERE i.siparis_id = ${siparisId} AND i.firma_id = ${firmaId}
    ORDER BY i.tarih, i.olusturma_zamani`;
}

const listeSorgusu = z.object({
  yon: z.preprocess(bos, z.enum(['satis', 'alis']).optional()),
  evrakTuru: z.preprocess(bos, z.enum(IRSALIYE_TURLERI.map((t) => t.kod) as [IrsaliyeTuru, ...IrsaliyeTuru[]]).optional()),
  durum: z.preprocess(bos, z.enum(['acik', 'kismi', 'faturalandi', 'iptal', 'faturalanmamis']).optional()),
  cariId: z.preprocess(bos, z.string().uuid().optional()),
  siparisId: z.preprocess(bos, z.string().uuid().optional()),
  baslangic: z.preprocess(bos, z.string().date().optional()),
  bitis: z.preprocess(bos, z.string().date().optional()),
  ara: z.preprocess(bos, z.string().trim().max(100).optional()),
});

export async function irsaliyeRotalari(app: FastifyInstance): Promise<void> {
  app.get('/firmalar/:firmaId/irsaliyeler', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
    const q = listeSorgusu.parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const ara = q.ara ? `%${q.ara.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;
      const satirlar = await tx`SELECT ${tx.unsafe(ALANLAR)} ${tx.unsafe(KATILIM)}
        WHERE i.firma_id = ${firmaId}
          ${q.yon ? tx`AND i.yon = ${q.yon}` : tx``}
          ${q.evrakTuru ? tx`AND i.evrak_turu = ${q.evrakTuru}` : tx``}
          ${q.cariId ? tx`AND i.cari_id = ${q.cariId}` : tx``}
          ${q.siparisId ? tx`AND i.siparis_id = ${q.siparisId}` : tx``}
          ${q.baslangic ? tx`AND i.tarih >= ${q.baslangic}` : tx``}
          ${q.bitis ? tx`AND i.tarih <= ${q.bitis}` : tx``}
          ${ara ? tx`AND (i.no ILIKE ${ara} OR c.unvan ILIKE ${ara} OR coalesce(s.no, '') ILIKE ${ara} OR coalesce(i.belge_no, '') ILIKE ${ara})` : tx``}
        ORDER BY i.tarih DESC, i.olusturma_zamani DESC LIMIT 1000`;
      return q.durum ? satirlar.filter((x) => (q.durum === 'faturalanmamis' ? x.durum === 'acik' || x.durum === 'kismi' : x.durum === q.durum)) : satirlar;
    });
  });

  app.get('/firmalar/:firmaId/irsaliyeler/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
    return app.baglamla(istek, (tx) => irsaliyeDetay(tx, firmaId, id));
  });

  app.post('/firmalar/:firmaId/irsaliyeler', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    const g = siparissizGirdi.parse(istek.body) as SiparissizIrsaliyeGirdisi;
    const sonuc = await app.baglamla(istek, async (tx) => irsaliyeDetay(tx, firmaId, await siparissizIrsaliye(tx, yetki, firmaId, g)));
    return yanit.status(201).send(sonuc);
  });

  app.post('/firmalar/:firmaId/siparisler/:id/irsaliye', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    const g = irsaliyeGirdisi.parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => irsaliyeDetay(tx, firmaId, await siparistenIrsaliye(tx, yetki, firmaId, id, g)));
    return yanit.status(201).send(sonuc);
  });

  /** Faturalanmamış, sevkiyattan gelmeyen irsaliye iptal edilir: stok hareketleri geri alınır, sipariş açılır. */
  app.post('/firmalar/:firmaId/irsaliyeler/:id/iptal', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'siparis.yaz');
    if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'İrsaliye iptali için stok yazma yetkisi gerekir.');
    return app.baglamla(istek, async (tx) => {
      const [i] = await tx`SELECT id, no, iptal, sevkiyat_id, siparis_id, depo_id FROM erp.irsaliye WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
      if (!i) throw bulunamadi('İrsaliye');
      if (i.iptal) throw new IsHatasi(409, 'gecersiz_durum', 'İrsaliye zaten iptal edilmiş.');
      if (i.sevkiyat_id) throw new IsHatasi(409, 'gecersiz_durum', 'Sevkiyattan oluşan irsaliye sevkiyat ekranından yönetilir.');
      await wmsIrsaliyeIptalEngeli(tx, id);
      if (i.siparis_id) await tx`SELECT id FROM erp.siparis WHERE id = ${i.siparis_id} FOR UPDATE`;
      const satirlar = await tx`SELECT siparis_satir_id, urun_id, miktar::float8 AS miktar, fatura_miktar::float8 AS fatura FROM erp.irsaliye_satir WHERE irsaliye_id = ${id}`;
      if (satirlar.some((x) => x.fatura > 0)) throw new IsHatasi(409, 'gecersiz_durum', 'Faturalanmış irsaliye iptal edilemez. Önce faturayı iade edin.');
      const silinen = await tx`DELETE FROM erp.stok_hareket WHERE irsaliye_id = ${id} RETURNING urun_id`;
      if (silinen.length === 0 && satirlar.length) throw new IsHatasi(403, 'yasak', 'Hareketler silinemedi.');
      // Mal kabulün iptali stoğu düşürür: eksiye düşen ürün varsa geri al
      for (const x of satirlar) {
        const [r] = await tx`SELECT u.ad, u.bakiye_kontrolu, coalesce((SELECT sum(yon * miktar) FROM erp.stok_hareket
            WHERE depo_id = ${i.depo_id} AND urun_id = ${x.urun_id}), 0)::float8 AS m FROM erp.urun u WHERE u.id = ${x.urun_id}`;
        if (r.bakiye_kontrolu !== false && r.m < -1e-9) {
          throw new IsHatasi(409, 'yetersiz_stok', `İptal ${r.ad} stoğunu eksiye düşürür (${r.m}). Önce çıkışları düzeltin.`);
        }
        if (x.siparis_satir_id) await tx`UPDATE erp.siparis_satir SET teslim_miktar = greatest(teslim_miktar - ${x.miktar}, 0) WHERE id = ${x.siparis_satir_id}`;
      }
      if (i.siparis_id) {
        const tum = await tx`SELECT miktar::float8 AS miktar, teslim_miktar::float8 AS "teslimMiktar" FROM erp.siparis_satir WHERE siparis_id = ${i.siparis_id}`;
        await tx`UPDATE erp.siparis SET durum = ${teslimSonrasiDurum(tum as never)} WHERE id = ${i.siparis_id}`;
      }
      await tx`UPDATE erp.irsaliye SET iptal = true WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'irsaliye', kayitId: id, onceki: { iptal: false }, sonraki: { iptal: true }, olay: 'IrsaliyeIptalEdildi' });
      return irsaliyeDetay(tx, firmaId, id);
    });
  });

  app.get('/firmalar/:firmaId/irsaliyeler/:id/xml', async (istek, yanit) => {
    const { firmaId, id } = idParam.parse(istek.params);
    firmaIzniGerekli(istek.yetki, firmaId, 'siparis.oku');
    const [i] = await app.baglamla(istek, (tx) => tx`SELECT no, xml FROM erp.irsaliye WHERE id = ${id} AND firma_id = ${firmaId}`);
    if (!i) throw bulunamadi('İrsaliye');
    if (!i.xml) throw new IsHatasi(404, 'bulunamadi', 'Bu irsaliyenin e-İrsaliye XML\'i yok.');
    return yanit.header('content-type', 'application/xml; charset=utf-8')
      .header('content-disposition', `attachment; filename="${i.no}.xml"`).send(i.xml);
  });
}
