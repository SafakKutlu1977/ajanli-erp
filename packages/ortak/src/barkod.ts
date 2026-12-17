/** EAN-13 / EAN-8 kontrol hanesi (GS1 mod-10). `govde` kontrol hanesi olmadan verilir. */
export function eanKontrolHanesi(govde: string): number {
  if (!/^\d+$/.test(govde)) throw new Error('Barkod gövdesi yalnızca rakam içermeli');
  let t = 0;
  // Sağdan başlayarak tek konumlar ×3, çift konumlar ×1.
  for (let i = 0; i < govde.length; i++) t += Number(govde[govde.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (t % 10)) % 10;
}

/** EAN-8, EAN-13 ya da GTIN-14 kontrol hanesi doğru mu? */
export function eanGecerli(barkod: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(barkod)) return false;
  return eanKontrolHanesi(barkod.slice(0, -1)) === Number(barkod.at(-1));
}

/**
 * Mağaza içi EAN-13: GS1'in mağaza içi kullanıma ayırdığı "27" ön ekiyle,
 * 10 haneli sıra numarasından üretilir (terazi barkodlarının 20-26/28-29
 * aralığıyla çakışmaz).
 */
export function magazaIciBarkod(sira: number): string {
  if (!Number.isInteger(sira) || sira < 0 || sira > 9_999_999_999) throw new Error('Sıra 0 ile 9.999.999.999 arasında olmalı');
  const govde = '27' + String(sira).padStart(10, '0');
  return govde + eanKontrolHanesi(govde);
}
