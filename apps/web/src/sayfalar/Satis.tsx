/**
 * Satış modülü: satış fatura listesi (bütün fatura türleri), satış iade fişleri, doğrudan satış faturası formu,
 * satış tanımları (personel, iade nedeni, iade kesinti nedeni) ve satış faturaları raporu.
 */
import { useEffect, useMemo, useState } from 'react';
import { useBaglam } from '../baglam';
import { Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { FaturaDurumEtiketi } from './Faturalar';
import type { Fatura, SatisRaporSatiri, SatisTanim } from '../api/tipler';
import {
  ALIS_FATURA_TURLERI, SATINALMA_TANIM_TURLERI, alisFaturaHesapla, alisFaturaTuru, type AlisFaturaTuru,
  ISTISNA_KODLARI, SATIS_FATURA_TURLERI, SATIS_RAPOR_GRUPLARI, SATIS_TANIM_TURLERI, TEVKIFAT_KODLARI, satisFaturaHesapla, satisFaturaTuru,
  type SatisFaturaTuru, type SatisRaporGrubu, type SatisTanimTuru,
} from '@erp/ortak';

/** "1.234,5" Türkçe yazımı; virgül yoksa nokta ondalık sayılır ("8.4"). */
const sayiOku = (s: string) => (String(s).includes(',') ? Number(String(s).replace(/\./g, '').replace(',', '.')) : Number(s)) || 0;
type Yon = 'satis' | 'alis';
const turAdi = (f: Fatura) => (f.yon === 'alis' ? alisFaturaTuru(f.evrakTuru).ad : satisFaturaTuru(f.evrakTuru).ad);
/** Modüle göre rota, başlık ve tür listesi. */
const MODUL = {
  satis: { liste: 'satisfaturalari', iadeListe: 'satisiadeleri', yeni: 'satisfaturayeni', iadeKod: 'iade', varsayilan: 'toptan', personel: 'personel', iadeNedeni: 'iade_nedeni',
    ad: 'Satış', turler: SATIS_FATURA_TURLERI as { kod: string; ad: string }[] },
  alis: { liste: 'alisfaturalari', iadeListe: 'alisiadeleri', yeni: 'alisfaturayeni', iadeKod: 'alis_iade', varsayilan: 'alis', personel: 'sa_personel', iadeNedeni: 'sa_iade_nedeni',
    ad: 'Satınalma', turler: ALIS_FATURA_TURLERI as { kod: string; ad: string }[] },
} as const;

// ===================================================================== Satış fatura listesi
export function SatisFaturaListesi({ iade = false, yon = 'satis' }: { iade?: boolean; yon?: Yon }) {
  const m = MODUL[yon];
  const { api, firmaId, izin, git } = useBaglam();
  const [tur, setTur] = useState<string>('');
  const [altGoster, setAltGoster] = useKalici(`erp.${yon}liste.alt`, true);
  const [iptaller, setIptaller] = useKalici(`erp.${yon}liste.iptal`, false);
  const { veri, hata, yenile } = useVeri(
    () => api.faturalar(firmaId, iade ? { yon, evrakTuru: m.iadeKod } : { yon, evrakTuru: tur || undefined, haric: tur ? undefined : m.iadeKod }),
    [firmaId, iade, tur, yon]);
  const yazabilir = izin('fatura.yaz');
  const yeniRota = iade ? `${m.yeni}-${m.iadeKod}` : `${m.yeni}-${tur || m.varsayilan}`;
  const sutunlar: IzgaraSutunu<Fatura>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (f) => f.tarih, metin: (f) => tarih(f.tarih), goster: (f) => tarih(f.tarih) },
    { ad: 'saat', baslik: 'Saat', deger: (f) => f.saat.slice(0, 5) },
    { ad: 'tur', baslik: 'Evrak türü', deger: turAdi, goster: (f) => <span className="etiket">{turAdi(f)}</span> },
    { ad: 'no', baslik: 'Evrak no', deger: (f) => f.no, goster: (f) => <span className="kod">{f.no}</span> },
    ...(yon === 'satis' ? [{ ad: 'ebelge', baslik: 'e-Belge no', deger: (f: Fatura) => f.ebelgeNo ?? '', goster: (f: Fatura) => <span className="kod">{f.ebelgeNo ?? ''}</span> }] : []),
    { ad: 'cariKodu', baslik: 'Cari kodu', deger: (f) => f.cariKodu, goster: (f) => <span className="kod">{f.cariKodu ?? ''}</span> },
    { ad: 'cari', baslik: 'Cari adı', deger: (f) => f.cariUnvan, goster: (f) => <b>{f.cariUnvan}</b> },
    { ad: 'depo', baslik: 'Depo', deger: (f) => f.depoAdi },
    { ad: 'personel', baslik: `${m.ad} personeli`, deger: (f) => f.satisPersoneli },
    ...(iade ? [
      { ad: 'neden', baslik: 'İade nedeni', deger: (f: Fatura) => f.iadeNedeni },
      { ad: 'iadeFatura', baslik: 'İade edilen fatura', deger: (f: Fatura) => f.iadeFaturaNo, goster: (f: Fatura) => <span className="kod">{f.iadeFaturaNo ?? ''}</span> },
    ] : []),
    { ad: 'durum', baslik: 'Durum', deger: (f) => f.durum, goster: (f) => <FaturaDurumEtiketi durum={f.durum} /> },
    { ad: 'ara', baslik: 'Ara toplam', s: true, deger: (f) => f.araToplam, metin: (f) => tl(f.araToplam), goster: (f) => tl(f.araToplam) },
    { ad: 'kdv', baslik: 'KDV', s: true, deger: (f) => f.kdvToplam, metin: (f) => tl(f.kdvToplam), goster: (f) => tl(f.kdvToplam) },
    { ad: 'tevkifat', baslik: 'Tevkifat', s: true, deger: (f) => f.tevkifatTutari ?? 0, metin: (f) => tl(f.tevkifatTutari ?? 0), goster: (f) => (f.tevkifatTutari ? tl(f.tevkifatTutari) : '') },
    { ad: 'tutar', baslik: 'Genel toplam', s: true, deger: (f) => f.genelToplam, metin: (f) => tl(f.genelToplam), goster: (f) => <b>{tl(f.genelToplam)}</b> },
  ];
  const iz = useListeIzgarasi<Fatura>({
    ad: `${yon}${iade ? 'iade' : 'fatura'}liste`, satirlar: veri, sutunlar, gizli: ['saat', 'depo', 'ara', 'tevkifat'], kimlik: (f) => f.id, ac: (f) => git(`fatura-${f.id}`),
    ekKosul: (f) => iptaller || f.durum !== 'iptal', satirSinifi: (f) => (f.durum === 'iptal' ? 'soluk' : ''),
    altBilgi: (l) => <>Ara toplam <b>{tl(l.reduce((t, f) => t + f.araToplam, 0))}</b> · KDV <b>{tl(l.reduce((t, f) => t + f.kdvToplam, 0))}</b> · Toplam <b>{tl(l.reduce((t, f) => t + f.genelToplam, 0))}</b></>,
    bosMetin: iade ? `Henüz ${m.ad.toLocaleLowerCase('tr')} iade fişi yok.` : `Bu türde ${m.ad.toLocaleLowerCase('tr')} faturası yok.`,
  });
  const sec = iz.sec;
  const detay = useVeri(() => (sec && altGoster ? api.fatura(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  useKisayollar({ F5: yenile, F4: !!sec && (() => git(`fatura-${sec.id}`)), Insert: yazabilir && (() => git(yeniRota)) });
  const buAy = bugun().slice(0, 7);
  const ay = veri?.filter((f) => f.tarih.startsWith(buAy) && f.durum !== 'iptal') ?? [];
  const turler = useMemo(() => new Set(veri?.map((f) => f.evrakTuru)), [veri]);

  return (
    <>
      <SayfaSerit ikon={iade ? 'transfer' : 'fatura'} baslik={`${m.ad} ${iade ? 'iade fişi' : 'fatura'} listesi`} sayi={`${iz.liste.length} kayıt`}>
        {!iade && (
          <label className="serit-secim">Evrak türü
            <select id="sfl-tur" value={tur} onChange={(e) => setTur(e.target.value)}>
              <option value="">Tümü (iade hariç)</option>
              {m.turler.filter((t) => t.kod !== m.iadeKod).map((t) => <option key={t.kod} value={t.kod}>{t.ad}</option>)}
            </select>
          </label>
        )}
      </SayfaSerit>
      {veri && <OzetSerit ogeler={[
        { ikon: 'para', deger: tl(ay.reduce((t, f) => t + f.genelToplam, 0)), ad: iade ? 'bu ay iade' : yon === 'alis' ? 'bu ay alış' : 'bu ay satış' },
        { ikon: 'fatura', deger: ay.length, ad: 'bu ayki evrak' },
        ...(!iade ? [{ ikon: 'etiket' as const, deger: turler.size, ad: 'farklı evrak türü' }] : []),
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="satisfatura.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi={iade ? 'Yeni iade fişi' : `Yeni ${yon === 'alis' ? 'alış' : 'satış'} faturası`} kisayol="Ins" onClick={() => git(yeniRota)} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`fatura-${sec.id}`)} />
          <Islem ikon="cariler" yazi="Cari ekstresi" disabled={!sec} onClick={() => sec && git(`cariekstre-${sec.cariId}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="satisfatura.yardimci" baslik="Yardımcı işlemler">
          {iade ? <Islem ikon="fatura" yazi={`${m.ad} faturaları`} onClick={() => git(m.liste)} /> : <Islem ikon="transfer" yazi={`${m.ad} iade fişleri`} onClick={() => git(m.iadeListe)} />}
          <Islem ikon="irsaliye" yazi="Faturalanmamış irsaliyeler" onClick={() => git('irsaliyeler')} />
          <Islem ikon="rapor" yazi={`${m.ad} faturaları raporu`} onClick={() => git(yon === 'alis' ? 'alisraporu' : 'satisraporu')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="fatura" baslik={<>{sec.no} · {sec.cariUnvan} <small>{turAdi(sec)} satırları</small></>}>
            {!detay.veri ? <p className="bos">Yükleniyor…</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Stok kodu</th><th>Stok adı</th><th className="s">Miktar</th><th>Birim</th><th className="s">Birim fiyat</th><th className="s">İsk.</th><th className="s">KDV</th><th className="s">Tutar</th><th>Açıklama</th></tr></thead>
                <tbody>{detay.veri.satirlar.map((x) => (
                  <tr key={x.id}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td className="s">{miktar(x.miktar)}</td><td>{x.birim}</td>
                    <td className="s">{tl(x.birimFiyat)}</td><td className="s">{x.iskontoOrani ? `%${x.iskontoOrani}` : ''}</td><td className="s">%{x.kdvOrani}</td><td className="s"><b>{tl(x.tutar)}</b></td><td>{x.aciklama ?? ''}</td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="İptal evrakları göster" deger={iptaller} degistir={setIptaller} />
          <SecenekKutusu etiket="Satırları göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Satış faturası formu
interface FormSatiri { urunId: string; miktar: string; birimFiyat: string; iskontoOrani: string; kdvOrani: string; aciklama: string; not?: string }
const bosSatir = (): FormSatiri => ({ urunId: '', miktar: '1', birimFiyat: '', iskontoOrani: '', kdvOrani: '20', aciklama: '' });
type Sekme = 'satirlar' | 'bilgiler' | 'kdv';

export function SatisFaturaFormu({ tur: ilkTur, yon = 'satis' }: { tur?: string; yon?: Yon }) {
  const { api, firmaId, git } = useBaglam();
  const m = MODUL[yon];
  const alis = yon === 'alis';
  const [tur, setTur] = useState<string>(m.turler.some((t) => t.kod === ilkTur) ? ilkTur! : m.varsayilan);
  const t = alis ? { ...alisFaturaTuru(tur), eBelge: false, istisnaKodu: undefined } : { ...satisFaturaTuru(tur), belgeNoZorunlu: false };
  const tevkifatli = tur === 'tevkifatli' || tur === 'alis_tevkifatli';
  const [ust, setUst] = useState({ tarih: bugun(), cariId: '', depoId: '', satisPersoneliId: '', istisnaKodu: '', belgeNo: '', tevkifatKodu: '', iadeNedeniId: '', iadeFaturaNo: '', iadeFaturaTarihi: '', aciklama: '' });
  const [satirlar, setSatirlar] = useState<FormSatiri[]>([bosSatir()]);
  const [sekme, setSekme] = useState<Sekme>('satirlar');
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const kaynak = useVeri(() => Promise.all([api.cariler(firmaId), api.urunler(firmaId), api.depolar(firmaId), api.satisTanimlari(firmaId)]), [firmaId]);
  const [cariler, urunler, depolar, tanimlar] = kaynak.veri ?? [[], [], [], []];
  const uygunCariler = cariler.filter((c) => c.aktif && c.sinif !== 'aday' && (t.cari === 'musteri' ? c.tur !== 'tedarikci' : c.tur !== 'musteri'));
  const personel = tanimlar.filter((x) => x.tur === m.personel && x.aktif);
  const nedenler = tanimlar.filter((x) => x.tur === m.iadeNedeni && x.aktif);
  const iade = tur === m.iadeKod;
  const set = (k: keyof typeof ust, v: string) => setUst((u) => ({ ...u, [k]: v }));
  const degis = (i: number, x: Partial<FormSatiri>) => setSatirlar((l) => l.map((s, j) => (j === i ? { ...s, ...x } : s)));

  useEffect(() => { if (!ust.depoId && depolar[0]) set('depoId', depolar[0].id); }, [depolar.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ust.cariId && !uygunCariler.some((c) => c.id === ust.cariId)) set('cariId', ''); }, [tur]); // eslint-disable-line react-hooks/exhaustive-deps

  const doluSira = satirlar.flatMap((s, i) => (s.urunId ? [i] : []));
  const sayisal = satirlar.filter((s) => s.urunId).map((s) => ({
    urunId: s.urunId, miktar: sayiOku(s.miktar), birimFiyat: sayiOku(s.birimFiyat), iskontoOrani: sayiOku(s.iskontoOrani),
    kdvOrani: t.kdvSifir ? 0 : sayiOku(s.kdvOrani), aciklama: s.aciklama || null,
  }));
  const h = alis ? alisFaturaHesapla(tur as AlisFaturaTuru, sayisal, tevkifatli ? ust.tevkifatKodu : null)
    : satisFaturaHesapla(tur as SatisFaturaTuru, sayisal, tevkifatli ? ust.tevkifatKodu : null);
  const kdvDagilimi = useMemo(() => {
    const m = new Map<number, { matrah: number; kdv: number }>();
    h.satirlar.forEach((s) => { const x = m.get(s.kdvOrani) ?? { matrah: 0, kdv: 0 }; x.matrah += s.tutar; x.kdv += s.tutar * s.kdvOrani / 100; m.set(s.kdvOrani, x); });
    return [...m].sort((a, b) => a[0] - b[0]);
  }, [h.satirlar]);

  const urunSec = async (i: number, urunId: string) => {
    const u = urunler.find((x) => x.id === urunId);
    degis(i, { urunId, kdvOrani: String(u?.kdvOrani ?? 20), birimFiyat: '', not: undefined });
    if (!u || tur === 'alis_fiyat_farki' || tur === 'alinan_satis_fiyat_farki') return;
    try {
      const f = await api.fiyat(firmaId, { urunId, cariId: ust.cariId || undefined, tur: alis ? 'alis' : 'satis', miktar: sayiOku(satirlar[i]?.miktar ?? '1') || 1 });
      setSatirlar((l) => l.map((s, j) => (j !== i || s.urunId !== urunId ? s
        : f.birimFiyat == null ? { ...s, not: 'Fiyat tanımlı değil' }
        : { ...s, birimFiyat: String(f.birimFiyat), iskontoOrani: f.iskontoOrani ? String(f.iskontoOrani) : s.iskontoOrani, not: f.grupAdi ? `${f.grupAdi} fiyatı` : undefined })));
    } catch { /* fiyat bulunamazsa elle yazılır */ }
  };
  const kaydet = async () => {
    setHata(undefined); setMesgul(true);
    try {
      const ortak = {
        cariId: ust.cariId, tarih: ust.tarih, depoId: t.stok ? ust.depoId || null : null, aciklama: ust.aciklama || undefined,
        tevkifatKodu: tevkifatli ? ust.tevkifatKodu || null : null, iadeNedeniId: iade ? ust.iadeNedeniId || null : null,
        iadeFaturaNo: iade ? ust.iadeFaturaNo || null : null, iadeFaturaTarihi: iade ? ust.iadeFaturaTarihi || null : null, satirlar: sayisal,
      };
      const f = alis ? await api.alisFaturasiKaydet(firmaId, { ...ortak, evrakTuru: tur as AlisFaturaTuru, belgeNo: ust.belgeNo || null, personelId: ust.satisPersoneliId || null })
        : await api.satisFaturasiKes(firmaId, {
        evrakTuru: tur as SatisFaturaTuru, cariId: ust.cariId, tarih: ust.tarih, depoId: t.stok ? ust.depoId || null : null, aciklama: ust.aciklama || undefined,
        satisPersoneliId: ust.satisPersoneliId || null, istisnaKodu: tur === 'kdvsiz' ? ust.istisnaKodu || null : null,
        tevkifatKodu: tur === 'tevkifatli' ? ust.tevkifatKodu || null : null, iadeNedeniId: iade ? ust.iadeNedeniId || null : null,
        iadeFaturaNo: iade ? ust.iadeFaturaNo || null : null, iadeFaturaTarihi: iade ? ust.iadeFaturaTarihi || null : null, satirlar: sayisal,
      });
      git(`fatura-${f.id}`);
    } catch (e) { setHata(hataMesaji(e)); setSekme('satirlar'); } finally { setMesgul(false); }
  };
  const vazgec = () => git(iade ? m.iadeListe : m.liste);
  useKisayollar({ F2: !mesgul && kaydet, Escape: vazgec });

  return (
    <div className="kart-duzen satis-formu">
      <aside className="islemler" aria-label="İşlemler">
        <div className="islem-baslik">İşlemler</div>
        <button className="ana" id="sf-kaydet" onClick={kaydet} disabled={mesgul}><Ikon ad="kaydet" /><span>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</span><kbd>F2</kbd></button>
        <button onClick={vazgec}><Ikon ad="kapat" /><span>Vazgeç</span><kbd>Esc</kbd></button>
        <div className="islem-baslik ikinci">Yardımcı işlemler</div>
        <button onClick={() => setSatirlar((l) => [...l, bosSatir()])}><Ikon ad="arti" /><span>Satır ekle</span></button>
        {ust.cariId && <button onClick={() => git(`cariekstre-${ust.cariId}`)}><Ikon ad="rapor" /><span>Cari ekstresi</span></button>}
        <button onClick={() => git(`satistanim-${m.personel}`)}><Ikon ad="cariler" /><span>{m.ad} personelleri</span></button>
        <p className="ipucu kisayollar">{t.aciklama}</p>
      </aside>
      <div className="kart-govde">
        <section className="panel kart-ust">
          <div className="kart-kimlik">
            <span className="cari-logo" aria-hidden><Ikon ad={iade ? 'transfer' : 'fatura'} boyut={26} /></span>
            <div>
              <h1>{t.ad}</h1>
              <div className="kart-rozetler">
                <span className="etiket">GİB tipi: {t.tip === 'ISTISNA' && ust.istisnaKodu === '351' ? 'SATIS' : t.tip}</span>
                {alis ? <span className="etiket">{iade ? 'İade fişi (numarayı biz veririz)' : 'Gelen fatura (tedarikçinin numarası)'}</span>
                  : <span className="etiket">{t.eBelge ? 'e-Fatura / e-Arşiv' : 'Kâğıt fiş (e-Belge gönderilmez)'}</span>}
                <span className="etiket">{t.stok === 'cikis' ? 'Stok çıkışı' : t.stok === 'giris' ? 'Stok girişi' : 'Stok etkilenmez'}</span>
                {t.kdvSifir && <span className="etiket durum sari">KDV %0</span>}
              </div>
            </div>
          </div>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <Durum hata={kaynak.hata} yukleniyor={!kaynak.veri && !kaynak.hata} />
          <div className="kart-alanlar">
            <label className="zorunlu">Evrak türü
              <select id="sf-tur" value={tur} onChange={(e) => setTur(e.target.value)}>
                {m.turler.map((x) => <option key={x.kod} value={x.kod}>{x.ad}</option>)}
              </select>
            </label>
            <label className="zorunlu">Tarih<input id="sf-tarih" type="date" required value={ust.tarih} onChange={(e) => set('tarih', e.target.value)} /></label>
            {t.belgeNoZorunlu ? <label className="zorunlu">Tedarikçinin fatura no<input id="sf-belge" required maxLength={30} value={ust.belgeNo} onChange={(e) => set('belgeNo', e.target.value)} /></label>
              : <label>Evrak no<input disabled value={iade ? `${alis ? 'SAIF' : 'SIF'}-… (kayıtta verilir)` : 'Kayıtta verilir'} /></label>}
            <label className="zorunlu genis2">{t.cari === 'musteri' ? 'Cari (müşteri)' : 'Cari (tedarikçi)'}
              <select id="sf-cari" required value={ust.cariId} onChange={(e) => set('cariId', e.target.value)}>
                <option value="">Seçin…</option>
                {uygunCariler.map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}
              </select>
            </label>
            <label>{m.ad} personeli
              <select id="sf-personel" value={ust.satisPersoneliId} onChange={(e) => set('satisPersoneliId', e.target.value)}>
                <option value="">–</option>
                {personel.map((p) => <option key={p.id} value={p.id}>{p.kod} · {p.ad}</option>)}
              </select>
            </label>
            {t.stok && (
              <label className="zorunlu">Depo
                <select id="sf-depo" value={ust.depoId} onChange={(e) => set('depoId', e.target.value)}>
                  {depolar.filter((x) => x.aktif).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
                </select>
              </label>
            )}
            {tur === 'kdvsiz' && (
              <label className="zorunlu genis2">KDV istisna kodu
                <select id="sf-istisna" value={ust.istisnaKodu} onChange={(e) => set('istisnaKodu', e.target.value)}>
                  <option value="">Seçin…</option>
                  {ISTISNA_KODLARI.map(([k, a]) => <option key={k} value={k}>{k} · {a}</option>)}
                </select>
              </label>
            )}
            {t.istisnaKodu && <label>KDV istisna kodu<input disabled value={`${t.istisnaKodu} · ${ISTISNA_KODLARI.find(([k]) => k === t.istisnaKodu)?.[1] ?? ''}`} /></label>}
            {tevkifatli && (
              <label className="zorunlu genis2">Tevkifat kodu
                <select id="sf-tevkifat" value={ust.tevkifatKodu} onChange={(e) => set('tevkifatKodu', e.target.value)}>
                  <option value="">Seçin…</option>
                  {TEVKIFAT_KODLARI.map((k) => <option key={k.kod} value={k.kod}>{k.kod} · {k.ad} ({k.pay}/10)</option>)}
                </select>
              </label>
            )}
            {iade && (
              <label className="zorunlu">İade nedeni
                <select id="sf-neden" value={ust.iadeNedeniId} onChange={(e) => set('iadeNedeniId', e.target.value)}>
                  <option value="">Seçin…</option>
                  {nedenler.map((n) => <option key={n.id} value={n.id}>{n.ad}</option>)}
                </select>
              </label>
            )}
          </div>
        </section>

        <div className="kart-sekmeler" role="tablist">
          {([['satirlar', 'Satırlar'], ['bilgiler', 'Bilgiler'], ['kdv', 'KDV dağılımı']] as [Sekme, string][]).map(([k, a]) => (
            <button key={k} role="tab" aria-selected={sekme === k} className={sekme === k ? 'secili' : ''} onClick={() => setSekme(k)}>{a}</button>
          ))}
        </div>
        <section className="panel kart-icerik">
          {sekme === 'satirlar' && (
            <div className="scroll"><table className="veri-izgara sik satis-satirlar" id="sf-satirlar">
              <thead><tr><th className="no">#</th><th>Stok</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk. %</th><th className="s">KDV %</th><th className="s">Tutar</th><th>Açıklama</th><th /></tr></thead>
              <tbody>{satirlar.map((s, i) => {
                const u = urunler.find((x) => x.id === s.urunId);
                const hs = h.satirlar[doluSira.indexOf(i)];
                return (
                  <tr key={i}>
                    <td className="no">{i + 1}</td>
                    <td>
                      <select aria-label="Stok" id={`sf-urun-${i}`} value={s.urunId} onChange={(e) => urunSec(i, e.target.value)}>
                        <option value="">Stok seçin…</option>
                        {urunler.filter((x) => x.aktif).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}
                      </select>
                      {s.not && <small className="ipucu">{s.not}</small>}
                    </td>
                    <td><span className="yan-yana"><input aria-label="Miktar" id={`sf-miktar-${i}`} className="s" inputMode="decimal" value={s.miktar} onChange={(e) => degis(i, { miktar: e.target.value })} /><small>{u?.birim ?? ''}</small></span></td>
                    <td><input aria-label="Birim fiyat" id={`sf-fiyat-${i}`} className="s" inputMode="decimal" value={s.birimFiyat} onChange={(e) => degis(i, { birimFiyat: e.target.value, not: undefined })} /></td>
                    <td><input aria-label="İskonto" className="s" inputMode="decimal" value={s.iskontoOrani} onChange={(e) => degis(i, { iskontoOrani: e.target.value })} /></td>
                    <td><input aria-label="KDV" className="s" inputMode="decimal" disabled={t.kdvSifir} value={t.kdvSifir ? '0' : s.kdvOrani} onChange={(e) => degis(i, { kdvOrani: e.target.value })} /></td>
                    <td className="s"><b>{s.urunId && hs ? tl(hs.tutar) : ''}</b></td>
                    <td><input aria-label="Satır açıklaması" value={s.aciklama} onChange={(e) => degis(i, { aciklama: e.target.value })} /></td>
                    <td><button type="button" className="sade" aria-label="Satırı sil" disabled={satirlar.length <= 1} onClick={() => setSatirlar((l) => l.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={16} /></button></td>
                  </tr>
                );
              })}</tbody>
              <tfoot><tr><th colSpan={9}><button type="button" className="sade" id="sf-satir-ekle" onClick={() => setSatirlar((l) => [...l, bosSatir()])}><Ikon ad="arti" boyut={16} />Satır ekle</button></th></tr></tfoot>
            </table></div>
          )}
          {sekme === 'bilgiler' && (
            <div className="kart-alanlar">
              <label className="tam">Açıklama<input id="sf-aciklama" maxLength={500} value={ust.aciklama} onChange={(e) => set('aciklama', e.target.value)} /></label>
              {iade && <>
                <label>İade edilen fatura no<input id="sf-iade-no" maxLength={30} value={ust.iadeFaturaNo} onChange={(e) => set('iadeFaturaNo', e.target.value)} /></label>
                <label>İade edilen fatura tarihi<input type="date" value={ust.iadeFaturaTarihi} onChange={(e) => set('iadeFaturaTarihi', e.target.value)} /></label>
              </>}
              <p className="ipucu tam">{t.aciklama} {t.eBelge ? 'Müşteri e-Fatura mükellefiyse e-Fatura, değilse e-Arşiv olarak kesilir; E-Devlet modülünden seri seçilerek entegratöre gönderilir.' : ''}</p>
            </div>
          )}
          {sekme === 'kdv' && (
            <table className="veri-izgara kucuk-izgara">
              <thead><tr><th>KDV oranı</th><th className="s">Matrah</th><th className="s">KDV</th></tr></thead>
              <tbody>{kdvDagilimi.length ? kdvDagilimi.map(([o, x]) => <tr key={o}><td>%{o}</td><td className="s">{tl(x.matrah)}</td><td className="s">{tl(x.kdv)}</td></tr>)
                : <tr><td colSpan={3} className="bos">Satır girilmedi.</td></tr>}</tbody>
            </table>
          )}
          <div className="toplamlar satis-toplamlar" id="sf-toplamlar">
            <span>Brüt <b>{tl(h.brut)}</b></span>
            <span>İskonto <b>{tl(h.iskonto)}</b></span>
            <span>Ara toplam <b>{tl(h.araToplam)}</b></span>
            <span>KDV <b>{tl(h.kdvToplam)}</b></span>
            {tevkifatli && <span>Tevkifat <b>−{tl(h.tevkifatTutari)}</b></span>}
            <span className="genel">{iade ? 'İade toplamı' : 'Genel toplam'} <b>{tl(h.genelToplam)}</b></span>
          </div>
        </section>
      </div>
    </div>
  );
}

// ===================================================================== Satış tanımları
export function SatisTanimlari({ tur }: { tur: SatisTanimTuru }) {
  const { api, firmaId, izin } = useBaglam();
  const bilgi = [...SATIS_TANIM_TURLERI, ...SATINALMA_TANIM_TURLERI].find((x) => x.tur === tur)!;
  const [pasif, setPasif] = useState(false);
  const [duzen, setDuzen] = useState<SatisTanim | 'yeni'>();
  const [g, setG] = useState({ kod: '', ad: '', telefon: '', eposta: '', aktif: true });
  const { veri, hata, yenile } = useVeri(() => api.satisTanimlari(firmaId, tur), [firmaId, tur]);
  const yazabilir = izin('fatura.yaz');
  const personel = tur === 'personel' || tur === 'sa_personel';
  const ac = (x: SatisTanim | 'yeni') => {
    setDuzen(x);
    setG(x === 'yeni' ? { kod: '', ad: '', telefon: '', eposta: '', aktif: true } : { kod: x.kod, ad: x.ad, telefon: x.telefon ?? '', eposta: x.eposta ?? '', aktif: x.aktif });
  };
  const sutunlar: IzgaraSutunu<SatisTanim>[] = [
    { ad: 'kod', baslik: 'Kodu', deger: (x) => x.kod, goster: (x) => <span className="kod">{x.kod}</span> },
    { ad: 'ad', baslik: personel ? 'Adı soyadı' : 'Açıklama', deger: (x) => x.ad, goster: (x) => <b>{x.ad}</b> },
    ...(personel ? [{ ad: 'telefon', baslik: 'Telefon', deger: (x: SatisTanim) => x.telefon }, { ad: 'eposta', baslik: 'E-posta', deger: (x: SatisTanim) => x.eposta }] : []),
  ];
  const iz = useListeIzgarasi<SatisTanim>({
    ad: `satistanim-${tur}`, satirlar: veri, sutunlar, kimlik: (x) => x.id, ac: yazabilir ? ac : undefined,
    aktif: { deger: (x) => x.aktif, pasifGoster: pasif, setPasifGoster: setPasif }, bosMetin: `Henüz ${bilgi.tekil.toLocaleLowerCase('tr')} tanımı yok.`,
  });
  useKisayollar({ Insert: yazabilir && (() => ac('yeni')), F4: yazabilir && !!iz.sec && (() => ac(iz.sec!)), F5: yenile });
  return (
    <>
      <SayfaSerit ikon={personel ? 'cariler' : 'not'} baslik={bilgi.ad} sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="satistanim.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni" kisayol="Ins" onClick={() => ac('yeni')} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && ac(iz.sec)} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <p className="ipucu panel-not">{bilgi.aciklama}</p>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
      <Pencere baslik={duzen === 'yeni' ? `Yeni ${bilgi.tekil.toLocaleLowerCase('tr')}` : bilgi.tekil} acik={!!duzen} kapat={() => setDuzen(undefined)}
        onKaydet={async () => {
          await api.satisTanimKaydet(firmaId, { tur, kod: g.kod, ad: g.ad, telefon: g.telefon || null, eposta: g.eposta || null, aktif: g.aktif }, duzen === 'yeni' ? undefined : duzen?.id);
          yenile();
        }}>
        <div className="izgara">
          <label>Kodu<input id="st-kod" required maxLength={20} value={g.kod} onChange={(e) => setG({ ...g, kod: e.target.value })} /></label>
          <label>{personel ? 'Adı soyadı' : 'Açıklama'}<input id="st-ad" required maxLength={100} value={g.ad} onChange={(e) => setG({ ...g, ad: e.target.value })} /></label>
          {personel && <>
            <label>Telefon<input value={g.telefon} onChange={(e) => setG({ ...g, telefon: e.target.value })} /></label>
            <label>E-posta<input type="email" value={g.eposta} onChange={(e) => setG({ ...g, eposta: e.target.value })} /></label>
          </>}
        </div>
        <label className="kutu"><input type="checkbox" checked={g.aktif} onChange={(e) => setG({ ...g, aktif: e.target.checked })} />Aktif</label>
      </Pencere>
    </>
  );
}

// ===================================================================== Satış faturaları raporu
export function SatisRaporu({ yon = 'satis' }: { yon?: Yon }) {
  const { api, firmaId } = useBaglam();
  const m = MODUL[yon];
  const ilk = `${bugun().slice(0, 7)}-01`;
  const [q, setQ] = useState<{ grup: SatisRaporGrubu; baslangic: string; bitis: string; evrakTuru: string }>({ grup: 'tur', baslangic: ilk, bitis: bugun(), evrakTuru: '' });
  const { veri, hata, yenile } = useVeri(() => api.satisRaporu(firmaId, { ...q, evrakTuru: q.evrakTuru || undefined, yon }), [firmaId, q.grup, q.baslangic, q.bitis, q.evrakTuru, yon]);
  const grupAdi = SATIS_RAPOR_GRUPLARI.find(([k]) => k === q.grup)![1].replace('Satış personeline', `${m.ad} personeline`);
  const anahtarYazi = (s: SatisRaporSatiri) => (q.grup === 'gun' ? tarih(s.anahtar) : s.anahtar);
  const sutunlar: IzgaraSutunu<SatisRaporSatiri>[] = [
    { ad: 'anahtar', baslik: grupAdi, deger: anahtarYazi, goster: (s) => <b>{anahtarYazi(s)}</b> },
    { ad: 'evrak', baslik: 'Evrak', s: true, deger: (s) => s.evrakSayisi },
    { ad: 'miktar', baslik: 'Miktar', s: true, deger: (s) => s.miktar, metin: (s) => miktar(s.miktar), goster: (s) => miktar(s.miktar) },
    { ad: 'satis', baslik: yon === 'alis' ? 'Alış' : 'Satış', s: true, deger: (s) => s.satis, metin: (s) => tl(s.satis), goster: (s) => tl(s.satis) },
    { ad: 'iade', baslik: 'İade', s: true, deger: (s) => s.iade, metin: (s) => tl(s.iade), goster: (s) => (s.iade ? <span className="eksi">{tl(s.iade)}</span> : '') },
    { ad: 'net', baslik: yon === 'alis' ? 'Net alış' : 'Net satış', s: true, deger: (s) => s.net, metin: (s) => tl(s.net), goster: (s) => <b>{tl(s.net)}</b> },
    { ad: 'kdv', baslik: 'KDV', s: true, deger: (s) => s.kdv, metin: (s) => tl(s.kdv), goster: (s) => tl(s.kdv) },
  ];
  const iz = useListeIzgarasi<SatisRaporSatiri>({
    ad: `${yon}rapor-${q.grup}`, satirlar: veri, sutunlar, kimlik: (s) => s.anahtar,
    altBilgi: (l) => <>{yon === 'alis' ? 'Alış' : 'Satış'} <b>{tl(l.reduce((t, s) => t + s.satis, 0))}</b> · İade <b>{tl(l.reduce((t, s) => t + s.iade, 0))}</b> · Net <b>{tl(l.reduce((t, s) => t + s.net, 0))}</b></>,
    bosMetin: 'Seçilen aralıkta satış yok.',
  });
  const toplam = (k: 'satis' | 'iade' | 'net') => veri?.reduce((t, s) => t + s[k], 0) ?? 0;
  return (
    <>
      <SayfaSerit ikon="rapor" baslik={`${m.ad} faturaları raporu`} sayi={`${iz.liste.length} satır`} />
      {veri && <OzetSerit ogeler={[
        { ikon: 'para', deger: tl(toplam('satis')), ad: `${yon === 'alis' ? 'alış' : 'satış'} (matrah)` },
        { ikon: 'transfer', deger: tl(toplam('iade')), ad: 'iade', uyari: toplam('iade') > 0 },
        { ikon: 'analiz', deger: tl(toplam('net')), ad: yon === 'alis' ? 'net alış' : 'net satış' },
      ]} />}
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="satisrapor.suzgec" baslik="Süzgeç">
          <div className="panel-form">
            <label>Gruplama<select id="sr-grup" value={q.grup} onChange={(e) => setQ({ ...q, grup: e.target.value as SatisRaporGrubu })}>
              {SATIS_RAPOR_GRUPLARI.map(([k, a]) => <option key={k} value={k}>{a}</option>)}
            </select></label>
            <label>Başlangıç<input type="date" value={q.baslangic} onChange={(e) => setQ({ ...q, baslangic: e.target.value })} /></label>
            <label>Bitiş<input type="date" value={q.bitis} onChange={(e) => setQ({ ...q, bitis: e.target.value })} /></label>
            <label>Evrak türü<select value={q.evrakTuru} onChange={(e) => setQ({ ...q, evrakTuru: e.target.value })}>
              <option value="">Tümü</option>
              {m.turler.map((t) => <option key={t.kod} value={t.kod}>{t.ad}</option>)}
            </select></label>
          </div>
        </IslemGrubu>
        <IslemGrubu anahtar="satisrapor.islem" baslik="İşlemler">
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
    </>
  );
}
