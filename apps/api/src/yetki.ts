import type { IstekBaglami, Sql } from '@erp/db';

/** Bir isteğin kullanıcısı için hesaplanmış yetki bilgisi. */
export interface Yetki extends IstekBaglami {
  /** firma_id → izinler. Merkez yetkisi ağdaki tüm firmalara yayılmış haldedir. */
  izinler: Map<string, Set<string>>;
}

/**
 * Yetkileri her istekte veritabanından okur; böylece bir yetki geri
 * alındığında bir sonraki istekte geçerli olur.
 */
export async function yetkiYukle(sql: Sql, agId: string, kullaniciId: string): Promise<Yetki> {
  const satirlar = await sql<{ firma_id: string; izinler: string[]; merkez: boolean }[]>`
    SELECT firma_id, izinler, merkez FROM erp.yetki_baglami(${kullaniciId})`;
  const izinler = new Map<string, Set<string>>();
  let merkezYetkili = false;
  for (const s of satirlar) {
    const set = izinler.get(s.firma_id) ?? new Set<string>();
    s.izinler.forEach((i) => set.add(i));
    izinler.set(s.firma_id, set);
    if (s.merkez && (s.izinler.includes('*') || s.izinler.includes('firma.yaz'))) merkezYetkili = true;
  }
  return { agId, kullaniciId, firmaIdler: [...izinler.keys()], merkezYetkili, izinler };
}

export function izinVarMi(yetki: Yetki, firmaId: string, izin: string): boolean {
  const set = yetki.izinler.get(firmaId);
  return !!set && (set.has('*') || set.has(izin));
}
