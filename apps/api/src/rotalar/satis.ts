/**
 * Satış modülü: siparişsiz satış faturası ve iade fişi (tüm satış fatura türleri), satış tanımları
 * (personel, iade nedenleri, iade kesinti nedenleri) ve satış raporu.
 * Tür kuralları @erp/ortak satisFatura.ts içinde.
 */
import type { FastifyInstance } from 'fastify';
import type { TxSql } from '@erp/db';
import { z } from 'zod';
import {
  ISTISNA_KODLARI, SATIS_FATURA_TURLERI, TEVKIFAT_KODLARI, faturaNo, gibTipi, iadeFisNo, satisFaturaHatasi, satisFaturaHesapla,
  satisFaturaTuru, ublFaturaXml, alisFaturaTuru, type SatisFaturaGirdisi, type SatisFaturaTuru,
} from '@erp/ortak';
import { IsHatasi, bulunamadi } from '../hata.js';
import { firmaIzniGerekli, type Yetki } from '../yetki.js';
import { degisiklikKaydet } from '../kayit.js';
import { otomatikMuhasebe } from './muhasebe.js';
import { depoKontrol, hareketYaz, urunKontrol } from './stok.js';
import { faturaDetay } from './fatura.js';

const firmaParam = z.object({ firmaId: z.string().uuid() });
const idParam = firmaParam.extend({ id: z.string().uuid() });
const bos = (v: unknown) => (v === '' ? undefined : v);
const bugunIst = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const TANIM_TURLERI = ['personel', 'iade_nedeni', 'iade_kesinti_nedeni', 'sa_personel', 'sa_iade_nedeni', 'sa_iade_kesinti_nedeni', 'tedarikci_turu', 'tedarikci_dosya_turu'] as const;

const faturaGirdisi = z.object({
  evrakTuru: z.enum(SATIS_FATURA_TURLERI.map((t) => t.kod) as [SatisFaturaTuru, ...SatisFaturaTuru[]]),
  cariId: z.string().uuid(),
  depoId: z.preprocess(bos, z.string().uuid().nullish()),
  tarih: z.preprocess(bos, z.string().date().optional()),
  aciklama: z.preprocess(bos, z.string().trim().max(500).optional()),
  satisPersoneliId: z.preprocess(bos, z.string().uuid().nullish()),
  istisnaKodu: z.preprocess(bos, z.string().nullish()),
  tevkifatKodu: z.preprocess(bos, z.string().nullish()),
  iadeNedeniId: z.preprocess(bos, z.string().uuid().nullish()),
  iadeFaturaNo: z.preprocess(bos, z.string().trim().max(30).nullish()),
  iadeFaturaTarihi: z.preprocess(bos, z.string().date().nullish()),
  belgeNo: z.preprocess(bos, z.string().trim().max(30).nullish()),
  satirlar: z.array(z.object({
    urunId: z.string().uuid(),
    miktar: z.coerce.number(),
    birimFiyat: z.coerce.number(),
    iskontoOrani: z.coerce.number().default(0),
    kdvOrani: z.coerce.number().int().refine((v) => [0, 1, 10, 20].includes(v), 'KDV oranı 0, 1, 10 ya da 20 olmalı'),
    aciklama: z.preprocess(bos, z.string().trim().max(250).nullish()),
  })).min(1, 'En az bir satır girilmeli').max(500),
});

export async function tanimKontrol(tx: TxSql, firmaId: string, id: string | null | undefined, tur: string, ad: string) {
  if (!id) return;
  const [t] = await tx`SELECT id FROM erp.satis_tanim WHERE id = ${id} AND firma_id = ${firmaId} AND tur = ${tur} AND aktif`;
  if (!t) throw new IsHatasi(400, 'gecersiz_girdi', `${ad} bulunamadı.`);
}

/** Siparişe bağlı olmayan satış faturası ya da iade fişi keser; stok, cari ve muhasebe etkisini işler. */
export async function satisFaturasiKes(tx: TxSql, yetki: Yetki, firmaId: string, g: SatisFaturaGirdisi) {
  const h = satisFaturaHatasi(g);
  if (h) throw new IsHatasi(400, 'gecersiz_girdi', h);
  const tur = satisFaturaTuru(g.evrakTuru);
  const iade = tur.kod === 'iade';
  const [firma] = await tx`SELECT unvan, vergi_no, vergi_dairesi, adres, il, ilce, fatura_on_eki FROM erp.firma WHERE id = ${firmaId}`;
  const [cari] = await tx`SELECT id, kod, unvan, tur, vergi_no, vergi_dairesi, adres, il, ilce, eposta, telefon, efatura_mukellefi, sinif, aktif, kart
    FROM erp.cari WHERE id = ${g.cariId} AND firma_id = ${firmaId}`;
  if (!cari || !cari.aktif) throw bulunamadi('Cari');
  if (cari.sinif === 'aday') throw new IsHatasi(400, 'gecersiz_girdi', 'Cari adayına fatura kesilemez; önce cari karta dönüştürün.');
  if (tur.cari === 'musteri' && cari.tur === 'tedarikci') throw new IsHatasi(400, 'gecersiz_girdi', `${tur.ad} müşteriye kesilir; tedarikçi seçildi.`);
  if (tur.cari === 'tedarikci' && cari.tur === 'musteri') throw new IsHatasi(400, 'gecersiz_girdi', `${tur.ad} tedarikçiye kesilir; müşteri seçildi.`);
  if (!iade && tur.cari === 'musteri' && cari.kart?.satisDurumuPasif) throw new IsHatasi(409, 'satis_pasif', `${cari.kod} carinin satış durumu pasif.`);
  if (tur.eBelge) {
    if (!firma.fatura_on_eki || !firma.adres || !firma.vergi_dairesi) {
      throw new IsHatasi(409, 'fatura_ayari_yok', 'Önce şirket bilgilerinden adres ve vergi dairesini, Fatura ayarlarından ön eki girin.');
    }
    if (!cari.vergi_no) throw new IsHatasi(400, 'gecersiz_girdi', 'Carinin vergi ya da TC kimlik numarası eksik.');
  }
  if (g.depoId) await depoKontrol(tx, firmaId, g.depoId);
  await tanimKontrol(tx, firmaId, g.satisPersoneliId, 'personel', 'Satış personeli');
  await tanimKontrol(tx, firmaId, g.iadeNedeniId, 'iade_nedeni', 'İade nedeni');

  const urunler = new Map<string, { id: string; kod: string; ad: string; birim: string; hesap_turu: string; kritik_stok: string; bakiye_kontrolu?: boolean }>();
  for (const s of g.satirlar) {
    if (urunler.has(s.urunId)) continue;
    await urunKontrol(tx, s.urunId);
    const [u] = await tx`SELECT id, kod, ad, birim, hesap_turu, kritik_stok, bakiye_kontrolu FROM erp.urun WHERE id = ${s.urunId}`;
    urunler.set(s.urunId, u as never);
  }
  const hesap = satisFaturaHesapla(g.evrakTuru, g.satirlar, g.tevkifatKodu);
  const tarih = g.tarih ?? bugunIst();
  const saat = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const tip = gibTipi(g.evrakTuru, g.istisnaKodu);
  const istisnaKodu = tur.kdvSifir ? (tur.istisnaKodu ?? g.istisnaKodu ?? null) : null;
  const senaryo = cari.efatura_mukellefi ? 'TICARIFATURA' : 'EARSIVFATURA';

  // Satış faturası numarası GİB serisinde boşluksuz ilerler; iade fişleri kendi serisindedir.
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${firmaId + ':fatura:satis'}, 0))`;
  const [{ sira }] = iade
    ? await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = 'satis' AND evrak_turu = 'iade'`
    : await tx`SELECT coalesce(max(sira), 0) + 1 AS sira FROM erp.fatura WHERE firma_id = ${firmaId} AND yon = 'satis' AND evrak_turu <> 'iade'`;
  const no = iade ? iadeFisNo(Number(tarih.slice(0, 4)), sira) : faturaNo(firma.fatura_on_eki, Number(tarih.slice(0, 4)), sira);
  const [fa] = await tx`
    INSERT INTO erp.fatura (firma_id, yon, senaryo, tip, sira, no, cari_id, tarih, saat, ara_toplam, kdv_toplam, genel_toplam, aciklama, olusturan,
      evrak_turu, depo_id, satis_personeli_id, iade_nedeni_id, istisna_kodu, tevkifat_kodu, tevkifat_orani, tevkifat_tutari, iade_fatura_no, iade_fatura_tarihi)
    VALUES (${firmaId}, 'satis', ${iade ? 'KAGIT' : senaryo}, ${tip}, ${sira}, ${no}, ${cari.id}, ${tarih}, ${saat},
      ${hesap.araToplam}, ${hesap.kdvToplam}, ${hesap.genelToplam}, ${g.aciklama ?? null}, ${yetki.kullaniciId},
      ${tur.kod}, ${g.depoId ?? null}, ${g.satisPersoneliId ?? null}, ${iade ? g.iadeNedeniId ?? null : null}, ${istisnaKodu},
      ${tur.kod === 'tevkifatli' ? g.tevkifatKodu ?? null : null}, ${hesap.tevkifatOrani}, ${hesap.tevkifatTutari},
      ${iade ? g.iadeFaturaNo ?? g.belgeNo ?? null : null}, ${iade ? g.iadeFaturaTarihi ?? null : null})
    RETURNING id, ettn`;
  const satirlar = hesap.satirlar.map((s, i) => {
    const u = urunler.get(g.satirlar[i].urunId)!;
    return { fatura_id: fa.id, firma_id: firmaId, sira: i + 1, urun_id: u.id, miktar: s.miktar, birim: u.birim, birim_fiyat: s.birimFiyat,
      iskonto_orani: s.iskontoOrani, kdv_orani: s.kdvOrani, tutar: s.tutar, aciklama: g.satirlar[i].aciklama ?? null };
  });
  await tx`INSERT INTO erp.fatura_satir ${tx(satirlar, 'fatura_id', 'firma_id', 'sira', 'urun_id', 'miktar', 'birim', 'birim_fiyat', 'iskonto_orani', 'kdv_orani', 'tutar', 'aciklama')}`;

  // Stok: hizmet ve demirbaş kartları stok tutmaz.
  if (tur.stok && g.depoId) {
    for (const s of satirlar) {
      const u = urunler.get(s.urun_id)!;
      if (u.hesap_turu === 'hizmet' || u.hesap_turu === 'demirbas') continue;
      await hareketYaz(tx, yetki, firmaId, {
        depoId: g.depoId, urun: u, tur: iade ? 'iade' : 'sevk', yon: iade ? 1 : -1, miktar: s.miktar,
        belgeNo: no, aciklama: `${tur.ad} ${no} · ${cari.unvan}`, tarih: `${tarih}T${saat}`, faturaId: fa.id,
      });
    }
  }

  if (tur.eBelge) {
    const istisnaAdi = istisnaKodu ? ISTISNA_KODLARI.find(([k]) => k === istisnaKodu)?.[1] : undefined;
    const tev = TEVKIFAT_KODLARI.find((k) => k.kod === g.tevkifatKodu);
    const xml = ublFaturaXml({
      senaryo: senaryo as 'TICARIFATURA' | 'EARSIVFATURA', tip, no, ettn: fa.ettn, tarih, saat, paraBirimi: 'TRY',
      notlar: [g.aciklama, `Evrak türü: ${tur.ad}`].filter(Boolean) as string[],
      istisna: istisnaKodu ? { kod: istisnaKodu, ad: istisnaAdi ?? '' } : undefined,
      tevkifat: tur.kod === 'tevkifatli' && tev ? { kod: tev.kod, ad: tev.ad, oran: tev.pay / 10 } : undefined,
      satici: { vknTckn: firma.vergi_no, unvan: firma.unvan, vergiDairesi: firma.vergi_dairesi, adres: firma.adres, il: firma.il, ilce: firma.ilce },
      alici: { vknTckn: cari.vergi_no, unvan: cari.unvan, vergiDairesi: cari.vergi_dairesi, adres: cari.adres, il: cari.il, ilce: cari.ilce,
        eposta: cari.eposta, telefon: cari.telefon },
      satirlar: satirlar.map((s) => { const u = urunler.get(s.urun_id)!; return { sira: s.sira, urunKodu: u.kod, urunAdi: u.ad, miktar: s.miktar, birim: u.birim,
        birimFiyat: s.birim_fiyat, iskontoOrani: s.iskonto_orani, kdvOrani: s.kdv_orani, tutar: s.tutar }; }),
    });
    await tx`UPDATE erp.fatura SET xml = ${xml} WHERE id = ${fa.id}`;
  }

  // Cari: satışta müşteri (ya da fiyat farkı kesilen tedarikçi) borçlanır, iadede alacaklanır.
  await tx`INSERT INTO erp.cari_hareket (firma_id, cari_id, tarih, belge_turu, belge_no, aciklama, borc, alacak, olusturan, fatura_id)
    VALUES (${firmaId}, ${cari.id}, ${tarih}, ${iade ? 'iade' : 'fatura'}, ${no}, ${g.aciklama || tur.ad},
            ${iade ? 0 : hesap.genelToplam}, ${iade ? hesap.genelToplam : 0}, ${yetki.kullaniciId}, ${fa.id})`;
  await otomatikMuhasebe(tx, yetki, firmaId, 'fatura', fa.id);
  const d = await faturaDetay(tx, firmaId, fa.id);
  await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'fatura', kayitId: fa.id, sonraki: { ...d, satirlar: undefined }, olay: 'FaturaKesildi' });
  return d;
}

export async function satisRotalari(app: FastifyInstance): Promise<void> {
  app.post('/firmalar/:firmaId/satis-faturalari', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
    const g = faturaGirdisi.parse(istek.body) as SatisFaturaGirdisi;
    const d = await app.baglamla(istek, (tx) => satisFaturasiKes(tx, yetki, firmaId, g));
    return yanit.status(201).send(d);
  });

  // ------------------------------------------------------------ Tanımlar
  app.get('/firmalar/:firmaId/satis-tanimlari', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const q = z.object({ tur: z.enum(TANIM_TURLERI).optional() }).parse(istek.query);
    firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
    return app.baglamla(istek, (tx) => tx`
      SELECT id, tur, kod, ad, telefon, eposta, aktif FROM erp.satis_tanim
      WHERE firma_id = ${firmaId} ${q.tur ? tx`AND tur = ${q.tur}` : tx``} ORDER BY tur, aktif DESC, kod`);
  });
  const tanimGirdisi = z.object({
    kod: z.string().trim().min(1).max(20), ad: z.string().trim().min(2).max(150),
    telefon: z.preprocess(bos, z.string().trim().max(40).nullish()), eposta: z.preprocess(bos, z.string().trim().email('E-posta geçersiz').max(254).nullish()),
    aktif: z.boolean().default(true),
  });
  app.post('/firmalar/:firmaId/satis-tanimlari', async (istek, yanit) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
    const g = tanimGirdisi.extend({ tur: z.enum(TANIM_TURLERI) }).parse(istek.body);
    const t = await app.baglamla(istek, async (tx) => {
      const [var_] = await tx`SELECT 1 FROM erp.satis_tanim WHERE firma_id = ${firmaId} AND tur = ${g.tur} AND kod = ${g.kod}`;
      if (var_) throw new IsHatasi(409, 'kod_kullaniliyor', `${g.kod} kodu kullanılıyor.`);
      const [x] = await tx`INSERT INTO erp.satis_tanim (firma_id, tur, kod, ad, telefon, eposta, aktif)
        VALUES (${firmaId}, ${g.tur}, ${g.kod}, ${g.ad}, ${g.telefon ?? null}, ${g.eposta ?? null}, ${g.aktif})
        RETURNING id, tur, kod, ad, telefon, eposta, aktif`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'ekle', tablo: 'satis_tanim', kayitId: x.id, sonraki: x });
      return x;
    });
    return yanit.status(201).send(t);
  });
  app.put('/firmalar/:firmaId/satis-tanimlari/:id', async (istek) => {
    const { firmaId, id } = idParam.parse(istek.params);
    const yetki = firmaIzniGerekli(istek.yetki, firmaId, 'fatura.yaz');
    const g = tanimGirdisi.parse(istek.body);
    return app.baglamla(istek, async (tx) => {
      const [once] = await tx`SELECT tur FROM erp.satis_tanim WHERE id = ${id} AND firma_id = ${firmaId}`;
      if (!once) throw bulunamadi('Tanım');
      const [var_] = await tx`SELECT 1 FROM erp.satis_tanim WHERE firma_id = ${firmaId} AND tur = ${once.tur} AND kod = ${g.kod} AND id <> ${id}`;
      if (var_) throw new IsHatasi(409, 'kod_kullaniliyor', `${g.kod} kodu kullanılıyor.`);
      const [x] = await tx`UPDATE erp.satis_tanim SET kod = ${g.kod}, ad = ${g.ad}, telefon = ${g.telefon ?? null}, eposta = ${g.eposta ?? null}, aktif = ${g.aktif}
        WHERE id = ${id} RETURNING id, tur, kod, ad, telefon, eposta, aktif`;
      await degisiklikKaydet(tx, yetki, { firmaId, islem: 'guncelle', tablo: 'satis_tanim', kayitId: id, sonraki: x });
      return x;
    });
  });

  // ------------------------------------------------------------ Satış raporu
  app.get('/firmalar/:firmaId/satis-raporu', async (istek) => {
    const { firmaId } = firmaParam.parse(istek.params);
    const q = z.object({
      grup: z.enum(['tur', 'cari', 'urun', 'personel', 'ay', 'gun']).default('tur'),
      baslangic: z.preprocess(bos, z.string().date().optional()), bitis: z.preprocess(bos, z.string().date().optional()),
      evrakTuru: z.preprocess(bos, z.string().optional()),
      yon: z.enum(['satis', 'alis']).default('satis'),
    }).parse(istek.query);
    firmaIzniGerekli(istek.yetki, firmaId, 'fatura.oku');
    const anahtar = {
      tur: `fa.evrak_turu`, cari: `c.kod || ' · ' || c.unvan`, urun: `u.kod || ' · ' || u.ad`,
      personel: `coalesce(p.ad, '(Personel seçilmemiş)')`, ay: `to_char(fa.tarih, 'YYYY-MM')`, gun: `fa.tarih::text`,
    }[q.grup];
    return app.baglamla(istek, async (tx) => {
      // İade satırları eksi tutarla toplanır; net = satış (alış) − iade.
      const iadeMi = tx.unsafe(`fa.evrak_turu IN ('iade', 'alis_iade')`);
      const satirlar = await tx`
        SELECT ${tx.unsafe(anahtar)} AS anahtar,
          count(DISTINCT fa.id)::int AS "evrakSayisi",
          sum(CASE WHEN ${iadeMi} THEN -fs.miktar ELSE fs.miktar END)::float8 AS miktar,
          sum(CASE WHEN ${iadeMi} THEN 0 ELSE fs.tutar END)::float8 AS satis,
          sum(CASE WHEN ${iadeMi} THEN fs.tutar ELSE 0 END)::float8 AS iade,
          sum(CASE WHEN ${iadeMi} THEN -fs.tutar ELSE fs.tutar END)::float8 AS net,
          sum(CASE WHEN ${iadeMi} THEN -1 ELSE 1 END * round(fs.tutar * fs.kdv_orani / 100, 2))::float8 AS kdv
        FROM erp.fatura fa JOIN erp.fatura_satir fs ON fs.fatura_id = fa.id JOIN erp.cari c ON c.id = fa.cari_id JOIN erp.urun u ON u.id = fs.urun_id
        LEFT JOIN erp.satis_tanim p ON p.id = fa.satis_personeli_id
        WHERE fa.firma_id = ${firmaId} AND fa.yon = ${q.yon} AND fa.durum <> 'iptal'
          ${q.baslangic ? tx`AND fa.tarih >= ${q.baslangic}` : tx``} ${q.bitis ? tx`AND fa.tarih <= ${q.bitis}` : tx``}
          ${q.evrakTuru ? tx`AND fa.evrak_turu = ${q.evrakTuru}` : tx``}
        GROUP BY 1 ORDER BY ${q.grup === 'ay' || q.grup === 'gun' ? tx`1` : tx`net DESC`}`;
      return satirlar.map((s) => ({ ...s, anahtar: q.grup === 'tur' ? (q.yon === 'alis' ? alisFaturaTuru(s.anahtar).ad : satisFaturaTuru(s.anahtar).ad) : s.anahtar }));
    });
  });
}
