import type { IstekBaglami, Sql } from '@erp/db';
import { bulunamadi, yasak, yetkisiz } from './hata.js';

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

/**
 * Firma kapsamlı bir uç için erişimi denetler. Kullanıcının hiç göremediği
 * firma için 404 (varlığını ele vermemek için), izin eksikse 403 döner.
 */
export function firmaIzniGerekli(yetki: Yetki | undefined, firmaId: string, izin: string): Yetki {
  if (!yetki) throw yetkisiz();
  if (!yetki.izinler.has(firmaId)) throw bulunamadi('Firma');
  if (!izinVarMi(yetki, firmaId, izin)) throw yasak();
  return yetki;
}
