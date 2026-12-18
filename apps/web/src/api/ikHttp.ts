/** İnsan kaynakları uçları için REST istemcisi. */
import type { IkApi } from './ikTipler';

type Istek = <T>(method: string, yol: string, govde?: unknown) => Promise<T>;
type Sorgu = (o: Record<string, string | undefined>) => string;

export function ikHttp(istek: Istek, q: Sorgu): IkApi {
  const f = (id: string) => `/firmalar/${id}/ik`;
  const kaydet = <T>(yol: string, g: unknown, id?: string) => istek<T>(id ? 'PUT' : 'POST', id ? `${yol}/${id}` : yol, g);
  return {
    ikTanimlari: (id, tur) => istek('GET', `${f(id)}/tanimlar${q({ tur })}`),
    ikTanimKaydet: (id, g, tid) => kaydet(`${f(id)}/tanimlar`, g, tid),
    ikAyari: (id) => istek('GET', `${f(id)}/ayar`),
    ikAyariKaydet: (id, a) => istek('PUT', `${f(id)}/ayar`, a),
    personeller: (id) => istek('GET', `${f(id)}/personel`),
    personelKaydet: (id, g, pid) => kaydet(`${f(id)}/personel`, g, pid),
    personelSil: (id, pid) => istek('DELETE', `${f(id)}/personel/${pid}`),
    izinler: (id, s = {}) => istek('GET', `${f(id)}/izinler${q({ yil: s.yil?.toString(), personelId: s.personelId })}`),
    izinKaydet: (id, g, iid) => kaydet(`${f(id)}/izinler`, g, iid),
    izinSil: (id, iid) => istek('DELETE', `${f(id)}/izinler/${iid}`),
    izinDurumlari: (id, tarih) => istek('GET', `${f(id)}/izin-durumlari${q({ tarih })}`),
    resmiTatiller: (id, yil) => istek('GET', `${f(id)}/resmi-tatiller${q({ yil: String(yil) })}`),
    resmiTatilKaydet: (id, g, tid) => kaydet(`${f(id)}/resmi-tatiller`, g, tid),
    resmiTatilSil: (id, tid) => istek('DELETE', `${f(id)}/resmi-tatiller/${tid}`),
    resmiTatilleriYukle: (id, yil) => istek('POST', `${f(id)}/resmi-tatiller/yukle`, { yil }),
    pdksKayitlari: (id, s) => istek('GET', `${f(id)}/pdks${q(s)}`),
    pdksKaydet: (id, g, pid) => kaydet(`${f(id)}/pdks`, g, pid),
    pdksSil: (id, pid) => istek('DELETE', `${f(id)}/pdks/${pid}`),
    bordrolar: (id, yil) => istek('GET', `${f(id)}/bordrolar${q({ yil: yil?.toString() })}`),
    bordro: (id, bid) => istek('GET', `${f(id)}/bordrolar/${bid}`),
    bordroHesapla: (id, donem, tumunu) => istek('POST', `${f(id)}/bordrolar/hesapla`, { donem, tumunu: !!tumunu }),
    bordroSatirGuncelle: (id, bid, sid, g) => istek('PUT', `${f(id)}/bordrolar/${bid}/satirlar/${sid}`, g),
    bordroSil: (id, bid) => istek('DELETE', `${f(id)}/bordrolar/${bid}`),
    bordroTahakkuk: (id, bid, tarih) => istek('POST', `${f(id)}/bordrolar/${bid}/tahakkuk`, { tarih }),
    bordroOde: (id, bid, g) => istek('POST', `${f(id)}/bordrolar/${bid}/odeme`, g),
    bordroGeriAl: (id, bid) => istek('POST', `${f(id)}/bordrolar/${bid}/geri-al`, {}),
    bordroAktar: (id, g) => istek('POST', `${f(id)}/bordrolar/aktar`, g),
    bordroRaporu: (id, yil) => istek('GET', `${f(id)}/bordro-raporu${q({ yil: String(yil) })}`),
    ikFisleri: (id, tur) => istek('GET', `${f(id)}/fisler${q({ tur })}`),
    egitimler: (id) => istek('GET', `${f(id)}/egitimler`),
    egitimKaydet: (id, g, eid) => kaydet(`${f(id)}/egitimler`, g, eid),
    egitimSil: (id, eid) => istek('DELETE', `${f(id)}/egitimler/${eid}`),
  };
}
