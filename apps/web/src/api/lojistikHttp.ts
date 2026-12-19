/** Depo yönetimi (WMS) ve taşıma yönetimi (TMS) uçları için REST istemcisi. */
import type { LojistikApi } from './lojistikTipler';

type Istek = <T>(method: string, yol: string, govde?: unknown) => Promise<T>;
type Sorgu = (o: Record<string, string | undefined>) => string;

export function lojistikHttp(istek: Istek, q: Sorgu): LojistikApi {
  const w = (id: string) => `/firmalar/${id}/wms`;
  const t = (id: string) => `/firmalar/${id}/tms`;
  const kaydet = <T>(yol: string, g: unknown, id?: string) => istek<T>(id ? 'PUT' : 'POST', id ? `${yol}/${id}` : yol, g);
  return {
    wmsLokasyonlar: (id, depoId) => istek('GET', `${w(id)}/lokasyonlar${q({ depoId })}`),
    wmsLokasyonKaydet: (id, g, lid) => kaydet(`${w(id)}/lokasyonlar`, g, lid),
    wmsTopluLokasyon: (id, g) => istek('POST', `${w(id)}/lokasyonlar/toplu`, g),
    wmsSabitUrun: (id, lid, g) => istek('PUT', `${w(id)}/lokasyonlar/${lid}/sabit-urun`, g),
    wmsStok: (id, s = {}) => istek('GET', `${w(id)}/stok${q(s)}`),
    wmsMutabakat: (id, depoId) => istek('GET', `${w(id)}/mutabakat${q({ depoId })}`),
    wmsHareketler: (id, s = {}) => istek('GET', `${w(id)}/hareketler${q(s)}`),
    wmsBarkod: (id, depoId, kod) => istek('GET', `${w(id)}/barkod${q({ depoId, kod })}`),
    wmsMalKabulListesi: (id, s = {}) => istek('GET', `${w(id)}/mal-kabul${q({ depoId: s.depoId, hepsi: s.hepsi ? '1' : undefined })}`),
    wmsMalKabulDetay: (id, iid) => istek('GET', `${w(id)}/mal-kabul/${iid}`),
    wmsMalKabul: (id, g) => istek('POST', `${w(id)}/mal-kabul`, g),
    wmsGorevler: (id, s = {}) => istek('GET', `${w(id)}/gorevler${q(s)}`),
    wmsGorev: (id, gid) => istek('GET', `${w(id)}/gorevler/${gid}`),
    wmsGorevGuncelle: (id, gid, g) => istek('PUT', `${w(id)}/gorevler/${gid}`, g),
    wmsYerlestirmeGorevi: (id, g) => istek('POST', `${w(id)}/gorevler/yerlestirme`, g),
    wmsToplanacak: (id, depoId) => istek('GET', `${w(id)}/toplanacak${q({ depoId })}`),
    wmsToplamaGorevi: (id, g) => istek('POST', `${w(id)}/gorevler/toplama`, g),
    wmsSayimGorevi: (id, g) => istek('POST', `${w(id)}/gorevler/sayim`, g),
    wmsSayimGir: (id, gid, satirlar) => istek('POST', `${w(id)}/gorevler/${gid}/sayim`, { satirlar }),
    wmsSatirOnay: (id, gid, sid, g) => istek('POST', `${w(id)}/gorevler/${gid}/satirlar/${sid}/onay`, g),
    wmsGorevTamamla: (id, gid, g = {}) => istek('POST', `${w(id)}/gorevler/${gid}/tamamla`, g),
    wmsGorevIptal: (id, gid) => istek('POST', `${w(id)}/gorevler/${gid}/iptal`, {}),
    wmsTransfer: (id, g) => istek('POST', `${w(id)}/transfer`, g),
    wmsIkmal: (id, depoId) => istek('GET', `${w(id)}/ikmal${q({ depoId })}`),
    wmsIkmalGorevi: (id, depoId, atanan) => istek('POST', `${w(id)}/ikmal`, { depoId, atanan }),
    wmsOzet: (id, depoId) => istek('GET', `${w(id)}/ozet${q({ depoId })}`),

    tmsAyar: (id) => istek('GET', `${t(id)}/ayar`),
    tmsAyarKaydet: (id, a) => istek('PUT', `${t(id)}/ayar`, a),
    tmsDepolar: (id) => istek('GET', `${t(id)}/depolar`),
    tmsDepoKonum: (id, did, g) => istek('PUT', `${t(id)}/depolar/${did}/konum`, g),
    tmsCariKonum: (id, cid, g) => istek('PUT', `${t(id)}/cariler/${cid}/konum`, g),
    tmsSoforler: (id) => istek('GET', `${t(id)}/soforler`),
    tmsSoforKaydet: (id, g, sid) => kaydet(`${t(id)}/soforler`, g, sid),
    tmsAraclar: (id) => istek('GET', `${t(id)}/araclar`),
    tmsAracKaydet: (id, g, aid) => kaydet(`${t(id)}/araclar`, g, aid),
    tmsTarifeler: (id) => istek('GET', `${t(id)}/tarifeler`),
    tmsTarifeKaydet: (id, g, tid) => kaydet(`${t(id)}/tarifeler`, g, tid),
    tmsPlanlanacak: (id, depoId) => istek('GET', `${t(id)}/planlanacak${q({ depoId })}`),
    tmsSeferler: (id, s = {}) => istek('GET', `${t(id)}/seferler${q(s)}`),
    tmsSefer: (id, sid) => istek('GET', `${t(id)}/seferler/${sid}`),
    tmsSeferOlustur: (id, g) => istek('POST', `${t(id)}/seferler`, g),
    tmsSeferGuncelle: (id, sid, g) => istek('PUT', `${t(id)}/seferler/${sid}`, g),
    tmsSeferOptimize: (id, sid) => istek('POST', `${t(id)}/seferler/${sid}/optimize`, {}),
    tmsSeferYukle: (id, sid) => istek('POST', `${t(id)}/seferler/${sid}/yukle`, {}),
    tmsSeferCikis: (id, sid, g) => istek('POST', `${t(id)}/seferler/${sid}/cikis`, g),
    tmsDurakVaris: (id, sid, did, g = {}) => istek('POST', `${t(id)}/seferler/${sid}/duraklar/${did}/varis`, g),
    tmsDurakTeslim: (id, sid, did, g) => istek('POST', `${t(id)}/seferler/${sid}/duraklar/${did}/teslim`, g),
    tmsDurakTeslimEdilemedi: (id, sid, did, g) => istek('POST', `${t(id)}/seferler/${sid}/duraklar/${did}/teslim-edilemedi`, g),
    tmsSeferOlay: (id, sid, g) => istek('POST', `${t(id)}/seferler/${sid}/olay`, g),
    tmsMasrafEkle: (id, sid, g) => istek('POST', `${t(id)}/seferler/${sid}/masraflar`, g),
    tmsMasrafSil: (id, sid, mid) => istek('DELETE', `${t(id)}/seferler/${sid}/masraflar/${mid}`),
    tmsSeferTamamla: (id, sid, g) => istek('POST', `${t(id)}/seferler/${sid}/tamamla`, g),
    tmsSeferIptal: (id, sid) => istek('POST', `${t(id)}/seferler/${sid}/iptal`, {}),
    tmsTakip: (id) => istek('GET', `${t(id)}/takip`),
    tmsUyarilar: (id, gun) => istek('GET', `${t(id)}/uyarilar${q({ gun: gun?.toString() })}`),
    tmsMaliyetRaporu: (id, s = {}) => istek('GET', `${t(id)}/maliyet-raporu${q(s)}`),
  };
}
