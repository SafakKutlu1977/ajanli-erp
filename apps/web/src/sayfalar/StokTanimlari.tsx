/**
 * Stok şerit menüsünün ekranları: tanım listeleri, parti listeleri, stok hareket listesi,
 * satış/alış fiyat listeleri, stok eşleştirme, birim tanımları, toplu malzeme güncelleme ve hızlı stok.
 * Hepsi Desen düzenindedir: ince şerit, solda işlem grupları, süzgeçli sık ızgara.
 */
import { useMemo, useState } from 'react';
import { STOK_TANIM_TURLERI, sablonFiyati, type StokTanimTuru, type TanimAlani } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { onayla } from '../bilesenler/Onay';
import { BIRIMLER, HESAP_TURLERI, KDV_ORANLARI, bosKart } from '../api/urunKarti';
import { EVRAK_ADLARI } from './StokEvraklari';
import type { Birim, FiyatListesiSatiri, HesapTuru, StokHareket, StokParti, StokTanim, TopluGuncellemeAlanlari, Urun } from '../api/tipler';

type Mesaj = { hata?: boolean; metin: string } | undefined;
function MesajKutusu({ m }: { m: Mesaj }) {
  if (!m) return null;
  return m.hata ? <div className="hata" role="alert">{m.metin}</div> : <div className="basari" role="status"><Ikon ad="onay" />{m.metin}</div>;
}

// ===================================================================== Tanım listeleri
const ekMetni = (a: TanimAlani, v: string | number | undefined) => (v == null || v === '' ? '' : a.tip === 'yuzde' ? `%${String(v).replace('.', ',')}` : a.tip === 'sayi' ? String(v).replace('.', ',') : String(v));

export function TanimListesi({ tur }: { tur: StokTanimTuru }) {
  const { api, firmaId, izin, git } = useBaglam();
  const bilgi = STOK_TANIM_TURLERI[tur];
  const alanlar = bilgi.alanlar as readonly TanimAlani[];
  const urunAlani = 'urunAlani' in bilgi;
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(() => api.stokTanimlari(firmaId, tur), [firmaId, tur, yenile]);
  const [pasif, setPasif] = useKalici(`erp.tanim.${tur}.pasif`, false);
  const [pencere, setPencere] = useState<StokTanim | 'yeni'>();
  const [mesaj, setMesaj] = useState<Mesaj>();
  const yazabilir = izin('stok.yaz');

  const sutunlar: IzgaraSutunu<StokTanim>[] = [
    { ad: 'kod', baslik: 'Kod', deger: (x) => x.kod, goster: (x) => <span className="kod">{x.kod}</span> },
    { ad: 'ad', baslik: 'Adı', deger: (x) => x.ad, goster: (x) => <b>{x.ad}</b> },
    ...alanlar.map((a): IzgaraSutunu<StokTanim> => ({ ad: `ek.${a.ad}`, baslik: a.etiket, s: a.tip !== 'metin', deger: (x) => ekMetni(a, x.ek[a.ad]) })),
    ...(urunAlani ? [{ ad: 'kullanim', baslik: 'Kart sayısı', s: true, deger: (x: StokTanim) => x.kullanim ?? 0 } as IzgaraSutunu<StokTanim>] : []),
    { ad: 'aciklama', baslik: 'Açıklama', deger: (x) => x.aciklama ?? '' },
  ];
  const iz = useListeIzgarasi<StokTanim>({
    ad: `tanim.${tur}`, satirlar: veri?.kayitlar, sutunlar, kimlik: (x) => x.id,
    ac: yazabilir ? (x) => setPencere(x) : undefined,
    aktif: { deger: (x) => x.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    bosMetin: `Henüz ${bilgi.tekil} tanımlanmadı. Yeni ile ekleyin.`,
  });
  const sec = iz.sec;
  const sil = async () => {
    if (!sec || !(await onayla(`${sec.kod} · ${sec.ad} silinsin mi?`, { tehlike: true }))) return;
    try { await api.stokTanimSil(firmaId, sec.id); setMesaj({ metin: `${sec.ad} silindi.` }); setYenile((x) => x + 1); }
    catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const aktar = async () => {
    try { const r = await api.stokTanimAktar(firmaId, tur); setMesaj({ metin: `${r.eklenen} değer listeye eklendi.` }); setYenile((x) => x + 1); }
    catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const aktiflik = async () => {
    if (!sec) return;
    try {
      await api.stokTanimKaydet(firmaId, { tur, kod: sec.kod, ad: sec.ad, aciklama: sec.aciklama ?? undefined, ek: sec.ek, aktif: !sec.aktif }, sec.id);
      setMesaj({ metin: `${sec.ad} ${sec.aktif ? 'pasife alındı' : 'aktif edildi'}.` }); setYenile((x) => x + 1);
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ Insert: yazabilir && (() => setPencere('yeni')), F4: yazabilir && !!sec && (() => setPencere(sec)), F5: () => setYenile((x) => x + 1), 'Ctrl+Delete': yazabilir && !!sec && sil, 'Shift+A': yazabilir && !!sec && aktiflik });

  return (
    <>
      <SayfaSerit ikon="etiket" baslik={bilgi.baslik} sayi={`${iz.liste.length} kayıt`} />
      <p className="serit-aciklama">{bilgi.aciklama}</p>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="tanim.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni" kisayol="Ins" onClick={() => setPencere('yeni')} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!sec} onClick={() => sec && setPencere(sec)} />}
          {yazabilir && <Islem ikon={sec?.aktif === false ? 'onay' : 'kapat'} yazi={sec?.aktif === false ? 'Aktif et' : 'Pasife al'} kisayol="Shift+A" disabled={!sec} onClick={aktiflik} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={() => setYenile((x) => x + 1)} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="tanim.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!sec} onClick={sil} />
        </IslemGrubu>}
        <IslemGrubu anahtar="tanim.yardimci" baslik="Yardımcı işlemler">
          {urunAlani && yazabilir && <Islem ikon="aktarim" yazi="Kartlardaki değerleri aktar" disabled={!veri?.tanimsiz.length} onClick={aktar} />}
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
          {tur === 'fiyat_sablonu' && <Islem ikon="etiket" yazi="Satış fiyat listesi" onClick={() => git('fiyatlistesi-satis')} />}
          {tur.startsWith('sevk') && <Islem ikon="kamyon" yazi="Sevkiyat panosu" onClick={() => git('sevkiyat')} />}
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        <MesajKutusu m={mesaj} />
        {!!veri?.tanimsiz.length && (
          <div className="uyari-kutu"><Ikon ad="uyari" />
            <span>Stok kartlarında kullanılan ama listede olmayan {veri.tanimsiz.length} değer var: {veri.tanimsiz.slice(0, 6).map((x) => `${x.ad} (${x.sayi})`).join(', ')}{veri.tanimsiz.length > 6 ? '…' : ''}</span>
            {yazabilir && <button className="sade" onClick={aktar}>Listeye aktar</button>}
          </div>
        )}
        {iz.izgara}
        {tur === 'fiyat_sablonu' && sec && <AltPanel ikon="para" baslik={<>{sec.ad} <small>örnek hesap</small></>}>
          <p className="not">100,00 TL alış fiyatı bu şablonla {tl(sablonFiyati(100, Number(sec.ek.karOrani ?? 0), Number(sec.ek.yuvarlama ?? 0)))} satış fiyatı olur.</p>
        </AltPanel>}
      </ListeDuzeni>
      {pencere && <TanimPenceresi tur={tur} kayit={pencere === 'yeni' ? undefined : pencere} sayi={veri?.kayitlar.length ?? 0}
        kapat={() => setPencere(undefined)} kaydedildi={(t) => { setMesaj({ metin: `${t.ad} kaydedildi.` }); setYenile((x) => x + 1); iz.setSeciliId(t.id); }} />}
    </>
  );
}

function TanimPenceresi({ tur, kayit, sayi, kapat, kaydedildi }: { tur: StokTanimTuru; kayit?: StokTanim; sayi: number; kapat: () => void; kaydedildi: (t: StokTanim) => void }) {
  const { api, firmaId } = useBaglam();
  const bilgi = STOK_TANIM_TURLERI[tur];
  const alanlar = bilgi.alanlar as readonly TanimAlani[];
  const [f, setF] = useState({ kod: kayit?.kod ?? String(sayi + 1).padStart(3, '0'), ad: kayit?.ad ?? '', aciklama: kayit?.aciklama ?? '', aktif: kayit?.aktif ?? true });
  const [ek, setEk] = useState<Record<string, string>>(() => Object.fromEntries(alanlar.map((a) => [a.ad, kayit?.ek[a.ad] == null ? '' : String(kayit.ek[a.ad]).replace('.', ',')])));
  return (
    <Pencere acik baslik={kayit ? `${kayit.ad} düzenle` : `Yeni ${bilgi.tekil}`} kapat={kapat} onKaydet={async () => {
      const t = await api.stokTanimKaydet(firmaId, { tur, kod: f.kod, ad: f.ad, aciklama: f.aciklama || undefined, aktif: f.aktif, ek }, kayit?.id);
      kaydedildi(t);
    }}>
      <div className="izgara">
        <label>Kod<input id="tn-kod" required maxLength={20} value={f.kod} onChange={(e) => setF({ ...f, kod: e.target.value })} /></label>
        <label>Adı<input id="tn-ad" required autoFocus maxLength={100} value={f.ad} onChange={(e) => setF({ ...f, ad: e.target.value })} /></label>
        {alanlar.map((a) => (
          <label key={a.ad}>{a.etiket}{a.tip === 'yuzde' && ' (%)'}
            <input id={`tn-${a.ad}`} inputMode={a.tip === 'metin' ? undefined : 'decimal'} placeholder={a.ipucu} maxLength={200} value={ek[a.ad]} onChange={(e) => setEk({ ...ek, [a.ad]: e.target.value })} />
          </label>
        ))}
      </div>
      <label>Açıklama<input id="tn-aciklama" maxLength={500} value={f.aciklama} onChange={(e) => setF({ ...f, aciklama: e.target.value })} /></label>
      <label className="satir-kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF({ ...f, aktif: e.target.checked })} /> Aktif</label>
      {'urunAlani' in bilgi && kayit && <p className="ipucu">Adı değiştirirseniz bu değeri kullanan kendi stok kartlarınız da yeni ada geçer.</p>}
    </Pencere>
  );
}

// ===================================================================== Parti listesi
type PartiModu = 'takip' | 'liste' | 'toplu';
const sktSinifi = (p: StokParti) => (p.kalanGun == null ? '' : p.kalanGun < 0 ? 'eksi' : p.kalanGun <= 15 ? 'uyari-metin' : '');
const sktMetni = (p: StokParti) => (p.kalanGun == null ? '' : p.kalanGun < 0 ? `${-p.kalanGun} gün geçti` : p.kalanGun === 0 ? 'bugün' : `${p.kalanGun} gün`);
export const EVRAK_TASLAGI = 'erp.evrak.taslak';

export function PartiListesi({ mod }: { mod: PartiModu }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [bitenler, setBitenler] = useKalici('erp.parti.bitenler', false);
  const { veri, hata } = useVeri(async () => {
    const [p, depolar] = await Promise.all([api.partiler(firmaId, { bitenler: bitenler ? '1' : undefined }), api.depolar(firmaId)]);
    return { p, depolar };
  }, [firmaId, bitenler, yenile]);
  const [isaret, setIsaret] = useState<string[]>([]);
  const kimlik = (p: StokParti) => `${p.depoId}|${p.urunId}|${p.lotNo}|${p.skt ?? ''}`;
  const sutunlar: IzgaraSutunu<StokParti>[] = [
    { ad: 'lotNo', baslik: 'Parti / lot', deger: (p) => p.lotNo, goster: (p) => <b className="kod">{p.lotNo}</b> },
    { ad: 'urunKodu', baslik: 'Stok kodu', deger: (p) => p.urunKodu, goster: (p) => <span className="kod">{p.urunKodu}</span> },
    { ad: 'urunAdi', baslik: 'Stok adı', deger: (p) => p.urunAdi },
    { ad: 'depoAdi', baslik: 'Depo', deger: (p) => p.depoAdi },
    { ad: 'skt', baslik: 'SKT', deger: (p) => p.skt ?? '', metin: (p) => (p.skt ? tarih(p.skt) : ''), goster: (p) => (p.skt ? tarih(p.skt) : '') },
    { ad: 'kalanGun', baslik: 'Kalan', s: true, deger: (p) => p.kalanGun ?? '', metin: sktMetni, goster: (p) => <span className={sktSinifi(p)}>{sktMetni(p)}</span> },
    { ad: 'miktar', baslik: 'Miktar', s: true, deger: (p) => p.miktar, metin: (p) => miktar(p.miktar), goster: (p) => <b>{miktar(p.miktar)} <small>{p.birim}</small></b> },
    { ad: 'ilkTarih', baslik: 'İlk giriş', deger: (p) => p.ilkTarih.slice(0, 10), metin: (p) => tarih(p.ilkTarih.slice(0, 10)) },
    { ad: 'hareketSayisi', baslik: 'Hareket', s: true, deger: (p) => p.hareketSayisi },
  ];
  const iz = useListeIzgarasi<StokParti>({
    ad: 'partiler', satirlar: veri?.p, sutunlar, kimlik, gizli: ['ilkTarih'],
    ac: (p) => git(`stokekstre-${p.urunId}`),
    satirSinifi: (p) => (p.kalanGun != null && p.kalanGun < 0 ? 'satir-uyari' : ''),
    isaret: mod === 'toplu' ? { secili: isaret, degistir: setIsaret, secilebilir: (p) => p.miktar > 0 } : undefined,
    bosMetin: 'Lot numaralı stok hareketi yok. Evrak satırında Lot no ve SKT girildiğinde partiler burada görünür.',
  });
  const p = veri?.p ?? [];
  const gecmis = p.filter((x) => x.kalanGun != null && x.kalanGun < 0 && x.miktar > 0);
  const yaklasan = p.filter((x) => x.kalanGun != null && x.kalanGun >= 0 && x.kalanGun <= 15 && x.miktar > 0);
  const evrakla = (tur: 'fire' | 'cikis' | 'transfer') => {
    const secilen = p.filter((x) => isaret.includes(kimlik(x)));
    if (!secilen.length) return;
    const depoIdler = [...new Set(secilen.map((x) => x.depoId))];
    sessionStorage.setItem(EVRAK_TASLAGI, JSON.stringify({ tur, depoId: depoIdler[0], aciklama: `Parti toplu işlem: ${secilen.map((x) => x.lotNo).join(', ')}`.slice(0, 500),
      satirlar: secilen.filter((x) => x.depoId === depoIdler[0]).map((x) => ({ urunId: x.urunId, miktar: x.miktar, lotNo: x.lotNo, skt: x.skt ?? '' })) }));
    git(`evrak-yeni-${tur}`);
  };
  useKisayollar({ F5: () => setYenile((x) => x + 1), F4: !!iz.sec && (() => git(`stokekstre-${iz.sec!.urunId}`)) });
  const baslik = mod === 'takip' ? 'Parti takibi' : mod === 'toplu' ? 'Stok parti toplu işlem' : 'Parti listesi';

  return (
    <>
      <SayfaSerit ikon="barkod" baslik={baslik} sayi={`${iz.liste.length} parti`} />
      <OzetSerit ogeler={[
        { ikon: 'barkod', deger: p.filter((x) => x.miktar > 0).length, ad: 'stokta parti' },
        { ikon: 'uyari', deger: yaklasan.length, ad: '15 gün içinde SKT', uyari: yaklasan.length > 0 },
        { ikon: 'kapat', deger: gecmis.length, ad: 'SKT geçmiş', uyari: gecmis.length > 0 },
      ]} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="parti.islem" baslik="İşlemler">
          <Islem ikon="hareket" yazi="Parti hareketleri" onClick={() => git('stokhareketleri-parti')} />
          <Islem ikon="rapor" yazi="Stok ekstresi" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && git(`stokekstre-${iz.sec.urunId}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={() => setYenile((x) => x + 1)} />
        </IslemGrubu>
        {mod === 'toplu' && izin('stok.yaz') && <IslemGrubu anahtar="parti.toplu" baslik={`Seçilenler (${isaret.length})`}>
          <Islem ikon="sil" yazi="Fire evrakı oluştur" disabled={!isaret.length} onClick={() => evrakla('fire')} />
          <Islem ikon="cikis" yazi="Çıkış evrakı oluştur" disabled={!isaret.length} onClick={() => evrakla('cikis')} />
          <Islem ikon="transfer" yazi="Transfer evrakı oluştur" disabled={!isaret.length} onClick={() => evrakla('transfer')} />
          <Islem ikon="kapat" yazi="Seçimi temizle" disabled={!isaret.length} onClick={() => setIsaret([])} />
        </IslemGrubu>}
        <IslemGrubu anahtar="parti.yardimci" baslik="Yardımcı işlemler">
          {mod !== 'toplu' && <Islem ikon="barkod" yazi="Parti toplu işlem" onClick={() => git('stokpartiler-toplu')} />}
          <Islem ikon="not" yazi="Stok evrakları" onClick={() => git('stokevraklari')} />
          <Islem ikon="stok" yazi="Stok durumu" onClick={() => git('stok')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {mod === 'toplu' && <p className="ipucu bant">Partileri işaretleyin, sonra soldan evrak türünü seçin. Seçilen partiler lot ve SKT'leriyle yeni evraka satır olarak gelir; kaydetmeden önce miktarları düzeltebilirsiniz. Farklı depolardaki partiler için her depoda ayrı evrak açılır.</p>}
        {iz.izgara}
        <ListeSecenekleri>
          <SecenekKutusu etiket="Biten (sıfırlanmış) partileri de göster" deger={bitenler} degistir={setBitenler} />
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Stok hareket listesi
const HAREKET_ADI: Record<string, string> = {
  acilis: 'Açılış', giris: 'Giriş', cikis: 'Çıkış', transfer: 'Transfer', sayim_fazlasi: 'Sayım fazlası', sayim_eksigi: 'Sayım eksiği',
  fire: 'Fire', sevk: 'Satış sevki', kabul: 'Mal kabul', iade: 'İade', uretim_giris: 'Üretim girişi', uretim_cikis: 'Üretime çıkış',
};
const ayBasi = () => `${bugun().slice(0, 8)}01`;

export function StokHareketListesi({ parti }: { parti?: boolean }) {
  const { api, firmaId, git } = useBaglam();
  const [aralik, setAralik] = useState(() => ({ baslangic: parti ? '' : ayBasi(), bitis: bugun() }));
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(() => api.stokHareketleri(firmaId, {
    baslangic: aralik.baslangic || undefined, bitis: aralik.bitis || undefined, lotlu: parti ? '1' : undefined, limit: '3000',
  }), [firmaId, aralik.baslangic, aralik.bitis, parti, yenile]);
  const sutunlar: IzgaraSutunu<StokHareket>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (h) => h.tarih.slice(0, 10), metin: (h) => tarih(h.tarih.slice(0, 10)) },
    { ad: 'tur', baslik: 'Hareket', deger: (h) => HAREKET_ADI[h.tur] ?? h.tur },
    { ad: 'belgeNo', baslik: 'Belge no', deger: (h) => h.belgeNo ?? '', goster: (h) => <span className="kod">{h.belgeNo ?? ''}</span> },
    { ad: 'urunKodu', baslik: 'Stok kodu', deger: (h) => h.urunKodu ?? '', goster: (h) => <span className="kod">{h.urunKodu}</span> },
    { ad: 'urunAdi', baslik: 'Stok adı', deger: (h) => h.urunAdi },
    { ad: 'depoAdi', baslik: 'Depo', deger: (h) => h.depoAdi },
    { ad: 'lotNo', baslik: 'Lot', deger: (h) => h.lotNo ?? '', goster: (h) => <span className="kod">{h.lotNo ?? ''}</span> },
    { ad: 'skt', baslik: 'SKT', deger: (h) => h.skt ?? '', metin: (h) => (h.skt ? tarih(h.skt) : '') },
    { ad: 'giris', baslik: 'Giriş', s: true, deger: (h) => (h.yon > 0 ? h.miktar : ''), metin: (h) => (h.yon > 0 ? miktar(h.miktar) : '') },
    { ad: 'cikis', baslik: 'Çıkış', s: true, deger: (h) => (h.yon < 0 ? h.miktar : ''), metin: (h) => (h.yon < 0 ? miktar(h.miktar) : ''), goster: (h) => (h.yon < 0 ? <span className="eksi">{miktar(h.miktar)}</span> : '') },
    { ad: 'birim', baslik: 'Birim', deger: (h) => h.birim },
    { ad: 'birimMaliyet', baslik: 'Birim maliyet', s: true, deger: (h) => h.birimMaliyet ?? '', metin: (h) => (h.birimMaliyet == null ? '' : tl(h.birimMaliyet)) },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (h) => h.aciklama ?? '' },
  ];
  const iz = useListeIzgarasi<StokHareket>({
    ad: parti ? 'partihareket' : 'stokhareket', satirlar: veri, sutunlar, kimlik: (h) => h.id, gizli: parti ? ['birimMaliyet'] : ['lotNo', 'skt'],
    ac: (h) => git(`stokekstre-${h.urunId}`),
    altBilgi: (l) => <>Giriş <b>{miktar(l.reduce((t, h) => t + (h.yon > 0 ? h.miktar : 0), 0))}</b> · Çıkış <b>{miktar(l.reduce((t, h) => t + (h.yon < 0 ? h.miktar : 0), 0))}</b></>,
    bosMetin: parti ? 'Bu aralıkta lot numaralı hareket yok.' : 'Bu tarih aralığında stok hareketi yok.',
  });
  useKisayollar({ F5: () => setYenile((x) => x + 1), F4: !!iz.sec && (() => git(`stokekstre-${iz.sec!.urunId}`)) });
  return (
    <>
      <SayfaSerit ikon={parti ? 'barkod' : 'hareket'} baslik={parti ? 'Stok parti hareket listesi' : 'Stok hareket listesi'} sayi={`${iz.liste.length} hareket`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="hareketliste.islem" baslik="İşlemler">
          <Islem ikon="rapor" yazi="Stok ekstresi" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && git(`stokekstre-${iz.sec.urunId}`)} />
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={() => setYenile((x) => x + 1)} />
        </IslemGrubu>
        <IslemGrubu anahtar="hareketliste.yardimci" baslik="Yardımcı işlemler">
          {parti ? <Islem ikon="hareket" yazi="Tüm stok hareketleri" onClick={() => git('stokhareketleri')} />
            : <Islem ikon="barkod" yazi="Parti hareketleri" onClick={() => git('stokhareketleri-parti')} />}
          <Islem ikon="not" yazi="Stok evrakları" onClick={() => git('stokevraklari')} />
          <Islem ikon="raporlar" yazi="Stok envanteri" onClick={() => git('rapor-envanter')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {iz.izgara}
        <ListeSecenekleri>
          <label className="tarih-secenek">Başlangıç<input type="date" value={aralik.baslangic} onChange={(e) => setAralik({ ...aralik, baslangic: e.target.value })} /></label>
          <label className="tarih-secenek">Bitiş<input type="date" value={aralik.bitis} onChange={(e) => setAralik({ ...aralik, bitis: e.target.value })} /></label>
          <span className="ipucu">En fazla 3.000 hareket listelenir; daha eskisi için tarih aralığını daraltın.</span>
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Fiyat listeleri
export function FiyatListesi({ tur }: { tur: 'satis' | 'alis' }) {
  const { api, firmaId, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(() => api.fiyatListesi(firmaId, tur), [firmaId, tur, yenile]);
  const [pasif, setPasif] = useKalici('erp.fiyatlistesi.pasif', false);
  const [grupGoster, setGrupGoster] = useKalici('erp.fiyatlistesi.grup', true);
  const kdvli = (x: FiyatListesiSatiri) => (x.fiyat == null ? null : x.kdvDahil ? x.fiyat : x.fiyat * (1 + x.kdvOrani / 100));
  const net = (x: FiyatListesiSatiri) => (x.fiyat == null ? null : x.fiyat * (1 - x.iskonto / 100));
  const para = (n: number | null, pb = 'TRY') => (n == null ? '' : pb === 'TRY' ? tl(n) : `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${pb}`);
  const sutunlar: IzgaraSutunu<FiyatListesiSatiri>[] = [
    { ad: 'urunKodu', baslik: 'Stok kodu', deger: (x) => x.urunKodu, goster: (x) => <span className="kod">{x.urunKodu}</span> },
    { ad: 'urunAdi', baslik: 'Stok adı', deger: (x) => x.urunAdi, goster: (x) => <b>{x.urunAdi}</b> },
    { ad: 'kategori1', baslik: 'Kategori', deger: (x) => x.kategori1 ?? '' },
    { ad: 'marka', baslik: 'Marka', deger: (x) => x.marka ?? '' },
    { ad: 'birim', baslik: 'Birim', deger: (x) => x.birim },
    { ad: 'fiyat', baslik: tur === 'satis' ? 'Satış fiyatı' : 'Alış fiyatı', s: true, deger: (x) => x.fiyat ?? '', metin: (x) => para(x.fiyat, x.paraBirimi), goster: (x) => (x.fiyat == null ? <span className="soluk">tanımsız</span> : <b>{para(x.fiyat, x.paraBirimi)}</b>) },
    { ad: 'kdvDahil', baslik: 'KDV', deger: (x) => (x.kdvDahil ? 'Dahil' : 'Hariç'), goster: (x) => `%${x.kdvOrani} ${x.kdvDahil ? 'dahil' : 'hariç'}` },
    { ad: 'iskonto', baslik: 'İskonto', s: true, deger: (x) => x.iskonto, metin: (x) => (x.iskonto ? `%${x.iskonto}` : '') },
    { ad: 'net', baslik: 'Net', s: true, deger: (x) => net(x) ?? '', metin: (x) => para(net(x), x.paraBirimi) },
    { ad: 'kdvli', baslik: 'KDV dahil', s: true, deger: (x) => kdvli(x) ?? '', metin: (x) => para(kdvli(x), x.paraBirimi) },
    { ad: 'gruplar', baslik: 'Grup fiyatı', s: true, deger: (x) => x.grupFiyatlari.length, metin: (x) => (x.grupFiyatlari.length ? `${x.grupFiyatlari.length} fiyat` : '') },
  ];
  const iz = useListeIzgarasi<FiyatListesiSatiri>({
    ad: `fiyatlistesi.${tur}`, satirlar: veri, sutunlar, kimlik: (x) => x.urunId, gizli: ['marka', 'net'],
    ac: (x) => git(`urun-${x.urunId}`), aktif: { deger: (x) => x.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
  });
  const tanimsiz = (veri ?? []).filter((x) => x.aktif && x.fiyat == null).length;
  useKisayollar({ F5: () => setYenile((x) => x + 1), F4: !!iz.sec && (() => git(`urun-${iz.sec!.urunId}`)) });
  return (
    <>
      <SayfaSerit ikon="etiket" baslik={tur === 'satis' ? 'Fiyat listesi' : 'Fiyat listesi alış'} sayi={`${iz.liste.length} stok`}>
        <div className="secmeli">
          <button className={tur === 'satis' ? 'secili' : ''} onClick={() => git('fiyatlistesi-satis')}>Satış</button>
          <button className={tur === 'alis' ? 'secili' : ''} onClick={() => git('fiyatlistesi-alis')}>Alış</button>
        </div>
      </SayfaSerit>
      <OzetSerit ogeler={[
        { ikon: 'etiket', deger: (veri ?? []).filter((x) => x.fiyat != null).length, ad: 'fiyatı tanımlı' },
        { ikon: 'uyari', deger: tanimsiz, ad: 'fiyatsız aktif stok', uyari: tanimsiz > 0 },
        { ikon: 'para', deger: (veri ?? []).reduce((t, x) => t + x.grupFiyatlari.length, 0), ad: 'grup / kademe fiyatı' },
      ]} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="fiyatliste.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Stok kartını aç" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && git(`urun-${iz.sec.urunId}`)} />
          <Islem ikon="yazdir" yazi="Fiyat listesini yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={() => setYenile((x) => x + 1)} />
        </IslemGrubu>
        <IslemGrubu anahtar="fiyatliste.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="etiket" yazi="Fiyat grupları" onClick={() => git('fiyatgruplari')} />
          <Islem ikon="kopyala" yazi="Fiyat şablonları" onClick={() => git('stoktanim-fiyat_sablonu')} />
          <Islem ikon="para" yazi="İndirim grupları" onClick={() => git('stoktanim-indirim_grubu')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {iz.izgara}
        {grupGoster && iz.sec && <AltPanel ikon="etiket" baslik={<>{iz.sec.urunKodu} · {iz.sec.urunAdi} <small>grup ve kademe fiyatları</small></>}>
          {iz.sec.grupFiyatlari.length === 0 ? <p className="bos">Bu stoğa grup ya da kademe fiyatı girilmemiş; varsayılan fiyat geçerli.</p> : (
            <div className="scroll"><table className="veri-izgara sik">
              <thead><tr><th>Grup</th><th>Birim</th><th className="s">Asgari miktar</th><th className="s">Fiyat</th><th>Geçerlilik</th></tr></thead>
              <tbody>{iz.sec.grupFiyatlari.map((g, i) => (
                <tr key={i}><td>{g.grup}</td><td>{g.birim}</td><td className="s">{miktar(g.minMiktar)}</td><td className="s"><b>{para(g.fiyat, g.paraBirimi)}</b></td>
                  <td>{g.baslangic || g.bitis ? `${g.baslangic ? tarih(g.baslangic) : '…'} – ${g.bitis ? tarih(g.bitis) : '…'}` : 'Süresiz'}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </AltPanel>}
        <ListeSecenekleri><SecenekKutusu etiket="Grup fiyatlarını göster" deger={grupGoster} degistir={setGrupGoster} /></ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Stok eşleştirme
export function StokEslestirmeSayfasi({ analiz }: { analiz?: boolean }) {
  const { api, firmaId, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(() => api.stokEslestirme(firmaId), [firmaId, yenile]);
  type E = NonNullable<typeof veri>['eslesmeler'][number];
  type K = NonNullable<typeof veri>['eksikler'][number];
  const esSutun: IzgaraSutunu<E>[] = [
    { ad: 'cariUnvan', baslik: 'Tedarikçi', deger: (x) => x.cariUnvan, goster: (x) => <b>{x.cariUnvan}</b> },
    { ad: 'tedarikciKodu', baslik: 'Tedarikçi stok kodu', deger: (x) => x.tedarikciKodu ?? '', goster: (x) => (x.tedarikciKodu ? <span className="kod">{x.tedarikciKodu}</span> : <span className="soluk">kod yok</span>) },
    { ad: 'urunKodu', baslik: 'Bizim kod', deger: (x) => x.urunKodu, goster: (x) => <span className="kod">{x.urunKodu}</span> },
    { ad: 'urunAdi', baslik: 'Stok adı', deger: (x) => x.urunAdi },
    { ad: 'fiyat', baslik: 'Son fiyat', s: true, deger: (x) => x.fiyat ?? '', metin: (x) => (x.fiyat == null ? '' : tl(x.fiyat)) },
    { ad: 'tedarikGun', baslik: 'Tedarik süresi', s: true, deger: (x) => x.tedarikGun, metin: (x) => (x.tedarikGun ? `${x.tedarikGun} gün` : '') },
    { ad: 'varsayilan', baslik: 'Varsayılan', deger: (x) => (x.varsayilan ? 'Evet' : ''), goster: (x) => (x.varsayilan ? <Ikon ad="onay" boyut={16} /> : '') },
  ];
  const ekSutun: IzgaraSutunu<K>[] = [
    { ad: 'cariUnvan', baslik: 'Tedarikçi', deger: (x) => x.cariUnvan, goster: (x) => <b>{x.cariUnvan}</b> },
    { ad: 'urunKodu', baslik: 'Stok kodu', deger: (x) => x.urunKodu, goster: (x) => <span className="kod">{x.urunKodu}</span> },
    { ad: 'urunAdi', baslik: 'Stok adı', deger: (x) => x.urunAdi },
    { ad: 'siparisSayisi', baslik: 'Satınalma siparişi', s: true, deger: (x) => x.siparisSayisi },
  ];
  const iz1 = useListeIzgarasi<E>({ ad: 'eslestirme', satirlar: analiz ? [] : veri?.eslesmeler, sutunlar: esSutun, kimlik: (x) => x.id, ac: (x) => git(`urun-${x.urunId}`),
    bosMetin: 'Henüz eşleştirme yok. Stok kartının Tedarikçiler sekmesinde tedarikçinin stok kodunu girin.' });
  const iz2 = useListeIzgarasi<K>({ ad: 'eslestirmeanaliz', satirlar: analiz ? veri?.eksikler : [], sutunlar: ekSutun, kimlik: (x) => `${x.urunId}|${x.cariId}`, ac: (x) => git(`urun-${x.urunId}`),
    bosMetin: 'Satın aldığınız her stok için tedarikçi kodu tanımlı.' });
  const sec = analiz ? iz2.sec : iz1.sec;
  useKisayollar({ F5: () => setYenile((x) => x + 1), F4: !!sec && (() => git(`urun-${sec!.urunId}`)) });
  return (
    <>
      <SayfaSerit ikon="transfer" baslik={analiz ? 'Stok eşleştirme analizi' : 'Stok eşleştirme listesi'} sayi={`${(analiz ? iz2 : iz1).liste.length} kayıt`}>
        <div className="secmeli">
          <button className={analiz ? '' : 'secili'} onClick={() => git('stokeslestirme')}>Eşleşmeler</button>
          <button className={analiz ? 'secili' : ''} onClick={() => git('stokeslestirme-analiz')}>Eksik eşleşmeler {veri?.eksikler.length ? `(${veri.eksikler.length})` : ''}</button>
        </div>
      </SayfaSerit>
      <p className="serit-aciklama">{analiz
        ? 'Satınalma siparişi verdiğiniz ama tedarikçinin stok kodu tanımlı olmayan stoklar. Kod tanımlanırsa e-Faturası gelen alışlar stoğa kendiliğinden eşlenir.'
        : 'Tedarikçinin kendi stok kodu ile bizim stok kodumuzun eşleşmesi. Alış faturası ve aktarımlarda bu eşleşme kullanılır.'}</p>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="eslestirme.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Stok kartını aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`urun-${sec.urunId}`)} />
          <Islem ikon="cariler" yazi="Tedarikçi kartı" disabled={!sec} onClick={() => sec && git(`cari-${sec.cariId}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={() => setYenile((x) => x + 1)} />
        </IslemGrubu>
        <IslemGrubu anahtar="eslestirme.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="satinalma" yazi="Satınalma siparişleri" onClick={() => git('siparisler')} />
          <Islem ikon="aktarim" yazi="Veri aktarımı" onClick={() => git('aktarim')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {analiz ? iz2.izgara : iz1.izgara}
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Birim tanımları
const BIRIM_ACIKLAMA: Record<Birim, [string, string]> = {
  ADET: ['Adet', 'C62'], KG: ['Kilogram', 'KGM'], GR: ['Gram', 'GRM'], LT: ['Litre', 'LTR'], ML: ['Mililitre', 'MLT'],
  PAKET: ['Paket', 'PA'], KOLI: ['Koli', 'CT'], PORSIYON: ['Porsiyon', 'C62'],
};
export function BirimTanimlari() {
  const { api, firmaId, git } = useBaglam();
  const { veri, hata } = useVeri(() => api.urunler(firmaId), [firmaId]);
  type B = { birim: Birim; ad: string; ubl: string; sayi: number };
  const satirlar = useMemo<B[] | undefined>(() => veri && BIRIMLER.map((b) => ({ birim: b, ad: BIRIM_ACIKLAMA[b][0], ubl: BIRIM_ACIKLAMA[b][1], sayi: veri.filter((u) => u.birim === b).length })), [veri]);
  const iz = useListeIzgarasi<B>({ ad: 'birimler', satirlar, kimlik: (x) => x.birim, sutunlar: [
    { ad: 'birim', baslik: 'Kod', deger: (x) => x.birim, goster: (x) => <b className="kod">{x.birim}</b> },
    { ad: 'ad', baslik: 'Adı', deger: (x) => x.ad },
    { ad: 'ubl', baslik: 'e-Fatura birim kodu', deger: (x) => x.ubl, goster: (x) => <span className="kod">{x.ubl}</span> },
    { ad: 'sayi', baslik: 'Ana birimi bu olan stok', s: true, deger: (x) => x.sayi },
  ] });
  return (
    <>
      <SayfaSerit ikon="birim" baslik="Birim tanımları listesi" sayi={`${BIRIMLER.length} birim`} />
      <p className="serit-aciklama">Sistem birimleri e-Fatura birim kodlarıyla eşlidir. Koli, paket gibi çevrimleri her stok kartının Birim ve barkodlar sekmesinde çarpanla tanımlarsınız (ör. 1 KOLI = 24 ADET).</p>
      <ListeDuzeni panel={<IslemGrubu anahtar="birim.yardimci" baslik="Yardımcı işlemler">
        <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
        <Islem ikon="not" yazi="Seçili birimdeki stoklar" disabled={!iz.sec} onClick={() => git('stokkartlari')} />
      </IslemGrubu>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {iz.izgara}
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Toplu malzeme güncelleme
type TopluForm = Record<keyof TopluGuncellemeAlanlari, { acik: boolean; deger: string }>;
const TOPLU_ALANLARI: { ad: keyof TopluGuncellemeAlanlari; etiket: string; tip: 'metin' | 'kdv' | 'hesap' | 'sayi' | 'aktif'; tanim?: StokTanimTuru }[] = [
  { ad: 'marka', etiket: 'Marka', tip: 'metin', tanim: 'marka' },
  { ad: 'kategori1', etiket: 'Kategori 1', tip: 'metin', tanim: 'kategori1' },
  { ad: 'kategori2', etiket: 'Kategori 2', tip: 'metin', tanim: 'kategori2' },
  { ad: 'kategori3', etiket: 'Kategori 3', tip: 'metin', tanim: 'kategori3' },
  { ad: 'rafReyon', etiket: 'Raf / reyon', tip: 'metin' },
  { ad: 'hesapTuru', etiket: 'Hesap türü', tip: 'hesap' },
  { ad: 'kdvOrani', etiket: 'Satış KDV', tip: 'kdv' },
  { ad: 'alisKdv', etiket: 'Alış KDV', tip: 'kdv' },
  { ad: 'kritikStok', etiket: 'Kritik stok', tip: 'sayi' },
  { ad: 'aktif', etiket: 'Durum', tip: 'aktif' },
];

export function TopluGuncelleme() {
  const { api, firmaId, git, izin, ben } = useBaglam();
  const merkezFirma = ben.firmalar.find((x) => x.id === firmaId)?.tur === 'merkez';
  const degisebilir = (u: Urun) => u.sahipFirmaId === firmaId && (!u.ortak || merkezFirma);
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(async () => {
    const [urunler, ...tanimlar] = await Promise.all([api.urunler(firmaId), ...(['marka', 'kategori1', 'kategori2', 'kategori3'] as const).map((t) => api.stokTanimlari(firmaId, t))]);
    return { urunler, tanimlar: { marka: tanimlar[0], kategori1: tanimlar[1], kategori2: tanimlar[2], kategori3: tanimlar[3] } as Record<string, { kayitlar: StokTanim[] }> };
  }, [firmaId, yenile]);
  const [isaret, setIsaret] = useState<string[]>([]);
  const [f, setF] = useState<TopluForm>(() => Object.fromEntries(TOPLU_ALANLARI.map((a) => [a.ad, { acik: false, deger: a.tip === 'kdv' ? '20' : a.tip === 'hesap' ? 'ticari_mal' : a.tip === 'aktif' ? '1' : '' }])) as TopluForm);
  const [mesaj, setMesaj] = useState<Mesaj>();
  const [pasif, setPasif] = useKalici('erp.toplu.pasif', true);
  const sutunlar: IzgaraSutunu<Urun>[] = [
    { ad: 'kod', baslik: 'Kod', deger: (u) => u.kod, goster: (u) => <span className="kod">{u.kod}</span> },
    { ad: 'ad', baslik: 'Adı', deger: (u) => u.ad, goster: (u) => <b>{u.ad}</b> },
    { ad: 'hesapTuru', baslik: 'Hesap türü', deger: (u) => (u.hesapTuru ? HESAP_TURLERI[u.hesapTuru] : '') },
    { ad: 'marka', baslik: 'Marka', deger: (u) => u.marka ?? '' },
    { ad: 'kategori1', baslik: 'Kategori 1', deger: (u) => u.kategori1 ?? '' },
    { ad: 'kategori2', baslik: 'Kategori 2', deger: (u) => u.kategori2 ?? '' },
    { ad: 'kategori3', baslik: 'Kategori 3', deger: (u) => u.kategori3 ?? '' },
    { ad: 'rafReyon', baslik: 'Raf / reyon', deger: (u) => u.rafReyon ?? '' },
    { ad: 'kdvOrani', baslik: 'Satış KDV', s: true, deger: (u) => u.kdvOrani, metin: (u) => `%${u.kdvOrani}` },
    { ad: 'kaynak', baslik: 'Kaynak', deger: (u) => (u.ortak ? 'Merkez' : 'Yerel') },
  ];
  const iz = useListeIzgarasi<Urun>({
    ad: 'toplu', satirlar: veri?.urunler, sutunlar, kimlik: (u) => u.id, gizli: ['kategori3', 'kategori2'],
    aktif: { deger: (u) => u.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    isaret: { secili: isaret, degistir: setIsaret, secilebilir: degisebilir },
    ac: (u) => git(`urun-${u.id}`),
  });
  const secilenAlan = TOPLU_ALANLARI.filter((a) => f[a.ad].acik);
  const uygula = async () => {
    const alanlar: TopluGuncellemeAlanlari = {};
    for (const a of secilenAlan) {
      const v = f[a.ad].deger;
      if (a.tip === 'metin') (alanlar as Record<string, unknown>)[a.ad] = v.trim() || null;
      else if (a.tip === 'kdv') (alanlar as Record<string, unknown>)[a.ad] = Number(v);
      else if (a.tip === 'hesap') alanlar.hesapTuru = v as HesapTuru;
      else if (a.tip === 'aktif') alanlar.aktif = v === '1';
      else {
        const n = Number(v.replace(',', '.'));
        if (!Number.isFinite(n) || n < 0) { setMesaj({ hata: true, metin: 'Kritik stok sıfır ya da pozitif bir sayı olmalı.' }); return; }
        alanlar.kritikStok = n;
      }
    }
    if (!(await onayla(`${isaret.length} stok kartında ${secilenAlan.map((a) => a.etiket.toLocaleLowerCase('tr')).join(', ')} değiştirilsin mi?`, { evet: 'Güncelle' }))) return;
    try {
      const r = await api.urunTopluGuncelle(firmaId, isaret, alanlar);
      setMesaj({ metin: `${r.guncellenen} stok kartı güncellendi.${r.atlanan ? ` ${r.atlanan} kart (merkez kartı ya da yetkisiz) atlandı.` : ''}` });
      setYenile((x) => x + 1);
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const yaz = (ad: keyof TopluGuncellemeAlanlari, d: Partial<{ acik: boolean; deger: string }>) => setF((x) => ({ ...x, [ad]: { ...x[ad], ...d } }));
  return (
    <>
      <SayfaSerit ikon="yenile" baslik="Toplu malzeme güncelleme" sayi={`${isaret.length} seçili`} />
      <p className="serit-aciklama">Soldaki ızgarada süzüp kartları işaretleyin, sağda değiştirmek istediğiniz alanları seçip yeni değeri yazın. Merkezden gelen ortak kartları yalnızca merkez değiştirebilir.</p>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="toplu.islem" baslik="İşlemler">
          {izin('stok.yaz') && <Islem ikon="kaydet" yazi="Seçilenlere uygula" disabled={!isaret.length || !secilenAlan.length} onClick={uygula} />}
          <Islem ikon="onay" yazi="Görünenlerin hepsini seç" onClick={() => setIsaret(iz.liste.filter(degisebilir).map((u) => u.id))} />
          <Islem ikon="kapat" yazi="Seçimi temizle" disabled={!isaret.length} onClick={() => setIsaret([])} />
        </IslemGrubu>
        <IslemGrubu anahtar="toplu.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
          <Islem ikon="etiket" yazi="Marka listesi" onClick={() => git('stoktanim-marka')} />
          <Islem ikon="etiket" yazi="Kategori listesi" onClick={() => git('stoktanim-kategori1')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        <MesajKutusu m={mesaj} />
        <div className="toplu-duzen">
          {iz.izgara}
          <section className="panel toplu-form" aria-label="Değiştirilecek alanlar">
            <h2><Ikon ad="ayarlar" boyut={18} />Değiştirilecek alanlar</h2>
            {TOPLU_ALANLARI.map((a) => (
              <div key={a.ad} className={`toplu-alan${f[a.ad].acik ? ' acik' : ''}`}>
                <label className="satir-kutu"><input type="checkbox" id={`tp-${a.ad}-sec`} checked={f[a.ad].acik} onChange={(e) => yaz(a.ad, { acik: e.target.checked })} />{a.etiket}</label>
                {f[a.ad].acik && a.tip === 'metin' && <>
                  <input id={`tp-${a.ad}`} disabled={!f[a.ad].acik} list={a.tanim ? `tp-liste-${a.ad}` : undefined} placeholder="Boş bırakılırsa silinir" maxLength={100}
                    value={f[a.ad].deger} onChange={(e) => yaz(a.ad, { deger: e.target.value })} />
                  {a.tanim && <datalist id={`tp-liste-${a.ad}`}>{(veri?.tanimlar[a.tanim]?.kayitlar ?? []).filter((t) => t.aktif).map((t) => <option key={t.id} value={t.ad} />)}</datalist>}
                </>}
                {f[a.ad].acik && a.tip === 'kdv' && <select disabled={!f[a.ad].acik} value={f[a.ad].deger} onChange={(e) => yaz(a.ad, { deger: e.target.value })}>{KDV_ORANLARI.map((k) => <option key={k} value={k}>%{k}</option>)}</select>}
                {f[a.ad].acik && a.tip === 'hesap' && <select disabled={!f[a.ad].acik} value={f[a.ad].deger} onChange={(e) => yaz(a.ad, { deger: e.target.value })}>{Object.entries(HESAP_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                {f[a.ad].acik && a.tip === 'sayi' && <input disabled={!f[a.ad].acik} inputMode="decimal" value={f[a.ad].deger} onChange={(e) => yaz(a.ad, { deger: e.target.value })} />}
                {f[a.ad].acik && a.tip === 'aktif' && <select disabled={!f[a.ad].acik} value={f[a.ad].deger} onChange={(e) => yaz(a.ad, { deger: e.target.value })}><option value="1">Aktif</option><option value="0">Pasif</option></select>}
              </div>
            ))}
            {izin('stok.yaz') && <button className="ana" disabled={!isaret.length || !secilenAlan.length} onClick={uygula}><Ikon ad="kaydet" />{isaret.length} karta uygula</button>}
          </section>
        </div>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Hızlı stok
export function HizliStok() {
  const { api, firmaId, git, izin } = useBaglam();
  const bos = { kod: '', ad: '', birim: 'ADET' as Birim, kdvOrani: '20', barkod: '', satis: '', alis: '', kategori1: '', marka: '', hesapTuru: 'ticari_mal' as HesapTuru };
  const [f, setF] = useState(bos);
  const [eklenenler, setEklenenler] = useState<{ id: string; kod: string; ad: string }[]>([]);
  const [mesaj, setMesaj] = useState<Mesaj>();
  const [mesgul, setMesgul] = useState(false);
  const yazabilir = izin('stok.yaz');
  const sayi = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : null);
  const kaydet = async () => {
    if (mesgul || !yazabilir) return;
    if (!f.kod.trim() || !f.ad.trim()) { setMesaj({ hata: true, metin: 'Kod ve ad girilmeli.' }); return; }
    const satis = sayi(f.satis); const alis = sayi(f.alis);
    if ((satis != null && !(satis >= 0)) || (alis != null && !(alis >= 0))) { setMesaj({ hata: true, metin: 'Fiyatlar sıfır ya da pozitif sayı olmalı.' }); return; }
    setMesgul(true); setMesaj(undefined);
    try {
      const kdv = Number(f.kdvOrani);
      const k = bosKart();
      const u = await api.urunEkle(firmaId, {
        ...k, kod: f.kod.trim(), ad: f.ad.trim(), birim: f.birim, kdvOrani: kdv, alisKdv: kdv, iadeKdv: kdv, barkod: f.barkod.trim(),
        kategori1: f.kategori1.trim(), marka: f.marka.trim(), hesapTuru: f.hesapTuru,
        fiyatAyar: { ...k.fiyatAyar!, satisFiyati: satis, alisFiyati: alis },
      });
      setEklenenler((x) => [{ id: u.id, kod: u.kod, ad: u.ad }, ...x].slice(0, 20));
      setMesaj({ metin: `${u.kod} · ${u.ad} kaydedildi. Sıradaki stoğu girebilirsiniz.` });
      setF({ ...bos, birim: f.birim, kdvOrani: f.kdvOrani, kategori1: f.kategori1, marka: f.marka, hesapTuru: f.hesapTuru });
      document.getElementById('hs-kod')?.focus();
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); } finally { setMesgul(false); }
  };
  useKisayollar({ F2: kaydet });
  const alan = (ad: keyof typeof bos) => ({ id: `hs-${ad}`, value: f[ad], disabled: !yazabilir, onChange: (e: { target: { value: string } }) => setF({ ...f, [ad]: e.target.value }) });
  return (
    <>
      <SayfaSerit ikon="arti" baslik="Hızlı stok" sayi={eklenenler.length ? `${eklenenler.length} eklendi` : undefined} />
      <p className="serit-aciklama">Sadece temel bilgilerle art arda stok kartı açın. Birim, KDV, kategori ve marka bir sonraki kayıtta korunur. Ayrıntıları sonra stok kartından tamamlarsınız.</p>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="hizli.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="kaydet" yazi={mesgul ? 'Kaydediliyor…' : 'Kaydet'} kisayol="F2" disabled={mesgul} onClick={kaydet} />}
          <Islem ikon="kapat" yazi="Temizle" onClick={() => setF(bos)} />
        </IslemGrubu>
        <IslemGrubu anahtar="hizli.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
          <Islem ikon="not" yazi="Ayrıntılı stok kartı" onClick={() => git('urun-yeni')} />
          <Islem ikon="aktarim" yazi="Excel'den aktar" onClick={() => git('aktarim')} />
        </IslemGrubu>
      </>}>
        <form className="panel form-kunye" onSubmit={(e) => { e.preventDefault(); kaydet(); }}>
          <label>Stok kodu<input required maxLength={50} autoFocus placeholder="Ör. HAM-010" {...alan('kod')} /></label>
          <label>Stok adı<input required maxLength={200} {...alan('ad')} /></label>
          <label>Birim<select {...alan('birim')}>{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</select></label>
          <label>KDV<select {...alan('kdvOrani')}>{KDV_ORANLARI.map((k) => <option key={k} value={k}>%{k}</option>)}</select></label>
          <label>Barkod<input maxLength={50} {...alan('barkod')} /></label>
          <label>Hesap türü<select {...alan('hesapTuru')}>{Object.entries(HESAP_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Alış fiyatı<input inputMode="decimal" placeholder="KDV hariç" {...alan('alis')} /></label>
          <label>Satış fiyatı<input inputMode="decimal" placeholder="KDV hariç" {...alan('satis')} /></label>
          <label>Kategori<input maxLength={100} {...alan('kategori1')} /></label>
          <label>Marka<input maxLength={100} {...alan('marka')} /></label>
          <div className="genis form-dugmeler">{yazabilir && <button type="submit" className="ana" disabled={mesgul}><Ikon ad="kaydet" />Kaydet ve yenisini gir <kbd>F2</kbd></button>}</div>
        </form>
        <MesajKutusu m={mesaj} />
        {eklenenler.length > 0 && <section className="panel">
          <h2 className="ara-baslik"><Ikon ad="onay" boyut={18} /> Bu oturumda eklenenler</h2>
          <div className="scroll"><table className="veri-izgara sik">
            <thead><tr><th>Kod</th><th>Ad</th><th /></tr></thead>
            <tbody>{eklenenler.map((u) => <tr key={u.id}><td className="kod">{u.kod}</td><td>{u.ad}</td><td className="s"><button className="sade" onClick={() => git(`urun-${u.id}`)}>Kartı aç ›</button></td></tr>)}</tbody>
          </table></div>
        </section>}
      </ListeDuzeni>
    </>
  );
}

export { HAREKET_ADI, EVRAK_ADLARI };
