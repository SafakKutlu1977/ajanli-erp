/**
 * Taşıma yönetimi (TMS): şoförler, araç ayrıntıları ve belge süreleri, navlun tarifeleri, seferler
 * (bir araçla birden çok sevkiyat), rota optimizasyonu, yükleme planı ve kapasite denetimi,
 * teslimat takibi (varış, teslim, teslim edilemedi, konum), sefer masrafları ve navlun maliyetinin
 * sevkiyatlara dağıtımı.
 *
 * Sefer yola çıkınca her durağın sevkiyatı sevkiyat modülünün yola çıkış işlemiyle (stok düşer,
 * irsaliye ve e-İrsaliye oluşur) yola çıkarılır; durak teslim edilince sevkiyat teslim edilir.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  ARAC_TIPLERI, EHLIYET_SINIFLARI, TESLIM_EDILEMEDI_NEDENLERI, VARSAYILAN_ROTA_AYARI, belgeUyarilari, birimOlcu, ehliyetYeterli, koordinatGecerli,
  maliyetDagit, navlunHesapla, plakaDuzenle, rotaOptimize, rotaOzeti, seferMaliyeti, seferNo, tcknGecerli, yuklemePlani, zamanSapmasiDk,
  type DagitimYontemi, type RotaAyari,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, izinVarMi, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { sevkiyatiTeslimEt, sevkiyatiYolaCikar } from './sevkiyat.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const durakParam = idParam.extend({ durakId: z.string().uuid() });
const bos = (v: unknown) => (v === '' || v === null ? undefined : v);
const metin = (en: number) => z.preprocess(bos, z.string().trim().max(en).optional());
const uuidOps = z.preprocess(bos, z.string().uuid().optional());
const tarihOps = z.preprocess(bos, z.string().date().optional());
const sayiOps = z.preprocess(bos, z.coerce.number().nonnegative().optional());
const pozitifOps = z.preprocess(bos, z.coerce.number().positive().optional());
const enlem = z.preprocess(bos, z.coerce.number().min(-90).max(90).optional());
const boylam = z.preprocess(bos, z.coerce.number().min(-180).max(180).optional());
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const y2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const tckn = z.preprocess(bos, z.string().trim().refine(tcknGecerli, 'T.C. kimlik numarası geçersiz').optional());
const plaka = z.string().transform((p, c) => {
  const d = plakaDuzenle(p);
  if (!d) { c.addIssue({ code: 'custom', message: 'Plaka geçersiz (ör. 34 ABC 123)' }); return z.NEVER; }
  return d;
});

const soforGirdisi = z.object({
  adSoyad: z.string().trim().min(2).max(100), tckn, telefon: metin(30),
  ehliyetSinifi: z.preprocess(bos, z.enum(EHLIYET_SINIFLARI).optional()), ehliyetNo: metin(30),
  ehliyetBitis: tarihOps, srcBitis: tarihOps, psikoteknikBitis: tarihOps,
  gunlukHarcirah: z.coerce.number().nonnegative().default(0), aktif: z.boolean().default(true),
});
const aracGirdisi = z.object({
  plaka, ad: metin(100), tip: z.preprocess(bos, z.enum(ARAC_TIPLERI).optional()),
  sahiplik: z.enum(['oz', 'kiralik', 'taseron']).default('oz'), taseronCariId: uuidOps,
  kapasiteKg: pozitifOps, kapasiteM3: pozitifOps, kapasitePalet: z.preprocess(bos, z.coerce.number().int().positive().optional()),
  yakitTuketimi: pozitifOps, km: z.coerce.number().nonnegative().default(0),
  muayeneBitis: tarihOps, sigortaBitis: tarihOps, kaskoBitis: tarihOps, sogutmali: z.boolean().default(false),
  soforId: uuidOps, aktif: z.boolean().default(true),
}).refine((a) => a.sahiplik !== 'taseron' || !!a.taseronCariId, { message: 'Taşeron araçta nakliyeci cari seçilmeli.', path: ['taseronCariId'] });
const tarifeGirdisi = z.object({
  ad: z.string().trim().min(2).max(100), taseronCariId: uuidOps,
  sabitUcret: z.coerce.number().nonnegative().default(0), kmUcreti: z.coerce.number().nonnegative().default(0),
  kgUcreti: z.coerce.number().nonnegative().default(0), desiUcreti: z.coerce.number().nonnegative().default(0),
  durakUcreti: z.coerce.number().nonnegative().default(0), asgariUcret: z.coerce.number().nonnegative().default(0), aktif: z.boolean().default(true),
});
const ayarGirdisi = z.object({
  yakitFiyati: z.coerce.number().nonnegative(), yolKatsayisi: z.coerce.number().min(1).max(3), ortalamaHiz: z.coerce.number().min(5).max(120),
  durakSuresi: z.coerce.number().int().min(0).max(240), dagitimYontemi: z.enum(['agirlik', 'desi', 'esit', 'mesafe']),
  depoyaDonus: z.boolean(), kapasiteAsimiEngelle: z.boolean(),
});
const seferGirdisi = z.object({
  tarih: tarihOps, planlananCikis: z.preprocess(bos, z.string().datetime({ offset: true }).optional()),
  depoId: z.string().uuid(), aracId: z.string().uuid(), soforId: uuidOps, tarifeId: uuidOps, aciklama: metin(500),
  sevkiyatIdler: z.array(z.string().uuid()).min(1, 'En az bir sevkiyat seçin.').max(60),
  optimize: z.boolean().default(true),
});

interface TmsAyari { yakitFiyati: number; dagitimYontemi: DagitimYontemi; depoyaDonus: boolean; kapasiteAsimiEngelle: boolean; rota: RotaAyari }

async function ayarGetir(tx: TxSql, firmaId: string): Promise<TmsAyari> {
  const [a] = await tx`SELECT yakit_fiyati::float8 AS "yakitFiyati", yol_katsayisi::float8 AS k, ortalama_hiz::float8 AS h, durak_suresi AS d,
      dagitim_yontemi AS "dagitimYontemi", depoya_donus AS "depoyaDonus", kapasite_asimi_engelle AS "kapasiteAsimiEngelle"
    FROM erp.tms_ayar WHERE firma_id = ${firmaId}`;
  if (!a) return { yakitFiyati: 0, dagitimYontemi: 'agirlik', depoyaDonus: true, kapasiteAsimiEngelle: true, rota: VARSAYILAN_ROTA_AYARI };
  return { yakitFiyati: a.yakitFiyati, dagitimYontemi: a.dagitimYontemi, depoyaDonus: a.depoyaDonus, kapasiteAsimiEngelle: a.kapasiteAsimiEngelle,
    rota: { ...VARSAYILAN_ROTA_AYARI, yolKatsayisi: a.k, ortalamaHizKmh: a.h, durakSuresiDk: a.d } };
}

/** Sevkiyatın yükü: satırların (toplananın, yoksa planlananın) stok kartı kargo ölçüleriyle ağırlığı, hacmi, desisi. */
async function sevkiyatYukleri(tx: TxSql, ids: string[]) {
  const r = await tx`SELECT x.sevkiyat_id AS id, coalesce(x.toplanan, x.miktar)::float8 AS m, u.eticaret
    FROM erp.sevkiyat_satir x JOIN erp.urun u ON u.id = x.urun_id WHERE x.sevkiyat_id = ANY(${ids}::uuid[])`;
  const y = new Map<string, { kg: number; m3: number; desi: number; olcusuz: number }>();
  for (const id of ids) y.set(id, { kg: 0, m3: 0, desi: 0, olcusuz: 0 });
  for (const x of r) {
    const o = birimOlcu(x.eticaret as never);
    const t = y.get(x.id)!;
    t.kg += o.kg * x.m; t.m3 += o.m3 * x.m; t.desi += o.desi * x.m;
    if (!o.olcuVar) t.olcusuz++;
  }
  return y;
}

async function seferKilitle(tx: TxSql, firmaId: string, id: string) {
  const [s] = await tx`SELECT id, no, durum, depo_id, arac_id, sofor_id, tarife_id, baslangic_km, planlanan_km, cikis_zamani, planlanan_cikis, tarih::text AS tarih
    FROM erp.tms_sefer WHERE id = ${id} AND firma_id = ${firmaId} FOR UPDATE`;
  if (!s) throw bulunamadi('Sefer');
  return s as { id: string; no: string; durum: string; depo_id: string; arac_id: string; sofor_id: string | null; tarife_id: string | null;
    baslangic_km: string | null; planlanan_km: string | null; cikis_zamani: Date | null; planlanan_cikis: Date | null; tarih: string };
}
const durumGerekli = (s: { durum: string }, izinli: string[], islem: string) => {
  if (!izinli.includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', `Sefer ${islem} için uygun durumda değil.`);
};

/** Araç ve şoför seferi yapabilir mi? Belgesi geçmiş araç/şoför ve yetersiz ehliyet engellenir. */
async function aracSoforDenetle(tx: TxSql, firmaId: string, aracId: string, soforId: string | null | undefined, tarih: string, haricSefer?: string) {
  const [a] = await tx`SELECT id, plaka, tip, aktif, sahiplik, kapasite_kg::float8 AS "kapasiteKg", muayene_bitis::text AS muayene, sigorta_bitis::text AS sigorta, sofor_id
    FROM erp.arac WHERE id = ${aracId} AND firma_id = ${firmaId}`;
  if (!a || !a.aktif) throw bulunamadi('Araç');
  const ab = belgeUyarilari(a.plaka, { Muayene: a.muayene, 'Trafik sigortası': a.sigorta }, tarih, 0).filter((x) => x.durum === 'gecti');
  if (ab.length) throw new IsHatasi(409, 'gecersiz_durum', `${a.plaka}: ${ab.map((x) => x.belge).join(', ')} süresi ${ab[0].bitis} tarihinde doldu.`);
  const [mesgul] = await tx`SELECT no FROM erp.tms_sefer WHERE arac_id = ${aracId} AND durum IN ('yukleniyor', 'yolda') ${haricSefer ? tx`AND id <> ${haricSefer}` : tx``} LIMIT 1`;
  if (mesgul) throw new IsHatasi(409, 'gecersiz_durum', `${a.plaka} şu an ${mesgul.no} seferinde.`);
  const sid = soforId ?? a.sofor_id;
  if (sid) {
    const [s] = await tx`SELECT id, ad_soyad, aktif, ehliyet_sinifi, ehliyet_bitis::text AS ehliyet, src_bitis::text AS src, psikoteknik_bitis::text AS psiko
      FROM erp.tms_sofor WHERE id = ${sid} AND firma_id = ${firmaId}`;
    if (!s || !s.aktif) throw bulunamadi('Şoför');
    const sb = belgeUyarilari(s.ad_soyad, { Ehliyet: s.ehliyet, SRC: s.src, Psikoteknik: s.psiko }, tarih, 0).filter((x) => x.durum === 'gecti');
    if (sb.length) throw new IsHatasi(409, 'gecersiz_durum', `${s.ad_soyad}: ${sb.map((x) => x.belge).join(', ')} süresi dolmuş.`);
    if (s.ehliyet_sinifi && !ehliyetYeterli(s.ehliyet_sinifi, a.tip, a.kapasiteKg)) {
      throw new IsHatasi(409, 'gecersiz_durum', `${s.ad_soyad} ehliyet sınıfı (${s.ehliyet_sinifi}) ${a.tip ?? 'bu araç'} için yetmiyor.`);
    }
  }
  return { arac: a, soforId: sid as string | null };
}

/** Durakların yükünü, sırasını, mesafe ve tahmini varışlarını yeniden hesaplar; sefer planını günceller. */
async function planiYenile(tx: TxSql, firmaId: string, seferId: string, s: { optimize?: boolean; sira?: string[] } = {}) {
  const ayar = await ayarGetir(tx, firmaId);
  const [sf] = await tx`SELECT s.id, s.planlanan_cikis, s.cikis_zamani, d.enlem, d.boylam, d.il FROM erp.tms_sefer s JOIN erp.depo d ON d.id = s.depo_id WHERE s.id = ${seferId}`;
  const duraklar = await tx`SELECT dr.id, dr.sira, dr.sevkiyat_id, coalesce(sv.enlem, c.enlem) AS enlem, coalesce(sv.boylam, c.boylam) AS boylam, coalesce(sv.il, c.il) AS il
    FROM erp.tms_durak dr JOIN erp.sevkiyat sv ON sv.id = dr.sevkiyat_id JOIN erp.cari c ON c.id = sv.cari_id WHERE dr.sefer_id = ${seferId} ORDER BY dr.sira`;
  const depo = { id: 'depo', enlem: sf.enlem, boylam: sf.boylam, il: sf.il };
  let sira = duraklar.map((d) => d.id as string);
  if (s.sira) {
    if (s.sira.length !== sira.length || s.sira.some((x) => !sira.includes(x))) throw new IsHatasi(400, 'gecersiz_girdi', 'Durak sırası seferin duraklarıyla uyuşmuyor.');
    sira = s.sira;
  } else if (s.optimize) {
    sira = rotaOptimize(depo, duraklar.map((d) => ({ id: d.id, enlem: d.enlem, boylam: d.boylam, il: d.il })), { donus: ayar.depoyaDonus, ayar: ayar.rota }).sira;
  }
  const sirali = sira.map((id) => duraklar.find((d) => d.id === id)!);
  const oz = rotaOzeti(depo, sirali.map((d) => ({ id: d.id, enlem: d.enlem, boylam: d.boylam, il: d.il })), { donus: ayar.depoyaDonus, ayar: ayar.rota });
  const yuk = await sevkiyatYukleri(tx, sirali.map((d) => d.sevkiyat_id));
  const cikis = (sf.cikis_zamani ?? sf.planlanan_cikis) as Date | null;
  // Sıra benzersizliği için önce kaydır.
  await tx`UPDATE erp.tms_durak SET sira = sira + 1000 WHERE sefer_id = ${seferId}`;
  for (const [i, d] of sirali.entries()) {
    const b = oz.bacaklar[i]; const y = yuk.get(d.sevkiyat_id)!;
    const varis = cikis && b.varisDk != null ? new Date(cikis.getTime() + b.varisDk * 60000) : null;
    await tx`UPDATE erp.tms_durak SET sira = ${i + 1}, mesafe_km = ${b.mesafeKm}, planlanan_varis = ${varis},
      agirlik_kg = ${Math.round(y.kg * 1000) / 1000}, hacim_m3 = ${Math.round(y.m3 * 10000) / 10000}, desi = ${y2(y.desi)} WHERE id = ${d.id}`;
  }
  await tx`UPDATE erp.tms_sefer SET planlanan_km = ${oz.toplamKm}, planlanan_sure = ${oz.toplamDk} WHERE id = ${seferId}`;
  return { ayar, oz };
}

async function kapasiteDenetle(tx: TxSql, firmaId: string, seferId: string, ayar: TmsAyari) {
  const [a] = await tx`SELECT a.kapasite_kg::float8 AS "kapasiteKg", a.kapasite_m3::float8 AS "kapasiteM3", a.kapasite_palet AS "kapasitePalet"
    FROM erp.tms_sefer s JOIN erp.arac a ON a.id = s.arac_id WHERE s.id = ${seferId}`;
  const d = await tx`SELECT id, agirlik_kg::float8 AS kg, hacim_m3::float8 AS m3, desi::float8 AS desi FROM erp.tms_durak WHERE sefer_id = ${seferId} ORDER BY sira`;
  const p = yuklemePlani(d as never, a as never);
  if (p.asimlar.length && ayar.kapasiteAsimiEngelle) throw new IsHatasi(409, 'kapasite_asimi', `Araç kapasitesi aşılıyor: ${p.asimlar.join(' ')}`);
  return p;
}

async function durakEkle(tx: TxSql, firmaId: string, seferId: string, depoId: string, ids: string[]) {
  const sv = await tx`SELECT id, no, depo_id, durum FROM erp.sevkiyat WHERE id = ANY(${ids}::uuid[]) AND firma_id = ${firmaId} FOR UPDATE`;
  if (sv.length !== new Set(ids).size) throw bulunamadi('Sevkiyat');
  for (const s of sv) {
    if (s.depo_id !== depoId) throw new IsHatasi(400, 'gecersiz_girdi', `${s.no} başka depodan çıkıyor; seferdeki sevkiyatlar aynı depodan olmalı.`);
    if (!['planlandi', 'toplandi'].includes(s.durum)) throw new IsHatasi(409, 'gecersiz_durum', `${s.no} sefere eklenebilir durumda değil (${s.durum}).`);
    const [baska] = await tx`SELECT sf.no FROM erp.tms_durak d JOIN erp.tms_sefer sf ON sf.id = d.sefer_id
      WHERE d.sevkiyat_id = ${s.id} AND sf.durum NOT IN ('tamamlandi', 'iptal') AND sf.id <> ${seferId}`;
    if (baska) throw new IsHatasi(409, 'cakisma', `${s.no} zaten ${baska.no} seferinde.`);
  }
  const [{ son }] = await tx`SELECT coalesce(max(sira), 0) AS son FROM erp.tms_durak WHERE sefer_id = ${seferId}`;
  const mevcut = new Set((await tx`SELECT sevkiyat_id FROM erp.tms_durak WHERE sefer_id = ${seferId}`).map((r) => r.sevkiyat_id as string));
  const yeni = ids.filter((id) => !mevcut.has(id));
  if (yeni.length) {
    await tx`INSERT INTO erp.tms_durak ${tx(yeni.map((id, i) => ({ sefer_id: seferId, firma_id: firmaId, sira: Number(son) + i + 1, sevkiyat_id: id })))}`;
  }
}

export async function seferDetay(tx: TxSql, firmaId: string, id: string) {
  const [s] = await tx`SELECT s.id, s.no, s.tarih::text AS tarih, s.planlanan_cikis AS "planlananCikis", s.durum, s.depo_id AS "depoId", d.ad AS "depoAdi",
      d.enlem AS "depoEnlem", d.boylam AS "depoBoylam", d.il AS "depoIl",
      s.arac_id AS "aracId", coalesce(s.plaka, a.plaka) AS plaka, a.tip AS "aracTipi", a.sahiplik, a.kapasite_kg::float8 AS "kapasiteKg",
      a.kapasite_m3::float8 AS "kapasiteM3", a.kapasite_palet AS "kapasitePalet", a.yakit_tuketimi::float8 AS "yakitTuketimi",
      s.sofor_id AS "soforId", so.ad_soyad AS "soforAdi", so.telefon AS "soforTelefon", s.tarife_id AS "tarifeId", t.ad AS "tarifeAdi",
      s.baslangic_km::float8 AS "baslangicKm", s.bitis_km::float8 AS "bitisKm", s.planlanan_km::float8 AS "planlananKm", s.planlanan_sure AS "planlananSure",
      s.cikis_zamani AS "cikisZamani", s.donus_zamani AS "donusZamani", s.navlun_tutari::float8 AS "navlunTutari", s.maliyet_toplami::float8 AS "maliyetToplami",
      s.navlun_belge_no AS "navlunBelgeNo", s.aciklama, s.olusturma_zamani AS "olusturmaZamani"
    FROM erp.tms_sefer s JOIN erp.depo d ON d.id = s.depo_id JOIN erp.arac a ON a.id = s.arac_id
    LEFT JOIN erp.tms_sofor so ON so.id = s.sofor_id LEFT JOIN erp.tms_tarife t ON t.id = s.tarife_id
    WHERE s.id = ${id} AND s.firma_id = ${firmaId}`;
  if (!s) throw bulunamadi('Sefer');
  const duraklar = await tx`SELECT dr.id, dr.sira, dr.sevkiyat_id AS "sevkiyatId", sv.no AS "sevkiyatNo", sv.durum AS "sevkiyatDurumu", sv.irsaliye_no AS "irsaliyeNo",
      (SELECT i.no FROM erp.irsaliye i WHERE i.sevkiyat_id = sv.id) AS "irsaliyeBelgeNo",
      sp.no AS "siparisNo", sv.cari_id AS "cariId", c.unvan AS "cariUnvan", c.telefon AS "cariTelefon",
      coalesce(sv.teslim_adresi, c.adres) AS adres, coalesce(sv.il, c.il) AS il, coalesce(sv.ilce, c.ilce) AS ilce,
      coalesce(sv.enlem, c.enlem) AS enlem, coalesce(sv.boylam, c.boylam) AS boylam,
      dr.durum, dr.mesafe_km::float8 AS "mesafeKm", dr.planlanan_varis AS "planlananVaris", dr.varis_zamani AS "varisZamani",
      dr.teslim_zamani AS "teslimZamani", dr.teslim_alan AS "teslimAlan", dr.neden, dr.notlar,
      dr.agirlik_kg::float8 AS "agirlikKg", dr.hacim_m3::float8 AS "hacimM3", dr.desi::float8 AS desi, dr.maliyet_payi::float8 AS "maliyetPayi",
      (SELECT count(*)::int FROM erp.sevkiyat_satir x WHERE x.sevkiyat_id = sv.id) AS "satirSayisi"
    FROM erp.tms_durak dr JOIN erp.sevkiyat sv ON sv.id = dr.sevkiyat_id JOIN erp.siparis sp ON sp.id = sv.siparis_id JOIN erp.cari c ON c.id = sv.cari_id
    WHERE dr.sefer_id = ${id} ORDER BY dr.sira`;
  const masraflar = await tx`SELECT m.id, m.tur, m.tarih::text AS tarih, m.tutar::float8 AS tutar, m.kdv_orani AS "kdvOrani", m.litre::float8 AS litre,
      m.belge_no AS "belgeNo", m.aciklama FROM erp.tms_masraf m WHERE m.sefer_id = ${id} ORDER BY m.tarih, m.olusturma_zamani`;
  const olaylar = await tx`SELECT o.id, o.tur, o.zaman, o.enlem, o.boylam, o.aciklama, o.durak_id AS "durakId", k.ad_soyad AS kullanici
    FROM erp.tms_olay o LEFT JOIN erp.kullanici k ON k.id = o.olusturan WHERE o.sefer_id = ${id} ORDER BY o.zaman DESC, o.id`;
  const ayar = await ayarGetir(tx, firmaId);
  const yukleme = yuklemePlani(duraklar.map((d) => ({ id: d.id, kg: d.agirlikKg, m3: d.hacimM3, desi: d.desi })), s as never);
  const km = s.bitisKm != null && s.baslangicKm != null ? s.bitisKm - s.baslangicKm : s.planlananKm ?? 0;
  const tarife = s.tarifeId ? (await tx`SELECT sabit_ucret::float8 AS "sabitUcret", km_ucreti::float8 AS "kmUcreti", kg_ucreti::float8 AS "kgUcreti",
      desi_ucreti::float8 AS "desiUcreti", durak_ucreti::float8 AS "durakUcreti", asgari_ucret::float8 AS "asgariUcret" FROM erp.tms_tarife WHERE id = ${s.tarifeId}`)[0] : undefined;
  const navlun = tarife ? navlunHesapla(tarife as never, { km, kg: yukleme.kg, desi: yukleme.desi, durak: duraklar.length }) : null;
  const maliyet = seferMaliyeti({ km, yakitTuketimi: s.sahiplik === 'taseron' ? null : s.yakitTuketimi, yakitFiyati: ayar.yakitFiyati,
    masraflar: masraflar as never, navlun: navlun?.tutar ?? null });
  const teslim = duraklar.filter((d) => d.durum === 'teslim_edildi').length;
  const sapmalar = duraklar.map((d) => zamanSapmasiDk(d.planlananVaris?.toISOString?.() ?? d.planlananVaris, d.teslimZamani?.toISOString?.() ?? d.teslimZamani));
  const sonKonum = olaylar.find((o) => o.enlem != null && o.boylam != null) ?? null;
  return {
    ...s, duraklar, masraflar, olaylar, yukleme, navlun, maliyet, kmGercek: s.bitisKm != null && s.baslangicKm != null ? km : null,
    ilerleme: { durak: duraklar.length, teslim, edilemedi: duraklar.filter((d) => d.durum === 'teslim_edilemedi').length, sapmalar },
    sonKonum: sonKonum ? { enlem: sonKonum.enlem, boylam: sonKonum.boylam, zaman: sonKonum.zaman } : null,
  };
}

async function olayYaz(tx: TxSql, yetki: Yetki, firmaId: string, seferId: string, o: { tur: string; durakId?: string | null; enlem?: number; boylam?: number; aciklama?: string | null }) {
  const konumVar = koordinatGecerli(o.enlem, o.boylam);
  await tx`INSERT INTO erp.tms_olay (firma_id, sefer_id, durak_id, tur, enlem, boylam, aciklama, olusturan)
    VALUES (${firmaId}, ${seferId}, ${o.durakId ?? null}, ${o.tur}, ${konumVar ? o.enlem! : null}, ${konumVar ? o.boylam! : null}, ${o.aciklama ?? null}, ${yetki.kullaniciId})`;
}

export async function tmsRotalari(app: FastifyInstance): Promise<void> {
  const P = '/firmalar/:firmaId/tms';
  const oku = (istek: FastifyRequest) => { const p = firmaParam.parse(istek.params); firmaIzniGerekli(istek.yetki, p.firmaId, 'siparis.oku'); return p.firmaId; };
  const yaz = (istek: FastifyRequest) => { const p = firmaParam.parse(istek.params); return { firmaId: p.firmaId, yetki: firmaIzniGerekli(istek.yetki, p.firmaId, 'siparis.yaz') }; };

  // ------------------------------------------------------------ Ayar
  app.get(`${P}/ayar`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, async (tx) => {
      const a = await ayarGetir(tx, firmaId);
      return { yakitFiyati: a.yakitFiyati, yolKatsayisi: a.rota.yolKatsayisi, ortalamaHiz: a.rota.ortalamaHizKmh, durakSuresi: a.rota.durakSuresiDk,
        dagitimYontemi: a.dagitimYontemi, depoyaDonus: a.depoyaDonus, kapasiteAsimiEngelle: a.kapasiteAsimiEngelle };
    });
  });
  app.put(`${P}/ayar`, async (istek) => {
    const { firmaId, yetki } = yaz(istek);
    const g = ayarGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const d = { yakit_fiyati: g.yakitFiyati, yol_katsayisi: g.yolKatsayisi, ortalama_hiz: g.ortalamaHiz, durak_suresi: g.durakSuresi,
        dagitim_yontemi: g.dagitimYontemi, depoya_donus: g.depoyaDonus, kapasite_asimi_engelle: g.kapasiteAsimiEngelle };
      await tx`INSERT INTO erp.tms_ayar ${tx({ firma_id: firmaId, ...d })} ON CONFLICT (firma_id) DO UPDATE SET ${tx(d)}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_ayar', kayitId: firmaId, sonraki: g });
      return g;
    });
  });

  // ------------------------------------------------------------ Depo konumu
  app.put(`${P}/depolar/:id/konum`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ enlem, boylam, il: metin(50) }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [d] = await tx`UPDATE erp.depo SET enlem = ${g.enlem ?? null}, boylam = ${g.boylam ?? null}, il = ${g.il ?? null} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!d) throw bulunamadi('Depo');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'depo', kayitId: id, sonraki: g });
      return { id, ...g };
    });
  });
  app.get(`${P}/depolar`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => tx`SELECT id, kod, ad, enlem, boylam, il FROM erp.depo WHERE firma_id = ${firmaId} AND aktif ORDER BY kod`);
  });
  app.put(`${P}/cariler/:id/konum`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ enlem, boylam }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`UPDATE erp.cari SET enlem = ${g.enlem ?? null}, boylam = ${g.boylam ?? null} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`;
      if (!c) throw bulunamadi('Cari');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'cari', kayitId: id, sonraki: g });
      return { id, ...g };
    });
  });

  // ------------------------------------------------------------ Şoförler
  const SOFOR = `s.id, s.ad_soyad AS "adSoyad", s.tckn, s.telefon, s.ehliyet_sinifi AS "ehliyetSinifi", s.ehliyet_no AS "ehliyetNo",
    s.ehliyet_bitis::text AS "ehliyetBitis", s.src_bitis::text AS "srcBitis", s.psikoteknik_bitis::text AS "psikoteknikBitis",
    s.gunluk_harcirah::float8 AS "gunlukHarcirah", s.aktif`;
  app.get(`${P}/soforler`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, async (tx) => {
      const r = await tx`SELECT ${tx.unsafe(SOFOR)},
          (SELECT sf.no FROM erp.tms_sefer sf WHERE sf.sofor_id = s.id AND sf.durum IN ('yukleniyor', 'yolda') LIMIT 1) AS "aktifSefer",
          (SELECT count(*)::int FROM erp.tms_sefer sf WHERE sf.sofor_id = s.id AND sf.durum = 'tamamlandi') AS "seferSayisi"
        FROM erp.tms_sofor s WHERE s.firma_id = ${firmaId} ORDER BY s.aktif DESC, s.ad_soyad`;
      const b = bugunIst();
      return r.map((s) => ({ ...s, uyarilar: belgeUyarilari(s.adSoyad, { Ehliyet: s.ehliyetBitis, SRC: s.srcBitis, Psikoteknik: s.psikoteknikBitis }, b) }));
    });
  });
  const soforKaydet = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = soforGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const d = { ad_soyad: g.adSoyad, tckn: g.tckn ?? null, telefon: g.telefon ?? null, ehliyet_sinifi: g.ehliyetSinifi ?? null, ehliyet_no: g.ehliyetNo ?? null,
        ehliyet_bitis: g.ehliyetBitis ?? null, src_bitis: g.srcBitis ?? null, psikoteknik_bitis: g.psikoteknikBitis ?? null, gunluk_harcirah: g.gunlukHarcirah, aktif: g.aktif };
      if (g.tckn) {
        const [c] = await tx`SELECT id FROM erp.tms_sofor WHERE firma_id = ${firmaId} AND tckn = ${g.tckn} ${id ? tx`AND id <> ${id}` : tx``}`;
        if (c) throw new IsHatasi(409, 'cakisma', 'Bu T.C. kimlik numarasıyla şoför zaten kayıtlı.');
      }
      const [s] = id ? await tx`UPDATE erp.tms_sofor SET ${tx(d)} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`
        : await tx`INSERT INTO erp.tms_sofor ${tx({ ...d, firma_id: firmaId })} RETURNING id`;
      if (!s) throw bulunamadi('Şoför');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'tms_sofor', kayitId: s.id, sonraki: { ...d, tckn: d.tckn ? '***' : null } });
      return { id: s.id, ...g };
    });
  };
  app.post(`${P}/soforler`, async (istek, yanit) => yanit.status(201).send(await soforKaydet(istek)));
  app.put(`${P}/soforler/:id`, async (istek) => { const { id } = idParam.parse(istek.params); return soforKaydet(istek, id); });

  // ------------------------------------------------------------ Araçlar (TMS ayrıntılarıyla)
  app.get(`${P}/araclar`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, async (tx) => {
      const r = await tx`SELECT a.id, a.plaka, a.ad, a.tip, a.sahiplik, a.taseron_cari_id AS "taseronCariId", c.unvan AS "taseronUnvan",
          a.kapasite_kg::float8 AS "kapasiteKg", a.kapasite_m3::float8 AS "kapasiteM3", a.kapasite_palet AS "kapasitePalet",
          a.yakit_tuketimi::float8 AS "yakitTuketimi", a.km::float8 AS km, a.muayene_bitis::text AS "muayeneBitis", a.sigorta_bitis::text AS "sigortaBitis",
          a.kasko_bitis::text AS "kaskoBitis", a.sogutmali, a.sofor_id AS "soforId", so.ad_soyad AS "soforAdi", a.aktif,
          (SELECT sf.no FROM erp.tms_sefer sf WHERE sf.arac_id = a.id AND sf.durum IN ('yukleniyor', 'yolda') LIMIT 1) AS "aktifSefer",
          (SELECT count(*)::int FROM erp.tms_sefer sf WHERE sf.arac_id = a.id AND sf.durum = 'tamamlandi') AS "seferSayisi"
        FROM erp.arac a LEFT JOIN erp.cari c ON c.id = a.taseron_cari_id LEFT JOIN erp.tms_sofor so ON so.id = a.sofor_id
        WHERE a.firma_id = ${firmaId} ORDER BY a.aktif DESC, a.plaka`;
      const b = bugunIst();
      return r.map((a) => ({ ...a, uyarilar: belgeUyarilari(a.plaka, { Muayene: a.muayeneBitis, 'Trafik sigortası': a.sigortaBitis, Kasko: a.kaskoBitis }, b) }));
    });
  });
  const aracKaydet = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = aracGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [c] = await tx`SELECT id FROM erp.arac WHERE firma_id = ${firmaId} AND plaka = ${g.plaka} ${id ? tx`AND id <> ${id}` : tx``}`;
      if (c) throw new IsHatasi(409, 'cakisma', 'Bu plaka zaten kayıtlı.');
      if (g.taseronCariId) { const [x] = await tx`SELECT id FROM erp.cari WHERE id = ${g.taseronCariId} AND firma_id = ${firmaId}`; if (!x) throw bulunamadi('Nakliyeci cari'); }
      let sofor: { ad_soyad: string; tckn: string | null } | undefined;
      if (g.soforId) { [sofor] = await tx<{ ad_soyad: string; tckn: string | null }[]>`SELECT ad_soyad, tckn FROM erp.tms_sofor WHERE id = ${g.soforId} AND firma_id = ${firmaId}`; if (!sofor) throw bulunamadi('Şoför'); }
      const d = { plaka: g.plaka, ad: g.ad ?? null, tip: g.tip ?? null, sahiplik: g.sahiplik, taseron_cari_id: g.sahiplik === 'taseron' ? g.taseronCariId ?? null : null,
        kapasite_kg: g.kapasiteKg ?? null, kapasite_m3: g.kapasiteM3 ?? null, kapasite_palet: g.kapasitePalet ?? null, yakit_tuketimi: g.yakitTuketimi ?? null,
        km: g.km, muayene_bitis: g.muayeneBitis ?? null, sigorta_bitis: g.sigortaBitis ?? null, kasko_bitis: g.kaskoBitis ?? null, sogutmali: g.sogutmali,
        sofor_id: g.soforId ?? null, aktif: g.aktif,
        // Sevkiyat ekranı ve e-İrsaliye için varsayılan şoför bilgisi araç kaydında da tutulur.
        ...(sofor ? { sofor_ad: sofor.ad_soyad, sofor_tckn: sofor.tckn } : {}) };
      if (id && !g.aktif) {
        const [m] = await tx`SELECT no FROM erp.tms_sefer WHERE arac_id = ${id} AND durum NOT IN ('tamamlandi', 'iptal') LIMIT 1`;
        if (m) throw new IsHatasi(409, 'gecersiz_durum', `Araç ${m.no} seferinde; pasife alınamaz.`);
      }
      const [a] = id ? await tx`UPDATE erp.arac SET ${tx(d)} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`
        : await tx`INSERT INTO erp.arac ${tx({ ...d, firma_id: firmaId })} RETURNING id`;
      if (!a) throw bulunamadi('Araç');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'arac', kayitId: a.id, sonraki: d });
      return { id: a.id, ...g };
    });
  };
  app.post(`${P}/araclar`, async (istek, yanit) => yanit.status(201).send(await aracKaydet(istek)));
  app.put(`${P}/araclar/:id`, async (istek) => { const { id } = idParam.parse(istek.params); return aracKaydet(istek, id); });

  // ------------------------------------------------------------ Tarifeler
  const TARIFE = `t.id, t.ad, t.taseron_cari_id AS "taseronCariId", c.unvan AS "taseronUnvan", t.sabit_ucret::float8 AS "sabitUcret",
    t.km_ucreti::float8 AS "kmUcreti", t.kg_ucreti::float8 AS "kgUcreti", t.desi_ucreti::float8 AS "desiUcreti", t.durak_ucreti::float8 AS "durakUcreti",
    t.asgari_ucret::float8 AS "asgariUcret", t.aktif`;
  app.get(`${P}/tarifeler`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => tx`SELECT ${tx.unsafe(TARIFE)} FROM erp.tms_tarife t LEFT JOIN erp.cari c ON c.id = t.taseron_cari_id
      WHERE t.firma_id = ${firmaId} ORDER BY t.aktif DESC, t.ad`);
  });
  const tarifeKaydet = async (istek: FastifyRequest, id?: string) => {
    const { firmaId, yetki } = yaz(istek);
    const g = tarifeGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      if (g.taseronCariId) { const [x] = await tx`SELECT id FROM erp.cari WHERE id = ${g.taseronCariId} AND firma_id = ${firmaId}`; if (!x) throw bulunamadi('Nakliyeci cari'); }
      const d = { ad: g.ad, taseron_cari_id: g.taseronCariId ?? null, sabit_ucret: g.sabitUcret, km_ucreti: g.kmUcreti, kg_ucreti: g.kgUcreti,
        desi_ucreti: g.desiUcreti, durak_ucreti: g.durakUcreti, asgari_ucret: g.asgariUcret, aktif: g.aktif };
      const [t] = id ? await tx`UPDATE erp.tms_tarife SET ${tx(d)} WHERE id = ${id} AND firma_id = ${firmaId} RETURNING id`
        : await tx`INSERT INTO erp.tms_tarife ${tx({ ...d, firma_id: firmaId })} RETURNING id`;
      if (!t) throw bulunamadi('Tarife');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: id ? 'guncelle' : 'ekle', tablo: 'tms_tarife', kayitId: t.id, sonraki: d });
      return { id: t.id, ...g };
    });
  };
  app.post(`${P}/tarifeler`, async (istek, yanit) => yanit.status(201).send(await tarifeKaydet(istek)));
  app.put(`${P}/tarifeler/:id`, async (istek) => { const { id } = idParam.parse(istek.params); return tarifeKaydet(istek, id); });

  // ------------------------------------------------------------ Planlama
  /** Sefere eklenebilecek sevkiyatlar: planlanmış ya da toplanmış, aktif bir seferde olmayanlar. */
  app.get(`${P}/planlanacak`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ depoId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const r = await tx`SELECT sv.id, sv.no, sv.durum, sv.plan_tarihi::text AS "planTarihi", sv.depo_id AS "depoId", d.ad AS "depoAdi",
          c.unvan AS "cariUnvan", coalesce(sv.teslim_adresi, c.adres) AS adres, coalesce(sv.il, c.il) AS il, coalesce(sv.ilce, c.ilce) AS ilce,
          coalesce(sv.enlem, c.enlem) AS enlem, coalesce(sv.boylam, c.boylam) AS boylam, sp.no AS "siparisNo",
          (SELECT count(*)::int FROM erp.sevkiyat_satir x WHERE x.sevkiyat_id = sv.id) AS "satirSayisi"
        FROM erp.sevkiyat sv JOIN erp.depo d ON d.id = sv.depo_id JOIN erp.cari c ON c.id = sv.cari_id JOIN erp.siparis sp ON sp.id = sv.siparis_id
        WHERE sv.firma_id = ${firmaId} AND sv.durum IN ('planlandi', 'toplandi') ${f.depoId ? tx`AND sv.depo_id = ${f.depoId}` : tx``}
          AND NOT EXISTS (SELECT 1 FROM erp.tms_durak dr JOIN erp.tms_sefer s ON s.id = dr.sefer_id WHERE dr.sevkiyat_id = sv.id AND s.durum NOT IN ('tamamlandi', 'iptal'))
        ORDER BY sv.plan_tarihi, sv.sira`;
      const y = await sevkiyatYukleri(tx, r.map((x) => x.id as string));
      return r.map((x) => { const t = y.get(x.id)!; return { ...x, agirlikKg: Math.round(t.kg * 1000) / 1000, hacimM3: Math.round(t.m3 * 10000) / 10000, desi: y2(t.desi), olcusuzKalem: t.olcusuz }; });
    });
  });

  // ------------------------------------------------------------ Seferler
  app.get(`${P}/seferler`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ durum: z.string().optional(), baslangic: tarihOps, bitis: tarihOps, aracId: uuidOps }).parse(istek.query);
    return app.baglamla(istek, (tx) => tx`
      SELECT s.id, s.no, s.tarih::text AS tarih, s.durum, s.depo_id AS "depoId", d.ad AS "depoAdi", s.arac_id AS "aracId", coalesce(s.plaka, a.plaka) AS plaka,
             a.sahiplik, so.ad_soyad AS "soforAdi", s.planlanan_km::float8 AS "planlananKm", s.planlanan_sure AS "planlananSure",
             (s.bitis_km - s.baslangic_km)::float8 AS "gercekKm", s.cikis_zamani AS "cikisZamani", s.donus_zamani AS "donusZamani",
             s.maliyet_toplami::float8 AS "maliyetToplami", s.navlun_tutari::float8 AS "navlunTutari",
             (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id) AS "durakSayisi",
             (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id AND dr.durum = 'teslim_edildi') AS "teslimSayisi",
             (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id AND dr.durum = 'teslim_edilemedi') AS "edilemediSayisi",
             (SELECT coalesce(sum(dr.agirlik_kg), 0)::float8 FROM erp.tms_durak dr WHERE dr.sefer_id = s.id) AS "agirlikKg",
             a.kapasite_kg::float8 AS "kapasiteKg"
      FROM erp.tms_sefer s JOIN erp.depo d ON d.id = s.depo_id JOIN erp.arac a ON a.id = s.arac_id LEFT JOIN erp.tms_sofor so ON so.id = s.sofor_id
      WHERE s.firma_id = ${firmaId}
        ${f.durum ? tx`AND s.durum = ANY(${f.durum.split(',')}::text[])` : tx``}
        ${f.baslangic ? tx`AND s.tarih >= ${f.baslangic}` : tx``} ${f.bitis ? tx`AND s.tarih <= ${f.bitis}` : tx``}
        ${f.aracId ? tx`AND s.arac_id = ${f.aracId}` : tx``}
      ORDER BY (s.durum IN ('planlandi', 'yukleniyor', 'yolda')) DESC, s.tarih DESC, s.sira DESC LIMIT 500`);
  });

  app.get(`${P}/seferler/:id`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => seferDetay(tx, firmaId, id));
  });

  app.post(`${P}/seferler`, async (istek, yanit) => {
    const { firmaId, yetki } = yaz(istek);
    const g = seferGirdisi.parse(istek.body);
    const sonuc = await app.baglamla(istek, async (tx) => {
      const [d] = await tx`SELECT id FROM erp.depo WHERE id = ${g.depoId} AND firma_id = ${firmaId} AND aktif`;
      if (!d) throw bulunamadi('Depo');
      const tarih = g.tarih ?? bugunIst();
      const { arac, soforId } = await aracSoforDenetle(tx, firmaId, g.aracId, g.soforId, tarih);
      let tarifeId = g.tarifeId ?? null;
      if (tarifeId) { const [t] = await tx`SELECT id FROM erp.tms_tarife WHERE id = ${tarifeId} AND firma_id = ${firmaId} AND aktif`; if (!t) throw bulunamadi('Tarife'); }
      else if (arac.sahiplik === 'taseron') {
        const [t] = await tx`SELECT t.id FROM erp.tms_tarife t JOIN erp.arac a ON a.taseron_cari_id = t.taseron_cari_id WHERE a.id = ${g.aracId} AND t.aktif LIMIT 1`;
        tarifeId = t?.id ?? null;
      }
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':sefer'}, 0))`;
      const yil = Number(tarih.slice(0, 4));
      const [{ sira }] = await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.tms_sefer WHERE firma_id = ${firmaId} AND extract(year FROM tarih) = ${yil}`;
      const [s] = await tx`INSERT INTO erp.tms_sefer (firma_id, sira, no, tarih, planlanan_cikis, depo_id, arac_id, sofor_id, tarife_id, plaka, aciklama, olusturan)
        VALUES (${firmaId}, ${sira}, ${seferNo(yil, sira)}, ${tarih}, ${g.planlananCikis ?? null}, ${g.depoId}, ${g.aracId}, ${soforId}, ${tarifeId},
                ${arac.plaka}, ${g.aciklama ?? null}, ${yetki.kullaniciId}) RETURNING id`;
      await durakEkle(tx, firmaId, s.id, g.depoId, g.sevkiyatIdler);
      const { ayar } = await planiYenile(tx, firmaId, s.id, { optimize: g.optimize });
      await kapasiteDenetle(tx, firmaId, s.id, ayar);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'tms_sefer', kayitId: s.id, sonraki: g, olay: 'SeferPlanlandi' });
      return seferDetay(tx, firmaId, s.id);
    });
    return yanit.status(201).send(sonuc);
  });

  /** Planlanmış seferi değiştirir: araç, şoför, tarife, saat, sevkiyat listesi ya da elle durak sırası. */
  app.put(`${P}/seferler/:id`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({
      tarih: tarihOps, planlananCikis: z.preprocess(bos, z.string().datetime({ offset: true }).optional()), aracId: uuidOps, soforId: uuidOps, tarifeId: uuidOps,
      aciklama: metin(500), sevkiyatIdler: z.array(z.string().uuid()).min(1).max(60).optional(), sira: z.array(z.string().uuid()).optional(),
    }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'değişiklik');
      const aracId = g.aracId ?? s.arac_id;
      const { arac, soforId } = await aracSoforDenetle(tx, firmaId, aracId, g.soforId ?? (g.aracId ? undefined : s.sofor_id), g.tarih ?? s.tarih, id);
      if (g.tarifeId) { const [t] = await tx`SELECT id FROM erp.tms_tarife WHERE id = ${g.tarifeId} AND firma_id = ${firmaId}`; if (!t) throw bulunamadi('Tarife'); }
      await tx`UPDATE erp.tms_sefer SET arac_id = ${aracId}, plaka = ${arac.plaka}, sofor_id = ${soforId}, tarife_id = ${g.tarifeId ?? s.tarife_id},
        tarih = coalesce(${g.tarih ?? null}::date, tarih), planlanan_cikis = coalesce(${g.planlananCikis ?? null}::timestamptz, planlanan_cikis),
        aciklama = coalesce(${g.aciklama ?? null}, aciklama) WHERE id = ${id}`;
      let optimize = false;
      if (g.sevkiyatIdler) {
        await tx`DELETE FROM erp.tms_durak WHERE sefer_id = ${id} AND sevkiyat_id <> ALL(${g.sevkiyatIdler}::uuid[])`;
        await durakEkle(tx, firmaId, id, s.depo_id, g.sevkiyatIdler);
        optimize = !g.sira;
      }
      const { ayar } = await planiYenile(tx, firmaId, id, { sira: g.sira, optimize });
      await kapasiteDenetle(tx, firmaId, id, ayar);
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_sefer', kayitId: id, sonraki: g });
      return seferDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/seferler/:id/optimize`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'rota optimizasyonu');
      const { oz } = await planiYenile(tx, firmaId, id, { optimize: true });
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_sefer', kayitId: id, sonraki: { optimize: true, km: oz.toplamKm } });
      return seferDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/seferler/:id/yukle`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['planlandi'], 'yüklemeye başlama');
      await aracSoforDenetle(tx, firmaId, s.arac_id, s.sofor_id, s.tarih, id);
      const { ayar } = await planiYenile(tx, firmaId, id);
      await kapasiteDenetle(tx, firmaId, id, ayar);
      await tx`UPDATE erp.tms_sefer SET durum = 'yukleniyor' WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_sefer', kayitId: id, onceki: { durum: s.durum }, sonraki: { durum: 'yukleniyor' } });
      return seferDetay(tx, firmaId, id);
    });
  });

  /** Yola çıkış: her durağın sevkiyatı yola çıkar (stok düşer, irsaliye/e-İrsaliye oluşur). */
  app.post(`${P}/seferler/:id/cikis`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    if (!izinVarMi(yetki, firmaId, 'stok.yaz')) throw new IsHatasi(403, 'yasak', 'Yola çıkış için stok yazma yetkisi gerekir.');
    const g = z.object({ baslangicKm: sayiOps, enlem, boylam, soforAd: metin(100), soforTckn: tckn }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'yola çıkış');
      const { arac, soforId } = await aracSoforDenetle(tx, firmaId, s.arac_id, s.sofor_id, bugunIst(), id);
      const duraklar = await tx`SELECT dr.id, dr.sevkiyat_id, sv.no, sv.durum FROM erp.tms_durak dr JOIN erp.sevkiyat sv ON sv.id = dr.sevkiyat_id
        WHERE dr.sefer_id = ${id} ORDER BY dr.sira`;
      if (!duraklar.length) throw new IsHatasi(400, 'gecersiz_girdi', 'Seferde durak yok.');
      const bekleyen = duraklar.filter((d) => d.durum !== 'toplandi');
      if (bekleyen.length) throw new IsHatasi(409, 'gecersiz_durum', `Önce toplanması gereken sevkiyat var: ${bekleyen.map((d) => d.no).join(', ')}.`);
      const { ayar } = await planiYenile(tx, firmaId, id);
      await kapasiteDenetle(tx, firmaId, id, ayar);
      let sofor: { ad_soyad: string; tckn: string | null } | undefined;
      if (soforId) [sofor] = await tx<{ ad_soyad: string; tckn: string | null }[]>`SELECT ad_soyad, tckn FROM erp.tms_sofor WHERE id = ${soforId}`;
      for (const d of duraklar) {
        // Kayıtlı şoför yoksa (ör. taşeron aracı) yola çıkışta girilen şoför bilgisi kullanılır.
        await sevkiyatiYolaCikar(tx, yetki, firmaId, d.sevkiyat_id, { aracId: s.arac_id, soforAd: sofor?.ad_soyad ?? g.soforAd,
          soforTckn: sofor?.tckn ?? g.soforTckn }, { seferden: true });
      }
      const baslangic = g.baslangicKm ?? Number((await tx`SELECT km FROM erp.arac WHERE id = ${s.arac_id}`)[0].km);
      await tx`UPDATE erp.tms_sefer SET durum = 'yolda', cikis_zamani = now(), baslangic_km = ${baslangic}, plaka = ${arac.plaka}, sofor_id = ${soforId} WHERE id = ${id}`;
      await planiYenile(tx, firmaId, id);
      await olayYaz(tx, yetki, firmaId, id, { tur: 'cikis', enlem: g.enlem, boylam: g.boylam, aciklama: `${duraklar.length} durak, ${arac.plaka}` });
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_sefer', kayitId: id, onceki: { durum: s.durum }, sonraki: { durum: 'yolda' }, olay: 'SeferYolaCikti' });
      return seferDetay(tx, firmaId, id);
    });
  });

  const durakGetir = async (tx: TxSql, seferId: string, durakId: string) => {
    const [d] = await tx`SELECT id, sevkiyat_id, durum FROM erp.tms_durak WHERE id = ${durakId} AND sefer_id = ${seferId} FOR UPDATE`;
    if (!d) throw bulunamadi('Durak');
    return d as { id: string; sevkiyat_id: string; durum: string };
  };

  app.post(`${P}/seferler/:id/duraklar/:durakId/varis`, async (istek) => {
    const p = durakParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ enlem, boylam }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, p.id);
      durumGerekli(s, ['yolda'], 'varış kaydı');
      const d = await durakGetir(tx, p.id, p.durakId);
      if (d.durum !== 'bekliyor') throw new IsHatasi(409, 'gecersiz_durum', 'Bu durak için varış zaten kaydedildi.');
      await tx`UPDATE erp.tms_durak SET durum = 'vardi', varis_zamani = now() WHERE id = ${d.id}`;
      await olayYaz(tx, yetki, firmaId, p.id, { tur: 'varis', durakId: d.id, enlem: g.enlem, boylam: g.boylam });
      return seferDetay(tx, firmaId, p.id);
    });
  });

  app.post(`${P}/seferler/:id/duraklar/:durakId/teslim`, async (istek) => {
    const p = durakParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ teslimAlan: z.string().trim().min(2, 'Teslim alan kişiyi yazın').max(100), notlar: metin(500), enlem, boylam }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, p.id);
      durumGerekli(s, ['yolda'], 'teslim');
      const d = await durakGetir(tx, p.id, p.durakId);
      if (!['bekliyor', 'vardi'].includes(d.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu durak kapanmış.');
      await sevkiyatiTeslimEt(tx, yetki, firmaId, d.sevkiyat_id, g.teslimAlan);
      await tx`UPDATE erp.tms_durak SET durum = 'teslim_edildi', varis_zamani = coalesce(varis_zamani, now()), teslim_zamani = now(),
        teslim_alan = ${g.teslimAlan}, notlar = ${g.notlar ?? null} WHERE id = ${d.id}`;
      await olayYaz(tx, yetki, firmaId, p.id, { tur: 'teslim', durakId: d.id, enlem: g.enlem, boylam: g.boylam, aciklama: `Teslim alan: ${g.teslimAlan}` });
      return seferDetay(tx, firmaId, p.id);
    });
  });

  app.post(`${P}/seferler/:id/duraklar/:durakId/teslim-edilemedi`, async (istek) => {
    const p = durakParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ neden: z.enum(TESLIM_EDILEMEDI_NEDENLERI), notlar: metin(500), enlem, boylam }).parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, p.id);
      durumGerekli(s, ['yolda'], 'teslim kaydı');
      const d = await durakGetir(tx, p.id, p.durakId);
      if (!['bekliyor', 'vardi'].includes(d.durum)) throw new IsHatasi(409, 'gecersiz_durum', 'Bu durak kapanmış.');
      await tx`UPDATE erp.tms_durak SET durum = 'teslim_edilemedi', varis_zamani = coalesce(varis_zamani, now()), neden = ${g.neden}, notlar = ${g.notlar ?? null} WHERE id = ${d.id}`;
      await olayYaz(tx, yetki, firmaId, p.id, { tur: 'teslim_edilemedi', durakId: d.id, enlem: g.enlem, boylam: g.boylam, aciklama: [g.neden, g.notlar].filter(Boolean).join(' · ') });
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_durak', kayitId: d.id, sonraki: g, olay: 'TeslimEdilemedi' });
      return seferDetay(tx, firmaId, p.id);
    });
  });

  app.post(`${P}/seferler/:id/olay`, async (istek, yanit) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ tur: z.enum(['konum', 'not', 'ariza']), enlem, boylam, aciklama: metin(500) })
      .refine((o) => o.tur !== 'konum' || koordinatGecerli(o.enlem, o.boylam), 'Konum bildiriminde enlem ve boylam gerekir.').parse(istek.body);
    const r = await app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['yukleniyor', 'yolda'], 'takip kaydı');
      await olayYaz(tx, yetki, firmaId, id, g);
      return seferDetay(tx, firmaId, id);
    });
    return yanit.status(201).send(r);
  });

  app.post(`${P}/seferler/:id/masraflar`, async (istek, yanit) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({
      tur: z.enum(['yakit', 'otoyol', 'kopru', 'otopark', 'konaklama', 'harcirah', 'bakim', 'navlun', 'diger']), tarih: tarihOps,
      tutar: z.coerce.number().positive(), kdvOrani: z.coerce.number().refine((k) => [0, 1, 10, 20].includes(k), 'KDV oranı 0, 1, 10 ya da 20 olmalı').default(20),
      litre: pozitifOps, belgeNo: metin(50), aciklama: metin(500),
    }).parse(istek.body);
    const r = await app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor', 'yolda'], 'masraf girişi');
      const [m] = await tx`INSERT INTO erp.tms_masraf (firma_id, sefer_id, tur, tarih, tutar, kdv_orani, litre, belge_no, aciklama, olusturan)
        VALUES (${firmaId}, ${id}, ${g.tur}, ${g.tarih ?? bugunIst()}, ${g.tutar}, ${g.kdvOrani}, ${g.tur === 'yakit' ? g.litre ?? null : null}, ${g.belgeNo ?? null},
                ${g.aciklama ?? null}, ${yetki.kullaniciId}) RETURNING id`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'tms_masraf', kayitId: m.id, sonraki: g });
      return seferDetay(tx, firmaId, id);
    });
    return yanit.status(201).send(r);
  });

  app.delete(`${P}/seferler/:id/masraflar/:masrafId`, async (istek) => {
    const p = idParam.extend({ masrafId: z.string().uuid() }).parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, p.id);
      durumGerekli(s, ['planlandi', 'yukleniyor', 'yolda'], 'masraf silme');
      const [m] = await tx`DELETE FROM erp.tms_masraf WHERE id = ${p.masrafId} AND sefer_id = ${p.id} RETURNING id, tur, tutar::float8 AS tutar`;
      if (!m) throw bulunamadi('Masraf');
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'sil', tablo: 'tms_masraf', kayitId: m.id, onceki: m });
      return seferDetay(tx, firmaId, p.id);
    });
  });

  /** Dönüş: duraklar kapanmış olmalı; gerçek km, navlun ve toplam maliyet hesaplanıp duraklara dağıtılır. */
  app.post(`${P}/seferler/:id/tamamla`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    const g = z.object({ bitisKm: sayiOps, navlunBelgeNo: metin(50), enlem, boylam }).parse(istek.body ?? {});
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['yolda'], 'tamamlama');
      const [{ acik }] = await tx`SELECT count(*)::int AS acik FROM erp.tms_durak WHERE sefer_id = ${id} AND durum IN ('bekliyor', 'vardi')`;
      if (acik) throw new IsHatasi(409, 'gecersiz_durum', `${acik} durağın teslim durumu girilmedi.`);
      const bas = s.baslangic_km != null ? Number(s.baslangic_km) : null;
      if (g.bitisKm != null && bas != null && g.bitisKm < bas) throw new IsHatasi(400, 'gecersiz_girdi', `Dönüş kilometresi çıkıştakinden (${bas}) küçük olamaz.`);
      const bitis = g.bitisKm ?? (bas != null ? bas + Number(s.planlanan_km ?? 0) : null);
      await tx`UPDATE erp.tms_sefer SET bitis_km = ${bitis}, donus_zamani = now(), navlun_belge_no = ${g.navlunBelgeNo ?? null} WHERE id = ${id}`;
      const d = await seferDetay(tx, firmaId, id);
      const ayar = await ayarGetir(tx, firmaId);
      const paylar = maliyetDagit(d.maliyet.toplam, d.duraklar.map((x) => ({ id: x.id, kg: x.agirlikKg, desi: x.desi, mesafeKm: x.mesafeKm })), ayar.dagitimYontemi);
      for (const [dId, pay] of Object.entries(paylar)) await tx`UPDATE erp.tms_durak SET maliyet_payi = ${pay} WHERE id = ${dId}`;
      await tx`UPDATE erp.tms_sefer SET durum = 'tamamlandi', navlun_tutari = ${d.navlun?.tutar ?? null}, maliyet_toplami = ${d.maliyet.toplam} WHERE id = ${id}`;
      if (bitis != null) await tx`UPDATE erp.arac SET km = greatest(km, ${bitis}) WHERE id = ${s.arac_id}`;
      await olayYaz(tx, yetki, firmaId, id, { tur: 'donus', enlem: g.enlem, boylam: g.boylam, aciklama: bitis != null ? `Dönüş km: ${bitis}` : null });
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_sefer', kayitId: id, onceki: { durum: 'yolda' },
        sonraki: { durum: 'tamamlandi', maliyet: d.maliyet.toplam, navlun: d.navlun?.tutar ?? null }, olay: 'SeferTamamlandi' });
      return seferDetay(tx, firmaId, id);
    });
  });

  app.post(`${P}/seferler/:id/iptal`, async (istek) => {
    const { id } = idParam.parse(istek.params);
    const { firmaId, yetki } = yaz(istek);
    return app.baglamla(istek, async (tx) => {
      const s = await seferKilitle(tx, firmaId, id);
      durumGerekli(s, ['planlandi', 'yukleniyor'], 'iptal');
      await tx`UPDATE erp.tms_sefer SET durum = 'iptal' WHERE id = ${id}`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'tms_sefer', kayitId: id, onceki: { durum: s.durum }, sonraki: { durum: 'iptal' }, olay: 'SeferIptalEdildi' });
      return seferDetay(tx, firmaId, id);
    });
  });

  // ------------------------------------------------------------ Takip, uyarılar, rapor
  /** Canlı takip panosu: yoldaki ve yüklenen seferler, son konum ve durak ilerlemesi. */
  app.get(`${P}/takip`, async (istek) => {
    const firmaId = oku(istek);
    return app.baglamla(istek, (tx) => tx`
      SELECT s.id, s.no, s.durum, coalesce(s.plaka, a.plaka) AS plaka, so.ad_soyad AS "soforAdi", so.telefon AS "soforTelefon", s.cikis_zamani AS "cikisZamani",
             s.planlanan_km::float8 AS "planlananKm",
             (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id) AS "durakSayisi",
             (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id AND dr.durum IN ('teslim_edildi', 'teslim_edilemedi')) AS "kapananDurak",
             (SELECT json_build_object('cari', c.unvan, 'il', coalesce(sv.il, c.il), 'planlananVaris', dr.planlanan_varis, 'sira', dr.sira)
                FROM erp.tms_durak dr JOIN erp.sevkiyat sv ON sv.id = dr.sevkiyat_id JOIN erp.cari c ON c.id = sv.cari_id
                WHERE dr.sefer_id = s.id AND dr.durum IN ('bekliyor', 'vardi') ORDER BY dr.sira LIMIT 1) AS "siradakiDurak",
             (SELECT json_build_object('enlem', o.enlem, 'boylam', o.boylam, 'zaman', o.zaman) FROM erp.tms_olay o
                WHERE o.sefer_id = s.id AND o.enlem IS NOT NULL ORDER BY o.zaman DESC LIMIT 1) AS "sonKonum",
             (SELECT json_build_object('tur', o.tur, 'zaman', o.zaman, 'aciklama', o.aciklama) FROM erp.tms_olay o
                WHERE o.sefer_id = s.id ORDER BY o.zaman DESC LIMIT 1) AS "sonOlay"
      FROM erp.tms_sefer s JOIN erp.arac a ON a.id = s.arac_id LEFT JOIN erp.tms_sofor so ON so.id = s.sofor_id
      WHERE s.firma_id = ${firmaId} AND s.durum IN ('yukleniyor', 'yolda')
      ORDER BY s.cikis_zamani NULLS LAST, s.no`);
  });

  app.get(`${P}/uyarilar`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ gun: z.coerce.number().int().min(0).max(365).default(30) }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const b = bugunIst();
      const araclar = await tx`SELECT plaka, muayene_bitis::text AS m, sigorta_bitis::text AS s, kasko_bitis::text AS k FROM erp.arac WHERE firma_id = ${firmaId} AND aktif`;
      const soforler = await tx`SELECT ad_soyad, ehliyet_bitis::text AS e, src_bitis::text AS s, psikoteknik_bitis::text AS p FROM erp.tms_sofor WHERE firma_id = ${firmaId} AND aktif`;
      return [
        ...araclar.flatMap((a) => belgeUyarilari(a.plaka, { Muayene: a.m, 'Trafik sigortası': a.s, Kasko: a.k }, b, f.gun).map((u) => ({ ...u, tur: 'arac' }))),
        ...soforler.flatMap((s) => belgeUyarilari(s.ad_soyad, { Ehliyet: s.e, SRC: s.s, Psikoteknik: s.p }, b, f.gun).map((u) => ({ ...u, tur: 'sofor' }))),
      ].sort((x, y) => x.kalanGun - y.kalanGun);
    });
  });

  /** Navlun maliyet raporu: tamamlanan seferlerin maliyeti; araç, cari ve il kırılımı. */
  app.get(`${P}/maliyet-raporu`, async (istek) => {
    const firmaId = oku(istek);
    const f = z.object({ baslangic: tarihOps, bitis: tarihOps }).parse(istek.query);
    return app.baglamla(istek, async (tx) => {
      const tarih = tx`${f.baslangic ? tx`AND s.tarih >= ${f.baslangic}` : tx``} ${f.bitis ? tx`AND s.tarih <= ${f.bitis}` : tx``}`;
      const seferler = await tx`SELECT s.id, s.no, s.tarih::text AS tarih, coalesce(s.plaka, a.plaka) AS plaka, a.sahiplik, so.ad_soyad AS "soforAdi",
          coalesce(s.bitis_km - s.baslangic_km, s.planlanan_km)::float8 AS km, s.maliyet_toplami::float8 AS maliyet, s.navlun_tutari::float8 AS navlun,
          (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id) AS durak,
          (SELECT count(*)::int FROM erp.tms_durak dr WHERE dr.sefer_id = s.id AND dr.durum = 'teslim_edildi') AS teslim,
          (SELECT coalesce(sum(dr.agirlik_kg), 0)::float8 FROM erp.tms_durak dr WHERE dr.sefer_id = s.id) AS kg,
          (SELECT coalesce(sum(m.tutar), 0)::float8 FROM erp.tms_masraf m WHERE m.sefer_id = s.id AND m.tur = 'yakit') AS yakit
        FROM erp.tms_sefer s JOIN erp.arac a ON a.id = s.arac_id LEFT JOIN erp.tms_sofor so ON so.id = s.sofor_id
        WHERE s.firma_id = ${firmaId} AND s.durum = 'tamamlandi' ${tarih} ORDER BY s.tarih DESC, s.no DESC`;
      const cariler = await tx`SELECT c.id AS "cariId", c.unvan, count(*)::int AS sevkiyat, sum(dr.agirlik_kg)::float8 AS kg,
          coalesce(sum(dr.maliyet_payi), 0)::float8 AS maliyet,
          coalesce((SELECT sum(fs.tutar) FROM erp.sevkiyat sv2 JOIN erp.siparis sp ON sp.id = sv2.siparis_id JOIN erp.siparis_satir fs ON fs.siparis_id = sp.id
                    WHERE sv2.id = ANY(array_agg(sv.id))), 0)::float8 AS "siparisTutari"
        FROM erp.tms_durak dr JOIN erp.tms_sefer s ON s.id = dr.sefer_id JOIN erp.sevkiyat sv ON sv.id = dr.sevkiyat_id JOIN erp.cari c ON c.id = sv.cari_id
        WHERE s.firma_id = ${firmaId} AND s.durum = 'tamamlandi' ${tarih}
        GROUP BY c.id, c.unvan ORDER BY maliyet DESC`;
      const t = seferler.reduce((a, s) => ({ km: a.km + (s.km ?? 0), maliyet: a.maliyet + (s.maliyet ?? 0), kg: a.kg + s.kg, durak: a.durak + s.durak, teslim: a.teslim + s.teslim }),
        { km: 0, maliyet: 0, kg: 0, durak: 0, teslim: 0 });
      return {
        seferler, cariler,
        toplam: { ...t, sefer: seferler.length, maliyet: y2(t.maliyet), kmBasina: t.km ? y2(t.maliyet / t.km) : null, kgBasina: t.kg ? y2(t.maliyet / t.kg) : null,
          teslimOrani: t.durak ? Math.round((t.teslim / t.durak) * 1000) / 10 : null },
      };
    });
  });
}
