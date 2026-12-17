import { useState } from 'react';
import { TEKLIF_DURUMLARI, epostaGecerliMi, teklifEpostaKonusu, teklifHtml, type TeklifDurumu } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { onayla, metinIste } from '../bilesenler/Onay';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { SatirlarAlani, Toplamlar, formSatiri, formToplamlari, useSatirlar } from './Siparisler';
import type { Cari, Depo, Teklif, TeklifDetay, Urun } from '../api/tipler';
import { BelgeAyarPenceresi, TeklifPdfOnizleme } from './TeklifBelgesi';

const DURUM_SINIFI: Record<TeklifDurumu, string> = { taslak: '', gonderildi: 'mavi', onaylandi: 'yesil', reddedildi: 'kirmizi', iptal: 'soluk' };

export function TeklifDurumEtiketi({ durum }: { durum: TeklifDurumu }) {
  return <span className={`etiket durum ${DURUM_SINIFI[durum]}`}>{TEKLIF_DURUMLARI[durum]}</span>;
}

const gunEkle = (t: string, n: number) => {
  const d = new Date(`${t}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const acikMi = (t: Teklif) => t.durum === 'taslak' || t.durum === 'gonderildi';
const suresiDoldu = (t: Teklif) => acikMi(t) && !!t.gecerlilikTarihi && t.gecerlilikTarihi < bugun();

type Sekme = 'acik' | 'onaylandi' | 'kapanan' | 'tumu';
const SEKMELER: { ad: Sekme; baslik: string }[] = [
  { ad: 'acik', baslik: 'Açık' }, { ad: 'onaylandi', baslik: 'Siparişe dönen' }, { ad: 'kapanan', baslik: 'Reddedilen / iptal' }, { ad: 'tumu', baslik: 'Tümü' },
];

export function Teklifler() {
  const { api, firmaId, izin, git } = useBaglam();
  const [sekme, setSekme] = useState<Sekme>('acik');
  const [yeniAcik, setYeniAcik] = useState(false);
  const [tasarim, setTasarim] = useState(false);
  const [altGoster, setAltGoster] = useKalici('erp.teklifliste.alt', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const { veri, hata, yenile } = useVeri(() => api.teklifler(firmaId), [firmaId]);
  const yazabilir = izin('siparis.yaz');

  const sutunlar: IzgaraSutunu<Teklif>[] = [
    { ad: 'no', baslik: 'No', deger: (t) => t.no, goster: (t) => <span className="kod">{t.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (t) => t.tarih, metin: (t) => tarih(t.tarih), goster: (t) => tarih(t.tarih) },
    { ad: 'cariKodu', baslik: 'Cari kodu', deger: (t) => t.cariKodu, goster: (t) => <span className="kod">{t.cariKodu}</span> },
    { ad: 'cari', baslik: 'Müşteri', deger: (t) => t.cariUnvan, goster: (t) => <b>{t.cariUnvan}</b> },
    { ad: 'gecerlilik', baslik: 'Geçerlilik', deger: (t) => t.gecerlilikTarihi, metin: (t) => (t.gecerlilikTarihi ? tarih(t.gecerlilikTarihi) : ''),
      goster: (t) => (t.gecerlilikTarihi ? <span className={suresiDoldu(t) ? 'suresi-doldu' : ''}>{tarih(t.gecerlilikTarihi)}{suresiDoldu(t) && ' · doldu'}</span> : '') },
    { ad: 'durum', baslik: 'Durum', deger: (t) => TEKLIF_DURUMLARI[t.durum], goster: (t) => <TeklifDurumEtiketi durum={t.durum} /> },
    { ad: 'kalem', baslik: 'Kalem', s: true, deger: (t) => t.satirSayisi ?? 0 },
    { ad: 'gonderim', baslik: 'E-posta', deger: (t) => (t.sonGonderim ? 'Gönderildi' : 'Gönderilmedi'),
      goster: (t) => (t.sonGonderim ? <span className="kod"><Ikon ad="eposta" boyut={14} /> {tarih(t.sonGonderim.slice(0, 10))}</span> : '') },
    { ad: 'depo', baslik: 'Depo', deger: (t) => t.depoAdi },
    { ad: 'siparis', baslik: 'Sipariş', deger: (t) => t.siparisNo, goster: (t) => <span className="kod">{t.siparisNo ?? ''}</span> },
    { ad: 'ara', baslik: 'Ara toplam', s: true, deger: (t) => t.araToplam, metin: (t) => tl(t.araToplam), goster: (t) => tl(t.araToplam) },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (t) => t.genelToplam, metin: (t) => tl(t.genelToplam), goster: (t) => <b>{tl(t.genelToplam)}</b> },
  ];
  const iz = useListeIzgarasi<Teklif>({
    ad: 'teklifliste', satirlar: veri, sutunlar, gizli: ['cariKodu', 'depo', 'ara'], kimlik: (t) => t.id, ac: (t) => git(`teklif-${t.id}`),
    ekKosul: (t) => sekme === 'tumu' || (sekme === 'acik' ? acikMi(t) : sekme === 'onaylandi' ? t.durum === 'onaylandi' : t.durum === 'reddedildi' || t.durum === 'iptal'),
    satirSinifi: (t) => (t.durum === 'iptal' ? 'soluk' : ''),
    altBilgi: (l) => <>Toplam <b>{tl(l.reduce((t, x) => t + x.genelToplam, 0))}</b></>,
    bosMetin: 'Henüz teklif yok. Yeni teklif ile ilk teklifinizi hazırlayın.',
  });
  const sec = iz.sec;
  const detay = useVeri(() => (sec && altGoster ? api.teklif(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  const islem = async (fn: () => Promise<unknown>, metin: string) => {
    setMesaj(undefined);
    try { await fn(); setMesaj({ metin }); yenile(); } catch (e) { setMesaj({ hata: true, metin: e instanceof Error ? e.message : 'İşlem başarısız.' }); }
  };
  const onayVer = async () => sec && acikMi(sec) && (await onayla(`${sec.no} onaylansın mı? Aynı fiyatlarla onaylı satış siparişi açılır.`, { evet: 'Onayla' }))
    && islem(async () => { const t = await api.teklifOnayla(firmaId, sec.id); setMesaj({ metin: `${t.siparisNo} siparişi oluşturuldu.` }); }, `${sec.no} onaylandı, satış siparişi oluşturuldu.`);
  const reddet = async () => {
    if (!sec || !acikMi(sec)) return;
    const neden = await metinIste(`${sec.no} reddedildi olarak işaretlensin.`, 'Ret nedeni (isteğe bağlı)', { evet: 'Reddet', tehlike: true });
    if (neden !== null) islem(() => api.teklifReddet(firmaId, sec.id, neden.trim() || undefined), `${sec.no} reddedildi olarak kaydedildi.`);
  };
  const iptal = async () => sec && acikMi(sec) && (await onayla(`${sec.no} iptal edilsin mi?`, { tehlike: true })) && islem(() => api.teklifIptal(firmaId, sec.id), `${sec.no} iptal edildi.`);
  useKisayollar({ Insert: yazabilir && (() => setYeniAcik(true)), F5: yenile, F4: !!sec && (() => git(`teklif-${sec.id}`)) });

  const acik = veri?.filter(acikMi) ?? [];
  const buAy = bugun().slice(0, 7);
  const onaylanan = veri?.filter((t) => t.durum === 'onaylandi') ?? [];
  const sonuclanan = onaylanan.length + (veri?.filter((t) => t.durum === 'reddedildi').length ?? 0);
  const secAcik = !!sec && acikMi(sec);

  return (
    <>
      <SayfaSerit ikon="teklif" baslik="Satış teklifleri" sayi={`${iz.liste.length} kayıt`}>
        <div className="secmeli sekme" role="tablist">
          {SEKMELER.map((x) => (
            <button key={x.ad} role="tab" aria-selected={sekme === x.ad} className={sekme === x.ad ? 'secili' : ''} onClick={() => setSekme(x.ad)}>{x.baslik}</button>
          ))}
        </div>
      </SayfaSerit>
      {veri && <OzetSerit ogeler={[
        { ikon: 'teklif', deger: acik.length, ad: 'açık teklif' },
        { ikon: 'para', deger: tl(acik.reduce((t, x) => t + x.genelToplam, 0)), ad: 'açık tutar' },
        { ikon: 'siparisler', deger: tl(onaylanan.filter((t) => (t.sonucZamani ?? t.tarih).slice(0, 7) === buAy).reduce((t, x) => t + x.genelToplam, 0)), ad: 'bu ay siparişe dönen' },
        { ikon: 'onay', deger: sonuclanan ? `%${Math.round((onaylanan.length / sonuclanan) * 100)}` : '–', ad: 'kazanma oranı' },
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="teklif.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni teklif" kisayol="Ins" onClick={() => setYeniAcik(true)} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`teklif-${sec.id}`)} />
          {yazabilir && <Islem ikon="eposta" yazi="E-postayla gönder" disabled={!sec || sec.durum === 'iptal' || sec.durum === 'reddedildi'} onClick={() => sec && git(`teklif-${sec.id}`)} title="Teklifi açar; gönder düğmesiyle e-posta yazılır" />}
          {yazabilir && <Islem ikon="onay" yazi="Siparişe dönüştür" disabled={!secAcik} onClick={onayVer} />}
          {sec?.siparisId && <Islem ikon="siparisler" yazi="Siparişe git" onClick={() => git(`siparis-${sec.siparisId}`)} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="teklif.silme" baslik="Silme işlemleri">
          <Islem ikon="kapat" yazi="Reddedildi" disabled={!secAcik} onClick={reddet} />
          <Islem ikon="sil" yazi="İptal et" tehlike disabled={!secAcik} onClick={iptal} />
        </IslemGrubu>}
        <IslemGrubu anahtar="teklif.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="siparisler" yazi="Siparişler" onClick={() => git('siparisler')} />
          <Islem ikon="cariler" yazi="Cariler" onClick={() => git('cariler')} />
          <Islem ikon="etiket" yazi="Fiyat grupları" onClick={() => git('fiyatgruplari')} />
          <Islem ikon="ayarlar" yazi="Logo ve teklif tasarımı" onClick={() => setTasarim(true)} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="teklif" baslik={<>{sec.no} · {sec.cariUnvan} <small>teklif satırları</small></>}>
            {!detay.veri ? <p className="bos">Yükleniyor…</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Kod</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th></tr></thead>
                <tbody>{detay.veri.satirlar.map((x) => (
                  <tr key={x.id}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td className="s">{miktar(x.miktar)} {x.birim}</td>
                    <td className="s">{tl(x.birimFiyat)}</td><td className="s">{x.iskontoOrani ? `%${x.iskontoOrani}` : ''}</td><td className="s">%{x.kdvOrani}</td><td className="s"><b>{tl(x.tutar)}</b></td></tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={6}>Genel toplam (KDV dahil)</td><td className="s"><b>{tl(detay.veri.genelToplam)}</b></td></tr></tfoot>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="Teklif satırlarını göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <TeklifFormu acik={yeniAcik} kapat={() => setYeniAcik(false)} kaydedildi={(t) => git(`teklif-${t.id}`)} />
      <BelgeAyarPenceresi acik={tasarim} kapat={() => setTasarim(false)} kaydedildi={() => setMesaj({ metin: 'Logo ve teklif tasarımı kaydedildi.' })} />
    </>
  );
}

/** Yeni teklif ya da açık bir teklifin düzenlenmesi. */
function TeklifFormu({ acik, kapat, kaydedildi, mevcut }: { acik: boolean; kapat: () => void; kaydedildi: (t: TeklifDetay) => void; mevcut?: TeklifDetay }) {
  const { api, firmaId } = useBaglam();
  const { veri } = useVeri(async () => {
    if (!acik) return undefined;
    const [cariler, depolar, urunler] = await Promise.all([api.cariler(firmaId), api.depolar(firmaId), api.urunler(firmaId)]);
    return { cariler, depolar, urunler };
  }, [acik, firmaId]);
  const bos = () => ({ cariId: '', depoId: '', tarih: bugun(), gecerlilikTarihi: gunEkle(bugun(), 15), teslimTarihi: '', aciklama: '' });
  const [b, setB] = useState(bos);
  const d = useSatirlar('satis');
  const [hazir, setHazir] = useState<string>();
  // Düzenlemede form mevcut teklifle bir kez doldurulur.
  if (acik && mevcut && hazir !== mevcut.id) {
    setHazir(mevcut.id);
    setB({ cariId: mevcut.cariId, depoId: mevcut.depoId, tarih: mevcut.tarih, gecerlilikTarihi: mevcut.gecerlilikTarihi ?? '', teslimTarihi: mevcut.teslimTarihi ?? '', aciklama: mevcut.aciklama ?? '' });
    d.setSatirlar(mevcut.satirlar.map(formSatiri));
  }
  const alan = (ad: keyof ReturnType<typeof bos>) => ({ value: b[ad], onChange: (e: { target: { value: string } }) => setB((x) => ({ ...x, [ad]: e.target.value })) });

  const musteriler = (veri?.cariler ?? []).filter((c: Cari) => (c.aktif || c.id === mevcut?.cariId) && c.tur !== 'tedarikci');
  const depolar = (veri?.depolar ?? []).filter((x: Depo) => x.aktif);
  const urunler = (veri?.urunler ?? []).filter((u: Urun) => u.aktif || mevcut?.satirlar.some((s) => s.urunId === u.id));
  const secCari = musteriler.find((c) => c.id === b.cariId);

  return (
    <Pencere genis baslik={mevcut ? `${mevcut.no} teklifini düzenle` : 'Yeni satış teklifi'} acik={acik} kaydetYazi={mevcut ? 'Değişiklikleri kaydet' : 'Teklifi kaydet'}
      kapat={() => { kapat(); setHazir(undefined); setB(bos()); d.sifirla(); }}
      onKaydet={async () => {
        const g = {
          cariId: b.cariId, depoId: b.depoId || depolar[0]?.id, tarih: b.tarih || undefined, gecerlilikTarihi: b.gecerlilikTarihi || undefined,
          teslimTarihi: b.teslimTarihi || undefined, aciklama: b.aciklama.trim() || undefined, satirlar: d.girdi(),
        };
        kaydedildi(mevcut ? await api.teklifGuncelle(firmaId, mevcut.id, g) : await api.teklifEkle(firmaId, g));
      }}>
      <div className="izgara">
        <label>Müşteri
          <select id="tk-cari" required value={b.cariId} onChange={(e) => { setB((x) => ({ ...x, cariId: e.target.value })); d.cariDegisti(e.target.value); }}>
            <option value="">Seçin</option>
            {musteriler.map((c) => <option key={c.id} value={c.id}>{c.unvan}</option>)}
          </select>
        </label>
        <label>Çıkış deposu
          <select id="tk-depo" value={b.depoId || depolar[0]?.id || ''} onChange={(e) => setB((x) => ({ ...x, depoId: e.target.value }))}>
            {depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
          </select>
        </label>
        <label>Teklif tarihi<input id="tk-tarih" type="date" required {...alan('tarih')} /></label>
        <label>Geçerlilik tarihi<input id="tk-gecerlilik" type="date" min={b.tarih} {...alan('gecerlilikTarihi')} /></label>
        <label>Teslim tarihi<input id="tk-teslim" type="date" {...alan('teslimTarihi')} /></label>
      </div>
      {secCari && <p className="ipucu"><Ikon ad="eposta" boyut={14} /> {secCari.eposta ? <>Teklif e-postası: <b>{secCari.eposta}</b></> : 'Bu müşterinin e-posta adresi kayıtlı değil; gönderirken yazabilirsiniz.'}</p>}
      <SatirlarAlani d={d} urunler={urunler} cariId={b.cariId} onEk="tk" />
      <label>Teklif notu (müşteri görür)<textarea id="tk-aciklama" rows={2} maxLength={1000} placeholder="Ör. Fiyatlara nakliye dahildir. Ödeme 30 gün vadelidir." {...alan('aciklama')} /></label>
      <Toplamlar t={formToplamlari(d.satirlar, urunler)} />
    </Pencere>
  );
}

const belge = (t: TeklifDetay) => ({ ...t, cariAdres: [t.cariAdres, t.cariIl].filter(Boolean).join(', ') || null });

export function TeklifDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git, ben } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [islemHata, setIslemHata] = useState<string>();
  const [bilgi, setBilgi] = useState<string>();
  const [duzenle, setDuzenle] = useState(false);
  const [mail, setMail] = useState(false);
  const [red, setRed] = useState(false);
  const [redNeden, setRedNeden] = useState('');
  const [onay, setOnay] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [tasarim, setTasarim] = useState(false);
  const { veri, hata } = useVeri(() => api.teklif(firmaId, id), [firmaId, id, yenile]);
  const [eposta, setEposta] = useState({ kime: '', bilgi: '', not: '' });
  const yazabilir = izin('siparis.yaz');
  const acik = veri && (veri.durum === 'taslak' || veri.durum === 'gonderildi');
  useKisayollar({ 'Alt+P': () => setPdf(true), Escape: () => !pdf && git('teklifler'), F4: !!(yazabilir && acik) && (() => setDuzenle(true)) });

  const islem = async (fn: () => Promise<unknown>, mesaj?: string) => {
    setIslemHata(undefined); setBilgi(undefined);
    try { await fn(); setYenile((x) => x + 1); if (mesaj) setBilgi(mesaj); } catch (e) { setIslemHata(e instanceof Error ? e.message : 'İşlem başarısız.'); }
  };
  const mailAc = () => {
    if (!veri) return;
    setEposta({
      kime: veri.cariEposta ?? '', bilgi: '',
      not: `Sayın ${veri.cariUnvan},\n\nTalebiniz üzerine hazırladığımız ${veri.no} numaralı fiyat teklifimizi bilgilerinize sunarız.${veri.gecerlilikTarihi ? ` Teklifimiz ${tarih(veri.gecerlilikTarihi)} tarihine kadar geçerlidir.` : ''}\n\nSaygılarımızla,\n${ben?.adSoyad ?? ''}\n${veri.firma.unvan}`,
    });
    setMail(true);
  };

  return (
    <>
      <SayfaSerit ikon="teklif" baslik={veri?.no ?? 'Teklif'} sayi="Satış teklifi">
        <button className="sade" onClick={() => git('teklifler')}>← Teklifler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="teklifdetay.islem" baslik="İşlemler">
            {yazabilir && acik && <Islem ikon="onay" yazi="Siparişe dönüştür" onClick={() => setOnay(true)} />}
            {yazabilir && veri.durum !== 'iptal' && veri.durum !== 'reddedildi' && <Islem ikon="eposta" yazi="E-postayla gönder" onClick={mailAc} />}
            {yazabilir && acik && <Islem ikon="not" yazi="Düzenle" kisayol="F4" onClick={() => setDuzenle(true)} />}
            <Islem ikon="indir" yazi="PDF olarak görüntüle" kisayol="Alt+P" onClick={() => setPdf(true)} />
            <Islem ikon="yazdir" yazi="Yazdır" onClick={() => setPdf(true)} />
            <Islem ikon="ayarlar" yazi="Logo ve tasarım" onClick={() => setTasarim(true)} />
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git('teklifler')} />
          </IslemGrubu>
          {yazabilir && acik && <IslemGrubu anahtar="teklifdetay.silme" baslik="Sonuç ve iptal">
            <Islem ikon="kapat" yazi="Reddedildi" onClick={() => { setRedNeden(''); setRed(true); }} />
            <Islem ikon="sil" yazi="Teklifi iptal et" tehlike onClick={async () => { if (await onayla(`${veri.no} iptal edilsin mi?`, { tehlike: true })) islem(() => api.teklifIptal(firmaId, id)); }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="teklifdetay.yardimci" baslik="Yardımcı işlemler">
            <Islem ikon="cariler" yazi="Cari kartı" onClick={() => git(`cari-${veri.cariId}`)} />
            <Islem ikon="rapor" yazi="Cari ekstresi" onClick={() => git(`cariekstre-${veri.cariId}`)} />
            {veri.siparisId && <Islem ikon="siparisler" yazi={`${veri.siparisNo} siparişi`} onClick={() => git(`siparis-${veri.siparisId}`)} />}
          </IslemGrubu>
        </>}>
          <Kunye ogeler={[
            ['Durum', <TeklifDurumEtiketi durum={veri.durum} />], ['Tarih', tarih(veri.tarih)],
            ['Müşteri', <a href={`#cari-${veri.cariId}`}>{veri.cariUnvan}</a>], ['E-posta', veri.cariEposta ?? 'Kayıtlı değil'],
            ['Geçerlilik', veri.gecerlilikTarihi ? tarih(veri.gecerlilikTarihi) : '–'], ['Teslim', veri.teslimTarihi ? tarih(veri.teslimTarihi) : '–'],
            ['Depo', veri.depoAdi], ['Genel toplam', tl(veri.genelToplam)],
          ]} />
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          {bilgi && <div className="bilgi-kutu" role="status"><Ikon ad="onay" />{bilgi}</div>}
          {veri.suresiDoldu && acik && <div className="uyari-kutu" role="status"><Ikon ad="uyari" />Bu teklifin geçerlilik süresi doldu. Yine de onaylayabilir ya da tarihi uzatıp yeniden gönderebilirsiniz.</div>}
          <TeklifAkisi t={veri} />
          {veri.siparisId && (
            <div className="teklif-siparis">
              <Ikon ad="siparisler" />
              <span><b>{veri.siparisNo}</b> numaralı satış siparişi bu tekliften oluşturuldu{veri.sonucZamani && ` (${tarih(veri.sonucZamani.slice(0, 10))})`}.</span>
              <button className="ana" onClick={() => git(`siparis-${veri.siparisId}`)}>Siparişe git</button>
            </div>
          )}
          {veri.durum === 'reddedildi' && <div className="hata">Müşteri bu teklifi reddetti{veri.redNedeni ? `: ${veri.redNedeni}` : '.'}</div>}
          <section className="panel">
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th></tr></thead>
              <tbody>{veri.satirlar.map((s) => (
                <tr key={s.id}>
                  <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
                  <td data-l="Miktar" className="s">{miktar(s.miktar)} {s.birim}</td>
                  <td data-l="Birim fiyat" className="s">{tl(s.birimFiyat)}</td>
                  <td data-l="İsk." className="s">{s.iskontoOrani ? `%${s.iskontoOrani}` : '–'}</td>
                  <td data-l="KDV" className="s">%{s.kdvOrani}</td>
                  <td data-l="Tutar" className="s"><b>{tl(s.tutar)}</b></td>
                </tr>))}</tbody>
            </table></div>
            <Toplamlar t={veri} />
            {veri.aciklama && <p className="not">{veri.aciklama}</p>}
          </section>
          <section className="panel">
            <h3 className="ara-baslik"><Ikon ad="eposta" boyut={18} /> Gönderim geçmişi</h3>
            {veri.epostalar.length === 0 ? <p className="bos">Teklif henüz e-postayla gönderilmedi.</p> : (
              <ul className="eposta-gecmisi">{veri.epostalar.map((e) => (
                <li key={e.id}><Ikon ad="gonder" boyut={16} /><div><b>{e.alici}</b>{e.bilgi && <span className="kod"> · bilgi: {e.bilgi}</span>}
                  <small>{new Date(e.zaman).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}{e.gonderen && ` · ${e.gonderen}`}</small></div></li>
              ))}</ul>
            )}
          </section>

          <TeklifFormu acik={duzenle} kapat={() => setDuzenle(false)} mevcut={veri} kaydedildi={() => setYenile((x) => x + 1)} />

          <Pencere genis baslik={`${veri.no} teklifini e-postayla gönder`} kaydetYazi="Gönder" acik={mail} kapat={() => setMail(false)}
            onKaydet={async () => {
              if (!epostaGecerliMi(eposta.kime)) throw new Error('Geçerli bir e-posta adresi yazın.');
              if (eposta.bilgi && !epostaGecerliMi(eposta.bilgi)) throw new Error('Bilgi adresi geçersiz.');
              await api.teklifGonder(firmaId, id, { kime: eposta.kime.trim(), bilgi: eposta.bilgi.trim() || undefined, not: eposta.not.trim() || undefined });
              setYenile((x) => x + 1);
              setBilgi(veri.epostaBenzetim ? `Teklif ${eposta.kime.trim()} adresine gönderildi olarak kaydedildi (önizlemede e-posta gitmez).` : `Teklif ${eposta.kime.trim()} adresine gönderildi.`);
            }}>
            <div className="izgara">
              <label>Kime<input id="tk-kime" type="email" required value={eposta.kime} placeholder="musteri@firma.com" onChange={(e) => setEposta((x) => ({ ...x, kime: e.target.value }))} />
                {!veri.cariEposta && <small className="ipucu">Carinin kayıtlı e-postası yok; adresi buraya yazın.</small>}</label>
              <label>Bilgi (CC)<input id="tk-bilgi" type="email" value={eposta.bilgi} placeholder="İsteğe bağlı" onChange={(e) => setEposta((x) => ({ ...x, bilgi: e.target.value }))} /></label>
            </div>
            {veri.epostaBenzetim && <p className="ipucu bant">Önizleme sürümündesiniz: e-posta gerçekten gönderilmez, yalnızca gönderim kaydı tutulur. Kurulu sistemde firmanızın e-posta sunucusundan (SMTP) gider.</p>}
            <p className="not">Konu: <b>{teklifEpostaKonusu(veri, veri.firma)}</b> · Müşteri yanıtladığında e-posta size ({ben?.eposta}) gelir.</p>
            <label>Mesaj<textarea id="tk-not" rows={6} maxLength={2000} value={eposta.not} onChange={(e) => setEposta((x) => ({ ...x, not: e.target.value }))} /></label>
            <details className="onizleme">
              <summary>Müşterinin göreceği e-postayı önizle</summary>
              <iframe title="E-posta önizlemesi" sandbox="" srcDoc={teklifHtml(belge(veri), veri.firma, eposta.not.trim() || undefined)} />
            </details>
          </Pencere>

          <Pencere baslik="Teklif onaylansın mı?" kaydetYazi="Onayla ve sipariş oluştur" acik={onay} kapat={() => setOnay(false)}
            onKaydet={async () => {
              const t = await api.teklifOnayla(firmaId, id);
              setYenile((x) => x + 1);
              setBilgi(`${t.siparisNo} numaralı onaylı satış siparişi oluşturuldu.`);
            }}>
            <p>Müşteri teklifi kabul ettiyse onaylayın. <b>{veri.cariUnvan}</b> için aynı ürün, miktar ve fiyatlarla <b>onaylı bir satış siparişi</b> açılır; sevkiyat ve irsaliye oradan devam eder.</p>
            <Toplamlar t={veri} />
          </Pencere>

          <Pencere baslik="Teklif reddedildi olarak işaretlensin mi?" kaydetYazi="Reddedildi olarak kaydet" acik={red} kapat={() => setRed(false)}
            onKaydet={async () => { await api.teklifReddet(firmaId, id, redNeden.trim() || undefined); setYenile((x) => x + 1); }}>
            <label>Ret nedeni<input id="tk-red" maxLength={500} placeholder="Ör. Fiyat yüksek bulundu" value={redNeden} onChange={(e) => setRedNeden(e.target.value)} /></label>
          </Pencere>
        </ListeDuzeni>
      )}
      {veri && pdf && <TeklifPdfOnizleme belge={belge(veri)} firma={veri.firma} hazirlayan={ben?.adSoyad} durum={TEKLIF_DURUMLARI[veri.durum]}
        kapat={() => setPdf(false)} tasarim={() => setTasarim(true)} />}
      <BelgeAyarPenceresi acik={tasarim} kapat={() => setTasarim(false)} kaydedildi={() => setYenile((x) => x + 1)} />
    </>
  );
}

function TeklifAkisi({ t }: { t: TeklifDetay }) {
  if (t.durum === 'iptal') return <div className="hata">Bu teklif iptal edildi.</div>;
  const son = t.durum === 'reddedildi' ? 'Reddedildi' : 'Siparişe döndü';
  const adimlar = ['Hazırlandı', 'Müşteriye gönderildi', son];
  const aktif = { taslak: 0, gonderildi: 1, onaylandi: 3, reddedildi: 3 }[t.durum];
  return (
    <ol className={`akis teklif-akis${t.durum === 'reddedildi' ? ' red' : ''}`} aria-label="Teklif durumu">
      {adimlar.map((a, i) => <li key={a} className={i < aktif ? 'gecti' : i === aktif ? 'simdi' : ''}><span>{i < aktif ? <Ikon ad={i === 2 && t.durum === 'reddedildi' ? 'kapat' : 'onay'} boyut={16} /> : i + 1}</span>{a}</li>)}
    </ol>
  );
}
