export class IsHatasi extends Error {
  constructor(public durum: number, public kod: string, mesaj: string) {
    super(mesaj);
  }
}
export const yetkisiz = () => new IsHatasi(401, 'yetkisiz', 'Giriş yapılmamış veya oturum geçersiz.');
export const yasak = () => new IsHatasi(403, 'yasak', 'Bu işlem için yetkiniz yok.');
export const bulunamadi = (ne: string) => new IsHatasi(404, 'bulunamadi', `${ne} bulunamadı.`);
