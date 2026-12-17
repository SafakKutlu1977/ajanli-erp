import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  RAPOR_SATIR_SINIRI, raporTanimiDenetle, siralaRapor, sonucAlanlari, veriSeti, type RaporSonucu, type RaporTanimi,
} from '@erp/ortak';
import { IsHatasi, bulunamadi, yasak } from '../hata.js';
import { izinVarMi, type Yetki } from '../yetki.js';
import type { TxSql } from '@erp/db';

export const tanimSemasi: z.ZodType<RaporTanimi> = z.object({
  veriSeti: z.enum(['stok_hareketleri', 'anlik_stok', 'cari_hareketleri', 'siparisler', 'faturalar', 'sevkiyatlar']),
  satirlar: z.array(z.string()).max(4),
  sutunlar: z.array(z.string()).max(2),
  degerler: z.array(z.string()).min(1).max(6),
  filtreler: z.array(z.object({ alan: z.string(), degerler: z.array(z.string().max(250)).max(200) })).max(10),
  tarihAraligi: z.object({ baslangic: z.string().date().optional(), bitis: z.string().date().optional() }).optional(),
  siralama: z.object({ alan: z.string(), yon: z.enum(['artan', 'azalan']) }).optional(),
  gorunum: z.enum(['tablo', 'cubuk', 'cizgi', 'sayi']),
  firmaIdler: z.array(z.string().uuid()).max(500).optional(),
});

const GORUNUMLER: Record<string, string> = {
  stok_hareketleri: 'erp.rv_stok_hareketleri', anlik_stok: 'erp.rv_anlik_stok', cari_hareketleri: 'erp.rv_cari_hareketleri', siparisler: 'erp.rv_siparisler', faturalar: 'erp.rv_faturalar', sevkiyatlar: 'erp.rv_sevkiyatlar',
};
/** camelCase alan adı → görünümdeki sütun. Yalnızca tanımlı alanlar buraya ulaşır. */
const sutun = (ad: string) => `"${ad.replace(/[A-Z]/g, (h) => `_${h.toLowerCase()}`)}"`;

/** Kullanıcının bu veri seti için görebileceği firmalar (istenenlerle kesişim). */
function kapsam(yetki: Yetki, t: RaporTanimi): string[] {
  const izin = veriSeti(t.veriSeti)!.izin;
  const izinli = yetki.firmaIdler.filter((f) => izinVarMi(yetki, f, izin));
  const istenen = t.firmaIdler?.length ? t.firmaIdler.filter((f) => izinli.includes(f)) : izinli;
  if (!istenen.length) throw yasak();
  return istenen;
}

/** Rapor tanımını kullanıcının RLS bağlamındaki bir transaction içinde çalıştırır. */
export async function raporuCalistir(tx: TxSql, yetki: Yetki, girdi: unknown): Promise<RaporSonucu> {
  const t = tanimSemasi.parse(girdi);
  const hata = raporTanimiDenetle(t);
  if (hata) throw new IsHatasi(400, 'gecersiz_girdi', hata);
  const firmalar = kapsam(yetki, t);
  const vs = veriSeti(t.veriSeti)!;
  const boyutlar = [...t.satirlar, ...t.sutunlar];
  const secim = [
    ...boyutlar.map((b) => `${sutun(b)} AS "${b}"`),
    ...t.degerler.map((o) => {
      const x = vs.olculer.find((y) => y.ad === o)!;
      return x.toplama === 'say' ? `count(*)::float8 AS "${o}"` : `coalesce(sum(${sutun(x.alan!)}), 0)::float8 AS "${o}"`;
    }),
  ].join(', ');
  const grup = boyutlar.length ? tx.unsafe(`GROUP BY ${boyutlar.map(sutun).join(', ')}`) : tx``;
  const filtre = t.filtreler.filter((f) => f.degerler.length)
    .map((f) => tx`AND ${tx.unsafe(sutun(f.alan))} = ANY(${f.degerler})`);
  const tarihVar = vs.boyutlar.some((b) => b.ad === 'gun');
  const satirlar = await tx`
    SELECT ${tx.unsafe(secim)} FROM ${tx.unsafe(GORUNUMLER[t.veriSeti])}
    WHERE firma_id = ANY(${firmalar}::uuid[])
      ${filtre.reduce((a, b) => tx`${a} ${b}`, tx``)}
      ${tarihVar && t.tarihAraligi?.baslangic ? tx`AND gun >= ${t.tarihAraligi.baslangic}` : tx``}
      ${tarihVar && t.tarihAraligi?.bitis ? tx`AND gun <= ${t.tarihAraligi.bitis}` : tx``}
    ${grup}
    LIMIT ${RAPOR_SATIR_SINIRI + 1}`;
  const sirali = siralaRapor(t, satirlar.map((r) => ({ ...r })) as RaporSonucu['satirlar']);
  return { alanlar: sonucAlanlari(t), satirlar: sirali.slice(0, RAPOR_SATIR_SINIRI), kesildi: sirali.length > RAPOR_SATIR_SINIRI };
}

/** Bir boyutun kullanıcının görebildiği farklı değerleri (en çok 200). */
export async function alanDegerleri(tx: TxSql, yetki: Yetki, tanim: RaporTanimi, alan: string): Promise<string[]> {
  const vs = veriSeti(tanim.veriSeti)!;
  if (!vs.boyutlar.some((b) => b.ad === alan)) throw new IsHatasi(400, 'gecersiz_girdi', 'Alan geçersiz.');
  const firmalar = kapsam(yetki, tanim);
  return (await tx`
    SELECT DISTINCT ${tx.unsafe(sutun(alan))} AS d FROM ${tx.unsafe(GORUNUMLER[tanim.veriSeti])}
    WHERE firma_id = ANY(${firmalar}::uuid[]) AND ${tx.unsafe(sutun(alan))} IS NOT NULL
    ORDER BY 1 LIMIT 200`).map((r) => r.d as string);
}

export async function raporRotalari(app: FastifyInstance): Promise<void> {
  app.post('/raporlar/calistir', (istek): Promise<RaporSonucu> =>
    app.baglamla(istek, (tx) => raporuCalistir(tx, istek.yetki!, (istek.body as { tanim?: unknown })?.tanim)));

  /** Filtre seçenekleri için bir boyutun farklı değerleri. */
  app.post('/raporlar/alan-degerleri', async (istek) => {
    const g = z.object({ tanim: tanimSemasi, alan: z.string() }).parse(istek.body);
    return app.baglamla(istek, (tx) => alanDegerleri(tx, istek.yetki!, g.tanim, g.alan));
  });

  // ---------------------------------------------------------------- Kayıtlı raporlar
  app.get('/raporlar', (istek) => app.baglamla(istek, (tx) => tx`
    SELECT r.id, r.ad, r.tanim, r.paylasim, r.olusturan = ${istek.yetki!.kullaniciId} AS "benim", k.ad_soyad AS "olusturanAdi"
    FROM erp.rapor r JOIN erp.kullanici k ON k.id = r.olusturan
    ORDER BY r.ad`));

  app.post('/raporlar', async (istek, yanit) => {
    const g = z.object({ ad: z.string().trim().min(2).max(150), tanim: tanimSemasi, paylasim: z.enum(['kisisel', 'ag']).default('kisisel') }).parse(istek.body);
    const hata = raporTanimiDenetle(g.tanim);
    if (hata) throw new IsHatasi(400, 'gecersiz_girdi', hata);
    if (g.paylasim === 'ag' && !istek.yetki!.merkezYetkili) throw yasak();
    // Firma kapsamı kaydedilmez: rapor her açılışta açanın yetkisiyle çalışır.
    const { firmaIdler: _f, ...tanim } = g.tanim;
    const [r] = await app.baglamla(istek, (tx) => tx`
      INSERT INTO erp.rapor (ag_id, olusturan, ad, tanim, paylasim)
      VALUES (${istek.yetki!.agId}, ${istek.yetki!.kullaniciId}, ${g.ad}, ${tx.json(tanim as never)}, ${g.paylasim})
      RETURNING id, ad, tanim, paylasim, true AS benim`);
    return yanit.status(201).send(r);
  });

  app.delete('/raporlar/:id', async (istek, yanit) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(istek.params);
    const silinen = await app.baglamla(istek, (tx) => tx`DELETE FROM erp.rapor WHERE id = ${id} RETURNING id`);
    if (!silinen.length) throw bulunamadi('Rapor');
    return yanit.status(204).send();
  });
}
