/**
 * Sistem › Devreye alma: ERP'nin kurulumu için yapılması gereken tanımlar ve girilmesi gereken bilgiler.
 * Her adım firmanın verisinden denetlenir; yapılanlar "Yapıldı", eksikler "Eksik" yazar.
 * Kurallar @erp/ortak devreyeAlma.ts içinde.
 */
import { useMemo } from 'react';
import {
  DEVREYE_ALMA_GRUPLARI, KDV_ORANLARI, MUHASEBE_AYAR_ALANLARI, devreyeAlmaAdimlari, devreyeAlmaOzeti,
  type DevreyeAlmaAdimi, type DevreyeAlmaDurumu,
} from '@erp/ortak';
import type { Api } from '../api/tipler';
import { Ikon } from '../bilesenler/Ikon';
import { SayfaSerit, useKalici } from '../bilesenler/ListeDuzeni';
import { Durum, useVeri } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';

const DURUM_ADI: Record<DevreyeAlmaDurumu, string> = { tamam: 'Yapıldı', kismi: 'Kısmen', eksik: 'Eksik' };

/** Devreye alma denetiminin ihtiyaç duyduğu veriyi toplar; yetkisi olmayan bölümler boş sayılır. */
export async function devreyeAlmaVerisi(api: Api, firmaId: string, izin: (i: string) => boolean): Promise<DevreyeAlmaAdimi[]> {
  const al = async <T,>(kosul: boolean, f: () => Promise<T>, yedek: T): Promise<T> => { if (!kosul) return yedek; try { return await f(); } catch { return yedek; } };
  const [sirket, fatura, depolar, urunler, cariler, finans, hesaplar, muhAyar, gruplar, araclar] = await Promise.all([
    al(izin('firma.oku'), () => api.sirketBilgileri(firmaId), undefined),
    al(izin('fatura.oku'), () => api.faturaAyarlari(firmaId), undefined),
    al(izin('stok.oku'), () => api.depolar(firmaId), []),
    al(izin('stok.oku'), () => api.urunler(firmaId), []),
    al(izin('cari.oku'), () => api.cariler(firmaId), []),
    al(izin('cari.oku'), () => api.finansHesaplari(firmaId), []),
    al(izin('muhasebe.oku'), () => api.muhasebeHesaplari(firmaId), undefined),
    al(izin('muhasebe.oku'), () => api.muhasebeAyari(firmaId), undefined),
    al(izin('stok.oku'), () => api.fiyatGruplari(firmaId), []),
    al(izin('siparis.oku'), () => api.araclar(firmaId), []),
  ]);
  let muhasebe = null;
  if (hesaplar && muhAyar) {
    const plan = new Set(hesaplar.map((h) => h.kod));
    const yok = (k?: string) => !k || !plan.has(k);
    muhasebe = {
      hesapSayisi: hesaplar.length, otomatik: muhAyar.otomatik,
      eksikBaglanti: MUHASEBE_AYAR_ALANLARI.filter((a) => !a.istege && yok(muhAyar.hesaplar[a.ad])).length,
      eksikKdv: KDV_ORANLARI.reduce<number>((t, o) => {
        const k = muhAyar.kdv[o] ?? {};
        return t + (o === 0 ? [k.satis] : [k.satis, k.hesaplanan, k.indirilecek]).filter(yok).length;
      }, 0),
    };
  }
  return devreyeAlmaAdimlari({
    sirket: sirket ? { unvan: sirket.unvan, vergiNo: sirket.vergiNo, vergiDairesi: sirket.vergiDairesi, adres: sirket.adres, il: sirket.il, ilce: sirket.ilce,
      telefon: sirket.telefon, eposta: sirket.eposta, iban: sirket.iban, logo: !!sirket.logo, mersisNo: sirket.kunye.mersisNo,
      ticaretSicilNo: sirket.kunye.ticaretSicilNo, naceKodu: sirket.kunye.naceKodu, efaturaPk: sirket.kunye.efaturaPk, efaturaGb: sirket.kunye.efaturaGb } : null,
    fatura: fatura ? { faturaOnEki: fatura.firma.faturaOnEki, irsaliyeOnEki: fatura.firma.irsaliyeOnEki ?? null, entegrator: !!fatura.entegrator } : null,
    depoSayisi: depolar.filter((d) => d.aktif).length,
    urunler, cariler, finansHesaplari: finans, muhasebe,
    fiyatGrubuSayisi: gruplar.length, aracSayisi: araclar.filter((a) => a.aktif).length,
  });
}

export function DevreyeAlma() {
  const { api, firmaId, git, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => devreyeAlmaVerisi(api, firmaId, izin), [firmaId]);
  const [yalnizEksik, setYalnizEksik] = useKalici('erp.devreyealma.eksik', false);
  const ozet = useMemo(() => (veri ? devreyeAlmaOzeti(veri) : undefined), [veri]);
  const yuzde = ozet ? Math.round((ozet.tamam / ozet.toplam) * 100) : 0;

  return (
    <>
      <SayfaSerit ikon="onay" baslik="Devreye alma" sayi={ozet && `${ozet.tamam}/${ozet.toplam} adım`}>
        <button className="sade" onClick={yenile}><Ikon ad="yenile" boyut={16} />Yeniden denetle</button>
      </SayfaSerit>
      <p className="ipucu bant">ERP'yi kullanmaya başlamadan önce yapılması gereken tanımlar ve girilmesi gereken bilgiler. Her adım kayıtlarınızdan denetlenir; tamamladıkça "Yapıldı" olur.</p>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && ozet && (
        <>
          <section className={`panel da-ozet ${ozet.hazir ? 'hazir' : ''}`}>
            <div className="da-halka" style={{ ['--oran' as string]: `${yuzde}%` }}><span>%{yuzde}</span></div>
            <div>
              <h2>{ozet.hazir ? 'Zorunlu tanımlar tamam, ERP kullanıma hazır.' : `Zorunlu adımlardan ${ozet.zorunlu - ozet.zorunluTamam} tanesi eksik.`}</h2>
              <p>Zorunlu: <b>{ozet.zorunluTamam}/{ozet.zorunlu}</b> · Önerilen: <b>{ozet.tamam - ozet.zorunluTamam}/{ozet.toplam - ozet.zorunlu}</b></p>
              <div className="da-cubuk" aria-hidden><span style={{ width: `${(ozet.zorunluTamam / ozet.zorunlu) * 100}%` }} /></div>
            </div>
            <label className="kutu"><input type="checkbox" checked={yalnizEksik} onChange={(e) => setYalnizEksik(e.target.checked)} />Yalnızca eksikleri göster</label>
          </section>
          {DEVREYE_ALMA_GRUPLARI.map((grup, gi) => {
            const adimlar = veri.filter((a) => a.grup === grup);
            const gorunen = adimlar.filter((a) => !yalnizEksik || a.durum !== 'tamam');
            if (!gorunen.length) return null;
            const tamam = adimlar.filter((a) => a.durum === 'tamam').length;
            return (
              <section key={grup} className="panel da-grup" id={`da-${gi}`}>
                <header><span className="da-no">{gi + 1}</span><h2>{grup}</h2><span className={`da-grup-sayac ${tamam === adimlar.length ? 'tamam' : ''}`}>{tamam}/{adimlar.length}</span></header>
                <ul>
                  {gorunen.map((a) => (
                    <li key={a.kod} className={`da-adim ${a.durum}`} data-kod={a.kod}>
                      <span className={`da-durum ${a.durum}`}><Ikon ad={a.durum === 'tamam' ? 'onay' : a.durum === 'kismi' ? 'uyari' : 'kapat'} boyut={16} />{DURUM_ADI[a.durum]}</span>
                      <div className="da-metin">
                        <h3>{a.baslik}{a.zorunlu ? <span className="da-zorunlu">Zorunlu</span> : <span className="da-oneri">Önerilen</span>}</h3>
                        <p className="da-detay">{a.detay}</p>
                        <p className="soluk">{a.aciklama}</p>
                      </div>
                      <button className={a.durum === 'tamam' ? 'sade' : 'ana'} onClick={() => git(a.rota)}>{a.durum === 'tamam' ? 'Aç' : 'Tanımla ›'}</button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </>
  );
}
