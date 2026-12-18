import { useState } from 'react';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import type { Fatura, FaturaAyarGirdisi, FaturaDurumu, FaturaSenaryo } from '../api/tipler';
import { SeriSecPenceresi } from './EDevlet';
import { ISTISNA_KODLARI, TEVKIFAT_KODLARI, alisFaturaTuru, satisFaturaTuru } from '@erp/ortak';

const DURUM: Record<FaturaDurumu, { ad: string; sinif: string }> = {
  kesildi: { ad: 'Kesildi', sinif: '' }, gonderiliyor: { ad: 'Gönderiliyor', sinif: 'mavi' }, gonderildi: { ad: 'Alıcıya iletildi', sinif: 'mavi' },
  kabul: { ad: 'Kabul edildi', sinif: 'yesil' }, red: { ad: 'Reddedildi', sinif: 'v' }, hata: { ad: 'Gönderim hatası', sinif: 'v' }, iptal: { ad: 'İptal', sinif: 'soluk' },
};
const SENARYO: Record<FaturaSenaryo, string> = { TEMELFATURA: 'e-Fatura (temel)', TICARIFATURA: 'e-Fatura (ticari)', EARSIVFATURA: 'e-Arşiv', KAGIT: 'Kâğıt' };

export const FaturaDurumEtiketi = ({ durum }: { durum: FaturaDurumu }) => <span className={`etiket durum ${DURUM[durum].sinif}`}>{DURUM[durum].ad}</span>;

export function Faturalar() {
  const { api, firmaId, izin, git } = useBaglam();
  const [yon, setYon] = useState<'satis' | 'alis'>('satis');
  const [ayarAcik, setAyarAcik] = useState(false);
  const [altGoster, setAltGoster] = useKalici('erp.faturaliste.alt', true);
  const [iptaller, setIptaller] = useKalici('erp.faturaliste.iptal', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const { veri, hata, yenile } = useVeri(() => api.faturalar(firmaId, { yon }), [firmaId, yon]);
  const satis = yon === 'satis';
  const yazabilir = izin('fatura.yaz');
  const sutunlar: IzgaraSutunu<Fatura>[] = [
    { ad: 'no', baslik: 'Fatura no', deger: (f) => f.no, goster: (f) => <span className="kod">{f.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (f) => f.tarih, metin: (f) => tarih(f.tarih), goster: (f) => tarih(f.tarih) },
    { ad: 'cari', baslik: 'Cari', deger: (f) => f.cariUnvan, goster: (f) => <b>{f.cariUnvan}</b> },
    { ad: 'vkn', baslik: 'VKN / TCKN', deger: (f) => f.cariVergiNo, goster: (f) => <span className="kod">{f.cariVergiNo ?? ''}</span> },
    { ad: 'siparis', baslik: 'Sipariş', deger: (f) => f.siparisNo, goster: (f) => <span className="kod">{f.siparisNo ?? ''}</span> },
    { ad: 'senaryo', baslik: 'Tür', deger: (f) => SENARYO[f.senaryo], goster: (f) => <span className="etiket">{SENARYO[f.senaryo]}</span> },
    { ad: 'ettn', baslik: 'ETTN', deger: (f) => f.ettn, goster: (f) => <span className="kod">{f.ettn}</span> },
    { ad: 'durum', baslik: 'Durum', deger: (f) => DURUM[f.durum].ad, goster: (f) => <FaturaDurumEtiketi durum={f.durum} /> },
    { ad: 'ara', baslik: 'Ara toplam', s: true, deger: (f) => f.araToplam, metin: (f) => tl(f.araToplam), goster: (f) => tl(f.araToplam) },
    { ad: 'kdv', baslik: 'KDV', s: true, deger: (f) => f.kdvToplam, metin: (f) => tl(f.kdvToplam), goster: (f) => tl(f.kdvToplam) },
    { ad: 'tutar', baslik: 'Genel toplam', s: true, deger: (f) => f.genelToplam, metin: (f) => tl(f.genelToplam), goster: (f) => <b>{tl(f.genelToplam)}</b> },
  ];
  const iz = useListeIzgarasi<Fatura>({
    ad: 'faturaliste', satirlar: veri, sutunlar, gizli: ['vkn', 'ettn', 'ara'], kimlik: (f) => f.id, ac: (f) => git(`fatura-${f.id}`),
    ekKosul: (f) => iptaller || f.durum !== 'iptal', satirSinifi: (f) => (f.durum === 'iptal' ? 'soluk' : ''),
    altBilgi: (l) => <>KDV <b>{tl(l.reduce((t, f) => t + f.kdvToplam, 0))}</b> · Toplam <b>{tl(l.reduce((t, f) => t + f.genelToplam, 0))}</b></>,
    bosMetin: `Henüz ${satis ? 'satış' : 'alış'} faturası yok. Faturalar sipariş ve irsaliye ekranlarındaki "Faturala" düğmesiyle kesilir.`,
  });
  const sec = iz.sec;
  const detay = useVeri(() => (sec && altGoster ? api.fatura(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  const gonderilebilir = !!sec && sec.yon === 'satis' && sec.senaryo !== 'KAGIT' && (sec.durum === 'kesildi' || sec.durum === 'hata');
  const gonder = async () => {
    if (!sec) return;
    setMesaj(undefined);
    try { const f = await api.faturaGonder(firmaId, sec.id); setMesaj({ metin: `${f.no}: ${DURUM[f.durum].ad}.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ F5: yenile, F4: !!sec && (() => git(`fatura-${sec.id}`)) });
  const buAy = bugun().slice(0, 7);
  const ay = veri?.filter((f) => f.tarih.startsWith(buAy) && f.durum !== 'iptal') ?? [];
  const bekleyen = veri?.filter((f) => f.yon === 'satis' && f.senaryo !== 'KAGIT' && (f.durum === 'kesildi' || f.durum === 'hata')) ?? [];

  return (
    <>
      <SayfaSerit ikon="fatura" baslik="Faturalar" sayi={`${iz.liste.length} kayıt`}>
        <div className="secmeli sekme" role="tablist">
          {(['satis', 'alis'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={yon === t} className={yon === t ? 'secili' : ''} onClick={() => setYon(t)}>
              <Ikon ad={t === 'satis' ? 'satis' : 'satinalma'} />{t === 'satis' ? 'Satış faturaları' : 'Alış faturaları'}
            </button>
          ))}
        </div>
      </SayfaSerit>
      {veri && <OzetSerit ogeler={[
        { ikon: 'para', deger: tl(ay.reduce((t, f) => t + f.genelToplam, 0)), ad: 'bu ay (KDV dahil)' },
        { ikon: 'fatura', deger: tl(ay.reduce((t, f) => t + f.kdvToplam, 0)), ad: "bu ayın KDV'si" },
        ...(satis ? [{ ikon: 'gonder' as const, deger: bekleyen.length, ad: 'gönderim bekleyen', uyari: bekleyen.length > 0 }] : []),
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="fatura.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`fatura-${sec.id}`)} />
          {yazabilir && satis && <Islem ikon="gonder" yazi="Entegratöre gönder" disabled={!gonderilebilir} onClick={gonder} />}
          <Islem ikon="cariler" yazi="Cari ekstresi" disabled={!sec} onClick={() => sec && git(`cariekstre-${sec.cariId}`)} />
          {sec?.siparisId && <Islem ikon="siparisler" yazi="Siparişe git" onClick={() => git(`siparis-${sec.siparisId}`)} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="fatura.yardimci" baslik="Yardımcı işlemler">
          {yazabilir && <Islem ikon="ayarlar" yazi="Fatura ayarları" onClick={() => setAyarAcik(true)} />}
          <Islem ikon="irsaliye" yazi="Faturalanmamış irsaliyeler" onClick={() => git('irsaliyeler')} />
          <Islem ikon="siparisler" yazi="Siparişler" onClick={() => git('siparisler')} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="fatura" baslik={<>{sec.no} · {sec.cariUnvan} <small>fatura satırları</small></>}>
            {sec.entegratorMesaj && <p className="not">Entegratör: {sec.entegratorMesaj}</p>}
            {!detay.veri ? <p className="bos">Yükleniyor…</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Kod</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th></tr></thead>
                <tbody>{detay.veri.satirlar.map((x) => (
                  <tr key={x.id}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td className="s">{miktar(x.miktar)} {x.birim}</td>
                    <td className="s">{tl(x.birimFiyat)}</td><td className="s">{x.iskontoOrani ? `%${x.iskontoOrani}` : ''}</td><td className="s">%{x.kdvOrani}</td><td className="s"><b>{tl(x.tutar)}</b></td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="İptal faturaları göster" deger={iptaller} degistir={setIptaller} />
          <SecenekKutusu etiket="Fatura satırlarını göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <FaturaAyarlari acik={ayarAcik} kapat={() => setAyarAcik(false)} />
    </>
  );
}

export function FaturaAyarlari({ acik, kapat }: { acik: boolean; kapat: () => void }) {
  const { api, firmaId } = useBaglam();
  const [f, setF] = useState<FaturaAyarGirdisi & { parola: string; kullanici: string; gondericiEtiket: string }>();
  const { veri } = useVeri(async () => {
    if (!acik) return undefined;
    const a = await api.faturaAyarlari(firmaId);
    setF({
      vergiDairesi: a.firma.vergiDairesi ?? '', adres: a.firma.adres ?? '', il: a.firma.il ?? '', ilce: a.firma.ilce ?? '', faturaOnEki: a.firma.faturaOnEki ?? '',
      irsaliyeOnEki: a.firma.irsaliyeOnEki ?? '',
      entegrator: { saglayici: a.entegrator?.saglayici ?? 'test', testOrtami: a.entegrator?.testOrtami ?? true },
      kullanici: a.entegrator?.kullanici ?? '', parola: '', gondericiEtiket: a.entegrator?.gondericiEtiket ?? '',
    });
    return a;
  }, [acik, firmaId]);
  const alan = (ad: 'vergiDairesi' | 'adres' | 'il' | 'ilce' | 'faturaOnEki' | 'irsaliyeOnEki' | 'kullanici' | 'parola' | 'gondericiEtiket') => ({
    id: `fa-${ad}`, value: f?.[ad] ?? '', onChange: (e: { target: { value: string } }) => setF((x) => x && { ...x, [ad]: e.target.value }),
  });
  const saglayici = f?.entegrator.saglayici ?? 'test';

  return (
    <Pencere genis baslik="Fatura ayarları" acik={acik} kapat={kapat} onKaydet={async () => {
      if (!f) return;
      await api.faturaAyarKaydet(firmaId, {
        vergiDairesi: f.vergiDairesi, adres: f.adres, il: f.il, ilce: f.ilce, faturaOnEki: f.faturaOnEki.toUpperCase(),
        irsaliyeOnEki: f.irsaliyeOnEki?.toUpperCase() || undefined,
        entegrator: { saglayici, testOrtami: f.entegrator.testOrtami, kullanici: f.kullanici || undefined, parola: f.parola || undefined,
          gondericiEtiket: f.gondericiEtiket || undefined },
      });
    }}>
      {!f ? <p className="bos">Yükleniyor…</p> : (
        <>
          <p className="not">{veri?.firma.unvan} · VKN {veri?.firma.vergiNo}. Bu bilgiler faturada satıcı olarak yer alır.</p>
          <div className="izgara">
            <label>Vergi dairesi<input required {...alan('vergiDairesi')} /></label>
            <label>İl<input required {...alan('il')} /></label>
            <label>İlçe<input required {...alan('ilce')} /></label>
            <label>Fatura ön eki<input required maxLength={3} pattern="[A-Za-z0-9]{3}" placeholder="ABC" {...alan('faturaOnEki')} /></label>
            <label>İrsaliye ön eki<input maxLength={3} pattern="[A-Za-z0-9]{3}" placeholder="ABI" title="Boş bırakılırsa irsaliye numarası verilmez" {...alan('irsaliyeOnEki')} /></label>
          </div>
          <label>Adres<input required {...alan('adres')} /></label>
          <h3 className="ara-baslik">Entegratör</h3>
          <div className="secenek-kartlari" role="radiogroup" aria-label="Entegratör">
            {([['test', 'Test modu', 'Hiçbir yere göndermez, süreci dener'], ['edm', 'EDM Bilişim', 'e-Fatura, e-Arşiv, e-İrsaliye'], ['izibiz', 'İzibiz', 'e-Fatura, e-Arşiv, e-İrsaliye']] as const).map(([k, ad, acik]) => (
              <button type="button" key={k} role="radio" aria-checked={saglayici === k} className={saglayici === k ? 'secili' : ''}
                onClick={() => setF((x) => x && { ...x, entegrator: { ...x.entegrator, saglayici: k } })}>
                <b>{ad}</b><small>{acik}</small>
              </button>
            ))}
          </div>
          {saglayici !== 'test' && (
            <>
              <div className="izgara">
                <label>Kullanıcı adı<input autoComplete="off" {...alan('kullanici')} /></label>
                <label>Parola<input type="password" autoComplete="new-password" placeholder={veri?.entegrator?.parolaKayitli ? 'Kayıtlı (değiştirmek için yazın)' : ''} {...alan('parola')} /></label>
              </div>
              <label>Gönderici posta kutusu etiketi<input placeholder="urn:mail:defaultgb@firma.com.tr" {...alan('gondericiEtiket')} /></label>
              <label className="kutu"><input id="fa-test" type="checkbox" checked={f.entegrator.testOrtami}
                onChange={(e) => setF((x) => x && { ...x, entegrator: { ...x.entegrator, testOrtami: e.target.checked } })} />Entegratörün test ortamını kullan</label>
              {!veri?.sifrelemeHazir && <p className="hata">Sunucuda şifreleme anahtarı tanımlı olmadığı için parola kaydedilemez.</p>}
            </>
          )}
        </>
      )}
    </Pencere>
  );
}

export function FaturaDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [mesgul, setMesgul] = useState(false);
  const [islemHata, setIslemHata] = useState<string>();
  const [seriAcik, setSeriAcik] = useState(false);
  const { veri: f, hata } = useVeri(() => api.fatura(firmaId, id), [firmaId, id, yenile]);

  const islem = async (fn: () => Promise<unknown>) => {
    setMesgul(true); setIslemHata(undefined);
    try { await fn(); setYenile((x) => x + 1); } catch (e) { setIslemHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const xmlIndir = () => islem(async () => {
    const xml = await api.faturaXml(firmaId, id);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
    a.download = `${f!.no}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const liste = !f ? 'satisfaturalari' : f.yon === 'alis' ? (f.evrakTuru === 'alis_iade' ? 'alisiadeleri' : 'alisfaturalari') : f.evrakTuru === 'iade' ? 'satisiadeleri' : 'satisfaturalari';
  useKisayollar({ Escape: () => git(liste) });
  const gonderilebilir = f && f.yon === 'satis' && f.senaryo !== 'KAGIT' && (f.durum === 'kesildi' || f.durum === 'hata');

  return (
    <>
      <SayfaSerit ikon="fatura" baslik={f?.no ?? 'Fatura'} sayi={f && `${f.yon === 'satis' ? satisFaturaTuru(f.evrakTuru).ad : alisFaturaTuru(f.evrakTuru).ad} · ${SENARYO[f.senaryo]}`}>
        <button className="sade" onClick={() => git(liste)}>← {{ faturalar: 'Faturalar', satisiadeleri: 'Satış iade fişleri', satisfaturalari: 'Satış faturaları', alisiadeleri: 'Satınalma iade fişleri', alisfaturalari: 'Satınalma faturaları' }[liste]}</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!f && !hata} />
      {f && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="faturadetay.islem" baslik="İşlemler">
            {izin('fatura.yaz') && gonderilebilir && <Islem ikon="gonder" yazi={mesgul ? 'Gönderiliyor…' : 'Onayla ve gönder'} disabled={mesgul} onClick={() => setSeriAcik(true)} />}
            {izin('fatura.yaz') && f.durum === 'gonderildi' && <Islem ikon="yenile" yazi="Durumu sorgula" disabled={mesgul} onClick={() => islem(() => api.faturaDurum(firmaId, id))} />}
            {f.yon === 'satis' && f.senaryo !== 'KAGIT' && <Islem ikon="indir" yazi="XML indir" disabled={mesgul} onClick={xmlIndir} />}
            <Islem ikon="yazdir" yazi="Yazdır" kisayol="Ctrl+P" onClick={() => print()} />
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git(liste)} />
          </IslemGrubu>
          <IslemGrubu anahtar="faturadetay.yardimci" baslik="Yardımcı işlemler">
            {f.siparisId && <Islem ikon="siparisler" yazi={`${f.siparisNo} siparişi`} onClick={() => git(`siparis-${f.siparisId}`)} />}
            {(f.irsaliyeler ?? []).map((x) => <Islem key={x.id} ikon="irsaliye" yazi={`${x.no} irsaliyesi`} onClick={() => git(`irsaliye-${x.id}`)} />)}
            <Islem ikon="cariler" yazi="Cari kartı" onClick={() => git(`cari-${f.cariId}`)} />
            <Islem ikon="rapor" yazi="Cari ekstresi" onClick={() => git(`cariekstre-${f.cariId}`)} />
          </IslemGrubu>
        </>}>
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          <div className={`durum-bandi ${DURUM[f.durum].sinif}`}>
            <FaturaDurumEtiketi durum={f.durum} />
            <span>{f.entegratorMesaj ?? (f.yon === 'alis' ? 'Alış faturası kaydedildi ve tedarikçinin cari hesabına işlendi.' : 'Fatura kesildi ve cari hesaba işlendi. Entegratöre gönderilmeyi bekliyor.')}</span>
            {f.ebelgeNo && <span className="kod">e-Belge no <b>{f.ebelgeNo}</b></span>}
            <span className="kod">ETTN {f.ettn}</span>
          </div>
          {f.yon === 'satis' && f.senaryo !== 'KAGIT' && <SeriSecPenceresi acik={seriAcik} kapat={() => setSeriAcik(false)} faturalar={[f]}
            gonder={async (seriId) => { await api.faturaGonder(firmaId, id, seriId); setYenile((x) => x + 1); }} />}
          <section className="panel">
            <div className="fatura-taraflar">
              <div><small>{f.yon === 'satis' ? 'Alıcı' : 'Satıcı'}</small><b>{f.cariUnvan}</b>{f.cariVergiNo && <span className="kod">VKN/TCKN {f.cariVergiNo}</span>}</div>
              {f.siparisNo && <div><small>Sipariş</small><a href={`#siparis-${f.siparisId}`}>{f.siparisNo}</a></div>}
              {!!f.irsaliyeler?.length && <div><small>İrsaliye</small><span className="irs-baglar">{f.irsaliyeler.map((i) => <a key={i.id} href={`#irsaliye-${i.id}`}>{i.no}</a>)}</span></div>}
              <div><small>Tarih</small><b>{tarih(f.tarih)} {f.saat.slice(0, 5)}</b></div>
              {f.depoAdi && <div><small>Depo</small><b>{f.depoAdi}</b></div>}
              {f.satisPersoneli && <div><small>Satış personeli</small><b>{f.satisPersoneli}</b></div>}
              {f.iadeNedeni && <div><small>İade nedeni</small><b>{f.iadeNedeni}</b></div>}
              {f.iadeFaturaNo && <div><small>İade edilen fatura</small><b>{f.iadeFaturaNo}{f.iadeFaturaTarihi ? ` · ${tarih(f.iadeFaturaTarihi)}` : ''}</b></div>}
              {f.istisnaKodu && <div><small>KDV istisnası</small><b>{f.istisnaKodu} {ISTISNA_KODLARI.find(([k]) => k === f.istisnaKodu)?.[1]}</b></div>}
              {f.tevkifatKodu && <div><small>Tevkifat</small><b>{f.tevkifatKodu} {TEVKIFAT_KODLARI.find((k) => k.kod === f.tevkifatKodu)?.ad} ({f.tevkifatOrani ? `${Math.round(f.tevkifatOrani * 10)}/10` : ''})</b></div>}
            </div>
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th></tr></thead>
              <tbody>{f.satirlar.map((s) => (
                <tr key={s.id}>
                  <td data-l="Ürün"><b>{s.urunAdi}</b> <span className="kod">{s.urunKodu}</span></td>
                  <td data-l="Miktar" className="s">{miktar(s.miktar)} {s.birim}</td><td data-l="Birim fiyat" className="s">{tl(s.birimFiyat)}</td>
                  <td data-l="İsk." className="s">{s.iskontoOrani ? `%${s.iskontoOrani}` : '–'}</td><td data-l="KDV" className="s">%{s.kdvOrani}</td>
                  <td data-l="Tutar" className="s"><b>{tl(s.tutar)}</b></td>
                </tr>))}</tbody>
            </table></div>
            <div className="toplamlar">
              <span>Matrah <b>{tl(f.araToplam)}</b></span><span>KDV <b>{tl(f.kdvToplam)}</b></span>{!!f.tevkifatTutari && <span>Tevkif edilen KDV <b>−{tl(f.tevkifatTutari)}</b></span>}<span className="genel">{f.evrakTuru === 'iade' || f.evrakTuru === 'alis_iade' ? 'İade tutarı' : 'Ödenecek'} <b>{tl(f.genelToplam)}</b></span>
            </div>
            {f.aciklama && <p className="not">{f.aciklama}</p>}
          </section>
        </ListeDuzeni>
      )}
    </>
  );
}

/** Sipariş ekranındaki "Faturala" penceresi. */
export function FaturalaPenceresi({ siparisId, tur, acik, kapat }: { siparisId: string; tur: 'satis' | 'satinalma'; acik: boolean; kapat: () => void }) {
  const { api, firmaId, git } = useBaglam();
  const [belgeNo, setBelgeNo] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [faturaTarihi, setFaturaTarihi] = useState(bugun());
  return (
    <Pencere baslik={tur === 'satis' ? 'Satış faturası kes' : 'Alış faturasını kaydet'} kaydetYazi={tur === 'satis' ? 'Faturayı kes' : 'Kaydet'} acik={acik} kapat={kapat}
      onKaydet={async () => {
        const f = await api.siparisFaturala(firmaId, siparisId, { tarih: faturaTarihi, aciklama: aciklama || undefined, belgeNo: belgeNo || undefined });
        git(`fatura-${f.id}`);
      }}>
      <p className="not">Teslim edilmiş ve henüz faturalanmamış miktarlar faturaya girer. {tur === 'satis' ? 'Müşteri e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv fatura kesilir.' : 'Tedarikçinin cari hesabına alacak olarak işlenir.'}</p>
      <div className="izgara">
        <label>Fatura tarihi<input id="fat-tarih" type="date" required value={faturaTarihi} onChange={(e) => setFaturaTarihi(e.target.value)} /></label>
        {tur === 'satinalma' && <label>Tedarikçinin fatura no<input id="fat-belge" required maxLength={30} value={belgeNo} onChange={(e) => setBelgeNo(e.target.value)} /></label>}
      </div>
      <label>Açıklama<input id="fat-aciklama" maxLength={500} value={aciklama} onChange={(e) => setAciklama(e.target.value)} /></label>
    </Pencere>
  );
}
