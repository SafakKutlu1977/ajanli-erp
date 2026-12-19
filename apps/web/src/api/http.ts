import { ApiHatasi, type Api } from './tipler';
import { ikHttp } from './ikHttp';
import { lojistikHttp } from './lojistikHttp';
import { uretimHttp } from './uretimHttp';

const ANAHTAR = 'erp.token';
const oku = () => { try { return localStorage.getItem(ANAHTAR); } catch { return null; } };
const yaz = (t: string | null) => { try { t ? localStorage.setItem(ANAHTAR, t) : localStorage.removeItem(ANAHTAR); } catch { /* yok say */ } };

/** Sunucudaki REST API'ye bağlanan istemci. */
export function httpApi(taban = ''): Api {
  let token = oku();
  async function istek<T>(method: string, yol: string, govde?: unknown): Promise<T> {
    const r = await fetch(taban + yol, {
      method,
      headers: { ...(govde ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: govde ? JSON.stringify(govde) : undefined,
    });
    const veri = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 401 && yol !== '/auth/giris') { token = null; yaz(null); }
      throw new ApiHatasi(r.status, veri.kod ?? 'hata', veri.mesaj ?? 'İstek başarısız oldu.');
    }
    return veri as T;
  }
  async function metin(yol: string): Promise<string> {
    const r = await fetch(taban + yol, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!r.ok) throw new ApiHatasi(r.status, 'hata', 'Dosya alınamadı.');
    return r.text();
  }
  async function ikili(yol: string): Promise<Blob> {
    const r = await fetch(taban + yol, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (!r.ok) throw new ApiHatasi(r.status, 'hata', 'Dosya alınamadı.');
    return r.blob();
  }
  const q = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries(o).filter((e): e is [string, string] => !!e[1]));
    return p.size ? `?${p}` : '';
  };
  const f = (id: string) => `/firmalar/${id}`;
  return {
    ...ikHttp(istek, q),
    ...lojistikHttp(istek, q),
    ...uretimHttp(istek, q),
    async giris(eposta, parola) {
      const r = await istek<{ token: string }>('POST', '/auth/giris', { eposta, parola });
      token = r.token; yaz(token);
    },
    cikis() { token = null; yaz(null); },
    oturumVar: () => !!token,
    ben: () => istek('GET', '/ben'),
    cariler: (id, ara, sinif) => istek('GET', `${f(id)}/cariler${q({ ara, sinif })}`),
    cariSinif: (id, cariId, sinif) => istek('POST', `${f(id)}/cariler/${cariId}/sinif`, { sinif }),
    finansHesaplari: (id, tur) => istek('GET', `${f(id)}/finans/hesaplar${q({ tur })}`),
    finansHesapKaydet: (id, g, hid) => (hid ? istek('PUT', `${f(id)}/finans/hesaplar/${hid}`, g) : istek('POST', `${f(id)}/finans/hesaplar`, g)),
    finansEkstresi: (id, hid, s) => istek('GET', `${f(id)}/finans/hesaplar/${hid}/ekstre${q({ ...s })}`),
    finansHareketleri: (id, s) => istek('GET', `${f(id)}/finans/hareketler${q({ ...s })}`),
    finansEvraklari: (id, s) => istek('GET', `${f(id)}/finans/evraklar${q({ ...s })}`),
    finansEvraki: (id, eid) => istek('GET', `${f(id)}/finans/evraklar/${eid}`),
    finansEvrakEkle: (id, g) => istek('POST', `${f(id)}/finans/evraklar`, g),
    finansEvrakIptal: (id, eid) => istek('POST', `${f(id)}/finans/evraklar/${eid}/iptal`),
    cekler: (id, s = {}) => istek('GET', `${f(id)}/finans/cekler${q({ acik: s.acik ? '1' : undefined, yon: s.yon })}`),
    vadeliHareketler: (id, cariId) => istek('GET', `${f(id)}/finans/vadeli${q({ cariId })}`),
    muhasebeHesaplari: (id) => istek('GET', `${f(id)}/muhasebe/hesaplar`),
    muhasebeHesapKaydet: (id, g, hid) => (hid ? istek('PUT', `${f(id)}/muhasebe/hesaplar/${hid}`, g) : istek('POST', `${f(id)}/muhasebe/hesaplar`, g)),
    muhasebeHesapSil: (id, hid) => istek('DELETE', `${f(id)}/muhasebe/hesaplar/${hid}`),
    standartHesapPlani: (id) => istek('POST', `${f(id)}/muhasebe/hesaplar/standart`),
    muhasebeHareketleri: (id, s) => istek('GET', `${f(id)}/muhasebe/hareketler${q({ ...s })}`),
    mizan: (id, s) => istek('GET', `${f(id)}/muhasebe/mizan${q({ baslangic: s.baslangic, bitis: s.bitis, seviye: s.seviye ? String(s.seviye) : undefined, hareketsiz: s.hareketsiz ? '1' : undefined })}`),
    muhasebeFisleri: (id, s) => istek('GET', `${f(id)}/muhasebe/fisler${q({ ...s })}`),
    muhasebeFisi: (id, fid) => istek('GET', `${f(id)}/muhasebe/fisler/${fid}`),
    muhasebeFisEkle: (id, g) => istek('POST', `${f(id)}/muhasebe/fisler`, g),
    muhasebeFisSil: (id, fid) => istek('DELETE', `${f(id)}/muhasebe/fisler/${fid}`),
    muhasebeBekleyenler: (id, s) => istek('GET', `${f(id)}/muhasebe/bekleyenler${q({ ...s })}`),
    muhasebelestir: (id, kaynaklar) => istek('POST', `${f(id)}/muhasebe/muhasebelestir`, { kaynaklar }),
    muhasebeKaynak: (id, tur, kid) => istek('GET', `${f(id)}/muhasebe/kaynak/${tur}/${kid}`),
    muhasebeBaglantilari: (id, tur) => istek('GET', `${f(id)}/muhasebe/baglantilar${q({ tur })}`),
    muhasebeBaglantiKaydet: (id, g, bid) => (bid ? istek('PUT', `${f(id)}/muhasebe/baglantilar/${bid}`, g) : istek('POST', `${f(id)}/muhasebe/baglantilar`, g)),
    muhasebeBaglantiSil: (id, bid) => istek('DELETE', `${f(id)}/muhasebe/baglantilar/${bid}`),
    muhasebeAyari: (id) => istek('GET', `${f(id)}/muhasebe/ayar`),
    muhasebeAyarKaydet: (id, g) => istek('PUT', `${f(id)}/muhasebe/ayar`, g),
    cariMuhasebeKaydet: (id, cariId, g) => istek('PUT', `${f(id)}/cariler/${cariId}/muhasebe`, g),
    babs: (id, ay, esik) => istek('GET', `${f(id)}/finans/babs${q({ ay, esik: esik == null ? undefined : String(esik) })}`),
    cari: (id, cariId) => istek('GET', `${f(id)}/cariler/${cariId}`),
    cariEkle: (id, g) => istek('POST', `${f(id)}/cariler`, g),
    cariGuncelle: (id, cariId, g) => istek('PUT', `${f(id)}/cariler/${cariId}`, g),
    cariHareketEkle: (id, cariId, g) => istek('POST', `${f(id)}/cariler/${cariId}/hareketler`, g),
    cariAktiflik: (id, cariId, aktif) => istek('POST', `${f(id)}/cariler/${cariId}/aktiflik`, { aktif }),
    urunler: (id) => istek('GET', `${f(id)}/urunler`),
    urun: (id, u) => istek('GET', `${f(id)}/urunler/${u}`),
    urunEkle: (id, g) => istek('POST', `${f(id)}/urunler`, g),
    urunGuncelle: (id, u, g) => istek('PUT', `${f(id)}/urunler/${u}`, g),
    dokumanYukle: (id, u, g) => istek('POST', `${f(id)}/urunler/${u}/dokumanlar`, g),
    dokumanIndir: (id, u, d) => ikili(`${f(id)}/urunler/${u}/dokumanlar/${d}`),
    dokumanSil: (id, u, d) => istek('DELETE', `${f(id)}/urunler/${u}/dokumanlar/${d}`),
    depolar: (id) => istek('GET', `${f(id)}/depolar`),
    depoEkle: (id, g) => istek('POST', `${f(id)}/depolar`, g),
    subeler: (id) => istek('GET', `${f(id)}/subeler`),
    stok: (id, depoId) => istek('GET', `${f(id)}/stok${q({ depoId })}`),
    stokHareketleri: (id, fl) => istek('GET', `${f(id)}/stok/hareketler${q({ ...fl })}`),
    stokTanimlari: (id, tur) => istek('GET', `${f(id)}/stok-tanimlari${q({ tur })}`),
    stokTanimKaydet: (id, g, tid) => istek(tid ? 'PUT' : 'POST', `${f(id)}/stok-tanimlari${tid ? `/${tid}` : ''}`, g),
    stokTanimSil: (id, tid) => istek('DELETE', `${f(id)}/stok-tanimlari/${tid}`),
    stokTanimAktar: (id, tur) => istek('POST', `${f(id)}/stok-tanimlari/aktar`, { tur }),
    partiler: (id, fl) => istek('GET', `${f(id)}/stok/partiler${q({ ...fl })}`),
    fiyatListesi: (id, tur) => istek('GET', `${f(id)}/fiyat-listesi${q({ tur })}`),
    stokEslestirme: (id) => istek('GET', `${f(id)}/stok-eslestirme`),
    urunTopluGuncelle: (id, urunIdler, alanlar) => istek('POST', `${f(id)}/urunler/toplu-guncelle`, { urunIdler, alanlar }),
    belgeAyarlari: (id) => istek('GET', `${f(id)}/belge-ayarlari`),
    belgeAyarlariKaydet: (id, a) => istek('PUT', `${f(id)}/belge-ayarlari`, a),
    maliAnaliz: (id, s) => istek('GET', `${f(id)}/analiz/mali${q({ ...s })}`),
    maliKalemleriKaydet: (id, kalemler) => istek('PUT', `${f(id)}/analiz/mali/kalemler`, { kalemler }),
    maliyetAyari: (id) => istek('GET', `${f(id)}/analiz/maliyet-ayari`),
    maliyetAyariKaydet: (id, a) => istek('PUT', `${f(id)}/analiz/maliyet-ayari`, a),
    maliyetAnalizi: (id, s) => istek('GET', `${f(id)}/analiz/maliyet${q({ ...s })}`),
    stokHareketEkle: (id, g) => istek('POST', `${f(id)}/stok/hareketler`, g),
    transfer: (id, g) => istek('POST', `${f(id)}/stok/transfer`, g),
    aktar: (id, tur, g) => istek('POST', `${f(id)}/aktarim/${tur}`, g),
    raporCalistir: (tanim) => istek('POST', '/raporlar/calistir', { tanim }),
    alanDegerleri: (tanim, alan) => istek('POST', '/raporlar/alan-degerleri', { tanim, alan }),
    raporlar: () => istek('GET', '/raporlar'),
    raporKaydet: (g) => istek('POST', '/raporlar', g),
    raporSil: (id) => istek('DELETE', `/raporlar/${id}`),
    ajanSor: (mesaj, ajan) => istek('POST', '/ajan/sor', { mesaj, ajan }),
    teklifler: (id, fl) => istek('GET', `${f(id)}/teklifler${q({ ...fl })}`),
    teklif: (id, tid) => istek('GET', `${f(id)}/teklifler/${tid}`),
    teklifEkle: (id, g) => istek('POST', `${f(id)}/teklifler`, g),
    teklifGuncelle: (id, tid, g) => istek('PUT', `${f(id)}/teklifler/${tid}`, g),
    teklifGonder: (id, tid, g) => istek('POST', `${f(id)}/teklifler/${tid}/gonder`, g),
    teklifOnayla: (id, tid) => istek('POST', `${f(id)}/teklifler/${tid}/onayla`),
    teklifReddet: (id, tid, neden) => istek('POST', `${f(id)}/teklifler/${tid}/reddet`, { neden }),
    teklifIptal: (id, tid) => istek('POST', `${f(id)}/teklifler/${tid}/iptal`),
    siparisler: (f, filtre) => istek('GET', `/firmalar/${f}/siparisler${filtre?.tur ? `?tur=${filtre.tur}` : ''}`),
    siparis: (f, id) => istek('GET', `/firmalar/${f}/siparisler/${id}`),
    siparisEkle: (f, g) => istek('POST', `/firmalar/${f}/siparisler`, g),
    siparisOnayla: (f, id) => istek('POST', `/firmalar/${f}/siparisler/${id}/onayla`),
    siparisIptal: (f, id) => istek('POST', `/firmalar/${f}/siparisler/${id}/iptal`),
    siparisTeslim: (f, id, g) => istek('POST', `/firmalar/${f}/siparisler/${id}/teslim`, g),
    siparisFaturala: (f, id, g) => istek('POST', `/firmalar/${f}/siparisler/${id}/faturala`, g),
    irsaliyeler: (f, filtre) => istek('GET', `/firmalar/${f}/irsaliyeler${q({ ...filtre })}`),
    irsaliye: (f, id) => istek('GET', `/firmalar/${f}/irsaliyeler/${id}`),
    siparistenIrsaliye: (f, id, g) => istek('POST', `/firmalar/${f}/siparisler/${id}/irsaliye`, g),
    siparissizIrsaliye: (f, g) => istek('POST', `/firmalar/${f}/irsaliyeler`, g),
    irsaliyeIptal: (f, id) => istek('POST', `/firmalar/${f}/irsaliyeler/${id}/iptal`),
    irsaliyeBelgeXml: (f, id) => metin(`/firmalar/${f}/irsaliyeler/${id}/xml`),
    irsaliyelerdenFatura: (f, g) => istek('POST', `/firmalar/${f}/faturalar/irsaliyelerden`, g),
    faturalar: (f, filtre) => istek('GET', `/firmalar/${f}/faturalar${q({ ...filtre })}`),
    satisFaturasiKes: (f, g) => istek('POST', `/firmalar/${f}/satis-faturalari`, g),
    alisFaturasiKaydet: (f, g) => istek('POST', `/firmalar/${f}/alis-faturalari`, g),
    satisTanimlari: (f, tur) => istek('GET', `/firmalar/${f}/satis-tanimlari${q({ tur })}`),
    satisTanimKaydet: (f, g, id) => (id ? istek('PUT', `/firmalar/${f}/satis-tanimlari/${id}`, g) : istek('POST', `/firmalar/${f}/satis-tanimlari`, g)),
    satisRaporu: (f, sorgu) => istek('GET', `/firmalar/${f}/satis-raporu${q({ ...sorgu })}`),
    fatura: (f, id) => istek('GET', `/firmalar/${f}/faturalar/${id}`),
    faturaXml: (f, id) => metin(`/firmalar/${f}/faturalar/${id}/xml`),
    faturaGonder: (f, id, seriId) => istek('POST', `/firmalar/${f}/faturalar/${id}/gonder`, seriId ? { seriId } : {}),
    ebelgeSeriler: (f) => istek('GET', `/firmalar/${f}/ebelge-seriler`),
    ebelgeSeriKaydet: (f, g, id) => istek(id ? 'PUT' : 'POST', `/firmalar/${f}/ebelge-seriler${id ? `/${id}` : ''}`, g),
    evrakNumaralari: (f) => istek('GET', `/firmalar/${f}/evrak-numaralari`),
    evrakNumaraKaydet: (f, g) => istek('PUT', `/firmalar/${f}/evrak-numaralari`, g),
    faturaDurum: (f, id) => istek('POST', `/firmalar/${f}/faturalar/${id}/durum`),
    faturaAyarlari: (f) => istek('GET', `/firmalar/${f}/fatura-ayarlari`),
    faturaAyarKaydet: (f, g) => istek('PUT', `/firmalar/${f}/fatura-ayarlari`, g),
    sirketBilgileri: (f) => istek('GET', `/firmalar/${f}/sirket-bilgileri`),
    sirketBilgileriKaydet: (f, g) => istek('PUT', `/firmalar/${f}/sirket-bilgileri`, g),
    araclar: (f) => istek('GET', `/firmalar/${f}/araclar`),
    aracKaydet: (f, g, id) => istek(id ? 'PUT' : 'POST', `/firmalar/${f}/araclar${id ? `/${id}` : ''}`, g),
    sevkiyatlar: (f, filtre) => istek('GET', `/firmalar/${f}/sevkiyatlar?${new URLSearchParams(Object.entries(filtre ?? {}).filter(([, v]) => v) as [string, string][])}`),
    sevkiyat: (f, id) => istek('GET', `/firmalar/${f}/sevkiyatlar/${id}`),
    sevkiyatPlanla: (f, id, g) => istek('POST', `/firmalar/${f}/siparisler/${id}/sevkiyat`, g),
    toplamaListesi: (f, depoId) => istek('GET', `/firmalar/${f}/toplama-listesi${depoId ? `?depoId=${depoId}` : ''}`),
    sevkiyatTopla: (f, id, satirlar) => istek('POST', `/firmalar/${f}/sevkiyatlar/${id}/topla`, { satirlar }),
    sevkiyatYolaCikar: (f, id, g) => istek('POST', `/firmalar/${f}/sevkiyatlar/${id}/yola-cikar`, g),
    sevkiyatTeslim: (f, id, teslimAlan) => istek('POST', `/firmalar/${f}/sevkiyatlar/${id}/teslim`, { teslimAlan }),
    sevkiyatIptal: (f, id) => istek('POST', `/firmalar/${f}/sevkiyatlar/${id}/iptal`),
    irsaliyeXml: (f, id) => metin(`/firmalar/${f}/sevkiyatlar/${id}/xml`),
    irsaliyeGonder: (f, id) => istek('POST', `/firmalar/${f}/sevkiyatlar/${id}/gonder`),
    irsaliyeDurum: (f, id) => istek('POST', `/firmalar/${f}/sevkiyatlar/${id}/durum`),
    irsaliyeEGonder: (f, id) => istek('POST', `/firmalar/${f}/irsaliyeler/${id}/gonder`),
    irsaliyeEDurum: (f, id) => istek('POST', `/firmalar/${f}/irsaliyeler/${id}/durum`),
    urunSil: (f, id) => istek('DELETE', `/firmalar/${f}/urunler/${id}`),
    urunAktiflik: (f, id, aktif) => istek('POST', `/firmalar/${f}/urunler/${id}/aktiflik`, { aktif }),
    evraklar: (f, filtre) => istek('GET', `/firmalar/${f}/stok/evraklar${q({ ...filtre })}`),
    evrak: (f, id) => istek('GET', `/firmalar/${f}/stok/evraklar/${id}`),
    evrakKaydet: (f, g, id) => istek(id ? 'PUT' : 'POST', `/firmalar/${f}/stok/evraklar${id ? `/${id}` : ''}`, g),
    evrakSil: (f, id) => istek('DELETE', `/firmalar/${f}/stok/evraklar/${id}`),
    urunKarliligi: (f, s) => istek('GET', `/firmalar/${f}/yonetim/karlilik${q({ ...s })}`),
    yonetimOzeti: (f) => istek('GET', `/firmalar/${f}/yonetim/ozet`),
    stokEnvanteri: (f, s) => istek('GET', `/firmalar/${f}/raporlar/stok-envanteri${q({ ...s, depoGruplu: s.depoGruplu ? 'true' : undefined, ortalamaYoksaSonAlis: s.ortalamaYoksaSonAlis === false ? 'false' : undefined })}`),
    stokEkstresi: (f, id, s) => istek('GET', `/firmalar/${f}/urunler/${id}/ekstre${q({ ...s })}`),
    cariEkstresi: (f, id, s) => istek('GET', `/firmalar/${f}/cariler/${id}/ekstre${q({ ...s })}`),
    cariHareketleri: (f, filtre) => istek('GET', `/firmalar/${f}/cari-hareketler${q({ ...filtre })}`),
    fiyatGruplari: (f) => istek('GET', `/firmalar/${f}/fiyat-gruplari`),
    fiyatGrubuKaydet: (f, g, id) => istek(id ? 'PUT' : 'POST', `/firmalar/${f}/fiyat-gruplari${id ? `/${id}` : ''}`, g),
    fiyatGrubuCarileri: (f, id, cariIdler) => istek('PUT', `/firmalar/${f}/fiyat-gruplari/${id}/cariler`, { cariIdler }),
    cariFiyatGrubuKaydet: (f, id, g) => istek('PUT', `/firmalar/${f}/cariler/${id}/fiyat-gruplari`, g),
    fiyat: (f, s) => istek('GET', `/firmalar/${f}/fiyat${q({ ...s, miktar: s.miktar?.toString() })}`),
  };
}
