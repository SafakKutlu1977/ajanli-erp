/** Üretim uçları için REST istemcisi. */
import type { UretimApi } from './uretimTipler';

type Istek = <T>(method: string, yol: string, govde?: unknown) => Promise<T>;
type Sorgu = (o: Record<string, string | undefined>) => string;

export function uretimHttp(istek: Istek, q: Sorgu): UretimApi {
  const u = (id: string) => `/firmalar/${id}/uretim`;
  return {
    uretimAyar: (id) => istek('GET', `${u(id)}/ayar`),
    uretimAyarKaydet: (id, a) => istek('PUT', `${u(id)}/ayar`, a),
    receteler: (id, hepsi) => istek('GET', `${u(id)}/receteler${q({ hepsi: hepsi ? '1' : undefined })}`),
    recete: (id, rid) => istek('GET', `${u(id)}/receteler/${rid}`),
    receteKaydet: (id, g, rid) => istek(rid ? 'PUT' : 'POST', rid ? `${u(id)}/receteler/${rid}` : `${u(id)}/receteler`, g),
    receteSil: (id, rid) => istek('DELETE', `${u(id)}/receteler/${rid}`),
    receteIhtiyac: (id, rid, miktar, depoId) => istek('GET', `${u(id)}/receteler/${rid}/ihtiyac${q({ miktar: String(miktar), depoId })}`),
    uretimFisleri: (id, f = {}) => istek('GET', `${u(id)}/fisler${q(f)}`),
    uretimFisi: (id, fid) => istek('GET', `${u(id)}/fisler/${fid}`),
    uretimFisiOlustur: (id, g) => istek('POST', `${u(id)}/fisler`, g),
    uretimFisiGuncelle: (id, fid, g) => istek('PUT', `${u(id)}/fisler/${fid}`, g),
    uretimBaslat: (id, fid) => istek('POST', `${u(id)}/fisler/${fid}/baslat`, {}),
    uretimKaydiEkle: (id, fid, g) => istek('POST', `${u(id)}/fisler/${fid}/kayitlar`, g),
    uretimKaydiSil: (id, fid, kid) => istek('DELETE', `${u(id)}/fisler/${fid}/kayitlar/${kid}`),
    uretimEtiketBasildi: (id, fid, kid) => istek('POST', `${u(id)}/fisler/${fid}/kayitlar/${kid}/basim`, {}),
    uretimTasiyiciAc: (id, fid, tanimId) => istek('POST', `${u(id)}/fisler/${fid}/tasiyicilar`, tanimId ? { tanimId } : {}),
    uretimTasiyiciYenidenAc: (id, fid, tid) => istek('POST', `${u(id)}/fisler/${fid}/tasiyicilar/${tid}/ac`, {}),
    uretimKaydiTasi: (id, fid, kid, tasiyiciId) => istek('PUT', `${u(id)}/fisler/${fid}/kayitlar/${kid}`, { tasiyiciId }),
    tasiyiciTanimlari: (id, hepsi) => istek('GET', `${u(id)}/tasiyici-tanimlari${hepsi ? '?hepsi=1' : ''}`),
    tasiyiciTanimKaydet: (id, g, tid) => istek(tid ? 'PUT' : 'POST', `${u(id)}/tasiyici-tanimlari${tid ? `/${tid}` : ''}`, g),
    tasiyiciTanimSil: (id, tid) => istek('DELETE', `${u(id)}/tasiyici-tanimlari/${tid}`),
    uretimTasiyiciKapat: (id, fid, tid) => istek('POST', `${u(id)}/fisler/${fid}/tasiyicilar/${tid}/kapat`, {}),
    uretimTamamla: (id, fid, g = {}) => istek('POST', `${u(id)}/fisler/${fid}/tamamla`, g),
    uretimGeriAl: (id, fid) => istek('POST', `${u(id)}/fisler/${fid}/geri-al`, {}),
    uretimIptal: (id, fid) => istek('POST', `${u(id)}/fisler/${fid}/iptal`, {}),
    uretimRaporu: (id, f = {}) => istek('GET', `${u(id)}/rapor${q(f)}`),
    uretimIzle: (id, kod) => istek('GET', `${u(id)}/izlenebilirlik${q({ kod })}`),
  };
}
