/**
 * İlk ajanlar: orkestratör, raporlama ajanı ve stok ajanı.
 * Hepsi yalnızca okur; kayıt değiştiren araçlar sonraki fazda onay akışıyla gelecek.
 */
import { z } from 'zod';
import { VERI_SETLERI, raporTanimiDenetle, type RaporTanimi } from '@erp/ortak';
import { IsHatasi } from '../hata.js';
import { izinVarMi } from '../yetki.js';
import { alanDegerleri, raporuCalistir, tanimSemasi } from '../rotalar/rapor.js';
import { ajanCalistir, type AjanTanimi, type Arac, type CalismaBaglami } from './cekirdek.js';

// ---------------------------------------------------------------- Rapor tanımı şeması
const nullMetin = { type: ['string', 'null'] };
const TANIM_SEMASI = {
  type: 'object',
  properties: {
    veriSeti: { type: 'string', enum: VERI_SETLERI.map((v) => v.ad) },
    satirlar: { type: 'array', items: { type: 'string' }, description: 'Satır boyutları (en çok 4)' },
    sutunlar: { type: 'array', items: { type: 'string' }, description: 'Sütun boyutları (en çok 2)' },
    degerler: { type: 'array', items: { type: 'string' }, description: 'Ölçüler (en az 1)' },
    filtreler: {
      type: 'array',
      items: {
        type: 'object',
        properties: { alan: { type: 'string' }, degerler: { type: 'array', items: { type: 'string' } } },
        required: ['alan', 'degerler'],
        additionalProperties: false,
      },
    },
    tarihBaslangic: { ...nullMetin, description: 'YYYY-AA-GG ya da null' },
    tarihBitis: { ...nullMetin, description: 'YYYY-AA-GG ya da null' },
    siralamaAlani: nullMetin,
    siralamaYonu: { type: ['string', 'null'], enum: ['artan', 'azalan', null] },
    gorunum: { type: 'string', enum: ['tablo', 'cubuk', 'cizgi', 'sayi'] },
  },
  required: ['veriSeti', 'satirlar', 'sutunlar', 'degerler', 'filtreler', 'tarihBaslangic', 'tarihBitis', 'siralamaAlani', 'siralamaYonu', 'gorunum'],
  additionalProperties: false,
} as const;

const ajanTanimGirdisi = z.object({
  veriSeti: z.string(),
  satirlar: z.array(z.string()),
  sutunlar: z.array(z.string()),
  degerler: z.array(z.string()),
  filtreler: z.array(z.object({ alan: z.string(), degerler: z.array(z.string()) })),
  tarihBaslangic: z.string().nullable(),
  tarihBitis: z.string().nullable(),
  siralamaAlani: z.string().nullable(),
  siralamaYonu: z.enum(['artan', 'azalan']).nullable(),
  gorunum: z.string(),
});

/** Ajanın düz biçimini RaporTanimi'na çevirir ve denetler. */
export function ajanTanimindan(girdi: unknown): RaporTanimi {
  const g = ajanTanimGirdisi.parse(girdi);
  const tanim = tanimSemasi.parse({
    veriSeti: g.veriSeti, satirlar: g.satirlar, sutunlar: g.sutunlar, degerler: g.degerler,
    filtreler: g.filtreler, gorunum: g.gorunum,
    ...(g.tarihBaslangic || g.tarihBitis
      ? { tarihAraligi: { ...(g.tarihBaslangic ? { baslangic: g.tarihBaslangic } : {}), ...(g.tarihBitis ? { bitis: g.tarihBitis } : {}) } }
      : {}),
    ...(g.siralamaAlani ? { siralama: { alan: g.siralamaAlani, yon: g.siralamaYonu ?? 'azalan' } } : {}),
  });
  const hata = raporTanimiDenetle(tanim);
  if (hata) throw new IsHatasi(400, 'gecersiz_girdi', hata);
  return tanim;
}

const katalog = VERI_SETLERI.map((v) => [
  `### ${v.ad} — ${v.baslik}: ${v.aciklama}`,
  `Boyutlar: ${v.boyutlar.map((b) => `${b.ad} (${b.baslik})`).join(', ')}`,
  `Ölçüler: ${v.olculer.map((o) => `${o.ad} (${o.baslik})`).join(', ')}`,
].join('\n')).join('\n\n');

// ---------------------------------------------------------------- Raporlama ajanı
const raporAraclari: Arac[] = [
  {
    ad: 'alan_degerleri',
    aciklama: 'Bir boyutun veride geçen değerlerini listeler. Filtre yazmadan önce doğru değer adlarını (ör. hareket türü "Fire") öğrenmek için kullan.',
    sema: {
      type: 'object',
      properties: { veriSeti: { type: 'string', enum: VERI_SETLERI.map((v) => v.ad) }, alan: { type: 'string' } },
      required: ['veriSeti', 'alan'], additionalProperties: false,
    },
    calistir: (g, b) => {
      const { veriSeti, alan } = z.object({ veriSeti: z.string(), alan: z.string() }).parse(g);
      const tanim = tanimSemasi.parse({ veriSeti, satirlar: [], sutunlar: [], degerler: [VERI_SETLERI.find((v) => v.ad === veriSeti)?.olculer[0]?.ad ?? 'x'], filtreler: [], gorunum: 'tablo' });
      return b.tx((tx) => alanDegerleri(tx, b.yetki, tanim, alan));
    },
  },
  {
    ad: 'rapor_dene',
    aciklama: 'Bir rapor tanımını çalıştırır ve ilk 30 satırı döner. Öneri sunmadan önce tanımın beklenen sonucu verdiğini doğrulamak için kullan.',
    sema: { type: 'object', properties: { tanim: TANIM_SEMASI }, required: ['tanim'], additionalProperties: false },
    calistir: async (g, b) => {
      const tanim = ajanTanimindan(g.tanim);
      const s = await b.tx((tx) => raporuCalistir(tx, b.yetki, tanim));
      return { alanlar: s.alanlar.map((a) => a.ad), satirSayisi: s.satirlar.length, ilkSatirlar: s.satirlar.slice(0, 30) };
    },
  },
  {
    ad: 'rapor_onerisi_sun',
    aciklama: 'Kullanıcıya rapor tasarımcısında açılacak son rapor tanımını sunar. İşin sonunda bir kez çağır.',
    sema: {
      type: 'object',
      properties: { baslik: { type: 'string' }, aciklama: { type: 'string' }, tanim: TANIM_SEMASI },
      required: ['baslik', 'aciklama', 'tanim'], additionalProperties: false,
    },
    calistir: async (g, b) => {
      const { baslik, aciklama } = z.object({ baslik: z.string().min(2).max(150), aciklama: z.string().max(1000) }).parse(g);
      const tanim = ajanTanimindan(g.tanim);
      await b.tx((tx) => raporuCalistir(tx, b.yetki, tanim));
      b.ciktilar.raporOnerisi = { baslik, aciklama, tanim };
      return 'Öneri kullanıcıya iletildi.';
    },
  },
];

export const RAPORLAMA_AJANI: AjanTanimi = {
  ad: 'raporlama',
  efor: 'medium',
  azamiTur: 10,
  araclar: raporAraclari,
  sistem: `Sen bir ERP sisteminin raporlama ajanısın. Kullanıcının Türkçe tarif ettiği raporu, aşağıdaki veri setlerinden birini kullanan bir rapor tanımına çevirirsin.

Yalnızca listedeki boyut ve ölçü adlarını kullan; serbest SQL yoktur. Filtre değerleri veride göründüğü gibi yazılmalı; emin değilsen alan_degerleri aracıyla bak. Tanımı rapor_dene ile çalıştırıp sonucun mantıklı olduğunu kontrol et, sonra rapor_onerisi_sun ile bir kez sun. Kısıtlar: en çok 4 satır boyutu, 2 sütun boyutu, 1-6 ölçü. Tek bir toplam isteniyorsa boyut koymadan gorunum "sayi" kullan; zamana göre değişim için "cizgi", karşılaştırma için "cubuk", diğer durumlarda "tablo".

Son yanıtın kullanıcıya gidecek kısa bir Türkçe özet olsun: raporun ne gösterdiği ve ilk bulgu. Verideki sayıları uydurma, yalnızca araç sonuçlarındaki sayıları kullan.

## Veri setleri
${katalog}`,
};

// ---------------------------------------------------------------- Stok ajanı
function stokFirmalari(b: CalismaBaglami): string[] {
  const f = b.yetki.firmaIdler.filter((id) => izinVarMi(b.yetki, id, 'stok.oku'));
  if (!f.length) throw new IsHatasi(403, 'yasak', 'Stok görme yetkiniz yok.');
  return f;
}

const BOS = { type: 'object', properties: {}, required: [], additionalProperties: false };

const stokAraclari: Arac[] = [
  {
    ad: 'kritik_stoklar',
    aciklama: 'Miktarı kritik seviyesine inmiş ya da altına düşmüş ürünleri depo bazında listeler.',
    sema: BOS,
    calistir: async (_g, b) => {
      const firmalar = stokFirmalari(b);
      const satirlar = await b.tx((tx) => tx`
        SELECT f.unvan AS firma, d.ad AS depo, u.kod AS "urunKodu", u.ad AS urun, u.birim,
               bk.miktar::float8 AS miktar, u.kritik_stok::float8 AS "kritikStok"
        FROM erp.stok_bakiye bk
        JOIN erp.urun u ON u.id = bk.urun_id
        JOIN erp.depo d ON d.id = bk.depo_id
        JOIN erp.firma f ON f.id = bk.firma_id
        WHERE bk.firma_id = ANY(${firmalar}::uuid[]) AND u.kritik_stok > 0 AND bk.miktar <= u.kritik_stok
        ORDER BY bk.miktar / nullif(u.kritik_stok, 0), u.ad
        LIMIT 200`);
      const liste = satirlar.map((s) => ({ ...s }));
      b.ciktilar.stokUyarilari = liste;
      return liste;
    },
  },
  {
    ad: 'stok_ara',
    aciklama: 'Ürün adı, kodu ya da barkodunda geçen metne göre depo bazında güncel stok miktarlarını verir.',
    sema: { type: 'object', properties: { arama: { type: 'string' } }, required: ['arama'], additionalProperties: false },
    calistir: async (g, b) => {
      const { arama } = z.object({ arama: z.string().trim().min(1).max(100) }).parse(g);
      const firmalar = stokFirmalari(b);
      const desen = `%${arama.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      return (await b.tx((tx) => tx`
        SELECT f.unvan AS firma, d.ad AS depo, u.kod AS "urunKodu", u.ad AS urun, u.birim,
               coalesce(bk.miktar, 0)::float8 AS miktar, u.kritik_stok::float8 AS "kritikStok"
        FROM erp.urun u
        JOIN erp.stok_bakiye bk ON bk.urun_id = u.id AND bk.firma_id = ANY(${firmalar}::uuid[])
        JOIN erp.depo d ON d.id = bk.depo_id
        JOIN erp.firma f ON f.id = bk.firma_id
        WHERE u.aktif AND (u.ad ILIKE ${desen} OR u.kod ILIKE ${desen} OR u.barkod ILIKE ${desen})
        ORDER BY u.ad, f.unvan, d.ad
        LIMIT 100`)).map((s) => ({ ...s }));
    },
  },
  {
    ad: 'tuketim_ozeti',
    aciklama: 'Son N gündeki ürün bazında çıkış ve fire miktarlarını verir. Günlük tüketim hızı ve sipariş önerisi hesaplamak için kullan.',
    sema: { type: 'object', properties: { gun: { type: 'integer', description: '1-90 arası gün sayısı' } }, required: ['gun'], additionalProperties: false },
    calistir: async (g, b) => {
      const { gun } = z.object({ gun: z.number().int().min(1).max(90) }).parse(g);
      const bas = new Date(Date.now() - gun * 86_400_000).toISOString().slice(0, 10);
      const s = await b.tx((tx) => raporuCalistir(tx, b.yetki, {
        veriSeti: 'stok_hareketleri', satirlar: ['urunKodu', 'urun', 'birim'], sutunlar: [], degerler: ['cikis', 'fire'],
        filtreler: [], tarihAraligi: { baslangic: bas }, siralama: { alan: 'cikis', yon: 'azalan' }, gorunum: 'tablo',
      }));
      return { baslangic: bas, gun, satirlar: s.satirlar.slice(0, 100) };
    },
  },
];

export const STOK_AJANI: AjanTanimi = {
  ad: 'stok',
  efor: 'medium',
  azamiTur: 8,
  araclar: stokAraclari,
  sistem: `Sen bir ERP sisteminin stok ajanısın. Restoran zincirleri ve franchise ağları dahil işletmelerin depo stoklarını izlersin.

Görevlerin: kritik seviyedeki ürünleri bulmak, belirli ürünlerin stok durumunu söylemek, tüketim hızına göre ne zaman biteceğini ve ne kadar sipariş verilmesi gerektiğini önermek. Sipariş önerisi hesaplarken tuketim_ozeti ile günlük ortalama çıkışı bul; öneriyi "kritik seviye + 7 günlük tüketim − mevcut miktar" mantığıyla yuvarlayarak ver ve hesabı bir cümleyle açıkla.

Kayıt oluşturamaz ya da değiştiremezsin; sipariş açmayı kullanıcıya bırak. Yalnızca araç sonuçlarındaki sayıları kullan. Son yanıtın kısa, Türkçe ve madde işaretli olsun; birimleri yaz.`,
};

// ---------------------------------------------------------------- Orkestratör
export const ORKESTRATOR: AjanTanimi = {
  ad: 'orkestrator',
  efor: 'low',
  azamiTur: 6,
  araclar: [
    {
      ad: 'raporlama_ajani',
      aciklama: 'Kullanıcının istediği raporu hazırlar ve rapor tasarımcısında açılacak bir öneri üretir. Rapor, tablo, grafik, analiz, karşılaştırma, cari bakiye ve hareket özetleri için kullan.',
      sema: { type: 'object', properties: { gorev: { type: 'string', description: 'Raporlama ajanına net ve eksiksiz görev tanımı' } }, required: ['gorev'], additionalProperties: false },
      calistir: (g, b) => altAjan(RAPORLAMA_AJANI, g, b),
    },
    {
      ad: 'stok_ajani',
      aciklama: 'Stok durumu, kritik stoklar, tüketim hızı ve sipariş önerileri için kullan.',
      sema: { type: 'object', properties: { gorev: { type: 'string', description: 'Stok ajanına net ve eksiksiz görev tanımı' } }, required: ['gorev'], additionalProperties: false },
      calistir: (g, b) => altAjan(STOK_AJANI, g, b),
    },
  ],
  sistem: `Sen bir ERP sisteminin asistanısın ve kullanıcının isteğini uzman ajanlara yönlendirirsin. Uzmanlar: raporlama_ajani (raporlar ve analiz) ve stok_ajani (stok durumu, kritik stok, sipariş önerisi).

İstek bir uzmanın alanına giriyorsa ona eksiksiz bir görev tanımıyla devret; ikisini de gerektiriyorsa ikisine de devret. Uzmanların bulgularını kullanıcıya kısa ve Türkçe aktar, sayıları değiştirme. Selamlaşma ya da sistemin ne yapabildiğine dair sorulara doğrudan cevap ver. Henüz desteklenmeyen işler (fatura kesmek, sipariş açmak, kayıt silmek gibi) için bunların sonraki sürümde geleceğini söyle.`,
};

async function altAjan(ajan: AjanTanimi, g: Record<string, unknown>, b: CalismaBaglami): Promise<string> {
  const { gorev } = z.object({ gorev: z.string().min(1).max(4000) }).parse(g);
  b.adimlar.push({ ajan: ajan.ad, tur: 'alt_ajan', ozet: gorev.slice(0, 200) });
  return ajanCalistir(ajan, `Bugünün tarihi: ${new Date().toISOString().slice(0, 10)}\n\n${gorev}`, b);
}

export const AJANLAR: Record<string, AjanTanimi> = { orkestrator: ORKESTRATOR, raporlama: RAPORLAMA_AJANI, stok: STOK_AJANI };
