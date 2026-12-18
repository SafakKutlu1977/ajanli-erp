/**
 * İnsan kaynakları ekranları: İK tanımları, personel listesi ve kartı, şube çalışanları, organizasyon şeması,
 * izinler, izin kullanım durumu ve raporu, resmi tatiller, PDKS, yıllık izin tanımı, eğitim ve sınav listeleri.
 * Bordro ekranları Bordro.tsx içinde.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CIKIS_NEDENLERI, IK_TANIM_TURLERI, SGK_DURUMLARI, VARSAYILAN_IK_AYARI, bordroHesapla, ibanGecerliMi, kidemTavani, kidemYili, tcknGecerliMi, vardiyaDakika,
  type IkAyari, type IkTanimEk, type IkTanimTuru, type VardiyaEk,
} from '@erp/ortak';
import type { Egitim, EgitimGirdisi, IkTanim, Izin, IzinDurum, IzinGirdisi, PdksKaydi, Personel, PersonelGirdisi } from '../api/ikTipler';
import { useBaglam } from '../baglam';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { type IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, OzetSerit, SayfaSerit, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { onayla } from '../bilesenler/Onay';
import { Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';

export const IZIN_DURUMLARI: Record<IzinDurum, string> = { talep: 'Talep', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi' };
const dakikaYaz = (dk: number) => (dk ? `${Math.floor(dk / 60)} sa ${String(dk % 60).padStart(2, '0')} dk` : '');
const yilSecenekleri = () => { const y = Number(bugun().slice(0, 4)); return [y + 1, y, y - 1, y - 2]; };

// ===================================================================== İK tanımları
export function IkTanimlari({ tur }: { tur: IkTanimTuru }) {
  const { api, firmaId, izin } = useBaglam();
  const bilgi = IK_TANIM_TURLERI.find((x) => x.tur === tur)!;
  const [pasif, setPasif] = useState(false);
  const [duzen, setDuzen] = useState<IkTanim | 'yeni'>();
  const [g, setG] = useState<{ kod: string; ad: string; aktif: boolean; ek: IkTanimEk }>({ kod: '', ad: '', aktif: true, ek: {} });
  const { veri, hata, yenile } = useVeri(() => api.ikTanimlari(firmaId, tur), [firmaId, tur]);
  const yazabilir = izin('ik.yaz');
  const varsayilanEk = (): IkTanimEk => (tur === 'izin_turu' ? { ucretli: true, yillik: false } : tur === 'vardiya' ? { baslangic: '09:00', bitis: '18:00', mola: 60 }
    : tur === 'odeme_anahtari' ? { yon: 'ek_odeme', sgk: true, gv: true, dv: true } : {});
  const ac = (x: IkTanim | 'yeni') => { setDuzen(x); setG(x === 'yeni' ? { kod: '', ad: '', aktif: true, ek: varsayilanEk() } : { kod: x.kod, ad: x.ad, aktif: x.aktif, ek: { ...x.ek } }); };
  const evet = (b?: boolean) => (b ? 'Evet' : 'Hayır');
  const sutunlar: IzgaraSutunu<IkTanim>[] = [
    { ad: 'kod', baslik: 'Kodu', deger: (x) => x.kod, goster: (x) => <span className="kod">{x.kod}</span> },
    { ad: 'ad', baslik: 'Açıklama', deger: (x) => x.ad, goster: (x) => <b>{x.ad}</b> },
    ...(tur === 'izin_turu' ? [
      { ad: 'ucretli', baslik: 'Ücretli', deger: (x: IkTanim) => evet(x.ek.ucretli) },
      { ad: 'yillik', baslik: 'Yıllık izinden düşer', deger: (x: IkTanim) => evet(x.ek.yillik) },
    ] : []),
    ...(tur === 'vardiya' ? [
      { ad: 'bas', baslik: 'Başlangıç', deger: (x: IkTanim) => x.ek.baslangic }, { ad: 'bit', baslik: 'Bitiş', deger: (x: IkTanim) => x.ek.bitis },
      { ad: 'mola', baslik: 'Mola (dk)', s: true, deger: (x: IkTanim) => x.ek.mola },
      { ad: 'sure', baslik: 'Çalışma', s: true, deger: (x: IkTanim) => (x.ek.baslangic ? vardiyaDakika(x.ek as VardiyaEk) : 0), metin: (x: IkTanim) => dakikaYaz(x.ek.baslangic ? vardiyaDakika(x.ek as VardiyaEk) : 0) },
    ] as IzgaraSutunu<IkTanim>[] : []),
    ...(tur === 'odeme_anahtari' ? [
      { ad: 'yon', baslik: 'Türü', deger: (x: IkTanim) => (x.ek.yon === 'kesinti' ? 'Kesinti' : 'Ek ödeme') },
      { ad: 'sgk', baslik: 'SGK', deger: (x: IkTanim) => evet(x.ek.sgk) }, { ad: 'gv', baslik: 'Gelir vergisi', deger: (x: IkTanim) => evet(x.ek.gv) },
      { ad: 'dv', baslik: 'Damga vergisi', deger: (x: IkTanim) => evet(x.ek.dv) },
    ] : []),
    { ad: 'kullanim', baslik: 'Kullanım', s: true, deger: (x) => x.kullanim },
  ];
  const iz = useListeIzgarasi<IkTanim>({
    ad: `iktanim-${tur}`, satirlar: veri, sutunlar, kimlik: (x) => x.id, ac: yazabilir ? ac : undefined,
    aktif: { deger: (x) => x.aktif, pasifGoster: pasif, setPasifGoster: setPasif }, bosMetin: `Henüz ${bilgi.tekil.toLocaleLowerCase('tr')} tanımı yok.`,
  });
  useKisayollar({ Insert: yazabilir && (() => ac('yeni')), F4: yazabilir && !!iz.sec && (() => ac(iz.sec!)), F5: yenile });
  const ek = (k: keyof IkTanimEk, v: unknown) => setG((x) => ({ ...x, ek: { ...x.ek, [k]: v } }));
  const kutu = (k: 'ucretli' | 'yillik' | 'sgk' | 'gv' | 'dv', yazi: string, disabled = false) => (
    <label className="kutu"><input type="checkbox" disabled={disabled} checked={!!g.ek[k]} onChange={(e) => ek(k, e.target.checked)} />{yazi}</label>
  );
  return (
    <>
      <SayfaSerit ikon="etiket" baslik={bilgi.ad} sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="iktanim.islem" baslik="İşlemler">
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
        onKaydet={async () => { await api.ikTanimKaydet(firmaId, { tur, kod: g.kod, ad: g.ad, ek: g.ek, aktif: g.aktif }, duzen === 'yeni' ? undefined : duzen?.id); yenile(); }}>
        <div className="izgara">
          <label>Kodu<input id="ikt-kod" required maxLength={20} value={g.kod} onChange={(e) => setG({ ...g, kod: e.target.value })} /></label>
          <label>Açıklama<input id="ikt-ad" required maxLength={150} value={g.ad} onChange={(e) => setG({ ...g, ad: e.target.value })} /></label>
          {tur === 'vardiya' && <>
            <label>Başlangıç<input id="ikt-bas" type="time" required value={g.ek.baslangic ?? ''} onChange={(e) => ek('baslangic', e.target.value)} /></label>
            <label>Bitiş<input id="ikt-bit" type="time" required value={g.ek.bitis ?? ''} onChange={(e) => ek('bitis', e.target.value)} /></label>
            <label>Mola (dakika)<input id="ikt-mola" type="number" min={0} max={240} value={g.ek.mola ?? 0} onChange={(e) => ek('mola', Number(e.target.value))} /></label>
          </>}
          {tur === 'odeme_anahtari' && (
            <label>Türü
              <select id="ikt-yon" value={g.ek.yon ?? 'ek_odeme'} onChange={(e) => setG({ ...g, ek: e.target.value === 'kesinti' ? { yon: 'kesinti', sgk: false, gv: false, dv: false } : { yon: 'ek_odeme', sgk: true, gv: true, dv: true } })}>
                <option value="ek_odeme">Ek ödeme (brüte eklenir)</option><option value="kesinti">Kesinti (netten düşülür)</option>
              </select>
            </label>
          )}
        </div>
        {tur === 'izin_turu' && <div className="kutular">{kutu('ucretli', 'Ücretli izin (bordroda gün düşmez)')}{kutu('yillik', 'Yıllık izin hakkından düşer')}</div>}
        {tur === 'odeme_anahtari' && <div className="kutular">{kutu('sgk', 'SGK primine tabi', g.ek.yon === 'kesinti')}{kutu('gv', 'Gelir vergisine tabi', g.ek.yon === 'kesinti')}{kutu('dv', 'Damga vergisine tabi', g.ek.yon === 'kesinti')}</div>}
        <label className="kutu"><input type="checkbox" checked={g.aktif} onChange={(e) => setG({ ...g, aktif: e.target.checked })} />Aktif</label>
      </Pencere>
    </>
  );
}

// ===================================================================== Personel listesi
export function PersonelListesi({ gorunum }: { gorunum?: 'sube' | 'rapor' }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [pasif, setPasif] = useState(false);
  const [sube, setSube] = useState('');
  const { veri, hata, yenile } = useVeri(() => api.personeller(firmaId), [firmaId]);
  const subeler = useVeri(() => api.subeler(firmaId).catch(() => []), [firmaId]);
  const yazabilir = izin('ik.yaz');
  const bt = bugun();
  const sutunlar: IzgaraSutunu<Personel>[] = [
    ...(gorunum === 'sube' ? [{ ad: 'sube', baslik: 'Şube', deger: (p: Personel) => p.sube ?? '(Şube yok)', goster: (p: Personel) => <b>{p.sube ?? '(Şube yok)'}</b> }] : []),
    { ad: 'kod', baslik: 'Sicil no', deger: (p) => p.kod, goster: (p) => <span className="kod">{p.kod}</span> },
    { ad: 'adSoyad', baslik: 'Adı soyadı', deger: (p) => p.adSoyad, goster: (p) => <b>{p.adSoyad}</b> },
    { ad: 'tckn', baslik: 'TC kimlik no', deger: (p) => p.tckn },
    ...(gorunum !== 'sube' ? [{ ad: 'sube', baslik: 'Şube', deger: (p: Personel) => p.sube }] : []),
    { ad: 'departman', baslik: 'Departman', deger: (p) => p.departman },
    { ad: 'unvan', baslik: 'Ünvan', deger: (p) => p.unvan },
    { ad: 'bolum', baslik: 'Bölüm', deger: (p) => p.bolum },
    { ad: 'yonetici', baslik: 'Yöneticisi', deger: (p) => p.yonetici },
    { ad: 'vardiya', baslik: 'Vardiya', deger: (p) => p.vardiya },
    { ad: 'iseGiris', baslik: 'İşe giriş', deger: (p) => p.iseGiris, metin: (p) => tarih(p.iseGiris), goster: (p) => tarih(p.iseGiris) },
    { ad: 'kidem', baslik: 'Kıdem (yıl)', s: true, deger: (p) => kidemYili(p.iseGiris, p.cikisTarihi ?? bt) },
    { ad: 'cikis', baslik: 'Çıkış', deger: (p) => p.cikisTarihi ?? '', metin: (p) => (p.cikisTarihi ? tarih(p.cikisTarihi) : ''), goster: (p) => (p.cikisTarihi ? tarih(p.cikisTarihi) : '') },
    { ad: 'sgk', baslik: 'SGK durumu', deger: (p) => SGK_DURUMLARI[p.sgkDurumu] },
    { ad: 'ucret', baslik: 'Ücret', s: true, deger: (p) => p.ucret, metin: (p) => `${tl(p.ucret)} ${p.ucretTipi === 'net' ? 'net' : 'brüt'}`,
      goster: (p) => <>{tl(p.ucret)} <small>{p.ucretTipi === 'net' ? 'net' : 'brüt'}</small></> },
    { ad: 'telefon', baslik: 'Telefon', deger: (p) => p.telefon },
    { ad: 'eposta', baslik: 'E-posta', deger: (p) => p.eposta },
    { ad: 'yas', baslik: 'Yaş', s: true, deger: (p) => (p.dogumTarihi ? kidemYili(p.dogumTarihi, bt) : '') },
    { ad: 'cinsiyet', baslik: 'Cinsiyet', deger: (p) => (p.cinsiyet === 'K' ? 'Kadın' : p.cinsiyet === 'E' ? 'Erkek' : '') },
  ];
  const iz = useListeIzgarasi<Personel>({
    ad: `ikpersonel-${gorunum ?? 'liste'}`, satirlar: veri, sutunlar, kimlik: (p) => p.id, ac: (p) => git(`ik-personelkart-${p.id}`),
    gizli: gorunum === 'rapor' ? ['bolum', 'vardiya', 'telefon', 'eposta'] : ['tckn', 'bolum', 'vardiya', 'telefon', 'eposta', 'yas', 'cinsiyet', 'sgk', 'cikis'],
    aktif: { deger: (p) => p.aktif, pasifGoster: pasif, setPasifGoster: setPasif }, ekKosul: (p) => !sube || (p.subeId ?? '') === (sube === '-' ? '' : sube),
    altBilgi: (l) => <>Aylık ücret toplamı <b>{tl(l.reduce((t, p) => t + p.ucret, 0))}</b></>, bosMetin: 'Henüz personel kartı yok.',
  });
  useKisayollar({ Insert: yazabilir && (() => git('ik-personelkart-yeni')), F4: !!iz.sec && (() => git(`ik-personelkart-${iz.sec!.id}`)), F5: yenile });
  const aktifler = (veri ?? []).filter((p) => p.aktif);
  const dagilim = (k: 'departman' | 'sube') => [...aktifler.reduce((m, p) => m.set(p[k] ?? '(Yok)', (m.get(p[k] ?? '(Yok)') ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <SayfaSerit ikon={gorunum === 'sube' ? 'firma' : 'cariler'} baslik={gorunum === 'sube' ? 'Şube çalışanları listesi' : gorunum === 'rapor' ? 'Personel liste raporu' : 'Personel listesi'} sayi={`${iz.liste.length} kayıt`}>
        {gorunum === 'rapor' && <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>}
      </SayfaSerit>
      <OzetSerit ogeler={[
        { ikon: 'cariler', deger: aktifler.length, ad: 'aktif personel' },
        { ikon: 'firma', deger: new Set(aktifler.map((p) => p.subeId)).size, ad: 'şube' },
        { ikon: 'para', deger: tl(aktifler.reduce((t, p) => t + p.ucret, 0)), ad: 'aylık sözleşme ücreti' },
        { ikon: 'uyari', deger: aktifler.filter((p) => !p.tckn).length, ad: 'TC kimliği eksik', uyari: aktifler.some((p) => !p.tckn) },
      ]} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikpersonel.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni personel" kisayol="Ins" onClick={() => git('ik-personelkart-yeni')} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && git(`ik-personelkart-${iz.sec.id}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="ikpersonel.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="not" yazi="İzin listesi" onClick={() => git('ik-izinler')} />
          <Islem ikon="fatura" yazi="Bordro listesi" onClick={() => git('ik-bordrolar')} />
          <Islem ikon="yonetim" yazi="Organizasyon şeması" onClick={() => git('ik-organizasyon')} />
          <Islem ikon="aktarim" yazi="Bordro aktarımı" onClick={() => git('ik-bordroaktar')} />
        </IslemGrubu>
        {(gorunum === 'sube' || gorunum === 'rapor') && (
          <label className="panel-not">Şube
            <select id="ik-sube" value={sube} onChange={(e) => setSube(e.target.value)}>
              <option value="">Tümü</option><option value="-">(Şube yok)</option>
              {(subeler.veri ?? []).map((s) => <option key={s.id} value={s.id}>{s.kod} · {s.ad}</option>)}
            </select>
          </label>
        )}
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {gorunum === 'rapor' && veri && (
          <div className="ik-dagilim">
            {(['departman', 'sube'] as const).map((k) => (
              <AltPanel key={k} ikon="raporlar" baslik={k === 'departman' ? 'Departmanlara göre' : 'Şubelere göre'}>
                <table className="veri-izgara sik"><tbody>
                  {dagilim(k).map(([ad, n]) => <tr key={ad}><td>{ad}</td><td className="s">{n}</td><td className="ik-cubuk"><i style={{ width: `${(n / Math.max(1, aktifler.length)) * 100}%` }} /></td></tr>)}
                </tbody></table>
              </AltPanel>
            ))}
          </div>
        )}
        {!gorunum && iz.sec && (
          <AltPanel ikon="cariler" baslik={<>{iz.sec.kod} {iz.sec.adSoyad}</>}>
            <div className="form-kunye salt">
              {([['Departman', iz.sec.departman], ['Ünvan', iz.sec.unvan], ['Şube', iz.sec.sube], ['Yöneticisi', iz.sec.yonetici], ['İşe giriş', tarih(iz.sec.iseGiris)],
                ['Kıdem', `${kidemYili(iz.sec.iseGiris, iz.sec.cikisTarihi ?? bt)} yıl`], ['Telefon', iz.sec.telefon], ['E-posta', iz.sec.eposta]] as [string, ReactNode][])
                .filter(([, v]) => v).map(([a, v]) => <div key={a}><span>{a}</span><b>{v}</b></div>)}
            </div>
          </AltPanel>
        )}
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Personel kartı
type Sekme = 'genel' | 'ucret' | 'iletisim' | 'ekodeme' | 'izin' | 'notlar';
const bosPersonel = (): PersonelGirdisi => ({
  kod: '', ad: '', soyad: '', tckn: null, cinsiyet: null, dogumTarihi: null, medeniDurum: null, cocukSayisi: 0, telefon: null, eposta: null, adres: null, iban: null,
  subeId: null, departmanId: null, unvanId: null, bolumId: null, vardiyaId: null, yoneticiId: null, iseGiris: bugun(), cikisTarihi: null, cikisNedeni: null,
  ucretTipi: 'brut', ucret: 0, sgkDurumu: 'normal', engellilik: 0, tesvik: false, izinDevir: 0, ekOdemeler: [], notlar: null,
});
const girdiye = (p: Personel): PersonelGirdisi => {
  const { id: _i, adSoyad: _a, sube: _s, departman: _d, unvan: _u, bolum: _b, vardiya: _v, yonetici: _y, aktif: _ak, ...g } = p;
  return g;
};

export function PersonelKarti({ id }: { id?: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const yeni = !id;
  const yazabilir = izin('ik.yaz');
  const [g, setG] = useState<PersonelGirdisi>();
  const [ilk, setIlk] = useState('');
  const [hata, setHata] = useState<string>();
  const [bilgi, setBilgi] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const [sekme, setSekme] = useState<Sekme>('genel');
  const personeller = useVeri(() => api.personeller(firmaId), [firmaId]);
  const tanimlar = useVeri(() => api.ikTanimlari(firmaId), [firmaId]);
  const subeler = useVeri(() => api.subeler(firmaId).catch(() => []), [firmaId]);
  const durum = useVeri(() => (id ? api.izinDurumlari(firmaId) : Promise.resolve([])), [firmaId, id]);
  const izinler = useVeri(() => (id ? api.izinler(firmaId, { personelId: id }) : Promise.resolve([])), [firmaId, id]);
  const kayit = personeller.veri?.find((p) => p.id === id);
  const adRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (yeni) {
      if (!personeller.veri || g) return;
      const n = Math.max(0, ...personeller.veri.map((p) => Number(p.kod)).filter(Number.isFinite)) + 1;
      const x = { ...bosPersonel(), kod: String(n).padStart(4, '0') };
      setG(x); setIlk(JSON.stringify(x)); setTimeout(() => adRef.current?.focus(), 50);
    } else if (kayit && !g) { const x = girdiye(kayit); setG(x); setIlk(JSON.stringify(x)); }
  }, [yeni, kayit, personeller.veri, g]);

  const degisti = !!g && JSON.stringify(g) !== ilk;
  const set = <K extends keyof PersonelGirdisi>(k: K, v: PersonelGirdisi[K]) => setG((x) => x && { ...x, [k]: v });
  const tanimSec = (tur: IkTanimTuru) => (tanimlar.veri ?? []).filter((t) => t.tur === tur && (t.aktif || [g?.departmanId, g?.unvanId, g?.bolumId, g?.vardiyaId].includes(t.id)));
  const anahtarlar = tanimSec('odeme_anahtari');
  const tahmin = useMemo(() => {
    if (!g || !g.ucret) return undefined;
    try {
      return bordroHesapla({ donem: bugun().slice(0, 7), gun: 30, ucretTipi: g.ucretTipi, ucret: g.ucret, sgkDurumu: g.sgkDurumu, engellilik: g.engellilik, tesvik: g.tesvik,
        ekOdemeler: g.ekOdemeler.flatMap((e) => { const a = anahtarlar.find((x) => x.id === e.anahtarId); return a && a.ek.yon !== 'kesinti' ? [{ ad: a.ad, tutar: e.tutar, sgk: a.ek.sgk, gv: a.ek.gv, dv: a.ek.dv }] : []; }),
        kesintiler: g.ekOdemeler.flatMap((e) => { const a = anahtarlar.find((x) => x.id === e.anahtarId); return a?.ek.yon === 'kesinti' ? [{ ad: a.ad, tutar: e.tutar }] : []; }) });
    } catch { return undefined; }
  }, [g, anahtarlar]);

  const kaydet = async () => {
    if (!g || mesgul || !yazabilir) return;
    setHata(undefined); setBilgi(undefined); setMesgul(true);
    try {
      const p = await api.personelKaydet(firmaId, g, id);
      const x = girdiye(p); setG(x); setIlk(JSON.stringify(x));
      if (yeni) git(`ik-personelkart-${p.id}`); else { setBilgi('Kaydedildi.'); personeller.yenile(); }
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const vazgec = async () => {
    if (degisti && !(await onayla('Kaydedilmemiş değişiklikler kaybolacak. Çıkılsın mı?'))) return;
    git('ik-personel');
  };
  const sil = async () => {
    if (!id || !(await onayla(`${kayit?.adSoyad} silinsin mi? İzin ve PDKS kayıtları da silinir.`, { tehlike: true, evet: 'Sil' }))) return;
    try { await api.personelSil(firmaId, id); git('ik-personel'); } catch (e) { setHata(hataMesaji(e)); }
  };
  const k = useRef({ kaydet, vazgec });
  k.current = { kaydet, vazgec };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) { e.preventDefault(); k.current.kaydet(); }
      else if (e.key === 'Escape') { e.preventDefault(); k.current.vazgec(); }
    };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, []);

  if (!g) return <Durum hata={personeller.hata} yukleniyor />;
  if (!yeni && !kayit && personeller.veri) return <><button className="sade geri" onClick={() => git('ik-personel')}>← Personel listesi</button><Durum hata="Personel bulunamadı." yukleniyor={false} /></>;
  const kilitli = !yazabilir;
  const id_ = (s: string) => `pk-${s}`;
  const metin = (ad: keyof PersonelGirdisi, baslik: string, ek: { tip?: string; max?: number; sinif?: string; zorunlu?: boolean } = {}) => (
    <label className={`${ek.sinif ?? ''}${ek.zorunlu ? ' zorunlu' : ''}`}>{baslik}
      <input id={id_(ad)} type={ek.tip ?? 'text'} maxLength={ek.max} required={ek.zorunlu} disabled={kilitli} value={(g[ad] as string | null) ?? ''}
        onChange={(e) => set(ad, (e.target.value || (ek.zorunlu ? '' : null)) as never)} />
    </label>
  );
  const secim = (ad: 'departmanId' | 'unvanId' | 'bolumId' | 'vardiyaId', baslik: string, tur: IkTanimTuru) => (
    <label>{baslik}
      <select id={id_(ad)} disabled={kilitli} value={g[ad] ?? ''} onChange={(e) => set(ad, e.target.value || null)}>
        <option value="">—</option>{tanimSec(tur).map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}
      </select>
    </label>
  );
  const ds = durum.veri?.find((x) => x.personelId === id);
  const SEKMELER: { ad: Sekme; baslik: string; ikon: IkonAdi; sayi?: number }[] = [
    { ad: 'genel', baslik: 'Genel bilgiler', ikon: 'cariler' }, { ad: 'ucret', baslik: 'Ücret ve SGK', ikon: 'para' },
    { ad: 'iletisim', baslik: 'İletişim ve banka', ikon: 'eposta' }, { ad: 'ekodeme', baslik: 'Sabit ek ödeme / kesinti', ikon: 'arti', sayi: g.ekOdemeler.length },
    { ad: 'izin', baslik: 'İzinler', ikon: 'not', sayi: izinler.veri?.length }, { ad: 'notlar', baslik: 'Notlar', ikon: 'not' },
  ];
  const tc = g.tckn ?? '';
  return (
    <>
      <button className="sade geri" onClick={vazgec}>← Personel listesi</button>
      <div className="kart-duzen">
        <aside className="islemler" aria-label="İşlemler">
          <div className="islem-baslik">İşlemler</div>
          {yazabilir && <button className="ana" id="pk-kaydet" onClick={kaydet} disabled={mesgul}><Ikon ad="kaydet" /><span>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</span><kbd>F2</kbd></button>}
          <button onClick={vazgec}><Ikon ad="kapat" /><span>Vazgeç</span><kbd>Esc</kbd></button>
          {!yeni && yazabilir && <button className="tehlike" onClick={sil}><Ikon ad="sil" /><span>Sil</span></button>}
          <div className="islem-baslik ikinci">Yardımcı işlemler</div>
          {!yeni && <button onClick={() => git('ik-izinler')}><Ikon ad="not" /><span>İzin listesi</span></button>}
          {!yeni && <button onClick={() => git('ik-pdks')}><Ikon ad="hareket" /><span>PDKS kayıtları</span></button>}
          <button onClick={() => git('ik-bordrolar')}><Ikon ad="fatura" /><span>Bordro listesi</span></button>
        </aside>
        <div className="kart-govde">
          <section className="panel kart-ust">
            <div className="kart-kimlik">
              <span className="cari-logo" aria-hidden>{`${g.ad.slice(0, 1)}${g.soyad.slice(0, 1)}`.toLocaleUpperCase('tr') || <Ikon ad="cariler" boyut={26} />}</span>
              <div>
                <h1>{yeni ? 'Yeni personel' : `${g.ad} ${g.soyad}`}</h1>
                <div className="kart-rozetler">
                  {kayit?.unvan && <span className="etiket">{kayit.unvan}</span>}
                  {kayit?.departman && <span className="etiket">{kayit.departman}</span>}
                  {kayit && <span className={`etiket durum ${kayit.aktif ? 'yesil' : 'soluk'}`}>{kayit.aktif ? 'Çalışıyor' : 'Ayrıldı'}</span>}
                  {g.sgkDurumu !== 'normal' && <span className="etiket durum sari">{g.sgkDurumu === 'emekli' ? 'SGDP (emekli)' : 'Çırak'}</span>}
                  {ds && <span className="etiket">Kalan izin: {miktar(ds.kalan)} gün</span>}
                  {degisti && <span className="etiket durum sari">Kaydedilmedi</span>}
                </div>
              </div>
            </div>
            {bilgi && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
            {hata && <div className="hata" role="alert">{hata}</div>}
            <div className="kart-alanlar">
              {metin('kod', 'Sicil no', { max: 20, zorunlu: true })}
              <label className="zorunlu">Adı<input id="pk-ad" ref={adRef} required maxLength={60} disabled={kilitli} value={g.ad} onChange={(e) => set('ad', e.target.value)} /></label>
              {metin('soyad', 'Soyadı', { max: 60, zorunlu: true })}
              <label>TC kimlik no
                <input id="pk-tckn" inputMode="numeric" maxLength={11} disabled={kilitli} value={tc} onChange={(e) => set('tckn', e.target.value.replace(/\D/g, '') || null)} />
                {tc && !tcknGecerliMi(tc) && <small className="uyari-yazi">TC kimlik no geçersiz.</small>}
              </label>
              <label>Şube
                <select id="pk-sube" disabled={kilitli} value={g.subeId ?? ''} onChange={(e) => set('subeId', e.target.value || null)}>
                  <option value="">—</option>{(subeler.veri ?? []).map((s) => <option key={s.id} value={s.id}>{s.kod} · {s.ad}</option>)}
                </select>
              </label>
              {secim('departmanId', 'Departman', 'departman')}
              {secim('unvanId', 'Ünvan', 'unvan')}
              {metin('iseGiris', 'İşe giriş tarihi', { tip: 'date', zorunlu: true })}
            </div>
          </section>
          <div className="kart-sekmeler" role="tablist" aria-label="Personel kartı sekmeleri">
            {SEKMELER.map((s) => (
              <button key={s.ad} id={`pk-sekme-${s.ad}`} role="tab" aria-selected={sekme === s.ad} className={sekme === s.ad ? 'secili' : ''} onClick={() => setSekme(s.ad)}>
                <Ikon ad={s.ikon} boyut={18} />{s.baslik}{!!s.sayi && <span className="sayac">{s.sayi}</span>}
              </button>
            ))}
          </div>
          <section className="panel kart-icerik" role="tabpanel">
            {sekme === 'genel' && (
              <div className="cari-ayar">
                <div className="cari-sutun">
                  {secim('bolumId', 'Bölüm', 'bolum')}
                  {secim('vardiyaId', 'Vardiya', 'vardiya')}
                  <label>Yöneticisi
                    <select id="pk-yonetici" disabled={kilitli} value={g.yoneticiId ?? ''} onChange={(e) => set('yoneticiId', e.target.value || null)}>
                      <option value="">—</option>{(personeller.veri ?? []).filter((p) => p.id !== id && p.aktif).map((p) => <option key={p.id} value={p.id}>{p.adSoyad}{p.unvan ? ` · ${p.unvan}` : ''}</option>)}
                    </select>
                  </label>
                </div>
                <div className="cari-sutun">
                  {metin('dogumTarihi', 'Doğum tarihi', { tip: 'date' })}
                  <label>Cinsiyet<select id="pk-cinsiyet" disabled={kilitli} value={g.cinsiyet ?? ''} onChange={(e) => set('cinsiyet', (e.target.value || null) as 'E')}>
                    <option value="">—</option><option value="K">Kadın</option><option value="E">Erkek</option></select></label>
                  <label>Medeni durum<select id="pk-medeni" disabled={kilitli} value={g.medeniDurum ?? ''} onChange={(e) => set('medeniDurum', (e.target.value || null) as 'evli')}>
                    <option value="">—</option><option value="bekar">Bekâr</option><option value="evli">Evli</option></select></label>
                  <label>Çocuk sayısı<input id="pk-cocuk" type="number" min={0} max={20} disabled={kilitli} value={g.cocukSayisi} onChange={(e) => set('cocukSayisi', Number(e.target.value))} /></label>
                </div>
                <div className="cari-sutun">
                  <fieldset className="grup kucuk"><legend>İşten çıkış</legend>
                    {metin('cikisTarihi', 'Çıkış tarihi', { tip: 'date' })}
                    <label>Çıkış nedeni (SGK)
                      <select id="pk-cikisNedeni" disabled={kilitli || !g.cikisTarihi} value={g.cikisNedeni ?? ''} onChange={(e) => set('cikisNedeni', e.target.value || null)}>
                        <option value="">—</option>{CIKIS_NEDENLERI.map(([k2, a]) => <option key={k2} value={k2}>{k2} · {a}</option>)}
                      </select>
                    </label>
                    {g.cikisTarihi && <small className="ipucu">Kıdem tazminatı tavanı: {tl(kidemTavani(g.cikisTarihi))} · Kıdem {kidemYili(g.iseGiris, g.cikisTarihi)} yıl</small>}
                  </fieldset>
                </div>
              </div>
            )}
            {sekme === 'ucret' && (
              <div className="cari-ayar">
                <div className="cari-sutun">
                  <label className="zorunlu">Ücret tipi<select id="pk-ucretTipi" disabled={kilitli} value={g.ucretTipi} onChange={(e) => set('ucretTipi', e.target.value as 'brut')}>
                    <option value="brut">Brüt</option><option value="net">Net (brüt bordroda bulunur)</option></select></label>
                  <label className="zorunlu">Aylık ücret<input id="pk-ucret" type="number" step="0.01" min={0} disabled={kilitli} value={g.ucret} onChange={(e) => set('ucret', Number(e.target.value))} /></label>
                  <label>SGK durumu<select id="pk-sgk" disabled={kilitli} value={g.sgkDurumu} onChange={(e) => set('sgkDurumu', e.target.value as 'normal')}>
                    {Object.entries(SGK_DURUMLARI).map(([k2, a]) => <option key={k2} value={k2}>{a}</option>)}</select></label>
                  <label>Engellilik derecesi<select id="pk-engelli" disabled={kilitli} value={g.engellilik} onChange={(e) => set('engellilik', Number(e.target.value) as 0)}>
                    <option value={0}>Yok</option><option value={1}>1. derece (%80+)</option><option value={2}>2. derece (%60-79)</option><option value={3}>3. derece (%40-59)</option></select></label>
                  <label className="kutu"><input id="pk-tesvik" type="checkbox" disabled={kilitli || g.sgkDurumu !== 'normal'} checked={g.tesvik} onChange={(e) => set('tesvik', e.target.checked)} />5 puanlık SGK işveren teşviki</label>
                  <label>Devreden izin (gün)<input id="pk-devir" type="number" step="0.5" disabled={kilitli} value={g.izinDevir} onChange={(e) => set('izinDevir', Number(e.target.value))} /></label>
                </div>
                <div className="cari-sutun genis2">
                  {tahmin ? (
                    <table className="veri-izgara sik ik-tahmin"><caption>{bugun().slice(0, 7)} için tam ay tahmini bordro</caption><tbody>
                      {([['Brüt ücret', tahmin.brut], ['SGK işçi payı', -tahmin.sgkIsci], ['İşsizlik işçi payı', -tahmin.issizlikIsci], ['Gelir vergisi (istisna sonrası)', -tahmin.gelirVergisi],
                        ['Damga vergisi (istisna sonrası)', -tahmin.damgaVergisi], ['Net ücret', tahmin.net], ['Kesintiler', -tahmin.kesinti], ['Ödenecek', tahmin.odenecek],
                        ['SGK + işsizlik işveren payı', tahmin.sgkIsveren + tahmin.issizlikIsveren - tahmin.tesvikTutari], ['İşveren maliyeti', tahmin.maliyet]] as [string, number][])
                        .map(([a, v]) => <tr key={a} className={['Net ücret', 'Ödenecek', 'İşveren maliyeti'].includes(a) ? 'toplam' : ''}><td>{a}</td><td className="s">{tl(v)}</td></tr>)}
                    </tbody></table>
                  ) : <p className="ipucu">Ücret girildiğinde tahmini net ve işveren maliyeti burada görünür.</p>}
                </div>
              </div>
            )}
            {sekme === 'iletisim' && (
              <div className="cari-ayar">
                <div className="cari-sutun">{metin('telefon', 'Telefon', { max: 40 })}{metin('eposta', 'E-posta', { tip: 'email', max: 254 })}</div>
                <div className="cari-sutun">
                  <label>IBAN<input id="pk-iban" maxLength={34} disabled={kilitli} value={g.iban ?? ''} onChange={(e) => set('iban', e.target.value.toUpperCase() || null)} />
                    {g.iban && !ibanGecerliMi(g.iban) && <small className="uyari-yazi">IBAN geçersiz.</small>}</label>
                </div>
                <div className="cari-sutun"><label>Adres<textarea id="pk-adres" rows={4} maxLength={500} disabled={kilitli} value={g.adres ?? ''} onChange={(e) => set('adres', e.target.value || null)} /></label></div>
              </div>
            )}
            {sekme === 'ekodeme' && (
              <div>
                <p className="ipucu">Her ay bordroya kendiliğinden gelen ek ödeme ve kesintiler (yemek kartı, sabit prim, BES, icra…). Kalemler İK ödeme anahtarı listesinden seçilir.</p>
                <table className="veri-izgara sik"><thead><tr><th>Ödeme anahtarı</th><th>Türü</th><th className="s">Aylık tutar</th><th /></tr></thead><tbody>
                  {g.ekOdemeler.map((e, i) => {
                    const a = anahtarlar.find((x) => x.id === e.anahtarId);
                    return (
                      <tr key={i}>
                        <td><select aria-label="Ödeme anahtarı" disabled={kilitli} value={e.anahtarId} onChange={(ev) => set('ekOdemeler', g.ekOdemeler.map((x, j) => (j === i ? { ...x, anahtarId: ev.target.value } : x)))}>
                          {anahtarlar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</select></td>
                        <td>{a?.ek.yon === 'kesinti' ? 'Kesinti' : `Ek ödeme${a && !a.ek.sgk ? ' (SGK istisna)' : ''}`}</td>
                        <td className="s"><input aria-label="Tutar" type="number" step="0.01" min={0} disabled={kilitli} value={e.tutar} onChange={(ev) => set('ekOdemeler', g.ekOdemeler.map((x, j) => (j === i ? { ...x, tutar: Number(ev.target.value) } : x)))} /></td>
                        <td>{!kilitli && <button className="sade" aria-label="Satırı sil" onClick={() => set('ekOdemeler', g.ekOdemeler.filter((_, j) => j !== i))}><Ikon ad="sil" /></button>}</td>
                      </tr>
                    );
                  })}
                  {!g.ekOdemeler.length && <tr><td colSpan={4} className="bos">Sabit ek ödeme ya da kesinti yok.</td></tr>}
                </tbody></table>
                {!kilitli && anahtarlar.length > 0 && <button id="pk-ekodeme-ekle" onClick={() => set('ekOdemeler', [...g.ekOdemeler, { anahtarId: anahtarlar[0].id, tutar: 0 }])}><Ikon ad="arti" />Kalem ekle</button>}
              </div>
            )}
            {sekme === 'izin' && (
              <div>
                {ds ? (
                  <div className="form-kunye salt">
                    {([['Kıdem', `${ds.kidem} yıl`], ['Hak edilen (devir dahil)', `${miktar(ds.hakEdilen)} gün`], ['Kullanılan', `${miktar(ds.kullanilan)} gün`], ['Kalan', `${miktar(ds.kalan)} gün`],
                      ['Sonraki hak', ds.sonrakiHakTarihi ? `${tarih(ds.sonrakiHakTarihi)} · ${ds.sonrakiHakGun} gün` : '']] as [string, string][]).map(([a, v]) => <div key={a}><span>{a}</span><b>{v}</b></div>)}
                  </div>
                ) : <p className="ipucu">{yeni ? 'Kart kaydedildikten sonra izinler burada görünür.' : 'İzin durumu yükleniyor…'}</p>}
                <table className="veri-izgara sik"><thead><tr><th>İzin türü</th><th>Başlangıç</th><th>Bitiş</th><th className="s">Gün</th><th>Durum</th><th>Açıklama</th></tr></thead><tbody>
                  {(izinler.veri ?? []).map((i) => <tr key={i.id}><td>{i.izinTuru}</td><td>{tarih(i.baslangic)}</td><td>{tarih(i.bitis)}</td><td className="s">{miktar(i.gun)}</td><td>{IZIN_DURUMLARI[i.durum]}</td><td>{i.aciklama}</td></tr>)}
                  {!yeni && !izinler.veri?.length && <tr><td colSpan={6} className="bos">İzin kaydı yok.</td></tr>}
                </tbody></table>
              </div>
            )}
            {sekme === 'notlar' && <label>Notlar<textarea id="pk-notlar" rows={8} maxLength={2000} disabled={kilitli} value={g.notlar ?? ''} onChange={(e) => set('notlar', e.target.value || null)} /></label>}
          </section>
        </div>
      </div>
    </>
  );
}

// ===================================================================== Organizasyon şeması
export function OrganizasyonSemasi() {
  const { api, firmaId, git } = useBaglam();
  const [gorunum, setGorunum] = useState<'yonetici' | 'departman'>('yonetici');
  const { veri, hata } = useVeri(() => api.personeller(firmaId), [firmaId]);
  const aktif = (veri ?? []).filter((p) => p.aktif);
  const kart = (p: Personel) => (
    <button className="org-kart" onClick={() => git(`ik-personelkart-${p.id}`)}>
      <span className="org-harf">{`${p.ad[0]}${p.soyad[0]}`.toLocaleUpperCase('tr')}</span>
      <span><b>{p.adSoyad}</b><small>{[p.unvan, p.departman].filter(Boolean).join(' · ') || '—'}</small></span>
    </button>
  );
  const dal = (p: Personel, derinlik = 0): ReactNode => {
    const altlar = aktif.filter((x) => x.yoneticiId === p.id);
    return <li key={p.id}>{kart(p)}{altlar.length > 0 && derinlik < 20 && <ul>{altlar.map((x) => dal(x, derinlik + 1))}</ul>}</li>;
  };
  const kokler = aktif.filter((p) => !p.yoneticiId || !aktif.some((x) => x.id === p.yoneticiId));
  const departmanlar = [...new Set(aktif.map((p) => p.departman ?? '(Departman yok)'))].sort((a, b) => a.localeCompare(b, 'tr'));
  return (
    <>
      <SayfaSerit ikon="yonetim" baslik="Organizasyon şeması" sayi={`${aktif.length} aktif personel`}>
        <div className="secenek-dugmeler" role="group" aria-label="Görünüm">
          <button className={gorunum === 'yonetici' ? 'secili' : ''} onClick={() => setGorunum('yonetici')}>Yönetici hiyerarşisi</button>
          <button className={gorunum === 'departman' ? 'secili' : ''} onClick={() => setGorunum('departman')}>Departmanlara göre</button>
        </div>
        <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (gorunum === 'yonetici'
        ? <section className="panel org-sema"><ul className="org-agac">{kokler.map((p) => dal(p))}</ul>{!aktif.length && <p className="bos">Personel yok.</p>}</section>
        : <section className="org-departmanlar">{departmanlar.map((d) => (
          <div key={d} className="panel"><h2>{d} <small>{aktif.filter((p) => (p.departman ?? '(Departman yok)') === d).length}</small></h2>
            {aktif.filter((p) => (p.departman ?? '(Departman yok)') === d).map((p) => <div key={p.id}>{kart(p)}</div>)}</div>
        ))}</section>)}
      <p className="ipucu">Hiyerarşi personel kartındaki "Yöneticisi" alanından kurulur.</p>
    </>
  );
}

// ===================================================================== İzinler
export function IzinListesi() {
  const { api, firmaId, izin } = useBaglam();
  const [yil, setYil] = useState(Number(bugun().slice(0, 4)));
  const [duzen, setDuzen] = useState<Izin | 'yeni'>();
  const bosG = (): IzinGirdisi => ({ personelId: '', izinTuruId: '', baslangic: bugun(), bitis: bugun(), durum: 'onaylandi', aciklama: '' });
  const [g, setG] = useState<IzinGirdisi>(bosG);
  const { veri, hata, yenile } = useVeri(() => api.izinler(firmaId, { yil }), [firmaId, yil]);
  const personeller = useVeri(() => api.personeller(firmaId), [firmaId]);
  const turler = useVeri(() => api.ikTanimlari(firmaId, 'izin_turu'), [firmaId]);
  const yazabilir = izin('ik.yaz');
  const ac = (x: Izin | 'yeni') => {
    setDuzen(x);
    setG(x === 'yeni' ? { ...bosG(), izinTuruId: turler.veri?.find((t) => t.aktif)?.id ?? '' }
      : { personelId: x.personelId, izinTuruId: x.izinTuruId, baslangic: x.baslangic, bitis: x.bitis, durum: x.durum, aciklama: x.aciklama ?? '' });
  };
  const sutunlar: IzgaraSutunu<Izin>[] = [
    { ad: 'personel', baslik: 'Personel', deger: (i) => i.adSoyad, goster: (i) => <b>{i.adSoyad}</b> },
    { ad: 'departman', baslik: 'Departman', deger: (i) => i.departman },
    { ad: 'tur', baslik: 'İzin türü', deger: (i) => i.izinTuru },
    { ad: 'bas', baslik: 'Başlangıç', deger: (i) => i.baslangic, metin: (i) => tarih(i.baslangic), goster: (i) => tarih(i.baslangic) },
    { ad: 'bit', baslik: 'Bitiş', deger: (i) => i.bitis, metin: (i) => tarih(i.bitis), goster: (i) => tarih(i.bitis) },
    { ad: 'gun', baslik: 'Gün', s: true, deger: (i) => i.gun, metin: (i) => miktar(i.gun) },
    { ad: 'ucretli', baslik: 'Ücretli', deger: (i) => (i.ucretli ? 'Evet' : 'Hayır') },
    { ad: 'durum', baslik: 'Durum', deger: (i) => IZIN_DURUMLARI[i.durum], goster: (i) => <span className={`etiket durum ${i.durum === 'onaylandi' ? 'yesil' : i.durum === 'talep' ? 'sari' : 'soluk'}`}>{IZIN_DURUMLARI[i.durum]}</span> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (i) => i.aciklama },
  ];
  const iz = useListeIzgarasi<Izin>({ ad: 'ikizin', satirlar: veri, sutunlar, kimlik: (i) => i.id, ac: yazabilir ? ac : undefined, bosMetin: `${yil} yılında izin kaydı yok.`,
    altBilgi: (l) => <>Toplam <b>{miktar(l.filter((i) => i.durum === 'onaylandi').reduce((t, i) => t + i.gun, 0))}</b> gün (onaylı)</> });
  const durumDegistir = async (d: IzinDurum) => {
    const i = iz.sec; if (!i) return;
    try { await api.izinKaydet(firmaId, { personelId: i.personelId, izinTuruId: i.izinTuruId, baslangic: i.baslangic, bitis: i.bitis, durum: d, aciklama: i.aciklama }, i.id); yenile(); }
    catch (e) { alert(hataMesaji(e)); }
  };
  const sil = async () => {
    const i = iz.sec;
    if (!i || !(await onayla(`${i.adSoyad} için ${tarih(i.baslangic)} izni silinsin mi?`, { tehlike: true, evet: 'Sil' }))) return;
    await api.izinSil(firmaId, i.id); yenile();
  };
  useKisayollar({ Insert: yazabilir && (() => ac('yeni')), F4: yazabilir && !!iz.sec && (() => ac(iz.sec!)), F5: yenile, 'Ctrl+Delete': yazabilir && !!iz.sec && sil });
  const talepler = (veri ?? []).filter((i) => i.durum === 'talep').length;
  return (
    <>
      <SayfaSerit ikon="not" baslik="Personel izin listesi" sayi={`${iz.liste.length} kayıt`}>
        <label className="satir-ici">Yıl<select id="izin-yil" value={yil} onChange={(e) => setYil(Number(e.target.value))}>{yilSecenekleri().map((y) => <option key={y}>{y}</option>)}</select></label>
      </SayfaSerit>
      <OzetSerit ogeler={[
        { ikon: 'not', deger: (veri ?? []).length, ad: 'izin kaydı' },
        { ikon: 'uyari', deger: talepler, ad: 'onay bekleyen talep', uyari: talepler > 0 },
        { ikon: 'onay', deger: miktar((veri ?? []).filter((i) => i.durum === 'onaylandi' && i.yillik).reduce((t, i) => t + i.gun, 0)), ad: 'gün yıllık izin kullanıldı' },
      ]} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikizin.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni izin" kisayol="Ins" onClick={() => ac('yeni')} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && ac(iz.sec)} />}
          {yazabilir && <Islem ikon="onay" yazi="Onayla" disabled={!iz.sec || iz.sec.durum === 'onaylandi'} onClick={() => durumDegistir('onaylandi')} />}
          {yazabilir && <Islem ikon="kapat" yazi="Reddet" disabled={!iz.sec || iz.sec.durum === 'reddedildi'} onClick={() => durumDegistir('reddedildi')} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="ikizin.sil" baslik="Silme işlemleri"><Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!iz.sec} onClick={sil} /></IslemGrubu>}
        <p className="ipucu panel-not">İzin günü pazar ve resmi tatiller düşülerek hesaplanır; arife günleri yarım sayılır. Ücretsiz izin ve rapor günleri bordroda çalışılan günden düşer.</p>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
      <Pencere baslik={duzen === 'yeni' ? 'Yeni izin' : 'İzin'} acik={!!duzen} kapat={() => setDuzen(undefined)}
        onKaydet={async () => { await api.izinKaydet(firmaId, g, duzen === 'yeni' ? undefined : duzen?.id); yenile(); }}>
        <div className="izgara">
          <label>Personel<select id="izin-personel" required value={g.personelId} onChange={(e) => setG({ ...g, personelId: e.target.value })}>
            <option value="">Seçin</option>{(personeller.veri ?? []).filter((p) => p.aktif || p.id === g.personelId).map((p) => <option key={p.id} value={p.id}>{p.kod} · {p.adSoyad}</option>)}</select></label>
          <label>İzin türü<select id="izin-tur" required value={g.izinTuruId} onChange={(e) => setG({ ...g, izinTuruId: e.target.value })}>
            <option value="">Seçin</option>{(turler.veri ?? []).filter((t) => t.aktif || t.id === g.izinTuruId).map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</select></label>
          <label>Başlangıç<input id="izin-bas" type="date" required value={g.baslangic} onChange={(e) => setG({ ...g, baslangic: e.target.value, bitis: g.bitis < e.target.value ? e.target.value : g.bitis })} /></label>
          <label>Bitiş<input id="izin-bit" type="date" required min={g.baslangic} value={g.bitis} onChange={(e) => setG({ ...g, bitis: e.target.value })} /></label>
          <label>Durum<select id="izin-durum" value={g.durum} onChange={(e) => setG({ ...g, durum: e.target.value as IzinDurum })}>
            {Object.entries(IZIN_DURUMLARI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Açıklama<input id="izin-aciklama" maxLength={500} value={g.aciklama ?? ''} onChange={(e) => setG({ ...g, aciklama: e.target.value })} /></label>
        </div>
      </Pencere>
    </>
  );
}

export function IzinDurumlari() {
  const { api, firmaId, git } = useBaglam();
  const [t, setT] = useState(bugun());
  const { veri, hata, yenile } = useVeri(() => api.izinDurumlari(firmaId, t), [firmaId, t]);
  const sutunlar: IzgaraSutunu<NonNullable<typeof veri>[number]>[] = [
    { ad: 'kod', baslik: 'Sicil', deger: (x) => x.kod, goster: (x) => <span className="kod">{x.kod}</span> },
    { ad: 'adSoyad', baslik: 'Adı soyadı', deger: (x) => x.adSoyad, goster: (x) => <b>{x.adSoyad}</b> },
    { ad: 'departman', baslik: 'Departman', deger: (x) => x.departman },
    { ad: 'iseGiris', baslik: 'İşe giriş', deger: (x) => x.iseGiris, metin: (x) => tarih(x.iseGiris), goster: (x) => tarih(x.iseGiris) },
    { ad: 'kidem', baslik: 'Kıdem', s: true, deger: (x) => x.kidem },
    { ad: 'devir', baslik: 'Devir', s: true, deger: (x) => x.devir, metin: (x) => miktar(x.devir) },
    { ad: 'hak', baslik: 'Hak edilen', s: true, deger: (x) => x.hakEdilen, metin: (x) => miktar(x.hakEdilen) },
    { ad: 'kul', baslik: 'Kullanılan', s: true, deger: (x) => x.kullanilan, metin: (x) => miktar(x.kullanilan) },
    { ad: 'kalan', baslik: 'Kalan', s: true, deger: (x) => x.kalan, metin: (x) => miktar(x.kalan), goster: (x) => <b className={x.kalan < 0 ? 'eksi' : ''}>{miktar(x.kalan)}</b> },
    { ad: 'sonraki', baslik: 'Sonraki hak', deger: (x) => x.sonrakiHakTarihi, metin: (x) => (x.sonrakiHakTarihi ? `${tarih(x.sonrakiHakTarihi)} (+${x.sonrakiHakGun})` : '') },
  ];
  const iz = useListeIzgarasi({ ad: 'ikizindurum', satirlar: veri, sutunlar, kimlik: (x) => x.personelId, ac: (x) => git(`ik-personelkart-${x.personelId}`),
    altBilgi: (l) => <>Toplam kalan <b>{miktar(l.reduce((s, x) => s + x.kalan, 0))}</b> gün</> });
  useKisayollar({ F5: yenile });
  return (
    <>
      <SayfaSerit ikon="onay" baslik="Personel izin kullanım durumları" sayi={`${iz.liste.length} personel`}>
        <label className="satir-ici">Tarih<input id="izindurum-tarih" type="date" value={t} onChange={(e) => setT(e.target.value || bugun())} /></label>
        <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && iz.izgara}
      <p className="ipucu">Yıllık izin hakkı İş Kanunu 53. maddeye göre kıdem yılı dolduğunda doğar: 1-5 yıl 14, 5-15 yıl 20, 15 yıl ve üstü 26 gün; 18 yaş altı ve 50 yaş üstüne en az 20 gün. Kademeler "Yıllık izin tanımı"ndan değiştirilebilir.</p>
    </>
  );
}

export function IzinRaporu() {
  const { api, firmaId } = useBaglam();
  const [yil, setYil] = useState(Number(bugun().slice(0, 4)));
  const { veri, hata } = useVeri(() => api.izinler(firmaId, { yil }), [firmaId, yil]);
  const onayli = (veri ?? []).filter((i) => i.durum === 'onaylandi');
  const turler = [...new Set(onayli.map((i) => i.izinTuru))].sort((a, b) => a.localeCompare(b, 'tr'));
  const kisiler = [...new Map(onayli.map((i) => [i.personelId, i])).values()].sort((a, b) => a.adSoyad.localeCompare(b.adSoyad, 'tr'));
  const top = (pid: string | null, tur: string | null) => onayli.filter((i) => (!pid || i.personelId === pid) && (!tur || i.izinTuru === tur)).reduce((t, i) => t + i.gun, 0);
  return (
    <>
      <SayfaSerit ikon="rapor" baslik="Personel izin kullanım raporu" sayi={`${yil}`}>
        <label className="satir-ici">Yıl<select id="izinrapor-yil" value={yil} onChange={(e) => setYil(Number(e.target.value))}>{yilSecenekleri().map((y) => <option key={y}>{y}</option>)}</select></label>
        <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <section className="panel"><div className="scroll"><table className="veri-izgara sik">
          <thead><tr><th>Personel</th><th>Departman</th>{turler.map((t) => <th key={t} className="s">{t}</th>)}<th className="s">Toplam</th></tr></thead>
          <tbody>
            {kisiler.map((k) => <tr key={k.personelId}><td><b>{k.adSoyad}</b></td><td>{k.departman}</td>{turler.map((t) => <td key={t} className="s">{miktar(top(k.personelId, t)) || ''}</td>)}<td className="s"><b>{miktar(top(k.personelId, null))}</b></td></tr>)}
            {!kisiler.length && <tr><td colSpan={turler.length + 3} className="bos">{yil} yılında onaylı izin yok.</td></tr>}
          </tbody>
          {kisiler.length > 0 && <tfoot><tr><td colSpan={2}>Toplam (gün)</td>{turler.map((t) => <td key={t} className="s">{miktar(top(null, t))}</td>)}<td className="s">{miktar(top(null, null))}</td></tr></tfoot>}
        </table></div></section>
      )}
    </>
  );
}

// ===================================================================== Resmi tatiller
export function ResmiTatiller() {
  const { api, firmaId, izin } = useBaglam();
  const [yil, setYil] = useState(Number(bugun().slice(0, 4)));
  const [duzen, setDuzen] = useState<{ id?: string; tarih: string; ad: string; yarim: boolean }>();
  const [mesaj, setMesaj] = useState<string>();
  const { veri, hata, yenile } = useVeri(() => api.resmiTatiller(firmaId, yil), [firmaId, yil]);
  const yazabilir = izin('ik.yaz');
  type T = NonNullable<typeof veri>[number];
  const gunAdi = (t: string) => new Date(`${t}T00:00:00`).toLocaleDateString('tr-TR', { weekday: 'long' });
  const sutunlar: IzgaraSutunu<T>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (x) => x.tarih, metin: (x) => tarih(x.tarih), goster: (x) => <b>{tarih(x.tarih)}</b> },
    { ad: 'gun', baslik: 'Gün', deger: (x) => gunAdi(x.tarih) },
    { ad: 'ad', baslik: 'Açıklama', deger: (x) => x.ad },
    { ad: 'yarim', baslik: 'Süre', deger: (x) => (x.yarim ? 'Yarım gün (13:00\'ten sonra)' : 'Tam gün') },
  ];
  const iz = useListeIzgarasi<T>({ ad: 'iktatil', satirlar: veri, sutunlar, kimlik: (x) => x.id, ac: yazabilir ? (x) => setDuzen(x) : undefined,
    bosMetin: `${yil} için firmaya özel tatil listesi yok; izin hesabında yasal tatiller kullanılır. "Yasal tatilleri yükle" ile listeyi oluşturabilirsiniz.` });
  const yukle = async () => { try { const r = await api.resmiTatilleriYukle(firmaId, yil); setMesaj(`${r.eklenen} tatil eklendi.`); yenile(); } catch (e) { setMesaj(hataMesaji(e)); } };
  const sil = async () => { const x = iz.sec; if (!x || !(await onayla(`${tarih(x.tarih)} ${x.ad} silinsin mi?`, { tehlike: true, evet: 'Sil' }))) return; await api.resmiTatilSil(firmaId, x.id); yenile(); };
  useKisayollar({ Insert: yazabilir && (() => setDuzen({ tarih: `${yil}-01-01`, ad: '', yarim: false })), F5: yenile });
  return (
    <>
      <SayfaSerit ikon="not" baslik="Resmi tatil günleri listesi" sayi={`${iz.liste.length} gün`}>
        <label className="satir-ici">Yıl<select id="tatil-yil" value={yil} onChange={(e) => setYil(Number(e.target.value))}>{yilSecenekleri().map((y) => <option key={y}>{y}</option>)}</select></label>
      </SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="iktatil.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="aktarim" yazi="Yasal tatilleri yükle" onClick={yukle} />}
          {yazabilir && <Islem ikon="arti" yazi="Yeni tatil" kisayol="Ins" onClick={() => setDuzen({ tarih: `${yil}-01-01`, ad: '', yarim: false })} />}
          {yazabilir && <Islem ikon="sil" yazi="Sil" tehlike disabled={!iz.sec} onClick={sil} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {mesaj && <p className="basari panel-not">{mesaj}</p>}
        <p className="ipucu panel-not">Ramazan ve Kurban bayramı tarihleri Diyanet takvimine göre yüklenir. İdari izin gibi firmaya özel günleri de ekleyebilirsiniz.</p>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
      </ListeDuzeni>
      <Pencere baslik={duzen?.id ? 'Tatil' : 'Yeni tatil'} acik={!!duzen} kapat={() => setDuzen(undefined)}
        onKaydet={async () => { await api.resmiTatilKaydet(firmaId, { tarih: duzen!.tarih, ad: duzen!.ad, yarim: duzen!.yarim }, duzen!.id); yenile(); }}>
        {duzen && <>
          <div className="izgara">
            <label>Tarih<input id="tatil-tarih" type="date" required value={duzen.tarih} onChange={(e) => setDuzen({ ...duzen, tarih: e.target.value })} /></label>
            <label>Açıklama<input id="tatil-ad" required maxLength={150} value={duzen.ad} onChange={(e) => setDuzen({ ...duzen, ad: e.target.value })} /></label>
          </div>
          <label className="kutu"><input type="checkbox" checked={duzen.yarim} onChange={(e) => setDuzen({ ...duzen, yarim: e.target.checked })} />Yarım gün (arife)</label>
        </>}
      </Pencere>
    </>
  );
}

// ===================================================================== PDKS
export function PdksListesi() {
  const { api, firmaId, izin } = useBaglam();
  const [aralik, setAralik] = useState({ baslangic: `${bugun().slice(0, 7)}-01`, bitis: bugun() });
  const [duzen, setDuzen] = useState<PdksKaydi | 'yeni'>();
  const [g, setG] = useState({ personelId: '', tarih: bugun(), giris: '09:00', cikis: '18:00', vardiyaId: '', aciklama: '' });
  const { veri, hata, yenile } = useVeri(() => api.pdksKayitlari(firmaId, aralik), [firmaId, aralik.baslangic, aralik.bitis]);
  const personeller = useVeri(() => api.personeller(firmaId), [firmaId]);
  const vardiyalar = useVeri(() => api.ikTanimlari(firmaId, 'vardiya'), [firmaId]);
  const yazabilir = izin('ik.yaz');
  const ac = (x: PdksKaydi | 'yeni') => {
    setDuzen(x);
    setG(x === 'yeni' ? { personelId: '', tarih: bugun(), giris: '09:00', cikis: '18:00', vardiyaId: '', aciklama: '' }
      : { personelId: x.personelId, tarih: x.tarih, giris: x.giris, cikis: x.cikis, vardiyaId: x.vardiyaId ?? '', aciklama: x.aciklama ?? '' });
  };
  const sutunlar: IzgaraSutunu<PdksKaydi>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (k) => k.tarih, metin: (k) => tarih(k.tarih), goster: (k) => tarih(k.tarih) },
    { ad: 'personel', baslik: 'Personel', deger: (k) => k.adSoyad, goster: (k) => <b>{k.adSoyad}</b> },
    { ad: 'vardiya', baslik: 'Vardiya', deger: (k) => k.vardiya },
    { ad: 'giris', baslik: 'Giriş', deger: (k) => k.giris, goster: (k) => <span className={k.gecKalma ? 'eksi' : ''}>{k.giris}</span> },
    { ad: 'cikis', baslik: 'Çıkış', deger: (k) => k.cikis },
    { ad: 'calisma', baslik: 'Çalışma', s: true, deger: (k) => k.calisma, metin: (k) => dakikaYaz(k.calisma) },
    { ad: 'gec', baslik: 'Geç kalma', s: true, deger: (k) => k.gecKalma, metin: (k) => dakikaYaz(k.gecKalma), goster: (k) => <span className="eksi">{dakikaYaz(k.gecKalma)}</span> },
    { ad: 'erken', baslik: 'Erken çıkış', s: true, deger: (k) => k.erkenCikis, metin: (k) => dakikaYaz(k.erkenCikis) },
    { ad: 'fm', baslik: 'Fazla mesai', s: true, deger: (k) => k.fazlaMesai, metin: (k) => dakikaYaz(k.fazlaMesai), goster: (k) => <b>{dakikaYaz(k.fazlaMesai)}</b> },
    { ad: 'kaynak', baslik: 'Kaynak', deger: (k) => ({ elle: 'Elle', cihaz: 'Kart okuyucu', aktarim: 'Aktarım' })[k.kaynak] },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (k) => k.aciklama },
  ];
  const iz = useListeIzgarasi<PdksKaydi>({ ad: 'ikpdks', satirlar: veri, sutunlar, kimlik: (k) => k.id, ac: yazabilir ? ac : undefined, bosMetin: 'Seçilen aralıkta giriş-çıkış kaydı yok.',
    altBilgi: (l) => <>Çalışma <b>{dakikaYaz(l.reduce((t, k) => t + k.calisma, 0))}</b> · Fazla mesai <b>{dakikaYaz(l.reduce((t, k) => t + k.fazlaMesai, 0))}</b></> });
  const sil = async () => { const k = iz.sec; if (!k || !(await onayla(`${k.adSoyad} ${tarih(k.tarih)} kaydı silinsin mi?`, { tehlike: true, evet: 'Sil' }))) return; await api.pdksSil(firmaId, k.id); yenile(); };
  useKisayollar({ Insert: yazabilir && (() => ac('yeni')), F4: yazabilir && !!iz.sec && (() => ac(iz.sec!)), F5: yenile, 'Ctrl+Delete': yazabilir && !!iz.sec && sil });
  const ozet = useMemo(() => {
    const m = new Map<string, { ad: string; gun: number; calisma: number; fm: number; gec: number }>();
    for (const k of veri ?? []) { const x = m.get(k.personelId) ?? { ad: k.adSoyad, gun: 0, calisma: 0, fm: 0, gec: 0 }; x.gun++; x.calisma += k.calisma; x.fm += k.fazlaMesai; x.gec += k.gecKalma; m.set(k.personelId, x); }
    return [...m.values()].sort((a, b) => a.ad.localeCompare(b.ad, 'tr'));
  }, [veri]);
  return (
    <>
      <SayfaSerit ikon="hareket" baslik="PDKS giriş çıkış listesi" sayi={`${iz.liste.length} kayıt`}>
        <label className="satir-ici">Başlangıç<input id="pdks-bas" type="date" value={aralik.baslangic} onChange={(e) => setAralik({ ...aralik, baslangic: e.target.value })} /></label>
        <label className="satir-ici">Bitiş<input id="pdks-bit" type="date" value={aralik.bitis} onChange={(e) => setAralik({ ...aralik, bitis: e.target.value })} /></label>
      </SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikpdks.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni kayıt" kisayol="Ins" onClick={() => ac('yeni')} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && ac(iz.sec)} />}
          {yazabilir && <Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!iz.sec} onClick={sil} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <p className="ipucu panel-not">Geç kalma ve fazla mesai personelin (ya da kayıttaki) vardiyasına göre hesaplanır. Ayın fazla mesaisi bordroya yarım saatlik dilimlerle kendiliğinden gelir.</p>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {ozet.length > 0 && (
          <AltPanel ikon="raporlar" baslik="Personel özeti">
            <table className="veri-izgara sik"><thead><tr><th>Personel</th><th className="s">Gün</th><th className="s">Çalışma</th><th className="s">Fazla mesai</th><th className="s">Geç kalma</th></tr></thead>
              <tbody>{ozet.map((x) => <tr key={x.ad}><td>{x.ad}</td><td className="s">{x.gun}</td><td className="s">{dakikaYaz(x.calisma)}</td><td className="s">{dakikaYaz(x.fm)}</td><td className="s">{dakikaYaz(x.gec)}</td></tr>)}</tbody></table>
          </AltPanel>
        )}
      </ListeDuzeni>
      <Pencere baslik={duzen === 'yeni' ? 'Yeni giriş-çıkış' : 'Giriş-çıkış'} acik={!!duzen} kapat={() => setDuzen(undefined)}
        onKaydet={async () => { await api.pdksKaydet(firmaId, { ...g, vardiyaId: g.vardiyaId || null, aciklama: g.aciklama || null }, duzen === 'yeni' ? undefined : duzen?.id); yenile(); }}>
        <div className="izgara">
          <label>Personel<select id="pdks-personel" required value={g.personelId} onChange={(e) => setG({ ...g, personelId: e.target.value })}>
            <option value="">Seçin</option>{(personeller.veri ?? []).filter((p) => p.aktif || p.id === g.personelId).map((p) => <option key={p.id} value={p.id}>{p.kod} · {p.adSoyad}</option>)}</select></label>
          <label>Tarih<input id="pdks-tarih" type="date" required value={g.tarih} onChange={(e) => setG({ ...g, tarih: e.target.value })} /></label>
          <label>Giriş<input id="pdks-giris" type="time" required value={g.giris} onChange={(e) => setG({ ...g, giris: e.target.value })} /></label>
          <label>Çıkış<input id="pdks-cikis" type="time" required value={g.cikis} onChange={(e) => setG({ ...g, cikis: e.target.value })} /></label>
          <label>Vardiya<select id="pdks-vardiya" value={g.vardiyaId} onChange={(e) => setG({ ...g, vardiyaId: e.target.value })}>
            <option value="">Personelin vardiyası</option>{(vardiyalar.veri ?? []).map((v) => <option key={v.id} value={v.id}>{v.ad} ({v.ek.baslangic}–{v.ek.bitis})</option>)}</select></label>
          <label>Açıklama<input id="pdks-aciklama" maxLength={250} value={g.aciklama} onChange={(e) => setG({ ...g, aciklama: e.target.value })} /></label>
        </div>
      </Pencere>
    </>
  );
}

// ===================================================================== Yıllık izin tanımı
export function YillikIzinTanimi() {
  const { api, firmaId, izin } = useBaglam();
  const [a, setA] = useState<IkAyari>();
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  useEffect(() => { api.ikAyari(firmaId).then(setA, (e) => setMesaj({ hata: true, metin: hataMesaji(e) })); }, [api, firmaId]);
  const yazabilir = izin('ik.yaz');
  const kaydet = async () => {
    if (!a) return;
    try { setA(await api.ikAyariKaydet(firmaId, a)); setMesaj({ metin: 'Kaydedildi.' }); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ F2: yazabilir && kaydet });
  if (!a) return <Durum hata={mesaj?.hata ? mesaj.metin : undefined} yukleniyor />;
  return (
    <>
      <SayfaSerit ikon="ayarlar" baslik="Yıllık izin tanımı">
        {yazabilir && <button className="ana" id="yillikizin-kaydet" onClick={kaydet}><Ikon ad="kaydet" />Kaydet <kbd>F2</kbd></button>}
        <button onClick={() => setA(structuredClone(VARSAYILAN_IK_AYARI))}><Ikon ad="yenile" />Yasal varsayılanlar</button>
      </SayfaSerit>
      {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{mesaj.metin}</div>}
      <section className="panel ik-ayar">
        <h2>Kıdeme göre yıllık izin</h2>
        <table className="veri-izgara sik"><thead><tr><th>Kıdem yılından itibaren</th><th>İzin günü</th><th /></tr></thead><tbody>
          {a.yillikIzin.map((k, i) => (
            <tr key={i}>
              <td><input aria-label="Kıdem yılı" type="number" min={1} disabled={!yazabilir} value={k.kidemYili} onChange={(e) => setA({ ...a, yillikIzin: a.yillikIzin.map((x, j) => (j === i ? { ...x, kidemYili: Number(e.target.value) } : x)) })} /></td>
              <td><input aria-label="İzin günü" type="number" min={14} disabled={!yazabilir} value={k.gun} onChange={(e) => setA({ ...a, yillikIzin: a.yillikIzin.map((x, j) => (j === i ? { ...x, gun: Number(e.target.value) } : x)) })} /></td>
              <td>{yazabilir && a.yillikIzin.length > 1 && <button className="sade" aria-label="Kademeyi sil" onClick={() => setA({ ...a, yillikIzin: a.yillikIzin.filter((_, j) => j !== i) })}><Ikon ad="sil" /></button>}</td>
            </tr>
          ))}
        </tbody></table>
        {yazabilir && <button onClick={() => setA({ ...a, yillikIzin: [...a.yillikIzin, { kidemYili: (a.yillikIzin.at(-1)?.kidemYili ?? 0) + 5, gun: (a.yillikIzin.at(-1)?.gun ?? 14) + 2 }] })}><Ikon ad="arti" />Kademe ekle</button>}
        <div className="izgara">
          <label>18 yaş altı ve 50 yaş üstü en az (gün)<input id="yillikizin-gencyasli" type="number" min={20} disabled={!yazabilir} value={a.gencYasliAsgari} onChange={(e) => setA({ ...a, gencYasliAsgari: Number(e.target.value) })} /></label>
          <label>Haftalık çalışma süresi (saat)<input id="yillikizin-saat" type="number" step="0.5" max={45} disabled={!yazabilir} value={a.haftalikSaat} onChange={(e) => setA({ ...a, haftalikSaat: Number(e.target.value) })} /></label>
        </div>
        <label className="kutu"><input id="yillikizin-cumartesi" type="checkbox" disabled={!yazabilir} checked={a.cumartesiIsGunu} onChange={(e) => setA({ ...a, cumartesiIsGunu: e.target.checked })} />Cumartesi izin gününden sayılır (Yargıtay uygulaması)</label>
        <p className="ipucu">Yasal en az süreler: 1-5 yıl 14 gün, 5-15 yıl 20 gün, 15 yıl ve üstü 26 gün. Sözleşmeyle daha fazlası verilebilir, daha azı verilemez.</p>
      </section>
    </>
  );
}

// ===================================================================== Eğitim ve sınav
const KATILIM: Record<string, string> = { kayitli: 'Kayıtlı', katildi: 'Katıldı', katilmadi: 'Katılmadı' };
export function EgitimListesi({ sinav }: { sinav?: boolean }) {
  const { api, firmaId, izin } = useBaglam();
  const [duzen, setDuzen] = useState<Egitim | 'yeni'>();
  const bos = (): EgitimGirdisi => ({ ad: '', kategoriId: null, grupId: null, baslangic: bugun(), bitis: bugun(), sureSaat: 2, egitmen: null, yer: null, aciklama: null,
    sinavTarihi: sinav ? bugun() : null, gecmeNotu: sinav ? 70 : null, soruKategoriId: null, katilimcilar: [] });
  const [g, setG] = useState<EgitimGirdisi>(bos);
  const { veri, hata, yenile } = useVeri(() => api.egitimler(firmaId), [firmaId]);
  const personeller = useVeri(() => api.personeller(firmaId), [firmaId]);
  const tanimlar = useVeri(() => api.ikTanimlari(firmaId), [firmaId]);
  const yazabilir = izin('ik.yaz');
  const ac = (x: Egitim | 'yeni') => {
    setDuzen(x);
    if (x === 'yeni') { setG(bos()); return; }
    const { id: _i, kategori: _k, grup: _g, soruKategori: _s, ...r } = x;
    setG({ ...r, katilimcilar: x.katilimcilar.map(({ personelId, durum, puan }) => ({ personelId, durum, puan })) });
  };
  const gecen = (e: Egitim) => e.katilimcilar.filter((k) => k.puan != null && e.gecmeNotu != null && k.puan >= e.gecmeNotu).length;
  const sutunlar: IzgaraSutunu<Egitim>[] = [
    { ad: 'tarih', baslik: sinav ? 'Sınav tarihi' : 'Başlangıç', deger: (e) => (sinav ? e.sinavTarihi ?? '' : e.baslangic), metin: (e) => tarih(sinav ? e.sinavTarihi ?? e.baslangic : e.baslangic), goster: (e) => tarih(sinav ? e.sinavTarihi ?? e.baslangic : e.baslangic) },
    { ad: 'ad', baslik: 'Eğitim', deger: (e) => e.ad, goster: (e) => <b>{e.ad}</b> },
    { ad: 'kategori', baslik: 'Kategori', deger: (e) => e.kategori },
    { ad: 'grup', baslik: 'Grup', deger: (e) => e.grup },
    ...(sinav ? [
      { ad: 'soruKategori', baslik: 'Soru kategorisi', deger: (e: Egitim) => e.soruKategori },
      { ad: 'gecme', baslik: 'Geçme notu', s: true, deger: (e: Egitim) => e.gecmeNotu ?? '' },
      { ad: 'ort', baslik: 'Ortalama', s: true, deger: (e: Egitim) => { const p = e.katilimcilar.filter((k) => k.puan != null); return p.length ? Math.round(p.reduce((t, k) => t + k.puan!, 0) / p.length) : ''; } },
      { ad: 'gecen', baslik: 'Geçen / giren', deger: (e: Egitim) => `${gecen(e)} / ${e.katilimcilar.filter((k) => k.puan != null).length}` },
    ] : [
      { ad: 'sure', baslik: 'Süre (saat)', s: true, deger: (e: Egitim) => e.sureSaat },
      { ad: 'egitmen', baslik: 'Eğitmen', deger: (e: Egitim) => e.egitmen },
      { ad: 'yer', baslik: 'Yer', deger: (e: Egitim) => e.yer },
    ]),
    { ad: 'katilimci', baslik: 'Katılımcı', s: true, deger: (e) => e.katilimcilar.length },
  ];
  const iz = useListeIzgarasi<Egitim>({ ad: sinav ? 'iksinav' : 'ikegitim', satirlar: veri, sutunlar, kimlik: (e) => e.id, ac: yazabilir ? ac : undefined,
    ekKosul: (e) => !sinav || !!e.sinavTarihi, bosMetin: sinav ? 'Sınavlı eğitim yok. Eğitim kaydında sınav tarihi ve geçme notu girildiğinde burada görünür.' : 'Henüz eğitim kaydı yok.' });
  const sil = async () => { const e = iz.sec; if (!e || !(await onayla(`${e.ad} silinsin mi?`, { tehlike: true, evet: 'Sil' }))) return; await api.egitimSil(firmaId, e.id); yenile(); };
  useKisayollar({ Insert: yazabilir && (() => ac('yeni')), F4: yazabilir && !!iz.sec && (() => ac(iz.sec!)), F5: yenile });
  const tsec = (tur: IkTanimTuru) => (tanimlar.veri ?? []).filter((t) => t.tur === tur);
  const ekli = new Set(g.katilimcilar.map((k) => k.personelId));
  return (
    <>
      <SayfaSerit ikon={sinav ? 'onay' : 'not'} baslik={sinav ? 'Sınav listesi' : 'Eğitim listesi'} sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ikegitim.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi={sinav ? 'Yeni sınav' : 'Yeni eğitim'} kisayol="Ins" onClick={() => ac('yeni')} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && ac(iz.sec)} />}
          {yazabilir && <Islem ikon="sil" yazi="Sil" tehlike disabled={!iz.sec} onClick={sil} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {iz.sec && (
          <AltPanel ikon="cariler" baslik={<>{iz.sec.ad} · katılımcılar</>}>
            <table className="veri-izgara sik"><thead><tr><th>Personel</th><th>Katılım</th><th className="s">Puan</th><th>Sonuç</th></tr></thead><tbody>
              {iz.sec.katilimcilar.map((k) => <tr key={k.personelId}><td>{k.adSoyad}</td><td>{KATILIM[k.durum]}</td><td className="s">{k.puan ?? ''}</td>
                <td>{k.puan != null && iz.sec!.gecmeNotu != null ? (k.puan >= iz.sec!.gecmeNotu ? <span className="etiket durum yesil">Geçti</span> : <span className="etiket durum kirmizi">Kaldı</span>) : ''}</td></tr>)}
              {!iz.sec.katilimcilar.length && <tr><td colSpan={4} className="bos">Katılımcı yok.</td></tr>}
            </tbody></table>
          </AltPanel>
        )}
      </ListeDuzeni>
      <Pencere genis baslik={duzen === 'yeni' ? (sinav ? 'Yeni sınav' : 'Yeni eğitim') : 'Eğitim'} acik={!!duzen} kapat={() => setDuzen(undefined)}
        onKaydet={async () => { await api.egitimKaydet(firmaId, g, duzen === 'yeni' ? undefined : duzen?.id); yenile(); }}>
        <div className="izgara">
          <label>Eğitim adı<input id="egitim-ad" required maxLength={200} value={g.ad} onChange={(e) => setG({ ...g, ad: e.target.value })} /></label>
          <label>Kategori<select id="egitim-kategori" value={g.kategoriId ?? ''} onChange={(e) => setG({ ...g, kategoriId: e.target.value || null })}><option value="">—</option>{tsec('egitim_kategori').map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</select></label>
          <label>Grup<select id="egitim-grup" value={g.grupId ?? ''} onChange={(e) => setG({ ...g, grupId: e.target.value || null })}><option value="">—</option>{tsec('egitim_grubu').map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</select></label>
          <label>Başlangıç<input id="egitim-bas" type="date" required value={g.baslangic} onChange={(e) => setG({ ...g, baslangic: e.target.value, bitis: g.bitis < e.target.value ? e.target.value : g.bitis })} /></label>
          <label>Bitiş<input id="egitim-bit" type="date" required min={g.baslangic} value={g.bitis} onChange={(e) => setG({ ...g, bitis: e.target.value })} /></label>
          <label>Süre (saat)<input id="egitim-sure" type="number" step="0.5" min={0} value={g.sureSaat} onChange={(e) => setG({ ...g, sureSaat: Number(e.target.value) })} /></label>
          <label>Eğitmen<input id="egitim-egitmen" maxLength={150} value={g.egitmen ?? ''} onChange={(e) => setG({ ...g, egitmen: e.target.value || null })} /></label>
          <label>Yer<input id="egitim-yer" maxLength={150} value={g.yer ?? ''} onChange={(e) => setG({ ...g, yer: e.target.value || null })} /></label>
          <label>Sınav tarihi<input id="egitim-sinav" type="date" value={g.sinavTarihi ?? ''} onChange={(e) => setG({ ...g, sinavTarihi: e.target.value || null })} /></label>
          <label>Geçme notu<input id="egitim-gecme" type="number" min={0} max={100} value={g.gecmeNotu ?? ''} onChange={(e) => setG({ ...g, gecmeNotu: e.target.value === '' ? null : Number(e.target.value) })} /></label>
          <label>Soru kategorisi<select id="egitim-soru" value={g.soruKategoriId ?? ''} onChange={(e) => setG({ ...g, soruKategoriId: e.target.value || null })}><option value="">—</option>{tsec('soru_kategori').map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</select></label>
        </div>
        <h3>Katılımcılar</h3>
        <table className="veri-izgara sik"><thead><tr><th>Personel</th><th>Katılım</th><th>Puan</th><th /></tr></thead><tbody>
          {g.katilimcilar.map((k, i) => (
            <tr key={k.personelId}>
              <td>{personeller.veri?.find((p) => p.id === k.personelId)?.adSoyad}</td>
              <td><select aria-label="Katılım" value={k.durum} onChange={(e) => setG({ ...g, katilimcilar: g.katilimcilar.map((x, j) => (j === i ? { ...x, durum: e.target.value as 'kayitli' } : x)) })}>
                {Object.entries(KATILIM).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></td>
              <td><input aria-label="Puan" type="number" min={0} max={100} value={k.puan ?? ''} onChange={(e) => setG({ ...g, katilimcilar: g.katilimcilar.map((x, j) => (j === i ? { ...x, puan: e.target.value === '' ? null : Number(e.target.value) } : x)) })} /></td>
              <td><button type="button" className="sade" aria-label="Çıkar" onClick={() => setG({ ...g, katilimcilar: g.katilimcilar.filter((_, j) => j !== i) })}><Ikon ad="sil" /></button></td>
            </tr>
          ))}
        </tbody></table>
        <label>Katılımcı ekle<select id="egitim-katilimci" value="" onChange={(e) => {
          const v = e.target.value; if (!v) return;
          const ekle = v === '*' ? (personeller.veri ?? []).filter((p) => p.aktif && !ekli.has(p.id)).map((p) => p.id) : [v];
          setG({ ...g, katilimcilar: [...g.katilimcilar, ...ekle.map((personelId) => ({ personelId, durum: 'kayitli' as const, puan: null }))] });
        }}>
          <option value="">Seçin</option><option value="*">Tüm aktif personel</option>
          {(personeller.veri ?? []).filter((p) => p.aktif && !ekli.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.adSoyad}</option>)}
        </select></label>
      </Pencere>
    </>
  );
}
