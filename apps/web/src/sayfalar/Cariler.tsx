import { Ikon } from '../bilesenler/Ikon';
import { useState } from 'react';
import type { BelgeTuru, Cari, CariTuru, FiyatGrubu } from '../api/tipler';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, tarih, tl, useForm, useVeri } from '../bilesenler/ortak';
import { onayla } from '../bilesenler/Onay';
import { KartMuhasebeAlanlari } from '../bilesenler/HesapSecici';
import type { CariSinifi } from '@erp/ortak';

export const CARI_TURLERI: Record<CariTuru, string> = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', her_ikisi: 'Müşteri ve tedarikçi' };
export const BELGE_TURLERI: Record<BelgeTuru, string> = {
  acilis: 'Açılış', fatura: 'Fatura', tahsilat: 'Tahsilat', odeme: 'Ödeme', iade: 'İade', duzeltme: 'Düzeltme', cek: 'Çek/senet', mahsup: 'Mahsup',
};
const GORUNUM_BASLIK: Record<CariSinifi, string> = { normal: 'Cari hesaplar', perakende: 'Perakende cari hesaplar', aday: 'Cari adayları' };

function Bakiye({ n }: { n: number }) {
  if (n === 0) return <span>{tl(0)}</span>;
  return <span className={n > 0 ? 'arti' : 'eksi'}>{tl(Math.abs(n))} {n > 0 ? '(B)' : '(A)'}</span>;
}

const CARI_GIZLI = ['alisFiyatGrubu', 'vergiDairesi', 'eposta', 'ilce', 'adres', 'efatura', 'riskLimiti'];

export function Cariler({ sinif = 'normal' }: { sinif?: CariSinifi }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const [pasif, setPasif] = useKalici('erp.cariliste.pasif', false);
  const { veri, hata, yenile } = useVeri(() => api.cariler(firmaId, undefined, sinif), [firmaId, sinif]);
  const gruplar = useVeri(() => (acik ? api.fiyatGruplari(firmaId) : Promise.resolve(undefined)), [firmaId, acik]);
  const form = useForm({ kod: '', tur: 'musteri', unvan: '', vergiNo: '', vergiDairesi: '', telefon: '', eposta: '', riskLimiti: '', adres: '', il: '', ilce: '', efaturaMukellefi: false, efaturaEtiket: '', eirsaliyeEtiket: '', satisFiyatGrubuId: '', alisFiyatGrubuId: '', muhasebeKodu: '', muhBaglantiId: '' });

  const sutunlar: IzgaraSutunu<Cari>[] = [
    { ad: 'kod', baslik: 'Kod', deger: (c) => c.kod, goster: (c) => <span className="kod">{c.kod}</span> },
    { ad: 'unvan', baslik: 'Unvan', deger: (c) => c.unvan, goster: (c) => <b>{c.unvan}</b> },
    { ad: 'tur', baslik: 'Tür', deger: (c) => CARI_TURLERI[c.tur] },
    { ad: 'satisFiyatGrubu', baslik: 'Satış fiyat grubu', deger: (c) => c.satisFiyatGrubu, goster: (c) => (c.satisFiyatGrubu ? <span className="etiket durum v">{c.satisFiyatGrubu}</span> : '') },
    { ad: 'alisFiyatGrubu', baslik: 'Alış fiyat grubu', deger: (c) => c.alisFiyatGrubu, goster: (c) => (c.alisFiyatGrubu ? <span className="etiket durum v">{c.alisFiyatGrubu}</span> : '') },
    { ad: 'vergiNo', baslik: 'Vergi no', deger: (c) => c.vergiNo, goster: (c) => <span className="kod">{c.vergiNo ?? ''}</span> },
    { ad: 'vergiDairesi', baslik: 'Vergi dairesi', deger: (c) => c.vergiDairesi },
    { ad: 'telefon', baslik: 'Telefon', deger: (c) => c.telefon },
    { ad: 'eposta', baslik: 'E-posta', deger: (c) => c.eposta },
    { ad: 'il', baslik: 'İl', deger: (c) => c.il },
    { ad: 'ilce', baslik: 'İlçe', deger: (c) => c.ilce },
    { ad: 'adres', baslik: 'Adres', deger: (c) => c.adres },
    { ad: 'efatura', baslik: 'e-Fatura', deger: (c) => (c.efaturaMukellefi ? 'e-Fatura' : 'e-Arşiv') },
    { ad: 'riskLimiti', baslik: 'Risk limiti', s: true, deger: (c) => c.riskLimiti, metin: (c) => (c.riskLimiti == null ? '' : tl(c.riskLimiti)), goster: (c) => (c.riskLimiti == null ? '' : tl(c.riskLimiti)) },
    { ad: 'bakiye', baslik: 'Bakiye', s: true, deger: (c) => c.bakiye,
      metin: (c) => (c.bakiye === 0 ? tl(0) : `${tl(Math.abs(c.bakiye))} ${c.bakiye > 0 ? '(B)' : '(A)'}`), goster: (c) => <Bakiye n={c.bakiye} /> },
  ];
  const [altGoster, setAltGoster] = useKalici('erp.cariliste.alt', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const iz = useListeIzgarasi<Cari>({
    ad: sinif === 'normal' ? 'cariliste' : `cariliste-${sinif}`, satirlar: veri, bosMetin: sinif === 'aday' ? 'Cari adayı yok. Teklif verdiğiniz ya da görüştüğünüz firmaları aday olarak ekleyin.' : undefined, sutunlar, gizli: CARI_GIZLI, kimlik: (c) => c.id, ac: (c) => git(`cari-${c.id}`),
    aktif: { deger: (c) => c.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    altBilgi: (l) => <>Toplam bakiye <b><Bakiye n={l.reduce((t, c) => t + c.bakiye, 0)} /></b></>,
  });
  const sec = iz.sec;
  const yazabilir = izin('cari.yaz');
  const detay = useVeri(() => (sec && altGoster ? api.cari(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  const aktiflik = async () => {
    if (!sec) return;
    if (sec.aktif && !(await onayla(`${sec.unvan} pasife alınsın mı?`))) return;
    setMesaj(undefined);
    try { await api.cariAktiflik(firmaId, sec.id, !sec.aktif); setMesaj({ metin: `${sec.unvan} ${sec.aktif ? 'pasife alındı' : 'yeniden aktif edildi'}.` }); if (sec.aktif) setPasif(true); yenile(); }
    catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };

  const sinifDegistir = async (yeni: CariSinifi) => {
    if (!sec) return;
    setMesaj(undefined);
    try { await api.cariSinif(firmaId, sec.id, yeni); setMesaj({ metin: `${sec.unvan} ${GORUNUM_BASLIK[yeni].toLocaleLowerCase('tr')} listesine taşındı.` }); yenile(); }
    catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const yeniKart = () => git(`carikart-yeni${sinif && sinif !== 'normal' ? `~${sinif}` : ''}`);
  useKisayollar({ Insert: yazabilir && yeniKart, 'Ctrl+Insert': yazabilir && (() => { form.sifirla(); setAcik(true); }), F5: yenile, F4: !!sec && (() => git(`cari-${sec.id}`)), 'Shift+A': yazabilir && !!sec && aktiflik });

  return (
    <>
      <SayfaSerit ikon="cariler" baslik={GORUNUM_BASLIK[sinif]} sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="cari.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi={sinif === 'aday' ? 'Yeni cari adayı' : 'Yeni cari kartı'} kisayol="Ins" onClick={yeniKart} />}
          {yazabilir && <Islem ikon="arti" yazi="Hızlı ekle (kısa form)" kisayol="Ctrl+Ins" onClick={() => { form.sifirla(); setAcik(true); }} />}
          {yazabilir && <Islem ikon="not" yazi="Cari kartını düzenle" disabled={!sec} onClick={() => sec && git(`carikart-${sec.id}`)} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`cari-${sec.id}`)} />
          <Islem ikon="rapor" yazi="Cari ekstresi" disabled={!sec} onClick={() => sec && git(`cariekstre-${sec.id}`)} />
          <Islem ikon="hareket" yazi="Cari hareketleri" onClick={() => git('carihareketler')} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && sinif !== 'aday' && <IslemGrubu anahtar="cari.finans" baslik="Finans işlemleri">
          <Islem ikon="kasa" yazi="Tahsilat al" disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-kasa_tahsilat~${sec.id}`)} />
          <Islem ikon="kasa" yazi="Ödeme yap" disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-kasa_odeme~${sec.id}`)} />
          <Islem ikon="banka" yazi="Havale / EFT geldi" disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-banka_gelen~${sec.id}`)} />
          <Islem ikon="cek" yazi="Çek/senet al" disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-cek_giris~${sec.id}`)} />
        </IslemGrubu>}
        {yazabilir && <IslemGrubu anahtar="cari.sinif" baslik="Sınıf işlemleri">
          {sinif === 'aday' && <Islem ikon="onay" yazi="Cari hesaba dönüştür" disabled={!sec} onClick={() => sinifDegistir('normal')} />}
          {sinif === 'normal' && <Islem ikon="cariler" yazi="Perakende carilere taşı" disabled={!sec} onClick={() => sinifDegistir('perakende')} />}
          {sinif === 'perakende' && <Islem ikon="cariler" yazi="Cari hesaplara taşı" disabled={!sec} onClick={() => sinifDegistir('normal')} />}
        </IslemGrubu>}
        {yazabilir && <IslemGrubu anahtar="cari.silme" baslik="Silme işlemleri">
          <Islem ikon={sec && !sec.aktif ? 'onay' : 'kapat'} yazi={sec && !sec.aktif ? 'Aktifleştir' : 'Pasife al'} disabled={!sec} onClick={aktiflik} kisayol="Shift+A"
            title="Bakiyesi sıfır ve açık siparişi olmayan cari pasife alınır" />
        </IslemGrubu>}
        <IslemGrubu anahtar="cari.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="etiket" yazi="Fiyat grupları" onClick={() => git('fiyatgruplari')} />
          <Islem ikon="teklif" yazi="Teklif ver" disabled={!sec || sec.tur === 'tedarikci'} onClick={() => git('teklifler')} />
          <Islem ikon="siparisler" yazi="Siparişler" onClick={() => git('siparisler')} />
          <Islem ikon="fatura" yazi="Faturalar" onClick={() => git('satisfaturalari')} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="cariler" baslik={<>{sec.kod} · {sec.unvan} <small>son hareketler</small></>}>
            <div className="alt-kunye">
              <span>Bakiye <b><Bakiye n={sec.bakiye} /></b></span>
              {sec.riskLimiti != null && <span>Risk limiti <b>{tl(sec.riskLimiti)}</b></span>}
              <span>Telefon <b>{sec.telefon ?? '–'}</b></span>
              <span>E-posta <b>{sec.eposta ?? '–'}</b></span>
              <span>Adres <b>{[sec.adres, sec.ilce, sec.il].filter(Boolean).join(', ') || '–'}</b></span>
            </div>
            {!detay.veri ? <p className="bos">Yükleniyor…</p> : detay.veri.hareketler.length === 0 ? <p className="bos">Bu carinin hareketi yok.</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Tarih</th><th>Belge</th><th>Belge no</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th></tr></thead>
                <tbody>{detay.veri.hareketler.slice(-5).reverse().map((h) => (
                  <tr key={h.id}><td>{tarih(h.tarih)}</td><td>{BELGE_TURLERI[h.belgeTuru]}</td><td className="kod">{h.belgeNo ?? ''}</td><td>{h.aciklama ?? ''}</td>
                    <td className="s">{h.borc ? tl(h.borc) : ''}</td><td className="s">{h.alacak ? tl(h.alacak) : ''}</td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="Pasif carileri göster" deger={pasif} degistir={setPasif} />
          <SecenekKutusu etiket="Son hareketleri göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <Pencere baslik={sinif === 'aday' ? 'Yeni cari adayı' : sinif === 'perakende' ? 'Yeni perakende cari' : 'Yeni cari'} acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        const f = form.f;
        await api.cariEkle(firmaId, {
          kod: f.kod, tur: f.tur as CariTuru, unvan: f.unvan, vergiNo: f.vergiNo || undefined, vergiDairesi: f.vergiDairesi || undefined,
          telefon: f.telefon || undefined, eposta: f.eposta || undefined, riskLimiti: f.riskLimiti ? Number(f.riskLimiti) : undefined,
          adres: f.adres || undefined, il: f.il || undefined, ilce: f.ilce || undefined,
          efaturaMukellefi: f.efaturaMukellefi, efaturaEtiket: f.efaturaMukellefi ? f.efaturaEtiket || undefined : undefined,
          eirsaliyeEtiket: f.efaturaMukellefi ? f.eirsaliyeEtiket || undefined : undefined,
          satisFiyatGrubuId: f.tur !== 'tedarikci' ? f.satisFiyatGrubuId || undefined : undefined,
          alisFiyatGrubuId: f.tur !== 'musteri' ? f.alisFiyatGrubuId || undefined : undefined, sinif,
          muhasebeKodu: f.muhasebeKodu || undefined, muhBaglantiId: f.muhBaglantiId || undefined,
        });
        yenile();
      }}>
        <div className="izgara">
          <label>Kod<input required {...form.alan('kod')} /></label>
          <label>Tür<select {...form.alan('tur')}>{Object.entries(CARI_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <label>Unvan<input required minLength={2} {...form.alan('unvan')} /></label>
        <div className="izgara">
          <label>Vergi / TC kimlik no<input inputMode="numeric" pattern="[0-9]{10,11}" {...form.alan('vergiNo')} /></label>
          <label>Vergi dairesi<input {...form.alan('vergiDairesi')} /></label>
          <label>Telefon<input type="tel" {...form.alan('telefon')} /></label>
          <label>E-posta<input type="email" {...form.alan('eposta')} /></label>
          <label>Risk limiti (TL)<input type="number" min="0" step="0.01" {...form.alan('riskLimiti')} /></label>
          <label>İl<input {...form.alan('il')} /></label>
          <label>İlçe<input {...form.alan('ilce')} /></label>
          {form.f.tur !== 'tedarikci' && <label>Satış fiyat grubu<GrupSecimi tur="satis" gruplar={gruplar.veri} {...form.alan('satisFiyatGrubuId')} /></label>}
          {form.f.tur !== 'musteri' && <label>Alış fiyat grubu<GrupSecimi tur="alis" gruplar={gruplar.veri} {...form.alan('alisFiyatGrubuId')} /></label>}
          {acik && izin('muhasebe.oku') && <KartMuhasebeAlanlari tur="cari" onEk="f" kod={form.f.muhasebeKodu} baglantiId={form.f.muhBaglantiId}
            degistir={(x) => form.setF((y) => ({ ...y, ...(x.kod !== undefined ? { muhasebeKodu: x.kod } : {}), ...(x.baglantiId !== undefined ? { muhBaglantiId: x.baglantiId } : {}) }))} />}
        </div>
        <label>Adres<input {...form.alan('adres')} /></label>
        <label className="kutu"><input {...form.kutu('efaturaMukellefi')} />e-Fatura mükellefi (değilse e-Arşiv fatura kesilir)</label>
        {form.f.efaturaMukellefi && <label>Posta kutusu etiketi<input placeholder="urn:mail:defaultpk@firma.com.tr" pattern="urn:mail:.+@.+" {...form.alan('efaturaEtiket')} /></label>}
        {form.f.efaturaMukellefi && <label>e-İrsaliye etiketi (boşsa kâğıt irsaliye)<input placeholder="urn:mail:irsaliyepk@firma.com.tr" pattern="urn:mail:.+@.+" {...form.alan('eirsaliyeEtiket')} /></label>}
      </Pencere>
    </>
  );
}

function GrupSecimi({ tur, gruplar, ...p }: { tur: 'satis' | 'alis'; gruplar?: FiyatGrubu[]; id?: string; value: string; onChange: (e: { target: { value: string } }) => void }) {
  return (
    <select {...p}>
      <option value="">Genel fiyat (grup yok)</option>
      {(gruplar ?? []).filter((g) => g.tur === tur && (g.aktif || g.id === p.value)).map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}
    </select>
  );
}

export function CariDetay({ cariId }: { cariId: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [acik, setAcik] = useState(false);
  const [grupAcik, setGrupAcik] = useState(false);
  const gruplar = useVeri(() => (grupAcik ? api.fiyatGruplari(firmaId) : Promise.resolve(undefined)), [firmaId, grupAcik]);
  const grupForm = useForm({ satisFiyatGrubuId: '', alisFiyatGrubuId: '' });
  const [muhAcik, setMuhAcik] = useState(false);
  const muhForm = useForm({ muhasebeKodu: '', muhBaglantiId: '' });
  const { veri, hata, yenile } = useVeri(() => api.cari(firmaId, cariId), [firmaId, cariId]);
  const muhAc = () => { if (!veri) return; muhForm.setF({ muhasebeKodu: veri.muhasebeKodu ?? '', muhBaglantiId: veri.muhBaglantiId ?? '' }); setMuhAcik(true); };
  const form = useForm({ tarih: bugun(), belgeTuru: 'fatura', belgeNo: '', aciklama: '', yon: 'borc', tutar: '' });
  const risk = veri?.riskLimiti && veri.bakiye > veri.riskLimiti;
  const [aktiflikHata, setAktiflikHata] = useState<string>();
  const hareketAc = () => { form.sifirla(); setAcik(true); };
  const grupAc = () => {
    if (!veri) return;
    grupForm.sifirla(); grupForm.setF({ satisFiyatGrubuId: veri.satisFiyatGrubuId ?? '', alisFiyatGrubuId: veri.alisFiyatGrubuId ?? '' }); setGrupAcik(true);
  };
  useKisayollar({ F4: izin('cari.yaz') && (() => git(`carikart-${cariId}`)), Escape: () => git('cariler'), Insert: !!(izin('cari.yaz') && veri?.aktif) && hareketAc, 'Alt+H': () => git(`cariekstre-${cariId}`) });

  return (
    <>
      <SayfaSerit ikon="cariler" baslik={veri?.unvan ?? 'Cari'} sayi={veri && `${veri.kod} · ${CARI_TURLERI[veri.tur]}${veri.aktif ? '' : ' · Pasif'}`}>
        <button className="sade" onClick={() => git(veri?.sinif === 'aday' ? 'cariler-aday' : veri?.sinif === 'perakende' ? 'cariler-perakende' : 'cariler')}>← Cariler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="caridetay.islem" baslik="İşlemler">
            {izin('cari.yaz') && <Islem ikon="not" yazi="Cari kartını düzenle" kisayol="F4" onClick={() => git(`carikart-${cariId}`)} />}
            {izin('cari.yaz') && veri.aktif && <Islem ikon="arti" yazi="Hareket ekle" kisayol="Ins" onClick={hareketAc} />}
            {izin('siparis.yaz') && veri.aktif && veri.tur !== 'tedarikci' && <Islem ikon="teklif" yazi="Teklifler" onClick={() => git('teklifler')} />}
            <Islem ikon="rapor" yazi="Cari ekstresi" kisayol="Alt+H" onClick={() => git(`cariekstre-${cariId}`)} />
            {izin('cari.yaz') && veri.aktif && veri.sinif !== 'aday' && <>
              <Islem ikon="kasa" yazi="Tahsilat al" onClick={() => git(`finansyeni-kasa_tahsilat~${cariId}`)} />
              <Islem ikon="kasa" yazi="Ödeme yap" onClick={() => git(`finansyeni-kasa_odeme~${cariId}`)} />
              <Islem ikon="cek" yazi="Çek/senet al" onClick={() => git(`finansyeni-cek_giris~${cariId}`)} />
            </>}
            <Islem ikon="not" yazi="Finans evrakları" onClick={() => git(`finansevrak-cari~${cariId}`)} />
            {izin('cari.yaz') && <Islem ikon="etiket" yazi="Fiyat grubunu değiştir" onClick={grupAc} />}
            {izin('cari.yaz') && izin('muhasebe.oku') && <Islem ikon="muhasebe" yazi="Muhasebe bilgileri" onClick={muhAc} />}
            {izin('muhasebe.oku') && veri.muhasebeKodu && <Islem ikon="hareket" yazi="Muhasebe hareketleri" onClick={() => git(`muhhareket-${veri.muhasebeKodu}`)} />}
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git('cariler')} />
          </IslemGrubu>
          {izin('cari.yaz') && <IslemGrubu anahtar="caridetay.durum" baslik="Durum işlemleri">
            <Islem ikon={veri.aktif ? 'kapat' : 'onay'} yazi={veri.aktif ? 'Pasife al' : 'Aktif et'} tehlike={veri.aktif}
              title={veri.aktif ? 'Bakiyesi sıfırsa ve açık siparişi yoksa pasife alınır' : 'Cariyi yeniden kullanıma açar'} onClick={async () => {
                if (veri.aktif && !(await onayla(`${veri.unvan} pasife alınsın mı? Pasif cariye hareket ve sipariş girilemez.`))) return;
                setAktiflikHata(undefined);
                try { await api.cariAktiflik(firmaId, cariId, !veri.aktif); yenile(); } catch (e) { setAktiflikHata(hataMesaji(e)); }
              }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="caridetay.yardimci" baslik="Yardımcı işlemler">
            <Islem ikon="hareket" yazi="Tüm cari hareketleri" onClick={() => git('carihareketler')} />
            <Islem ikon="siparisler" yazi="Siparişler" onClick={() => git('siparisler')} />
            <Islem ikon="fatura" yazi="Faturalar" onClick={() => git('satisfaturalari')} />
          </IslemGrubu>
        </>}>
          <Kunye ogeler={[
            ['Kod', veri.kod], ['Tür', CARI_TURLERI[veri.tur]], ['VKN / TCKN', veri.vergiNo], ['Vergi dairesi', veri.vergiDairesi],
            ['Telefon', veri.telefon], ['E-posta', veri.eposta], ['İl / ilçe', [veri.ilce, veri.il].filter(Boolean).join(' / ')],
            ['e-Fatura', veri.efaturaMukellefi ? 'Mükellef' : null],
            ['Satış fiyat grubu', veri.tur !== 'tedarikci' && (veri.satisFiyatGrubu ?? 'Genel fiyat')], ['Alış fiyat grubu', veri.tur !== 'musteri' && (veri.alisFiyatGrubu ?? 'Genel fiyat')],
            ['Adres', veri.adres],
            ['Kısa adı', veri.kart?.kisaAd as string], ['Bölge', veri.kart?.bolgeKodu as string], ['Satış personeli', veri.kart?.satisPersoneli as string],
            ['Bakiye kontrolü', veri.kart?.bakiyeKontrolu && veri.kart.bakiyeKontrolu !== 'serbest' ? (veri.kart.bakiyeKontrolu === 'uyar' ? 'Uyar' : 'Engelle') : null],
            ['Satış durumu', veri.kart?.satisDurumuPasif ? 'Pasif' : null], ['Etiketler', (veri.kart?.etiketler ?? []).map((e) => `#${e}`).join(' ')],
            ...(izin('muhasebe.oku') ? [
              ['Muhasebe hesabı', veri.muhasebeKodu ? <a className="kod" href={`#muhhareket-${veri.muhasebeKodu}`}>{veri.muhasebeKodu}{veri.muhasebeHesapAdi ? ` · ${veri.muhasebeHesapAdi}` : ''}</a> : 'İlk evrakta otomatik açılır'],
              ['Muh. bağlantısı', veri.muhBaglanti ?? 'Genel bağlantı'],
            ] as [string, React.ReactNode][] : []),
          ]} />
          {aktiflikHata && <div className="hata" role="alert">{aktiflikHata}</div>}
          <OzetSerit ogeler={[
            { ikon: 'para', deger: <Bakiye n={veri.bakiye} />, ad: 'bakiye', uyari: !!risk },
            { ikon: 'hareket', deger: tl(veri.hareketler.reduce((t, h) => t + h.borc, 0)), ad: 'toplam borç' },
            { ikon: 'hareket', deger: tl(veri.hareketler.reduce((t, h) => t + h.alacak, 0)), ad: 'toplam alacak' },
            ...(veri.riskLimiti != null ? [{ ikon: 'uyari' as const, deger: tl(veri.riskLimiti), ad: risk ? 'risk limiti aşıldı' : 'risk limiti', uyari: !!risk }] : []),
          ]} />
          <CariOzelFiyatlar satisGrubu={veri.tur !== 'tedarikci' ? veri.satisFiyatGrubu ?? null : null} alisGrubu={veri.tur !== 'musteri' ? veri.alisFiyatGrubu ?? null : null}
            yenileme={`${veri.satisFiyatGrubuId}-${veri.alisFiyatGrubuId}`} degistir={izin('cari.yaz') ? grupAc : undefined} />
          <section className="panel">
            <div className="panel-ust"><h2>Hesap hareketleri</h2><button className="sade" onClick={() => git(`cariekstre-${cariId}`)}>Tarih aralıklı ekstre ve yazdırma ›</button></div>
            {veri.hareketler.length === 0 ? <p className="bos">Henüz hareket yok.</p> : (
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th>Tarih</th><th>Belge</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th><th className="s">Bakiye</th></tr></thead>
                <tbody>{veri.hareketler.map((h) => (
                  <tr key={h.id}>
                    <td data-l="Tarih">{tarih(h.tarih)}</td>
                    <td data-l="Belge">{BELGE_TURLERI[h.belgeTuru]}{h.belgeNo && (h.finansEvrakId ? <div><a className="kod" href={`#finansevrakdetay-${h.finansEvrakId}`}>{h.belgeNo}</a></div> : <div className="kod">{h.belgeNo}</div>)}</td>
                    <td data-l="Açıklama" className="sar">{h.aciklama ?? ''}</td>
                    <td data-l="Borç" className="s">{h.borc ? tl(h.borc) : ''}</td><td data-l="Alacak" className="s">{h.alacak ? tl(h.alacak) : ''}</td>
                    <td data-l="Bakiye" className="s"><Bakiye n={h.bakiye ?? 0} /></td>
                  </tr>))}</tbody>
              </table></div>
            )}
          </section>
        </ListeDuzeni>
      )}
      <Pencere baslik="Fiyat grubunu değiştir" acik={grupAcik} kapat={() => setGrupAcik(false)} onKaydet={async () => {
        await api.cariFiyatGrubuKaydet(firmaId, cariId, {
          satisFiyatGrubuId: veri?.tur !== 'tedarikci' ? grupForm.f.satisFiyatGrubuId || null : null,
          alisFiyatGrubuId: veri?.tur !== 'musteri' ? grupForm.f.alisFiyatGrubuId || null : null,
        });
        yenile();
      }}>
        <div className="izgara">
          {veri?.tur !== 'tedarikci' && <label>Satış fiyat grubu<GrupSecimi tur="satis" gruplar={gruplar.veri} {...grupForm.alan('satisFiyatGrubuId')} /></label>}
          {veri?.tur !== 'musteri' && <label>Alış fiyat grubu<GrupSecimi tur="alis" gruplar={gruplar.veri} {...grupForm.alan('alisFiyatGrubuId')} /></label>}
        </div>
        <p className="ipucu">Grupları <a href="#fiyatgruplari">Stok › Fiyat grupları</a> ekranından tanımlayabilirsiniz.</p>
      </Pencere>
      <Pencere baslik="Muhasebe bilgileri" acik={muhAcik} kapat={() => setMuhAcik(false)} onKaydet={async () => {
        await api.cariMuhasebeKaydet(firmaId, cariId, { muhasebeKodu: muhForm.f.muhasebeKodu.trim() || null, muhBaglantiId: muhForm.f.muhBaglantiId || null });
        yenile();
      }}>
        <div className="izgara">
          {muhAcik && <KartMuhasebeAlanlari tur="cari" onEk="cm" kod={muhForm.f.muhasebeKodu} baglantiId={muhForm.f.muhBaglantiId}
            degistir={(x) => muhForm.setF((y) => ({ ...y, ...(x.kod !== undefined ? { muhasebeKodu: x.kod } : {}), ...(x.baglantiId !== undefined ? { muhBaglantiId: x.baglantiId } : {}) }))} />}
        </div>
        <p className="ipucu">Hesap boş bırakılırsa ilk evrakta bağlantının (yoksa genel müşteri / tedarikçi ana hesabının) altında bu cariye özel hesap açılır. Hareket görmüş hesabı değiştirmek eski fişleri değiştirmez.</p>
      </Pencere>
      <Pencere baslik="Cari hareket ekle" acik={acik} kapat={() => setAcik(false)} onKaydet={async () => {
        const f = form.f; const t = Number(f.tutar);
        await api.cariHareketEkle(firmaId, cariId, {
          tarih: f.tarih, belgeTuru: f.belgeTuru as BelgeTuru, belgeNo: f.belgeNo || undefined, aciklama: f.aciklama || undefined,
          borc: f.yon === 'borc' ? t : 0, alacak: f.yon === 'alacak' ? t : 0,
        });
        yenile();
      }}>
        <div className="izgara">
          <label>Tarih<input type="date" required {...form.alan('tarih')} /></label>
          <label>Belge türü<select {...form.alan('belgeTuru')}>{Object.entries(BELGE_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Belge no<input {...form.alan('belgeNo')} /></label>
          <label>Yön<select {...form.alan('yon')}><option value="borc">Borç (cari bize borçlanır)</option><option value="alacak">Alacak (biz cariye borçlanırız)</option></select></label>
          <label>Tutar (TL)<input type="number" required min="0.01" step="0.01" {...form.alan('tutar')} /></label>
        </div>
        <label>Açıklama<input {...form.alan('aciklama')} /></label>
      </Pencere>
    </>
  );
}

/**
 * Cari kartında carinin fiyat grubundaki özel stok fiyatları: hangi ürünü hangi fiyattan alacağı.
 * Fiyatlar stok kartının Fiyat bilgileri sekmesinde gruba göre girilir.
 */
function CariOzelFiyatlar({ satisGrubu, alisGrubu, yenileme, degistir }: { satisGrubu: string | null; alisGrubu: string | null; yenileme: string; degistir?: () => void }) {
  const { api, firmaId, git, izin } = useBaglam();
  const okur = izin('stok.oku');
  const l = useVeri(async () => {
    if (!okur) return [];
    const parca = await Promise.all([
      satisGrubu ? api.fiyatListesi(firmaId, 'satis').then((x) => x.map((s) => ({ ...s, tur: 'satis' as const, grup: satisGrubu }))) : [],
      alisGrubu ? api.fiyatListesi(firmaId, 'alis').then((x) => x.map((s) => ({ ...s, tur: 'alis' as const, grup: alisGrubu }))) : [],
    ]);
    return parca.flat().flatMap((s) => s.grupFiyatlari.filter((g) => g.grup === s.grup).map((g) => ({ s, g })));
  }, [firmaId, satisGrubu, alisGrubu, yenileme]);
  const grupYok = !satisGrubu && !alisGrubu;
  return (
    <section className="panel cari-ozel-fiyat">
      <div className="panel-ust">
        <h2><Ikon ad="etiket" boyut={18} />Cariye özel fiyatlar</h2>
        {degistir && <button className="sade" onClick={degistir}>{grupYok ? 'Fiyat grubu seç' : 'Fiyat grubunu değiştir'} ›</button>}
      </div>
      {grupYok ? (
        <p className="bos">Bu cariye fiyat grubu seçilmemiş; stokların normal fiyatı geçerli. Stok kartında bir fiyat grubuna fiyat girip burada o grubu seçerseniz cari o ürünleri grup fiyatından alır.</p>
      ) : !okur ? <p className="bos">Stok fiyatlarını görme yetkiniz yok.</p> : (
        <>
          <Durum hata={l.hata} yukleniyor={!l.veri && !l.hata} />
          {l.veri && (l.veri.length === 0 ? (
            <p className="bos"><b>{[satisGrubu, alisGrubu].filter(Boolean).join(', ')}</b> grubunda henüz fiyatı girilmiş stok yok. Stok kartının Fiyat bilgileri sekmesinden bu gruba fiyat girin.</p>
          ) : (
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>Stok</th><th>Grup</th><th>Birim</th><th className="s">Miktar ≥</th><th className="s">Normal fiyat</th><th className="s">Bu cariye</th><th>Geçerlilik</th></tr></thead>
              <tbody>{l.veri.map(({ s, g }, i) => (
                <tr key={i} className="tik" title="Stok kartını aç" onClick={() => git(`urun-${s.urunId}`)}>
                  <td data-l="Stok"><span className="kod">{s.urunKodu}</span> <b>{s.urunAdi}</b></td>
                  <td data-l="Grup">{g.grup}{s.tur === 'alis' ? ' (alış)' : ''}</td>
                  <td data-l="Birim">{g.birim}</td>
                  <td data-l="Miktar ≥" className="s">{g.minMiktar > 1 ? g.minMiktar.toLocaleString('tr-TR') : ''}</td>
                  <td data-l="Normal fiyat" className="s">{s.fiyat == null ? '—' : s.paraBirimi === 'TRY' ? tl(s.fiyat) : `${s.fiyat} ${s.paraBirimi}`}</td>
                  <td data-l="Bu cariye" className="s"><b>{g.paraBirimi === 'TRY' ? tl(g.fiyat) : `${g.fiyat} ${g.paraBirimi}`}</b></td>
                  <td data-l="Geçerlilik" className="kod">{g.baslangic || g.bitis ? `${g.baslangic ? tarih(g.baslangic) : '…'} – ${g.bitis ? tarih(g.bitis) : '…'}` : 'Süresiz'}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ))}
        </>
      )}
    </section>
  );
}
