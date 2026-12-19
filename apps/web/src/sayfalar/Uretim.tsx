/**
 * Üretim: üretim reçeteleri (ürün ağacı), üretim fişleri (planlama → üretim → tamamlama),
 * bağımsız üretim kaydı girişi (tartım / adet, her kayıtta GS1 karekodlu etiket), taşıyıcı (palet)
 * SSCC etiketleri, üretim raporu, lot/karekod izlenebilirliği ve etiket ayarları.
 *
 * Tamamlanan fiş, malzemeleri tüketim deposundan FEFO ile düşer, mamulü lot ve son kullanma
 * tarihiyle üretim maliyetinden stoğa alır ve muhasebe fişini (710/711/731) keser.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ETIKET_BOYUTLARI, KAREKOD_TIPLERI, KAREKOD_TIP_ADLARI, TASIYICI_TIPLERI, TASIYICI_TIP_ADLARI, URETIM_DURUM_ADLARI, kgCarpani, receteKoduOner, sktHesapla,
  tasiyiciTanimHatasi, toleransDurumu, uretimAyariHatasi, uretimEtiketi, type Gs1Alan, type TasiyiciTipi, type ToleransDurumu, type UretimAyari, type UretimDurumu,
} from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Durum, Pencere, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { SayiKutusu } from '../bilesenler/kartAraclari';
import { Ikon } from '../bilesenler/Ikon';
import { onayla } from '../bilesenler/Onay';
import { EtiketOnizleme, etiketleriYazdir, gs1128Bolumleri, type EtiketVerisi } from '../bilesenler/Etiket';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import type { ReceteGirdisi, ReceteOzeti, TasiyiciTanimGirdisi, TasiyiciTanimKaydi, UretimFisDetay, UretimFisOzeti, UretimKaydi, UretimTasiyici } from '../api/uretimTipler';

const DURUM_SINIF: Record<UretimDurumu, string> = { planlandi: '', uretimde: 'mavi', tamamlandi: 'yesil', iptal: 'soluk' };
export const UretimDurumEtiketi = ({ d }: { d: UretimDurumu }) => <span className={`etiket durum ${DURUM_SINIF[d]}`}>{URETIM_DURUM_ADLARI[d]}</span>;
const TOLERANS_SINIF: Record<ToleransDurumu, string> = { uygun: 'yesil', eksik: 'sari', fazla: 'v' };
const TOLERANS_AD: Record<ToleransDurumu, string> = { uygun: 'Uygun', eksik: 'Eksik', fazla: 'Fazla' };
const ToleransEtiketi = ({ d }: { d: ToleransDurumu }) => <span className={`etiket durum ${TOLERANS_SINIF[d]}`}>{TOLERANS_AD[d]}</span>;
const AKIS: UretimDurumu[] = ['planlandi', 'uretimde', 'tamamlandi'];
const zaman = (s: string | null) => (s ? new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const m3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

function useIslem(yenile: () => void) {
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string>();
  const calistir = async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
    setMesgul(true); setHata(undefined);
    try { const r = await f(); yenile(); return r; } catch (e) { setHata(hataMesaji(e)); return undefined; } finally { setMesgul(false); }
  };
  return { mesgul, hata, setHata, calistir };
}

// ------------------------------------------------------------------ Etiket verileri

/** GS1 alan değerini okunur biçime çevirir: YYMMDD → GG.AA.20YY, 310n → kg. */
export function alanOkunur(a: Gs1Alan): string {
  if (['11', '13', '15', '17'].includes(a.ai)) return `${a.deger.slice(4, 6)}.${a.deger.slice(2, 4)}.20${a.deger.slice(0, 2)}`;
  if (/^3[13]0\d$/.test(a.ai)) return `${miktar(Number(a.deger) / 10 ** Number(a.ai[3]))} kg`;
  return a.deger;
}

/** Üretim kaydının (ürün) etiketi. */
export function kayitEtiketi(f: UretimFisDetay, k: Pick<UretimKaydi, 'seriNo' | 'miktar' | 'etiket'> & Partial<Pick<UretimKaydi, 'dara' | 'tasiyiciId'>>, firma?: string): EtiketVerisi {
  const gtin = k.etiket.alanlar.find((a) => a.ai === '01')?.deger;
  const carpan = kgCarpani(f.birim);
  const t = k.tasiyiciId ? f.tasiyicilar?.find((x) => x.id === k.tasiyiciId) : undefined;
  return {
    boyut: f.ayar.etiketBoyutu,
    firma: f.ayar.firmaBilgisi ? firma : undefined,
    baslik: f.urunAdi,
    altBaslik: f.urunKodu,
    sembol: k.etiket.sembol,
    icerik: k.etiket.icerik,
    rozet: f.satilamaz ? 'SATILAMAZ' : k.etiket.gs1 ? undefined : 'İç kod',
    satirlar: [
      ...(gtin ? [['GTIN', gtin] as [string, string]] : []),
      [carpan ? 'Net miktar' : 'Miktar', `${miktar(k.miktar)} ${f.birim}`],
      ...(carpan && k.dara ? [['Dara', `${miktar(k.dara)} kg`], ['Brüt', `${miktar(m3(k.miktar * carpan + k.dara))} kg`]] as [string, string][] : []),
      ['Üretim tarihi', tarih(f.uretimTarihi)],
      ...(f.skt ? [['Son kullanma', tarih(f.skt)] as [string, string]] : []),
      ['Lot / parti', f.lotNo],
      ['Seri no', k.seriNo],
      ...(t ? [['Taşıyıcı', `${t.tanimAdi ?? TASIYICI_TIP_ADLARI[t.tip]} #${t.sira}`] as [string, string]] : []),
    ],
    altYazi: k.etiket.gs1 ? k.etiket.icerik : undefined,
  };
}

/** Taşıyıcı (palet/koli) lojistik etiketi: SSCC ve içerik bilgisi GS1-128 barkodlarla. */
export function tasiyiciEtiketVerisi(f: UretimFisDetay, t: Pick<UretimTasiyici, 'sscc' | 'etiket' | 'kayitSayisi' | 'miktar'> & Partial<Pick<UretimTasiyici, 'tanimAdi' | 'tip'>>, firma?: string): EtiketVerisi {
  return {
    boyut: '100x150',
    firma,
    baslik: f.urunAdi,
    altBaslik: `${f.urunKodu} · ${t.tanimAdi ? `${t.tanimAdi} · ` : ''}${t.kayitSayisi} kayıt · ${miktar(t.miktar)} ${f.birim}`,
    sembol: t.etiket.hatalar.length ? undefined : 'gs1datamatrix',
    icerik: t.etiket.metin,
    rozet: t.tip ? `SSCC · ${TASIYICI_TIP_ADLARI[t.tip].toLocaleUpperCase('tr-TR')}` : 'SSCC',
    satirlar: t.etiket.alanlar.map((a) => [a.ad, alanOkunur(a)] as [string, string]),
    dogrusal: t.etiket.hatalar.length ? [] : gs1128Bolumleri(t.etiket.alanlar),
  };
}

function Gs1Alanlari({ alanlar }: { alanlar: Gs1Alan[] }) {
  return (
    <table className="veri-izgara sik gs1-alanlar">
      <thead><tr><th>AI</th><th>Alan</th><th>Değer</th></tr></thead>
      <tbody>{alanlar.map((a) => <tr key={a.ai}><td className="kod">({a.ai})</td><td>{a.ad}</td><td><b>{alanOkunur(a)}</b>{alanOkunur(a) !== a.deger && <span className="kod"> {a.deger}</span>}</td></tr>)}</tbody>
    </table>
  );
}

/** Taşıyıcının adı: tanım adı ya da tipi ve sırası. */
const tasiyiciAdi = (t: Pick<UretimTasiyici, 'tanimAdi' | 'tip' | 'sira'>) => `${t.tanimAdi ?? TASIYICI_TIP_ADLARI[t.tip]} #${t.sira}`;

/** Doluluk: kayıt sayısı / adet kapasitesi, net kg / kg kapasitesi. */
function doluluk(t: UretimTasiyici, birim: string): string {
  const c = kgCarpani(birim);
  const kg = c ? m3(t.miktar * c) : null;
  return [
    `${t.kayitSayisi}${t.kapasiteAdet ? ` / ${t.kapasiteAdet}` : ''} kayıt`,
    t.kapasiteKg && kg != null ? `${miktar(kg)} / ${miktar(t.kapasiteKg)} kg` : '',
  ].filter(Boolean).join(' · ');
}

/** Yeni taşıyıcı açma: tanım (palet, kasa…) seçilir, varsayılan reçetenin taşıyıcısı. */
function TasiyiciAcPenceresi({ f, acik, kapat, ac }: { f: UretimFisDetay; acik: boolean; kapat: () => void; ac: (tanimId?: string) => Promise<void> }) {
  const { api, firmaId, git } = useBaglam();
  const { veri: tanimlar } = useVeri(() => (acik ? api.tasiyiciTanimlari(firmaId) : Promise.resolve(undefined)), [firmaId, acik]);
  const [tanimId, setTanimId] = useState('');
  useEffect(() => { if (acik) setTanimId(f.tasiyiciTanimId ?? ''); }, [acik, f.tasiyiciTanimId]);
  const t = tanimlar?.find((x) => x.id === tanimId);
  return (
    <Pencere baslik="Yeni taşıyıcı aç" acik={acik} kapat={kapat} kaydetYazi="Aç" onKaydet={() => ac(tanimId || undefined)}>
      <div className="izgara">
        <label>Taşıyıcı tanımı<select id="tasiyici-tanim" value={tanimId} onChange={(e) => setTanimId(e.target.value)}>
          <option value="">Tanımsız (yalnız SSCC)</option>
          {(tanimlar ?? []).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad} ({TASIYICI_TIP_ADLARI[x.tip]})</option>)}
        </select></label>
      </div>
      {t && <p className="not">Dara {miktar(t.dara)} kg{t.kapasiteAdet ? ` · en çok ${t.kapasiteAdet} kayıt` : ''}{t.kapasiteKg ? ` · en çok ${miktar(t.kapasiteKg)} kg` : ''}. Dolunca otomatik kapanır.</p>}
      {tanimlar && !tanimlar.length && <p className="not">Henüz taşıyıcı tanımı yok. <button type="button" className="sade" onClick={() => git('uretim-tasiyicilar')}>Taşıyıcı tanımları</button></p>}
    </Pencere>
  );
}

// ------------------------------------------------------------------ Reçete listesi

const RECETE_SUTUNLARI: IzgaraSutunu<ReceteOzeti>[] = [
  { ad: 'kod', baslik: 'Reçete kodu', deger: (r) => r.kod },
  { ad: 'ad', baslik: 'Reçete adı', deger: (r) => r.ad },
  { ad: 'urunKodu', baslik: 'Malzeme kodu', deger: (r) => r.urunKodu },
  { ad: 'urunAdi', baslik: 'Malzeme adı', deger: (r) => r.urunAdi },
  { ad: 'miktar', baslik: 'Miktar', s: true, deger: (r) => r.miktar, goster: (r) => `${miktar(r.miktar)} ${r.birim}` },
  { ad: 'depo', baslik: 'Depo', deger: (r) => r.depoAdi ?? '' },
  { ad: 'grup', baslik: 'Üretim grubu', deger: (r) => r.uretimGrubu ?? '' },
  { ad: 'satir', baslik: 'Malzeme sayısı', s: true, deger: (r) => r.satirSayisi ?? 0 },
  { ad: 'gider', baslik: 'Birim işletme gid.', s: true, deger: (r) => r.birimIsletmeGideri, goster: (r) => tl(r.birimIsletmeGideri) },
  { ad: 'raf', baslik: 'Raf ömrü (gün)', s: true, deger: (r) => r.rafOmruGun ?? '' },
  { ad: 'qr', baslik: 'QR', deger: (r) => (r.qrOlustur ? 'Evet' : ''), goster: (r) => (r.qrOlustur ? <Ikon ad="karekod" boyut={16} /> : '') },
  { ad: 'fis', baslik: 'Fiş sayısı', s: true, deger: (r) => r.fisSayisi },
];

export function ReceteListesi() {
  const { api, firmaId, git, izin } = useBaglam();
  const [pasif, setPasif] = useState(false);
  const { veri, hata, yenile } = useVeri(() => api.receteler(firmaId, true), [firmaId]);
  const yaz = izin('stok.yaz');
  const [islemHata, setIslemHata] = useState<string>();
  const iz = useListeIzgarasi({
    ad: 'uretimrecete', satirlar: veri, sutunlar: RECETE_SUTUNLARI, gizli: ['raf', 'grup'], kimlik: (r) => r.id,
    ac: (r) => git(`uretim-recete-${r.id}`), aktif: { deger: (r) => r.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    bosMetin: 'Henüz üretim reçetesi yok. Yeni (Ins) ile ilk reçeteyi tanımlayın.',
  });
  const s = iz.sec;
  const sil = async () => {
    if (!s || !(await onayla(`${s.kod} reçetesi silinsin mi?`, { tehlike: true }))) return;
    try { await api.receteSil(firmaId, s.id); yenile(); } catch (e) { setIslemHata(hataMesaji(e)); }
  };
  useKisayollar({
    Insert: yaz && (() => git('uretim-recete-yeni')), F4: !!s && (() => git(`uretim-recete-${s.id}`)), F6: yaz && !!s && (() => git(`uretim-recete-yeni~${s.id}`)),
    F5: yenile, 'Ctrl+Delete': yaz && !!s && sil,
  });
  return (
    <>
      <SayfaSerit ikon="not" baslik="Üretim reçete listesi" sayi={veri && `${veri.filter((r) => r.aktif).length} reçete`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="recete.islem" baslik="İşlemler">
          {yaz && <Islem ikon="arti" yazi="Yeni" kisayol="Ins" onClick={() => git('uretim-recete-yeni')} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!s} onClick={() => s && git(`uretim-recete-${s.id}`)} />
          {yaz && <Islem ikon="kopyala" yazi="Kopyala" kisayol="F6" disabled={!s} onClick={() => s && git(`uretim-recete-yeni~${s.id}`)} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yaz && <IslemGrubu anahtar="recete.uretim" baslik="Üretim">
          <Islem ikon="uretim" yazi="Bu reçete ile üretim fişi" disabled={!s?.aktif} onClick={() => s && git(`uretim-yeni-${s.id}`)} />
          <Islem ikon="irsaliye" yazi="Reçetenin üretim fişleri" disabled={!s} onClick={() => s && git(`uretim-fisler~${s.id}`)} />
        </IslemGrubu>}
        {yaz && <IslemGrubu anahtar="recete.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!s} title="Üretim fişi olan reçete silinmez; pasife alın." onClick={sil} />
        </IslemGrubu>}
      </>}>
        <Durum hata={hata ?? islemHata} yukleniyor={!veri && !hata} />
        {iz.izgara}
        {s && <AltPanel ikon="not" baslik={<>{s.kod} · {s.ad} <small>{miktar(s.miktar)} {s.birim} {s.urunAdi}</small></>}>
          <p className="not">{[s.kgBazli && 'Kg bazlı üretim girişi', s.qrOlustur && 'Üretim kaydında karekodlu etiket', s.tasiyiciZorunlu && 'Taşıyıcı zorunlu', s.tasiyiciTanimAdi && `Taşıyıcı: ${s.tasiyiciTanimAdi}`, s.satilamaz && 'Satılamaz (ara mamul)', s.sablon && 'Şablon']
            .filter(Boolean).join(' · ') || 'Ek seçenek yok.'}{s.aciklama && ` · ${s.aciklama}`}</p>
        </AltPanel>}
        <ListeSecenekleri><SecenekKutusu etiket="Pasifleri de göster" deger={pasif} degistir={setPasif} /></ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ------------------------------------------------------------------ Reçete formu

type FormSatiri = ReceteGirdisi['satirlar'][number] & { anahtar: number };
type ReceteForm = Omit<ReceteGirdisi, 'satirlar'> & { satirlar: FormSatiri[] };
let anahtarSayaci = 0;
const yeniSatir = (): FormSatiri => ({ anahtar: ++anahtarSayaci, urunId: '', miktar: 0, tolerans: 0, sabit: false, aciklama: '' });

export function ReceteFormu({ id, kopyaId }: { id?: string; kopyaId?: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const kaynak = id ?? kopyaId;
  const { veri: detay, hata, yenile } = useVeri(() => (kaynak ? api.recete(firmaId, kaynak) : Promise.resolve(undefined)), [firmaId, kaynak]);
  const { veri: urunler } = useVeri(() => api.urunler(firmaId), [firmaId]);
  const { veri: depolar } = useVeri(() => api.depolar(firmaId), [firmaId]);
  const { veri: receteler } = useVeri(() => api.receteler(firmaId, true), [firmaId]);
  const { veri: tanimlar } = useVeri(() => api.tasiyiciTanimlari(firmaId, true), [firmaId]);
  const [f, setF] = useState<ReceteForm>();
  const [mesaj, setMesaj] = useState<{ iyi: boolean; metin: string }>();
  const [mesgul, setMesgul] = useState(false);
  const yaz = izin('stok.yaz');

  useEffect(() => {
    if (kaynak && !detay) return;
    if (!kaynak && !receteler) return;
    if (f && (!kaynak || f.kod)) return;
    setF(detay ? {
      kod: kopyaId ? receteKoduOner((receteler ?? []).map((r) => r.kod)) : detay.kod, ad: kopyaId ? `${detay.ad} (kopya)` : detay.ad, urunId: detay.urunId, miktar: detay.miktar,
      depoId: detay.depoId ?? undefined, tuketimDepoId: detay.tuketimDepoId ?? undefined, uretimGrubu: detay.uretimGrubu ?? undefined,
      birimIsletmeGideri: detay.birimIsletmeGideri, rafOmruGun: detay.rafOmruGun ?? undefined, kgBazli: detay.kgBazli, tasiyiciZorunlu: detay.tasiyiciZorunlu, tasiyiciTanimId: detay.tasiyiciTanimId ?? undefined,
      qrOlustur: detay.qrOlustur, satilamaz: detay.satilamaz, sablon: detay.sablon, aktif: kopyaId ? true : detay.aktif, aciklama: detay.aciklama ?? undefined,
      satirlar: detay.satirlar.map((s) => ({ anahtar: ++anahtarSayaci, urunId: s.urunId, miktar: s.miktar, tolerans: s.tolerans, sabit: s.sabit, aciklama: s.aciklama ?? '' })),
    } : {
      kod: receteKoduOner((receteler ?? []).map((r) => r.kod)), ad: '', urunId: '', miktar: 1, birimIsletmeGideri: 0, kgBazli: false, tasiyiciZorunlu: false,
      qrOlustur: true, satilamaz: false, sablon: false, aktif: true, satirlar: [yeniSatir()],
    });
  }, [detay, receteler, kaynak, kopyaId, f]);

  const urun = (uid: string) => urunler?.find((u) => u.id === uid);
  const mamul = f ? urun(f.urunId) : undefined;
  const degis = <K extends keyof ReceteForm>(k: K, v: ReceteForm[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const satirDegis = (i: number, g: Partial<FormSatiri>) => setF((x) => (x ? { ...x, satirlar: x.satirlar.map((s, j) => (j === i ? { ...s, ...g } : s)) } : x));
  const kaydet = async () => {
    if (!f || !yaz) return;
    setMesgul(true); setMesaj(undefined);
    try {
      const g: ReceteGirdisi = { ...f, satirlar: f.satirlar.filter((s) => s.urunId).map(({ anahtar: _a, ...s }) => ({ ...s, aciklama: s.aciklama || undefined })) };
      const r = await api.receteKaydet(firmaId, g, id);
      if (!id) git(`uretim-recete-${r.id}`);
      else { yenile(); setMesaj({ iyi: true, metin: 'Reçete kaydedildi.' }); }
    } catch (e) { setMesaj({ iyi: false, metin: hataMesaji(e) }); } finally { setMesgul(false); }
  };
  useKisayollar({ F2: yaz && kaydet, Escape: () => git('uretim-receteler') });
  const hammaddeler = (urunler ?? []).filter((u) => u.aktif && u.id !== f?.urunId && u.hesapTuru !== 'hizmet');
  const duzenlenen = id ? detay : undefined;

  return (
    <>
      <SayfaSerit ikon="not" baslik={id ? `Üretim reçetesi · ${detay?.kod ?? ''}` : 'Yeni üretim reçetesi'} sayi={duzenlenen && `${duzenlenen.fisSayisi} üretim fişi`}>
        <button className="sade" onClick={() => git('uretim-receteler')}>← Reçeteler</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!f && !hata} />
      {f && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="receteform.islem" baslik="İşlemler">
            {yaz && <Islem ikon="kaydet" yazi="Kaydet" kisayol="F2" disabled={mesgul} onClick={kaydet} />}
            {yaz && id && <Islem ikon="kopyala" yazi="Kopyala" onClick={() => git(`uretim-recete-yeni~${id}`)} />}
            <Islem ikon="kapat" yazi="Kapat" kisayol="Esc" onClick={() => git('uretim-receteler')} />
          </IslemGrubu>
          {id && yaz && <IslemGrubu anahtar="receteform.uretim" baslik="Üretim">
            <Islem ikon="uretim" yazi="Bu reçete ile üretim fişi" disabled={!detay?.aktif} onClick={() => git(`uretim-yeni-${id}`)} />
            <Islem ikon="irsaliye" yazi="Reçetenin üretim fişleri" onClick={() => git(`uretim-fisler~${id}`)} />
          </IslemGrubu>}
        </>}>
          {mesaj && <div className={mesaj.iyi ? 'basari' : 'hata'} role={mesaj.iyi ? 'status' : 'alert'}>{mesaj.metin}</div>}
          <section className="panel panel-form">
            <div className="izgara">
              <label>Reçete kodu<input id="recete-kod" required value={f.kod} disabled={!yaz} onChange={(e) => degis('kod', e.target.value)} /></label>
              <label>Reçete adı<input id="recete-ad" required value={f.ad} disabled={!yaz} onChange={(e) => degis('ad', e.target.value)} /></label>
              <label>Malzeme (mamul)<select id="recete-urun" value={f.urunId} disabled={!yaz} onChange={(e) => { degis('urunId', e.target.value); if (!f.ad) degis('ad', urun(e.target.value)?.ad ?? ''); }}>
                <option value="">Seçin…</option>
                {(urunler ?? []).filter((u) => u.aktif || u.id === f.urunId).map((u) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>)}
              </select></label>
              <label>{mamul ? `Miktar (${mamul.birim})` : 'Miktar'}<SayiKutusu id="recete-miktar" deger={f.miktar} disabled={!yaz} degistir={(n) => degis('miktar', n ?? 0)} /></label>
              <label>Üretim deposu<select value={f.depoId ?? ''} disabled={!yaz} onChange={(e) => degis('depoId', e.target.value || undefined)}>
                <option value="">İlk depo</option>{(depolar ?? []).filter((d) => d.aktif).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
              <label>Tüketim deposu<select value={f.tuketimDepoId ?? ''} disabled={!yaz} onChange={(e) => degis('tuketimDepoId', e.target.value || undefined)}>
                <option value="">Üretim deposu</option>{(depolar ?? []).filter((d) => d.aktif).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
              <label>Üretim grubu<input value={f.uretimGrubu ?? ''} disabled={!yaz} onChange={(e) => degis('uretimGrubu', e.target.value || undefined)} /></label>
              <label>Birim işletme gideri (TL)<SayiKutusu deger={f.birimIsletmeGideri} disabled={!yaz} degistir={(n) => degis('birimIsletmeGideri', n ?? 0)} /></label>
              <label>Raf ömrü (gün)<SayiKutusu deger={f.rafOmruGun ?? null} disabled={!yaz} degistir={(n) => degis('rafOmruGun', n ?? undefined)} /></label>
              <label>Varsayılan taşıyıcı<select id="recete-tasiyici" value={f.tasiyiciTanimId ?? ''} disabled={!yaz} onChange={(e) => degis('tasiyiciTanimId', e.target.value || undefined)}>
                <option value="">Yok</option>
                {(tanimlar ?? []).filter((t) => t.aktif || t.id === f.tasiyiciTanimId).map((t) => <option key={t.id} value={t.id}>{t.kod} · {t.ad}</option>)}
              </select><small className="ipucu">Kayıt girişinde bu taşıyıcı otomatik açılır, dolunca kapanıp yenisi açılır.</small></label>
              <label className="genis">Açıklama<input value={f.aciklama ?? ''} disabled={!yaz} onChange={(e) => degis('aciklama', e.target.value || undefined)} /></label>
            </div>
            <div className="kutular">
              {([['kgBazli', 'Kg bazlı üretim girişi (tartım)'], ['qrOlustur', 'Üretim kaydında karekodlu etiket oluştur'], ['tasiyiciZorunlu', 'Taşıyıcı (palet/koli) zorunlu'],
                ['satilamaz', 'Satılamaz (ara mamul, iç karekod)'], ['sablon', 'Şablon'], ['aktif', 'Aktif']] as const).map(([k, ad]) => (
                <label key={k} className="kutu"><input type="checkbox" checked={f[k]} disabled={!yaz} onChange={(e) => degis(k, e.target.checked)} />{ad}</label>
              ))}
            </div>
            {mamul && !mamul.barkod && f.qrOlustur && !f.satilamaz && <p className="not uyari">Mamulün barkodu (GTIN) yok: etiketlere GS1 yerine iç karekod basılır. Ürün kartına GTIN girin.</p>}
          </section>
          <section className="panel">
            <h2>Malzemeler <small>{miktar(f.miktar)} {mamul?.birim ?? ''} mamul için</small></h2>
            <div className="scroll"><table className="veri-izgara sik evrak-tablo recete-satirlari">
              <thead><tr><th className="no">#</th><th>Malzeme</th><th className="s">Miktar</th><th>Birim</th><th className="s">Tolerans %</th><th className="orta">Sabit</th><th className="s">Birim maliyet</th><th className="s">Stok</th><th>Açıklama</th><th /></tr></thead>
              <tbody>{f.satirlar.map((s, i) => {
                const u = urun(s.urunId);
                const d = detay?.satirlar.find((x) => x.urunId === s.urunId);
                return (
                  <tr key={s.anahtar}>
                    <td className="no">{i + 1}</td>
                    <td><select aria-label="Malzeme" value={s.urunId} disabled={!yaz} onChange={(e) => satirDegis(i, { urunId: e.target.value })}>
                      <option value="">Seçin…</option>{hammaddeler.concat(u && !hammaddeler.includes(u) ? [u] : []).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}</select></td>
                    <td className="s"><SayiKutusu aria-label="Miktar" deger={s.miktar} disabled={!yaz} degistir={(n) => satirDegis(i, { miktar: n ?? 0 })} /></td>
                    <td>{u?.birim ?? ''}</td>
                    <td className="s"><SayiKutusu aria-label="Tolerans" deger={s.tolerans} disabled={!yaz} degistir={(n) => satirDegis(i, { tolerans: n ?? 0 })} /></td>
                    <td className="orta"><input type="checkbox" aria-label="Sabit tüketim" title="Üretim miktarından bağımsız sabit tüketim" checked={s.sabit} disabled={!yaz} onChange={(e) => satirDegis(i, { sabit: e.target.checked })} /></td>
                    <td className="s">{d ? tl(d.birimMaliyet) : ''}</td>
                    <td className="s">{d?.stok != null ? miktar(d.stok) : ''}</td>
                    <td><input aria-label="Açıklama" value={s.aciklama ?? ''} disabled={!yaz} onChange={(e) => satirDegis(i, { aciklama: e.target.value })} /></td>
                    <td>{yaz && <button type="button" className="ikon-dugme" aria-label="Satırı sil" onClick={() => setF((x) => (x ? { ...x, satirlar: x.satirlar.filter((_, j) => j !== i) } : x))}><Ikon ad="sil" boyut={16} /></button>}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
            {yaz && <button type="button" onClick={() => setF((x) => (x ? { ...x, satirlar: [...x.satirlar, yeniSatir()] } : x))}><Ikon ad="arti" />Malzeme ekle</button>}
          </section>
          {duzenlenen && (
            <OzetSerit ogeler={[
              { ikon: 'para', deger: tl(duzenlenen.tahminiMaliyet.malzeme), ad: 'malzeme' },
              { ikon: 'para', deger: tl(duzenlenen.tahminiMaliyet.gider), ad: 'işletme gideri' },
              { ikon: 'para', deger: `${tl(duzenlenen.tahminiMaliyet.birimMaliyet)} / ${duzenlenen.birim}`, ad: 'tahmini birim maliyet' },
              { ikon: 'stok', deger: duzenlenen.uretilebilir != null ? `${miktar(duzenlenen.uretilebilir)} ${duzenlenen.birim}` : '—', ad: 'eldeki stokla üretilebilir', uyari: duzenlenen.uretilebilir === 0 },
            ]} />
          )}
          {id && duzenlenen && <IhtiyacPaneli receteId={id} varsayilan={duzenlenen.miktar} birim={duzenlenen.birim} />}
        </ListeDuzeni>
      )}
    </>
  );
}

function IhtiyacPaneli({ receteId, varsayilan, birim, depoId }: { receteId: string; varsayilan: number; birim: string; depoId?: string }) {
  const { api, firmaId } = useBaglam();
  const [m, setM] = useState<number | null>(varsayilan);
  const { veri, hata } = useVeri(() => (m && m > 0 ? api.receteIhtiyac(firmaId, receteId, m, depoId) : Promise.resolve(undefined)), [firmaId, receteId, m, depoId]);
  const eksik = veri?.satirlar.filter((s) => s.eksik > 0) ?? [];
  return (
    <section className="panel">
      <div className="panel-ust"><h2>İhtiyaç listesi</h2>
        <label className="filtre-secici">Üretim miktarı<SayiKutusu deger={m} degistir={setM} style={{ width: 90 }} /> {birim}</label></div>
      <Durum hata={hata} yukleniyor={false} />
      {veri && (
        <>
          <div className="scroll"><table className="stack veri-izgara sik">
            <thead><tr><th>Malzeme</th><th className="s">İhtiyaç</th><th className="s">Tolerans aralığı</th><th className="s">Stok</th><th className="s">Eksik</th><th className="s">Tutar</th></tr></thead>
            <tbody>{veri.satirlar.map((s) => (
              <tr key={s.urunId} className={s.eksik > 0 ? 'uyari-satir' : ''}>
                <td data-l="Malzeme"><b>{s.urunKodu}</b> {s.urunAdi}{s.sabit && <span className="etiket">Sabit</span>}</td>
                <td data-l="İhtiyaç" className="s">{miktar(s.miktar)} {s.birim}</td>
                <td data-l="Aralık" className="s">{s.alt === s.ust ? '—' : `${miktar(s.alt)} – ${miktar(s.ust)}`}</td>
                <td data-l="Stok" className="s">{miktar(s.stok)}</td>
                <td data-l="Eksik" className={`s${s.eksik > 0 ? ' kotu' : ''}`}>{s.eksik > 0 ? miktar(s.eksik) : '—'}</td>
                <td data-l="Tutar" className="s">{tl(s.tutar)}</td>
              </tr>))}</tbody>
          </table></div>
          <p className="not">Tahmini maliyet {tl(veri.maliyet.toplam)} ({tl(veri.maliyet.birimMaliyet)} / {birim}). Eldeki stokla en fazla {miktar(veri.uretilebilir)} {birim} üretilebilir.
            {eksik.length > 0 && <b className="kotu"> {eksik.length} malzeme eksik.</b>}</p>
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ Üretim fişi listesi

const FIS_SUTUNLARI: IzgaraSutunu<UretimFisOzeti>[] = [
  { ad: 'no', baslik: 'Evrak no', deger: (f) => f.no },
  { ad: 'tarih', baslik: 'Tarih', deger: (f) => f.tarih, metin: (f) => tarih(f.tarih), goster: (f) => tarih(f.tarih) },
  { ad: 'recete', baslik: 'Reçete', deger: (f) => f.receteKodu },
  { ad: 'urunKodu', baslik: 'Malzeme kodu', deger: (f) => f.urunKodu },
  { ad: 'urunAdi', baslik: 'Malzeme adı', deger: (f) => f.urunAdi },
  { ad: 'planlanan', baslik: 'Planlanan', s: true, deger: (f) => f.planlananMiktar, goster: (f) => `${miktar(f.planlananMiktar)} ${f.birim}` },
  { ad: 'uretilen', baslik: 'Üretilen', s: true, deger: (f) => (f.durum === 'tamamlandi' ? f.uretilenMiktar : f.kayitMiktari), goster: (f) => `${miktar(f.durum === 'tamamlandi' ? f.uretilenMiktar : f.kayitMiktari)} ${f.birim}` },
  { ad: 'kayit', baslik: 'Etiket', s: true, deger: (f) => f.kayitSayisi },
  { ad: 'lot', baslik: 'Parti no', deger: (f) => f.lotNo },
  { ad: 'skt', baslik: 'SKT', deger: (f) => f.skt ?? '', metin: (f) => (f.skt ? tarih(f.skt) : ''), goster: (f) => (f.skt ? tarih(f.skt) : '') },
  { ad: 'depo', baslik: 'Depo', deger: (f) => f.depoAdi },
  { ad: 'baslangic', baslik: 'Planlanan başlangıç', deger: (f) => f.planlananBaslangic ?? '', goster: (f) => zaman(f.planlananBaslangic) },
  { ad: 'maliyet', baslik: 'Birim maliyet', s: true, deger: (f) => f.birimMaliyet ?? '', goster: (f) => (f.birimMaliyet != null ? tl(f.birimMaliyet) : '') },
  { ad: 'toplam', baslik: 'Toplam maliyet', s: true, deger: (f) => f.toplamMaliyet ?? '', goster: (f) => (f.toplamMaliyet != null ? tl(f.toplamMaliyet) : '') },
  { ad: 'personel', baslik: 'Personel', deger: (f) => f.personel ?? '' },
  { ad: 'durum', baslik: 'Durum', deger: (f) => URETIM_DURUM_ADLARI[f.durum], goster: (f) => <UretimDurumEtiketi d={f.durum} /> },
];

export function FisListesi({ receteId }: { receteId?: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [durum, setDurum] = useState<'acik' | 'tamamlandi' | 'hepsi'>(receteId ? 'hepsi' : 'acik');
  const { veri, hata, yenile } = useVeri(() => api.uretimFisleri(firmaId, { receteId }), [firmaId, receteId]);
  const yaz = izin('stok.yaz');
  const iz = useListeIzgarasi({
    ad: 'uretimfis', satirlar: veri, sutunlar: FIS_SUTUNLARI, gizli: ['baslangic', 'toplam', 'personel', 'recete'], kimlik: (f) => f.id,
    ac: (f) => git(`uretim-fis-${f.id}`),
    ekKosul: (f) => durum === 'hepsi' || (durum === 'acik' ? f.durum === 'planlandi' || f.durum === 'uretimde' : f.durum === 'tamamlandi'),
    satirSinifi: (f) => (f.durum === 'iptal' ? 'soluk' : ''),
    altBilgi: (l) => `Toplam maliyet ${tl(l.reduce((t, f) => t + (f.toplamMaliyet ?? 0), 0))}`,
    bosMetin: 'Üretim fişi yok. Yeni üretim fişi (Ins) ile reçeteden üretim planlayın.',
  });
  const s = iz.sec;
  useKisayollar({ Insert: yaz && (() => git('uretim-yeni')), F4: !!s && (() => git(`uretim-fis-${s.id}`)), F5: yenile });
  const sayi = (d: UretimDurumu) => veri?.filter((f) => f.durum === d).length ?? 0;
  return (
    <>
      <SayfaSerit ikon="irsaliye" baslik="Üretim fişi listesi" sayi={veri && `${veri.length} fiş`}>
        {receteId && <button className="sade" onClick={() => git('uretim-fisler')}>Süzgeci kaldır</button>}
      </SayfaSerit>
      <OzetSerit ogeler={[
        { ikon: 'not', deger: sayi('planlandi'), ad: 'planlandı' },
        { ikon: 'uretim', deger: sayi('uretimde'), ad: 'üretimde' },
        { ikon: 'onay', deger: sayi('tamamlandi'), ad: 'tamamlandı' },
      ]} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="uretimfis.islem" baslik="İşlemler">
          {yaz && <Islem ikon="arti" yazi="Yeni üretim fişi" kisayol="Ins" onClick={() => git('uretim-yeni')} />}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!s} onClick={() => s && git(`uretim-fis-${s.id}`)} />
          {yaz && <Islem ikon="karekod" yazi="Üretim kaydı girişi" disabled={!s || (s.durum !== 'planlandi' && s.durum !== 'uretimde')} onClick={() => s && git(`uretim-kayit-${s.id}`)} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="uretimfis.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="not" yazi="Reçete listesi" onClick={() => git('uretim-receteler')} />
          <Islem ikon="rapor" yazi="Üretim raporu" onClick={() => git('uretim-rapor')} />
        </IslemGrubu>
      </>}>
        <div className="filtre"><div className="secmeli" role="tablist">
          {([['acik', 'Açık'], ['tamamlandi', 'Tamamlanan'], ['hepsi', 'Tümü']] as const).map(([k, ad]) => (
            <button key={k} role="tab" aria-selected={durum === k} className={durum === k ? 'secili' : ''} onClick={() => setDurum(k)}>{ad}</button>))}
        </div></div>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {iz.izgara}
      </ListeDuzeni>
    </>
  );
}

// ------------------------------------------------------------------ Yeni üretim fişi

export function YeniUretimFisi({ receteId }: { receteId?: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const { veri: receteler } = useVeri(() => api.receteler(firmaId), [firmaId]);
  const { veri: depolar } = useVeri(() => api.depolar(firmaId), [firmaId]);
  const [rid, setRid] = useState(receteId ?? '');
  const r = receteler?.find((x) => x.id === rid);
  const [m, setM] = useState<number | null>(null);
  const [f, setF] = useState({ tarih: bugun(), uretimTarihi: bugun(), skt: '', lotNo: '', depoId: '', tuketimDepoId: '', planlananBaslangic: '', planlananBitis: '', personel: '', aciklama: '' });
  const [ekGider, setEkGider] = useState<number | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string>();
  const yaz = izin('stok.yaz');
  useEffect(() => { if (r && m == null) setM(r.miktar); }, [r, m]);
  const al = (k: keyof typeof f) => ({ value: f[k], disabled: !yaz, onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const otoSkt = r ? sktHesapla(f.uretimTarihi, r.rafOmruGun) : null;
  const olustur = async (mod: 'plan' | 'baslat' | 'tamamla') => {
    if (!r || !m) { setHata('Reçete ve üretim miktarı seçin.'); return; }
    if (mod === 'tamamla' && !(await onayla(`${miktar(m)} ${r.birim} ${r.urunAdi} üretimi tek adımda tamamlansın mı? Malzemeler stoktan düşer, mamul stoğa girer${r.qrOlustur ? ' ve etiketi oluşur' : ''}.`))) return;
    setMesgul(true); setHata(undefined);
    try {
      const d = await api.uretimFisiOlustur(firmaId, {
        receteId: r.id, planlananMiktar: m, tarih: f.tarih, uretimTarihi: f.uretimTarihi, skt: f.skt || undefined, lotNo: f.lotNo || undefined,
        depoId: f.depoId || undefined, tuketimDepoId: f.tuketimDepoId || undefined, planlananBaslangic: f.planlananBaslangic || undefined, planlananBitis: f.planlananBitis || undefined,
        personel: f.personel || undefined, aciklama: f.aciklama || undefined, ekGider: ekGider ?? undefined, baslat: mod === 'baslat', tamamla: mod === 'tamamla',
      });
      git(mod === 'baslat' && r.qrOlustur ? `uretim-kayit-${d.id}` : `uretim-fis-${d.id}`);
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  useKisayollar({ F2: yaz && (() => olustur('plan')), Escape: () => git('uretim-fisler') });
  return (
    <>
      <SayfaSerit ikon="arti" baslik="Yeni üretim fişi"><button className="sade" onClick={() => git('uretim-fisler')}>← Üretim fişleri</button></SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="yeniuretim.islem" baslik="İşlemler">
          <Islem ikon="kaydet" yazi="Fişi oluştur (planla)" kisayol="F2" disabled={!yaz || mesgul || !r} onClick={() => olustur('plan')} />
          <Islem ikon="uretim" yazi="Oluştur ve üretime başla" disabled={!yaz || mesgul || !r} onClick={() => olustur('baslat')} />
          <Islem ikon="onay" yazi="Hızlı üretim (tek adımda tamamla)" disabled={!yaz || mesgul || !r} onClick={() => olustur('tamamla')} />
          <Islem ikon="kapat" yazi="Vazgeç" kisayol="Esc" onClick={() => git('uretim-fisler')} />
        </IslemGrubu>
      </>}>
        {hata && <div className="hata" role="alert">{hata}</div>}
        <section className="panel panel-form">
          <div className="izgara">
            <label className="genis">Üretim reçetesi<select id="uretim-recete" value={rid} disabled={!yaz} onChange={(e) => { setRid(e.target.value); setM(null); }}>
              <option value="">Seçin…</option>{(receteler ?? []).map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad} ({miktar(x.miktar)} {x.birim})</option>)}</select></label>
            <label>{r ? `Üretim miktarı (${r.birim})` : 'Üretim miktarı'}<SayiKutusu id="uretim-miktar" deger={m} disabled={!yaz} degistir={setM} /></label>
            <label>Evrak tarihi<input type="date" {...al('tarih')} /></label>
            <label>Üretim tarihi<input type="date" {...al('uretimTarihi')} /></label>
            <label>Son kullanma tarihi<input type="date" {...al('skt')} placeholder={otoSkt ?? ''} />{!f.skt && otoSkt && <small className="ipucu">Raf ömründen: {tarih(otoSkt)}</small>}</label>
            <label>Parti (lot) no<input {...al('lotNo')} placeholder="Otomatik (tarih + sıra)" maxLength={20} /></label>
            <label>Üretim deposu<select {...al('depoId')}><option value="">{r?.depoAdi ?? 'Reçeteden'}</option>{(depolar ?? []).filter((d) => d.aktif).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
            <label>Tüketim deposu<select {...al('tuketimDepoId')}><option value="">{r?.tuketimDepoAdi ?? 'Üretim deposu'}</option>{(depolar ?? []).filter((d) => d.aktif).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>
            <label>Planlanan başlangıç<input type="datetime-local" {...al('planlananBaslangic')} /></label>
            <label>Planlanan bitiş<input type="datetime-local" {...al('planlananBitis')} /></label>
            <label>Ek gider (TL)<SayiKutusu deger={ekGider} disabled={!yaz} degistir={setEkGider} /></label>
            <label>Personel<input {...al('personel')} /></label>
            <label className="genis">Açıklama<input {...al('aciklama')} /></label>
          </div>
        </section>
        {r && m != null && m > 0 && <IhtiyacPaneli key={`${r.id}-${f.tuketimDepoId}`} receteId={r.id} varsayilan={m} birim={r.birim} depoId={f.tuketimDepoId || undefined} />}
      </ListeDuzeni>
    </>
  );
}

// ------------------------------------------------------------------ Üretim fişi detayı

export function UretimFisiSayfasi({ id }: { id: string }) {
  const { api, firmaId, git, izin, ben } = useBaglam();
  const { veri: f, hata, yenile } = useVeri(() => api.uretimFisi(firmaId, id), [firmaId, id]);
  const is = useIslem(yenile);
  const [pencere, setPencere] = useState<'tamamla' | 'duzenle' | 'tasiyici'>();
  const [onizleme, setOnizleme] = useState<EtiketVerisi>();
  const [uyarilar, setUyarilar] = useState<string[]>([]);
  const yaz = izin('stok.yaz');
  const firma = ben.firmalar.find((x) => x.id === firmaId)?.unvan;
  useKisayollar({ Escape: () => git('uretim-fisler') });
  const acik = f && (f.durum === 'planlandi' || f.durum === 'uretimde');
  const yazdir = async (kayitlar: UretimKaydi[]) => {
    if (!f || !kayitlar.length) return;
    etiketleriYazdir(kayitlar.map((k) => kayitEtiketi(f, k, firma)));
    for (const k of kayitlar) await api.uretimEtiketBasildi(firmaId, id, k.id).catch(() => undefined);
    yenile();
  };
  return (
    <>
      <SayfaSerit ikon="irsaliye" baslik={f ? `Üretim fişi · ${f.no}` : 'Üretim fişi'} sayi={f && `${f.urunKodu} ${f.urunAdi}`}>
        <button className="sade" onClick={() => git('uretim-fisler')}>← Üretim fişleri</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!f && !hata} />
      {f && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="uretimfisi.islem" baslik="İşlemler">
            {yaz && f.durum === 'planlandi' && <Islem ikon="uretim" yazi="Üretime başla" disabled={is.mesgul} onClick={() => is.calistir(() => api.uretimBaslat(firmaId, id))} />}
            {yaz && acik && <Islem ikon="karekod" yazi="Üretim kaydı girişi" onClick={() => git(`uretim-kayit-${id}`)} />}
            {yaz && acik && <Islem ikon="toplama" yazi="Taşıyıcı aç (palet / kasa)" disabled={is.mesgul || !f.ayar.gs1FirmaOneki} title={f.ayar.gs1FirmaOneki ? undefined : 'Önce etiket ayarlarına GS1 firma ön ekini girin.'}
              onClick={() => setPencere('tasiyici')} />}
            {yaz && acik && <Islem ikon="onay" yazi="Üretimi tamamla" disabled={is.mesgul} onClick={() => setPencere('tamamla')} />}
            {yaz && f.durum === 'planlandi' && <Islem ikon="not" yazi="Fişi düzenle" onClick={() => setPencere('duzenle')} />}
            <Islem ikon="yazdir" yazi="Tüm etiketleri yazdır" disabled={!f.kayitlar.length} onClick={() => yazdir(f.kayitlar)} />
            <Islem ikon="yazdir" yazi="Fişi yazdır" kisayol="Ctrl+P" onClick={() => print()} />
          </IslemGrubu>
          {yaz && (acik || f.durum === 'tamamlandi') && <IslemGrubu anahtar="uretimfisi.silme" baslik="Silme işlemleri">
            {f.durum === 'tamamlandi' && <Islem ikon="yenile" yazi="Tamamlamayı geri al" tehlike disabled={is.mesgul} onClick={async () => {
              if (await onayla(`${f.no} tamamlaması geri alınsın mı? Stok hareketleri ve muhasebe fişi silinir, fiş üretimde durumuna döner.`, { tehlike: true })) is.calistir(() => api.uretimGeriAl(firmaId, id));
            }} />}
            {acik && <Islem ikon="sil" yazi="Fişi iptal et" tehlike disabled={is.mesgul} onClick={async () => {
              if (await onayla(`${f.no} iptal edilsin mi?${f.kayitlar.length ? ` ${f.kayitlar.length} üretim kaydı ve etiketi geçersiz olur.` : ''}`, { tehlike: true })) is.calistir(() => api.uretimIptal(firmaId, id));
            }} />}
          </IslemGrubu>}
          <IslemGrubu anahtar="uretimfisi.yardimci" baslik="Yardımcı işlemler">
            <Islem ikon="not" yazi="Reçeteyi aç" onClick={() => git(`uretim-recete-${f.receteId}`)} />
            {f.muhasebeFisId && <Islem ikon="muhasebe" yazi={`Muhasebe fişi ${f.muhasebeFisNo ?? ''}`} onClick={() => git(`muhfis-${f.muhasebeFisId}`)} />}
            <Islem ikon="karekod" yazi="İzlenebilirlik" onClick={() => git(`uretim-izle~${f.lotNo}`)} />
            <Islem ikon="kapat" yazi="Kapat" kisayol="Esc" onClick={() => git('uretim-fisler')} />
          </IslemGrubu>
        </>}>
          {is.hata && <div className="hata" role="alert">{is.hata}</div>}
          {uyarilar.length > 0 && <div className="uyari-kutu" role="status">{uyarilar.map((u) => <div key={u}>{u}</div>)}</div>}
          {f.durum === 'iptal' ? <div className="durum-bandi"><UretimDurumEtiketi d="iptal" /><span>Bu üretim fişi iptal edildi.</span></div> : (
            <ol className="akis">{AKIS.map((d, i) => {
              const k = AKIS.indexOf(f.durum);
              return <li key={d} className={i < k ? 'gecti' : i === k ? 'simdi' : ''}><span>{i < k || f.durum === 'tamamlandi' ? '✓' : i + 1}</span>{URETIM_DURUM_ADLARI[d]}</li>;
            })}</ol>
          )}
          <Kunye ogeler={[
            ['Evrak no', f.no], ['Tarih', tarih(f.tarih)], ['Reçete', `${f.receteKodu} · ${f.receteAdi}`], ['Malzeme', `${f.urunKodu} · ${f.urunAdi}`],
            ['Planlanan', `${miktar(f.planlananMiktar)} ${f.birim}`], ['Üretilen', f.durum === 'tamamlandi' ? `${miktar(f.uretilenMiktar)} ${f.birim}` : `${miktar(f.kayitMiktari)} ${f.birim} (${f.kayitSayisi} kayıt)`],
            ['Depo', f.depoAdi], ['Tüketim deposu', f.tuketimDepoAdi], ['Üretim tarihi', tarih(f.uretimTarihi)], ['SKT', f.skt ? tarih(f.skt) : ''], ['Parti no', f.lotNo],
            ['Planlanan başlangıç', zaman(f.planlananBaslangic)], ['Planlanan bitiş', zaman(f.planlananBitis)], ['Başlama', zaman(f.baslamaZamani)], ['Tamamlanma', zaman(f.tamamlanmaZamani)],
            ['Personel', f.personel], ['Durum', <UretimDurumEtiketi key="d" d={f.durum} />], ['Açıklama', f.aciklama],
          ]} />
          {f.toplamMaliyet != null && <OzetSerit ogeler={[
            { ikon: 'para', deger: tl(f.malzemeMaliyeti ?? 0), ad: 'malzeme' },
            { ikon: 'para', deger: tl(f.giderToplami ?? 0), ad: 'işletme + ek gider' },
            { ikon: 'para', deger: tl(f.toplamMaliyet), ad: 'toplam maliyet' },
            { ikon: 'stok', deger: `${tl(f.birimMaliyet ?? 0)} / ${f.birim}`, ad: 'birim maliyet' },
          ]} />}
          <section className="panel">
            <h2>Satırlar <small>Üretim ve tüketim</small></h2>
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>Tür</th><th>Malzeme</th><th className="s">Planlanan</th><th className="s">Beklenen</th><th className="s">Gerçekleşen</th><th className="s">Tolerans</th><th className="s">Stok</th><th className="s">Birim maliyet</th><th className="s">Satır maliyet</th><th /></tr></thead>
              <tbody>
                <tr className="uretim-satiri">
                  <td data-l="Tür"><span className="etiket durum yesil">Üretim</span></td>
                  <td data-l="Malzeme"><b>{f.urunKodu}</b> {f.urunAdi}</td>
                  <td data-l="Planlanan" className="s">{miktar(f.planlananMiktar)} {f.birim}</td><td className="s" />
                  <td data-l="Gerçekleşen" className="s">{miktar(f.durum === 'tamamlandi' ? f.uretilenMiktar : f.kayitMiktari)} {f.birim}</td><td className="s" /><td className="s" />
                  <td data-l="Birim maliyet" className="s">{f.birimMaliyet != null ? tl(f.birimMaliyet) : ''}</td>
                  <td data-l="Satır maliyet" className="s">{f.toplamMaliyet != null ? tl(f.toplamMaliyet) : ''}</td><td />
                </tr>
                {f.satirlar.map((s) => (
                  <tr key={s.id}>
                    <td data-l="Tür"><span className="etiket durum">Tüketim</span></td>
                    <td data-l="Malzeme"><b>{s.urunKodu}</b> {s.urunAdi}{s.sabit && <span className="etiket">Sabit</span>}{s.lotTakibi && <span className="etiket">Lot</span>}</td>
                    <td data-l="Planlanan" className="s">{miktar(s.planlanan)} {s.birim}</td>
                    <td data-l="Beklenen" className="s">{miktar(s.beklenen)}</td>
                    <td data-l="Gerçekleşen" className="s">{f.durum === 'tamamlandi' ? miktar(s.miktar) : '—'}</td>
                    <td data-l="Tolerans" className="s">%{miktar(s.tolerans)}</td>
                    <td data-l="Stok" className={`s${acik && s.stok < s.beklenen ? ' kotu' : ''}`}>{miktar(s.stok)}</td>
                    <td data-l="Birim maliyet" className="s">{tl(s.birimMaliyet)}</td>
                    <td data-l="Satır maliyet" className="s">{tl(m3((f.durum === 'tamamlandi' ? s.miktar : s.beklenen) * s.birimMaliyet))}</td>
                    <td>{f.durum === 'tamamlandi' && <ToleransEtiketi d={s.toleransDurumu} />}</td>
                  </tr>))}
              </tbody>
            </table></div>
          </section>
          {f.tasiyicilar.length > 0 && (
            <section className="panel">
              <h2>Taşıyıcılar <small>SSCC (GS1-128) palet / kasa / koli etiketleri</small></h2>
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th>#</th><th>Taşıyıcı</th><th>SSCC</th><th>Doluluk</th><th className="s">Net</th><th className="s">Dara</th><th className="s">Brüt</th><th>Durum</th><th /></tr></thead>
                <tbody>{f.tasiyicilar.map((t) => (
                  <tr key={t.id}>
                    <td data-l="#">{t.sira}</td>
                    <td data-l="Taşıyıcı">{t.tanimKodu ? <><b>{t.tanimKodu}</b> {t.tanimAdi}</> : TASIYICI_TIP_ADLARI[t.tip]}</td>
                    <td data-l="SSCC" className="kod">(00) {t.sscc}</td>
                    <td data-l="Doluluk">{doluluk(t, f.birim)}</td>
                    <td data-l="Net" className="s">{miktar(t.miktar)} {f.birim}</td>
                    <td data-l="Dara" className="s">{t.daraToplami ? `${miktar(t.daraToplami)} kg` : ''}</td>
                    <td data-l="Brüt" className="s">{t.brutKg != null ? `${miktar(t.brutKg)} kg` : ''}</td>
                    <td data-l="Durum">{t.kapali ? <span className="etiket durum yesil">Kapalı</span> : <span className="etiket durum mavi">Açık</span>}</td>
                    <td className="dugmeler-hucre">
                      <button className="kucuk" onClick={() => setOnizleme(tasiyiciEtiketVerisi(f, t, firma))}><Ikon ad="karekod" boyut={14} />Etiket</button>
                      <button className="kucuk" onClick={() => etiketleriYazdir([tasiyiciEtiketVerisi(f, t, firma)])}><Ikon ad="yazdir" boyut={14} />Yazdır</button>
                      {yaz && acik && !t.kapali && <button className="kucuk" disabled={is.mesgul} onClick={() => is.calistir(() => api.uretimTasiyiciKapat(firmaId, id, t.id))}>Kapat</button>}
                      {yaz && acik && t.kapali && <button className="kucuk" disabled={is.mesgul} title="Taşıyıcıyı yeniden açıp kayıt eklemeye devam et" onClick={() => is.calistir(() => api.uretimTasiyiciYenidenAc(firmaId, id, t.id))}>Aç</button>}
                    </td>
                  </tr>))}</tbody>
              </table></div>
            </section>
          )}
          <KayitTablosu f={f} yaz={!!(yaz && acik)} onizle={(k) => setOnizleme(kayitEtiketi(f, k, firma))} yazdir={(k) => yazdir([k])}
            tasi={(k, tid) => is.calistir(() => api.uretimKaydiTasi(firmaId, id, k.id, tid))}
            sil={async (k) => { if (await onayla(`${k.seriNo} kaydı ve etiketi silinsin mi?`, { tehlike: true })) is.calistir(() => api.uretimKaydiSil(firmaId, id, k.id)); }} />
          {f.hareketler.length > 0 && (
            <section className="panel">
              <h2>Stok hareketleri</h2>
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th>Hareket</th><th>Malzeme</th><th>Depo</th><th className="s">Miktar</th><th>Lot</th><th>SKT</th><th className="s">Birim maliyet</th></tr></thead>
                <tbody>{f.hareketler.map((h) => (
                  <tr key={h.id}>
                    <td data-l="Hareket"><span className={`etiket durum ${h.yon > 0 ? 'yesil' : ''}`}>{h.yon > 0 ? 'Üretim girişi' : 'Üretime çıkış'}</span></td>
                    <td data-l="Malzeme"><b>{h.urunKodu}</b> {h.urunAdi}</td>
                    <td data-l="Depo">{h.depoAdi}</td>
                    <td data-l="Miktar" className={`s ${h.yon > 0 ? 'iyi' : 'kotu'}`}>{h.yon > 0 ? '+' : '−'}{miktar(h.miktar)} {h.birim}</td>
                    <td data-l="Lot" className="kod">{h.lotNo ?? ''}</td>
                    <td data-l="SKT">{h.skt ? tarih(h.skt) : ''}</td>
                    <td data-l="Birim maliyet" className="s">{h.birimMaliyet != null ? tl(h.birimMaliyet) : ''}</td>
                  </tr>))}</tbody>
              </table></div>
            </section>
          )}
          {pencere === 'tamamla' && <TamamlaPenceresi f={f} kapat={() => setPencere(undefined)} tamamla={async (g) => {
            const d = await api.uretimTamamla(firmaId, id, g);
            setUyarilar(d.uyarilar ?? []); yenile();
          }} />}
          <TasiyiciAcPenceresi f={f} acik={pencere === 'tasiyici'} kapat={() => setPencere(undefined)} ac={async (tanimId) => {
            await api.uretimTasiyiciAc(firmaId, id, tanimId); yenile();
          }} />
          {pencere === 'duzenle' && <DuzenlePenceresi f={f} kapat={() => setPencere(undefined)} kaydet={async (g) => { await api.uretimFisiGuncelle(firmaId, id, g); yenile(); }} />}
          <EtiketPenceresi veri={onizleme} kapat={() => setOnizleme(undefined)} />
        </ListeDuzeni>
      )}
    </>
  );
}

function KayitTablosu({ f, yaz, onizle, yazdir, sil, tasi, son }: {
  f: UretimFisDetay; yaz: boolean; onizle: (k: UretimKaydi) => void; yazdir: (k: UretimKaydi) => void; sil: (k: UretimKaydi) => void;
  tasi?: (k: UretimKaydi, tasiyiciId: string | null) => void; son?: number;
}) {
  const tasiyici = (tid: string | null) => f.tasiyicilar.find((t) => t.id === tid);
  const liste = son ? [...f.kayitlar].reverse().slice(0, son) : f.kayitlar;
  return (
    <section className="panel">
      <h2>Üretim kayıtları <small>{f.kayitSayisi} kayıt · {miktar(f.kayitMiktari)} {f.birim}</small></h2>
      {f.kayitlar.length === 0 ? <p className="bos">Henüz üretim kaydı yok. Her kayıt için karekodlu etiket basılır.</p> : (
        <div className="scroll"><table className="stack veri-izgara sik">
          <thead><tr><th>#</th><th>Seri no</th><th>Taşıyıcı</th><th className="s">Miktar</th><th className="s">Dara</th><th>Karekod</th><th>Personel</th><th>Zaman</th><th className="s">Basım</th><th /></tr></thead>
          <tbody>{liste.map((k) => (
            <tr key={k.id}>
              <td data-l="#">{k.sira}</td>
              <td data-l="Seri no" className="kod">{k.seriNo}</td>
              <td data-l="Taşıyıcı">{yaz && tasi && f.tasiyicilar.length ? (
                <select className="kucuk-secim" aria-label={`${k.seriNo} taşıyıcısı`} value={k.tasiyiciId ?? ''} onChange={(e) => tasi(k, e.target.value || null)}>
                  <option value="">Taşıyıcısız</option>
                  {f.tasiyicilar.filter((t) => !t.kapali || t.id === k.tasiyiciId).map((t) => <option key={t.id} value={t.id}>{tasiyiciAdi(t)} · …{t.sscc.slice(-6)}</option>)}
                </select>
              ) : (() => { const t = tasiyici(k.tasiyiciId); return t ? <span title={`SSCC ${t.sscc}`}>{tasiyiciAdi(t)}</span> : ''; })()}</td>
              <td data-l="Miktar" className="s">{miktar(k.miktar)} {f.birim}</td>
              <td data-l="Dara" className="s">{k.dara ? miktar(k.dara) : ''}</td>
              <td data-l="Karekod"><span className={`etiket ${k.etiket.gs1 ? 'durum yesil' : ''}`} title={k.etiket.icerik}>{k.etiket.gs1 ? (k.etiket.sembol === 'qrcode' ? 'GS1 Digital Link' : k.etiket.sembol === 'gs1qrcode' ? 'GS1 QR' : 'GS1 DataMatrix') : 'İç karekod'}</span></td>
              <td data-l="Personel">{k.personel ?? ''}</td>
              <td data-l="Zaman">{zaman(k.zaman)}</td>
              <td data-l="Basım" className="s">{k.basimSayisi || '—'}</td>
              <td className="dugmeler-hucre">
                <button className="kucuk" onClick={() => onizle(k)}><Ikon ad="karekod" boyut={14} />Etiket</button>
                <button className="kucuk" onClick={() => yazdir(k)}><Ikon ad="yazdir" boyut={14} />Yazdır</button>
                {yaz && <button className="kucuk ikon-dugme" aria-label="Kaydı sil" onClick={() => sil(k)}><Ikon ad="sil" boyut={14} /></button>}
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
    </section>
  );
}

function EtiketPenceresi({ veri, kapat }: { veri?: EtiketVerisi; kapat: () => void }) {
  return (
    <Pencere baslik={veri ? `Etiket · ${veri.baslik}` : 'Etiket'} acik={!!veri} kapat={kapat} kaydetYazi="Yazdır" genis onKaydet={async () => { if (veri) etiketleriYazdir([veri]); }}>
      {veri && <div className="etiket-pencere">
        <EtiketOnizleme veri={veri} />
        {veri.icerik && <p className="kod gs1-metin">{veri.icerik}</p>}
      </div>}
    </Pencere>
  );
}

function TamamlaPenceresi({ f, kapat, tamamla }: { f: UretimFisDetay; kapat: () => void; tamamla: (g: { uretilen?: number; ekGider?: number; satirlar?: { id: string; miktar: number }[] }) => Promise<void> }) {
  const ilk = f.qrOlustur && f.kayitMiktari > 0 ? f.kayitMiktari : f.planlananMiktar;
  const [uretilen, setUretilen] = useState<number | null>(m3(ilk));
  const [ekGider, setEkGider] = useState<number | null>(f.ekGider || null);
  const [elle, setElle] = useState<Record<string, number | null>>({});
  const beklenen = (s: UretimFisDetay['satirlar'][number]) => m3(s.sabit ? s.planlanan : (s.planlanan * (uretilen ?? 0)) / f.planlananMiktar);
  const kayitliUretim = f.qrOlustur && f.kayitlar.length > 0;
  return (
    <Pencere baslik={`Üretimi tamamla · ${f.no}`} acik kapat={kapat} kaydetYazi="Tamamla" genis onKaydet={async () => {
      const satirlar = Object.entries(elle).filter(([, v]) => v != null).map(([id, v]) => ({ id, miktar: v! }));
      await tamamla({ uretilen: kayitliUretim ? undefined : uretilen ?? undefined, ekGider: ekGider ?? 0, satirlar: satirlar.length ? satirlar : undefined });
    }}>
      <div className="izgara">
        <label>Üretilen miktar ({f.birim})<SayiKutusu id="tamamla-uretilen" deger={uretilen} disabled={kayitliUretim} degistir={setUretilen} />
          {kayitliUretim && <small className="ipucu">Üretim kayıtlarının toplamı ({f.kayitSayisi} etiket).</small>}</label>
        <label>Ek gider (TL)<SayiKutusu deger={ekGider} degistir={setEkGider} /></label>
      </div>
      <p className="not">Malzemeler {f.tuketimDepoAdi} deposundan, lot takipli olanlar son kullanma tarihi en yakın partiden (FEFO) düşülür. Gerçek tüketim farklıysa miktarı düzeltin.</p>
      <div className="scroll"><table className="veri-izgara sik">
        <thead><tr><th>Malzeme</th><th className="s">Beklenen</th><th className="s">Gerçek tüketim</th><th className="s">Stok</th><th>Tolerans</th></tr></thead>
        <tbody>{f.satirlar.map((s) => {
          const b = beklenen(s);
          const g = elle[s.id] ?? b;
          return (
            <tr key={s.id}>
              <td><b>{s.urunKodu}</b> {s.urunAdi}</td>
              <td className="s">{miktar(b)} {s.birim}</td>
              <td className="s"><SayiKutusu aria-label={`${s.urunAdi} tüketim`} deger={elle[s.id] ?? null} placeholder={String(b).replace('.', ',')} degistir={(n) => setElle((x) => ({ ...x, [s.id]: n }))} style={{ width: 100 }} /></td>
              <td className={`s${s.stok < g ? ' kotu' : ''}`}>{miktar(s.stok)}</td>
              <td><ToleransEtiketi d={toleransDurumu(b, g, s.tolerans)} /> <small>%{miktar(s.tolerans)}</small></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {f.ayar.toleransEngelle && <p className="not">Tolerans dışı tüketim ayarlarda engelli: aralık dışındaki satırlar kaydı durdurur.</p>}
    </Pencere>
  );
}

function DuzenlePenceresi({ f, kapat, kaydet }: { f: UretimFisDetay; kapat: () => void; kaydet: (g: Record<string, unknown>) => Promise<void> }) {
  const [m, setM] = useState<number | null>(f.planlananMiktar);
  const [ekGider, setEkGider] = useState<number | null>(f.ekGider || null);
  const [x, setX] = useState({ uretimTarihi: f.uretimTarihi, skt: f.skt ?? '', lotNo: f.lotNo, planlananBaslangic: f.planlananBaslangic?.slice(0, 16) ?? '', planlananBitis: f.planlananBitis?.slice(0, 16) ?? '', personel: f.personel ?? '', aciklama: f.aciklama ?? '' });
  const al = (k: keyof typeof x) => ({ value: x[k], onChange: (e: { target: { value: string } }) => setX((y) => ({ ...y, [k]: e.target.value })) });
  const kilitli = f.kayitlar.length > 0;
  return (
    <Pencere baslik={`Fişi düzenle · ${f.no}`} acik kapat={kapat} onKaydet={() => kaydet({
      planlananMiktar: m ?? f.planlananMiktar, ekGider: ekGider ?? 0, personel: x.personel || undefined, aciklama: x.aciklama || undefined,
      planlananBaslangic: x.planlananBaslangic || undefined, planlananBitis: x.planlananBitis || undefined,
      ...(kilitli ? {} : { uretimTarihi: x.uretimTarihi, skt: x.skt || undefined, lotNo: x.lotNo || undefined }),
    })}>
      <div className="izgara">
        <label>Planlanan miktar ({f.birim})<SayiKutusu deger={m} degistir={setM} /></label>
        <label>Ek gider (TL)<SayiKutusu deger={ekGider} degistir={setEkGider} /></label>
        <label>Üretim tarihi<input type="date" disabled={kilitli} {...al('uretimTarihi')} /></label>
        <label>Son kullanma tarihi<input type="date" disabled={kilitli} {...al('skt')} /></label>
        <label>Parti (lot) no<input disabled={kilitli} maxLength={20} {...al('lotNo')} /></label>
        <label>Planlanan başlangıç<input type="datetime-local" {...al('planlananBaslangic')} /></label>
        <label>Planlanan bitiş<input type="datetime-local" {...al('planlananBitis')} /></label>
        <label>Personel<input {...al('personel')} /></label>
        <label className="genis">Açıklama<input {...al('aciklama')} /></label>
      </div>
      {kilitli && <p className="not">Etiket basılmış kayıt olduğu için lot, SKT ve üretim tarihi değiştirilemez.</p>}
    </Pencere>
  );
}

// ------------------------------------------------------------------ Bağımsız üretim kaydı girişi

export function UretimKaydiGirisi({ fisId }: { fisId?: string }) {
  const { api, firmaId, git, izin, ben } = useBaglam();
  const { veri: fisler, yenile: fisYenile } = useVeri(() => api.uretimFisleri(firmaId), [firmaId]);
  // Üretimdeki fişler önce: tartım ekranı çoğunlukla süren üretime kayıt girer.
  const aciklar = (fisler ?? []).filter((x) => x.durum === 'planlandi' || x.durum === 'uretimde')
    .sort((a, b) => (a.durum === b.durum ? 0 : a.durum === 'uretimde' ? -1 : 1));
  const [secili, setSecili] = useState(fisId ?? '');
  const fid = secili || aciklar[0]?.id || '';
  const { veri: f, hata, yenile } = useVeri(() => (fid ? api.uretimFisi(firmaId, fid) : Promise.resolve(undefined)), [firmaId, fid]);
  const [brut, setBrut] = useState<number | null>(null);
  const [dara, setDara] = useState<number | null>(null);
  const [m, setM] = useState<number | null>(null);
  const [adet, setAdet] = useState<number | null>(1);
  const [personel, setPersonel] = useState('');
  const [otoYazdir, setOtoYazdir] = useState(true);
  const [son, setSon] = useState<EtiketVerisi>();
  /** 'oto': son açık uygun taşıyıcı (yoksa reçetenin taşıyıcısı açılır), 'yok': taşıyıcısız, aksi halde taşıyıcı id. */
  const [tasiyiciSecim, setTasiyiciSecim] = useState('oto');
  const [acPencere, setAcPencere] = useState(false);
  const is = useIslem(() => { yenile(); fisYenile(); });
  const yaz = izin('stok.yaz');
  const firma = ben.firmalar.find((x) => x.id === firmaId)?.unvan;
  const kg = !!f?.kgBazli;
  const net = kg ? m3((brut ?? 0) - (dara ?? 0)) : m ?? 0;
  useEffect(() => { if (f && !kg && m == null) setM(f.qrOlustur && f.receteMiktari ? 1 : f.planlananMiktar); }, [f, kg, m]);
  useEffect(() => { if (f?.personel && !personel) setPersonel(f.personel); }, [f, personel]);
  const kalan = f ? Math.max(0, m3(f.planlananMiktar - f.kayitMiktari)) : 0;
  const aciklarT = f?.tasiyicilar.filter((t) => !t.kapali) ?? [];
  const seciliT = aciklarT.find((t) => t.id === tasiyiciSecim);
  // Seçilen taşıyıcı dolup kapanınca otomatiğe dön.
  useEffect(() => { if (f?.tasiyicilar.find((t) => t.id === tasiyiciSecim)?.kapali) setTasiyiciSecim('oto'); }, [f, tasiyiciSecim]);
  /** Kapatılacak taşıyıcı: seçilen, yoksa son açık. */
  const kapanacak = seciliT ?? aciklarT.at(-1);
  const kaydet = async () => {
    if (!f || !(net > 0)) { is.setHata(kg ? 'Brüt tartım daradan büyük olmalı.' : 'Miktar girin.'); return; }
    const r = await is.calistir(() => api.uretimKaydiEkle(firmaId, f.id, {
      miktar: net, dara: kg ? dara ?? 0 : undefined, adet: adet ?? 1, personel: personel || undefined,
      ...(seciliT ? { tasiyiciId: seciliT.id } : tasiyiciSecim === 'yok' ? { tasiyicisiz: true } : {}),
    }));
    if (!r) return;
    // Dolup kapanan taşıyıcının lojistik etiketi de basılır.
    const kapanan = r.fis.tasiyicilar.filter((t) => t.kapali && f.tasiyicilar.some((x) => x.id === t.id && !x.kapali));
    if (otoYazdir && kapanan.length) etiketleriYazdir(kapanan.map((t) => tasiyiciEtiketVerisi(r.fis, t, firma)));
    const etiketler = r.eklenen.map((k) => kayitEtiketi(r.fis, r.fis.kayitlar.find((x) => x.id === k.id) ?? k, firma));
    setSon(etiketler.at(-1));
    if (otoYazdir) {
      etiketleriYazdir(etiketler);
      for (const k of r.eklenen) await api.uretimEtiketBasildi(firmaId, f.id, k.id).catch(() => undefined);
    }
    if (kg) setBrut(null);
    document.getElementById(kg ? 'kayit-brut' : 'kayit-miktar')?.focus();
  };
  useKisayollar({ F2: yaz && kaydet, Escape: () => git(f ? `uretim-fis-${f.id}` : 'uretim-fisler') });
  return (
    <>
      <SayfaSerit ikon="karekod" baslik="Bağımsız üretim kaydı girişi" sayi={f && `${f.no} · ${f.lotNo}`}>
        <label className="filtre-secici">Üretim fişi<select id="kayit-fis" value={fid} onChange={(e) => { setSecili(e.target.value); setM(null); setSon(undefined); }}>
          {!aciklar.length && <option value="">Açık üretim fişi yok</option>}
          {aciklar.map((x) => <option key={x.id} value={x.id}>{x.no} · {x.urunAdi} ({URETIM_DURUM_ADLARI[x.durum]})</option>)}
        </select></label>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!!fid && !f && !hata} />
      {fisler && !aciklar.length && <p className="bos">Planlanan ya da üretimdeki fiş yok. <button className="sade" onClick={() => git('uretim-yeni')}>Yeni üretim fişi</button></p>}
      {f && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="uretimkayit.islem" baslik="İşlemler">
            <Islem ikon="kaydet" yazi="Kaydet ve etiket bas" kisayol="F2" disabled={!yaz || is.mesgul} onClick={kaydet} />
            <Islem ikon="toplama" yazi="Yeni taşıyıcı aç" disabled={!yaz || is.mesgul || !f.ayar.gs1FirmaOneki}
              title={f.ayar.gs1FirmaOneki ? undefined : 'Önce etiket ayarlarına GS1 firma ön ekini girin.'}
              onClick={() => setAcPencere(true)} />
            {kapanacak && <Islem ikon="onay" yazi="Taşıyıcıyı kapat, etiket bas" title={`${tasiyiciAdi(kapanacak)} · SSCC ${kapanacak.sscc}`} disabled={!yaz || is.mesgul} onClick={async () => {
              const d = await is.calistir(() => api.uretimTasiyiciKapat(firmaId, f.id, kapanacak.id));
              const t = d?.tasiyicilar.find((x) => x.id === kapanacak.id);
              if (d && t) etiketleriYazdir([tasiyiciEtiketVerisi(d, t, firma)]);
            }} />}
            <Islem ikon="irsaliye" yazi="Üretim fişini aç" onClick={() => git(`uretim-fis-${f.id}`)} />
            <Islem ikon="kapat" yazi="Kapat" kisayol="Esc" onClick={() => git(`uretim-fis-${f.id}`)} />
          </IslemGrubu>
        </>}>
          {is.hata && <div className="hata" role="alert">{is.hata}</div>}
          <div className="uretim-kayit-duzen">
            <section className="panel panel-form">
              <h2>{f.urunKodu} · {f.urunAdi}</h2>
              <div className="uretim-sayaclar">
                <div><span>Planlanan</span><b>{miktar(f.planlananMiktar)}</b><small>{f.birim}</small></div>
                <div><span>Üretilen</span><b>{miktar(f.kayitMiktari)}</b><small>{f.kayitSayisi} etiket</small></div>
                <div className={kalan === 0 ? 'iyi' : ''}><span>Kalan</span><b>{miktar(kalan)}</b><small>{f.birim}</small></div>
              </div>
              <div className="cubuk"><i style={{ width: `${Math.min(100, (f.kayitMiktari / f.planlananMiktar) * 100)}%` }} /></div>
              <div className="izgara">
                {kg ? <>
                  <label>Brüt tartım (kg)<SayiKutusu id="kayit-brut" autoFocus deger={brut} disabled={!yaz} degistir={setBrut} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); kaydet(); } }} /></label>
                  <label>Dara (kg)<SayiKutusu id="kayit-dara" deger={dara} disabled={!yaz} degistir={setDara} /></label>
                  <label>Net (kg)<input readOnly value={net > 0 ? miktar(net) : ''} /></label>
                </> : (
                  <label>Kayıt başına miktar ({f.birim})<SayiKutusu id="kayit-miktar" autoFocus deger={m} disabled={!yaz} degistir={setM} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); kaydet(); } }} /></label>
                )}
                <label>Etiket adedi<SayiKutusu id="kayit-adet" deger={adet} disabled={!yaz} degistir={setAdet} /></label>
                <label>Personel<input value={personel} disabled={!yaz} onChange={(e) => setPersonel(e.target.value)} /></label>
                <label>Taşıyıcı<select id="kayit-tasiyici" value={seciliT ? seciliT.id : tasiyiciSecim === 'yok' ? 'yok' : 'oto'} disabled={!yaz} onChange={(e) => setTasiyiciSecim(e.target.value)}>
                  <option value="oto">Otomatik</option>
                  {aciklarT.map((t) => <option key={t.id} value={t.id}>{tasiyiciAdi(t)} · {doluluk(t, f.birim)}</option>)}
                  {!f.tasiyiciZorunlu && <option value="yok">Taşıyıcısız</option>}
                </select>{seciliT && <small className="ipucu">SSCC {seciliT.sscc}{seciliT.brutKg != null ? ` · brüt ${miktar(seciliT.brutKg)} kg` : ''}</small>}</label>
              </div>
              <label className="kutu"><input type="checkbox" checked={otoYazdir} onChange={(e) => setOtoYazdir(e.target.checked)} />Kaydedince etiketi yazdır</label>
              <button className="ana buyuk" disabled={!yaz || is.mesgul} onClick={kaydet}><Ikon ad="karekod" />Kaydet ve etiket bas <kbd>F2</kbd></button>
              <p className="not">Lot {f.lotNo} · Üretim {tarih(f.uretimTarihi)}{f.skt && ` · SKT ${tarih(f.skt)}`} · {KAREKOD_TIP_ADLARI[f.ayar.karekodTipi]}{f.satilamaz && ' · Satılamaz (iç karekod)'}</p>
            </section>
            <section className="panel">
              <h2>Son etiket</h2>
              {son ? <><EtiketOnizleme veri={son} olcek={2.6} /><button className="kucuk" onClick={() => etiketleriYazdir([son])}><Ikon ad="yazdir" boyut={14} />Tekrar yazdır</button></>
                : <p className="bos">Kaydedilen ilk etiket burada görünür.</p>}
            </section>
          </div>
          <TasiyiciAcPenceresi f={f} acik={acPencere} kapat={() => setAcPencere(false)} ac={async (tanimId) => {
            const d = await api.uretimTasiyiciAc(firmaId, f.id, tanimId);
            const t = d.tasiyicilar.at(-1);
            if (t) setTasiyiciSecim(t.id);
            if (t && otoYazdir) etiketleriYazdir([tasiyiciEtiketVerisi(d, t, firma)]);
            yenile();
          }} />
          <KayitTablosu f={f} yaz={yaz} son={15} onizle={(k) => setSon(kayitEtiketi(f, k, firma))}
            tasi={(k, tid) => is.calistir(() => api.uretimKaydiTasi(firmaId, f.id, k.id, tid))}
            yazdir={async (k) => { etiketleriYazdir([kayitEtiketi(f, k, firma)]); await api.uretimEtiketBasildi(firmaId, f.id, k.id).catch(() => undefined); yenile(); }}
            sil={async (k) => { if (await onayla(`${k.seriNo} kaydı ve etiketi silinsin mi?`, { tehlike: true })) is.calistir(() => api.uretimKaydiSil(firmaId, f.id, k.id)); }} />
        </ListeDuzeni>
      )}
    </>
  );
}

// ------------------------------------------------------------------ Rapor

const ayBasi = () => `${bugun().slice(0, 8)}01`;

export function UretimRaporuSayfasi() {
  const { api, firmaId } = useBaglam();
  const [d, setD] = useState({ baslangic: ayBasi(), bitis: bugun() });
  const { veri, hata } = useVeri(() => api.uretimRaporu(firmaId, d), [firmaId, d.baslangic, d.bitis]);
  const top = veri?.urunler.reduce((t, u) => ({ malzeme: t.malzeme + u.malzeme, gider: t.gider + u.gider, toplam: t.toplam + u.toplam, etiket: t.etiket + u.etiketSayisi }), { malzeme: 0, gider: 0, toplam: 0, etiket: 0 });
  return (
    <>
      <SayfaSerit ikon="rapor" baslik="Üretim fişleri detaylı raporu">
        <label className="filtre-secici">Başlangıç<input type="date" value={d.baslangic} onChange={(e) => setD((x) => ({ ...x, baslangic: e.target.value }))} /></label>
        <label className="filtre-secici">Bitiş<input type="date" value={d.bitis} onChange={(e) => setD((x) => ({ ...x, bitis: e.target.value }))} /></label>
        <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && top && (
        <>
          <OzetSerit ogeler={[
            { ikon: 'not', deger: veri.durumlar.planlandi, ad: 'planlanan fiş' }, { ikon: 'uretim', deger: veri.durumlar.uretimde, ad: 'üretimde' },
            { ikon: 'onay', deger: veri.durumlar.tamamlandi, ad: 'tamamlanan' }, { ikon: 'para', deger: tl(top.toplam), ad: 'üretim maliyeti' }, { ikon: 'karekod', deger: top.etiket, ad: 'etiket' },
          ]} />
          <section className="panel">
            <h2>Mamul bazında üretim</h2>
            {veri.urunler.length === 0 ? <p className="bos">Bu tarih aralığında tamamlanan üretim yok.</p> : (
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th>Mamul</th><th className="s">Fiş</th><th className="s">Planlanan</th><th className="s">Üretilen</th><th className="s">Gerçekleşme</th><th className="s">Malzeme</th><th className="s">Gider</th><th className="s">Toplam</th><th className="s">Birim maliyet</th><th className="s">Etiket</th></tr></thead>
                <tbody>{veri.urunler.map((u) => (
                  <tr key={u.urunId}>
                    <td data-l="Mamul"><b>{u.urunKodu}</b> {u.urunAdi}</td>
                    <td data-l="Fiş" className="s">{u.fisSayisi}</td>
                    <td data-l="Planlanan" className="s">{miktar(u.planlanan)} {u.birim}</td>
                    <td data-l="Üretilen" className="s">{miktar(u.uretilen)} {u.birim}</td>
                    <td data-l="Gerçekleşme" className="s">{u.planlanan ? `%${miktar(Math.round((u.uretilen / u.planlanan) * 1000) / 10)}` : '—'}</td>
                    <td data-l="Malzeme" className="s">{tl(u.malzeme)}</td>
                    <td data-l="Gider" className="s">{tl(u.gider)}</td>
                    <td data-l="Toplam" className="s"><b>{tl(u.toplam)}</b></td>
                    <td data-l="Birim maliyet" className="s">{u.birimMaliyet != null ? tl(u.birimMaliyet) : '—'}</td>
                    <td data-l="Etiket" className="s">{u.etiketSayisi}</td>
                  </tr>))}</tbody>
                <tfoot><tr><td>Toplam</td><td /><td /><td /><td /><td className="s">{tl(top.malzeme)}</td><td className="s">{tl(top.gider)}</td><td className="s">{tl(top.toplam)}</td><td /><td className="s">{top.etiket}</td></tr></tfoot>
              </table></div>
            )}
          </section>
          {veri.tuketim.length > 0 && (
            <section className="panel">
              <h2>Malzeme tüketimi ve sapma</h2>
              <div className="scroll"><table className="stack veri-izgara sik">
                <thead><tr><th>Malzeme</th><th className="s">Reçeteye göre</th><th className="s">Gerçek</th><th className="s">Sapma</th><th className="s">Tutar</th></tr></thead>
                <tbody>{veri.tuketim.map((t) => (
                  <tr key={t.urunId}>
                    <td data-l="Malzeme"><b>{t.urunKodu}</b> {t.urunAdi}</td>
                    <td data-l="Reçeteye göre" className="s">{miktar(t.beklenen)} {t.birim}</td>
                    <td data-l="Gerçek" className="s">{miktar(t.miktar)} {t.birim}</td>
                    <td data-l="Sapma" className={`s${Math.abs(t.sapma) > 0.0005 ? (t.sapma > 0 ? ' kotu' : ' iyi') : ''}`}>{t.sapma > 0 ? '+' : ''}{miktar(t.sapma)}</td>
                    <td data-l="Tutar" className="s">{tl(t.tutar)}</td>
                  </tr>))}</tbody>
              </table></div>
            </section>
          )}
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ İzlenebilirlik

export function Izlenebilirlik({ ilk }: { ilk?: string }) {
  const { api, firmaId, git } = useBaglam();
  const [kod, setKod] = useState(ilk ?? '');
  const [aranan, setAranan] = useState(ilk ?? '');
  const { veri, hata } = useVeri(() => (aranan.trim() ? api.uretimIzle(firmaId, aranan.trim()) : Promise.resolve(undefined)), [firmaId, aranan]);
  return (
    <>
      <SayfaSerit ikon="karekod" baslik="Lot / karekod izlenebilirlik" />
      <form className="barkod-okut" onSubmit={(e) => { e.preventDefault(); setAranan(kod); }}>
        <Ikon ad="karekod" />
        <input id="izle-kod" autoFocus value={kod} onChange={(e) => setKod(e.target.value)} placeholder="Karekodu okutun ya da lot, seri no, SSCC veya fiş no yazın" />
        <button className="ana" type="submit">Bul</button>
      </form>
      <p className="not">Okuyucudan gelen GS1 verisi (ör. ]d2010869…) çözülür; ürün etiketindeki seri no ile kaydın kendisi, lot ile üretim fişi bulunur.</p>
      <Durum hata={hata} yukleniyor={false} />
      {veri && !veri.bulundu && <p className="bos">"{veri.kod}" için üretim kaydı bulunamadı.</p>}
      {veri?.bulundu && (() => {
        const f = veri.fis;
        const k = f.kayitlar.find((x) => x.id === veri.kayitId);
        return (
          <>
            <Kunye ogeler={[
              ['Üretim fişi', <a key="f" href={`#uretim-fis-${f.id}`}>{f.no}</a>], ['Mamul', `${f.urunKodu} · ${f.urunAdi}`], ['Parti no', f.lotNo], ['Üretim tarihi', tarih(f.uretimTarihi)],
              ['SKT', f.skt ? tarih(f.skt) : ''], ['Üretilen', `${miktar(f.durum === 'tamamlandi' ? f.uretilenMiktar : f.kayitMiktari)} ${f.birim}`], ['Durum', <UretimDurumEtiketi key="d" d={f.durum} />],
              ['Seri no', k?.seriNo], ['Kayıt miktarı', k ? `${miktar(k.miktar)} ${f.birim}` : ''], ['Personel', k?.personel ?? f.personel],
            ]} />
            {k?.etiket.alanlar.length ? <section className="panel"><h2>Etiketteki GS1 alanları</h2><Gs1Alanlari alanlar={k.etiket.alanlar} /></section> : null}
            <section className="panel">
              <h2>Geriye doğru: kullanılan malzeme partileri</h2>
              {f.hareketler.filter((h) => h.yon < 0).length === 0 ? <p className="bos">Üretim henüz tamamlanmadı; malzeme çıkışı yok.</p> : (
                <div className="scroll"><table className="stack veri-izgara sik">
                  <thead><tr><th>Malzeme</th><th>Lot</th><th>SKT</th><th className="s">Miktar</th><th>Depo</th></tr></thead>
                  <tbody>{f.hareketler.filter((h) => h.yon < 0).map((h) => (
                    <tr key={h.id}><td data-l="Malzeme"><b>{h.urunKodu}</b> {h.urunAdi}</td><td data-l="Lot" className="kod">{h.lotNo ?? '—'}</td><td data-l="SKT">{h.skt ? tarih(h.skt) : ''}</td>
                      <td data-l="Miktar" className="s">{miktar(h.miktar)} {h.birim}</td><td data-l="Depo">{h.depoAdi}</td></tr>))}</tbody>
                </table></div>
              )}
            </section>
            <section className="panel">
              <h2>İleriye doğru: partinin sonraki hareketleri</h2>
              {veri.sonrakiHareketler.length === 0 ? <p className="bos">Bu partiden henüz çıkış (satış, transfer) yok.</p> : (
                <div className="scroll"><table className="stack veri-izgara sik">
                  <thead><tr><th>Tarih</th><th>Hareket</th><th>Belge</th><th>Depo</th><th className="s">Miktar</th></tr></thead>
                  <tbody>{veri.sonrakiHareketler.map((h, i) => (
                    <tr key={i}><td data-l="Tarih">{tarih(h.tarih)}</td><td data-l="Hareket">{h.tur}</td><td data-l="Belge">{h.belgeNo ?? ''}</td><td data-l="Depo">{h.depoAdi}</td>
                      <td data-l="Miktar" className={`s ${h.yon > 0 ? 'iyi' : 'kotu'}`}>{h.yon > 0 ? '+' : '−'}{miktar(h.miktar)}</td></tr>))}</tbody>
                </table></div>
              )}
            </section>
            <button className="sade" onClick={() => git(`uretim-fis-${f.id}`)}>Üretim fişini aç →</button>
          </>
        );
      })()}
    </>
  );
}

// ------------------------------------------------------------------ Ayarlar

const ORNEK_BARKOD = '8690000000104';

export function UretimAyarlari() {
  const { api, firmaId, izin, ben } = useBaglam();
  const { veri, hata } = useVeri(() => api.uretimAyar(firmaId), [firmaId]);
  const [a, setA] = useState<UretimAyari>();
  const [mesaj, setMesaj] = useState<{ iyi: boolean; metin: string }>();
  useEffect(() => { if (veri) setA(veri); }, [veri]);
  const yaz = izin('stok.yaz');
  const firma = ben.firmalar.find((x) => x.id === firmaId)?.unvan;
  const ornek = useMemo<EtiketVerisi | undefined>(() => {
    if (!a) return undefined;
    // Ayarların etikete etkisini gösteren örnek: 25,12 kg köfte harcı.
    return kayitEtiketi(
      { urunAdi: 'Örnek ürün', urunKodu: 'MAM-001', birim: 'KG', uretimTarihi: bugun(), skt: sktHesapla(bugun(), 3), lotNo: '2612180001', satilamaz: false, ayar: a } as UretimFisDetay,
      { seriNo: '2612180001-001', miktar: 25.12, etiket: ornekEtiket(a) },
      firma,
    );
  }, [a, firma]);
  if (!a) return <><SayfaSerit ikon="etiket" baslik="Etiket ve üretim ayarları" /><Durum hata={hata} yukleniyor={!hata} /></>;
  const degis = <K extends keyof UretimAyari>(k: K, v: UretimAyari[K]) => setA((x) => (x ? { ...x, [k]: v } : x));
  const kaydet = async () => {
    const h = uretimAyariHatasi(a);
    if (h) { setMesaj({ iyi: false, metin: h }); return; }
    try { setA(await api.uretimAyarKaydet(firmaId, a)); setMesaj({ iyi: true, metin: 'Ayarlar kaydedildi.' }); } catch (e) { setMesaj({ iyi: false, metin: hataMesaji(e) }); }
  };
  return (
    <>
      <SayfaSerit ikon="etiket" baslik="Etiket ve üretim ayarları" />
      {mesaj && <div className={mesaj.iyi ? 'basari' : 'hata'} role={mesaj.iyi ? 'status' : 'alert'}>{mesaj.metin}</div>}
      <div className="uretim-ayar-duzen">
        <section className="panel panel-form">
          <h2>GS1 ve karekod</h2>
          <div className="izgara">
            <label>GS1 firma ön eki<input id="ayar-onek" inputMode="numeric" maxLength={12} value={a.gs1FirmaOneki ?? ''} disabled={!yaz} placeholder="ör. 8690000"
              onChange={(e) => degis('gs1FirmaOneki', e.target.value.replace(/\D/g, '') || null)} /><small className="ipucu">GS1 Türkiye üyeliğinizdeki ön ek; SSCC (palet) numaraları için gerekir.</small></label>
            <label>SSCC uzantı hanesi<SayiKutusu deger={a.ssccUzanti} disabled={!yaz} degistir={(n) => degis('ssccUzanti', n ?? 0)} /></label>
            <label>Karekod tipi<select id="ayar-karekod" value={a.karekodTipi} disabled={!yaz} onChange={(e) => degis('karekodTipi', e.target.value as UretimAyari['karekodTipi'])}>
              {KAREKOD_TIPLERI.map((k) => <option key={k} value={k}>{KAREKOD_TIP_ADLARI[k]}</option>)}</select></label>
            {a.karekodTipi === 'dijitalLink' && <label>Digital Link alan adı<input value={a.dijitalLinkAlanAdi} disabled={!yaz} onChange={(e) => degis('dijitalLinkAlanAdi', e.target.value)} /></label>}
            <label>Etiket boyutu (mm)<select value={a.etiketBoyutu} disabled={!yaz} onChange={(e) => degis('etiketBoyutu', e.target.value as UretimAyari['etiketBoyutu'])}>
              {ETIKET_BOYUTLARI.map((b) => <option key={b} value={b}>{b.replace('x', ' × ')}</option>)}</select></label>
          </div>
          <label className="kutu"><input type="checkbox" checked={a.firmaBilgisi} disabled={!yaz} onChange={(e) => degis('firmaBilgisi', e.target.checked)} />Etikette firma unvanı basılsın</label>
          <label className="kutu"><input type="checkbox" checked={a.toleransEngelle} disabled={!yaz} onChange={(e) => degis('toleransEngelle', e.target.checked)} />Tolerans dışı tüketimde tamamlamayı engelle (kapalıysa uyarır)</label>
          {yaz && <button className="ana" onClick={kaydet}><Ikon ad="kaydet" />Kaydet</button>}
          <p className="not">Ürün etiketinde GTIN (01), üretim tarihi (11), son kullanma (17), net ağırlık (310n) ya da adet (30), parti (10) ve seri no (21) yer alır.
            GS1 DataMatrix, GS1 Türkiye'nin karekod önerisidir; Digital Link QR, telefon kamerasıyla da okunur. Satılamaz ara mamullerde ve GTIN'i olmayan ürünlerde iç karekod basılır.
            Taşıyıcı etiketi, GS1 lojistik etiketi düzeninde SSCC (00) ve içerik bilgisiyle GS1-128 barkod taşır.</p>
        </section>
        <section className="panel">
          <h2>Örnek etiket</h2>
          {ornek && <EtiketOnizleme veri={ornek} olcek={2.6} />}
          {ornek?.icerik && <p className="kod gs1-metin">{ornek.icerik}</p>}
        </section>
      </div>
    </>
  );
}

/** Ayar ekranındaki önizleme: kurallar ortak paketten, sunucudakiyle aynı. */
const ornekEtiket = (a: UretimAyari): UretimKaydi['etiket'] => uretimEtiketi({
  barkod: ORNEK_BARKOD, urunKodu: 'MAM-001', birim: 'KG', miktar: 25.12, lotNo: '2612180001', seriNo: '2612180001-001', uretimTarihi: bugun(), skt: sktHesapla(bugun(), 3), ayar: a,
});

// ------------------------------------------------------------------ Taşıyıcı tanımları

const TANIM_SUTUNLARI: IzgaraSutunu<TasiyiciTanimKaydi>[] = [
  { ad: 'kod', baslik: 'Kod', deger: (t) => t.kod },
  { ad: 'ad', baslik: 'Taşıyıcı adı', deger: (t) => t.ad },
  { ad: 'tip', baslik: 'Tip', deger: (t) => TASIYICI_TIP_ADLARI[t.tip] },
  { ad: 'dara', baslik: 'Dara (kg)', s: true, deger: (t) => t.dara, goster: (t) => miktar(t.dara) },
  { ad: 'kapAdet', baslik: 'Kapasite (kayıt)', s: true, deger: (t) => t.kapasiteAdet ?? '', goster: (t) => (t.kapasiteAdet ? miktar(t.kapasiteAdet) : '—') },
  { ad: 'kapKg', baslik: 'Kapasite (kg)', s: true, deger: (t) => t.kapasiteKg ?? '', goster: (t) => (t.kapasiteKg ? miktar(t.kapasiteKg) : '—') },
  { ad: 'kullanim', baslik: 'Kullanım', s: true, deger: (t) => t.kullanimSayisi },
  { ad: 'aciklama', baslik: 'Açıklama', deger: (t) => t.aciklama ?? '' },
];

const BOS_TANIM: TasiyiciTanimGirdisi = { kod: '', ad: '', tip: 'palet', dara: 0, kapasiteAdet: null, kapasiteKg: null, aktif: true };

export function TasiyiciTanimlari() {
  const { api, firmaId, izin } = useBaglam();
  const [pasif, setPasif] = useState(false);
  const { veri, hata, yenile } = useVeri(() => api.tasiyiciTanimlari(firmaId, true), [firmaId]);
  const yaz = izin('stok.yaz');
  const [islemHata, setIslemHata] = useState<string>();
  const [form, setForm] = useState<{ id?: string; g: TasiyiciTanimGirdisi }>();
  const iz = useListeIzgarasi({
    ad: 'tasiyicitanim', satirlar: veri, sutunlar: TANIM_SUTUNLARI, gizli: ['aciklama'], kimlik: (t) => t.id,
    ac: (t) => duzenle(t), aktif: { deger: (t) => t.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    bosMetin: 'Henüz taşıyıcı tanımı yok. Yeni (Ins) ile palet, kasa ya da koli tanımlayın.',
  });
  const s = iz.sec;
  function duzenle(t: TasiyiciTanimKaydi) {
    if (!yaz) return;
    setForm({ id: t.id, g: { kod: t.kod, ad: t.ad, tip: t.tip, dara: t.dara, kapasiteAdet: t.kapasiteAdet, kapasiteKg: t.kapasiteKg, aktif: t.aktif, aciklama: t.aciklama ?? undefined } });
  }
  const sil = async () => {
    if (!s || !(await onayla(`${s.kod} taşıyıcı tanımı silinsin mi?`, { tehlike: true }))) return;
    try { setIslemHata(undefined); await api.tasiyiciTanimSil(firmaId, s.id); yenile(); } catch (e) { setIslemHata(hataMesaji(e)); }
  };
  useKisayollar({ Insert: yaz && (() => setForm({ g: { ...BOS_TANIM } })), F4: yaz && !!s && (() => duzenle(s)), F5: yenile, 'Ctrl+Delete': yaz && !!s && sil });
  const g = form?.g;
  const degis = <K extends keyof TasiyiciTanimGirdisi>(k: K, v: TasiyiciTanimGirdisi[K]) => setForm((x) => (x ? { ...x, g: { ...x.g, [k]: v } } : x));
  return (
    <>
      <SayfaSerit ikon="toplama" baslik="Taşıyıcı tanımları" sayi={veri && `${veri.filter((t) => t.aktif).length} taşıyıcı`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="tasiyicitanim.islem" baslik="İşlemler">
          {yaz && <Islem ikon="arti" yazi="Yeni" kisayol="Ins" onClick={() => setForm({ g: { ...BOS_TANIM } })} />}
          {yaz && <Islem ikon="not" yazi="Düzenle" kisayol="F4" disabled={!s} onClick={() => s && duzenle(s)} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yaz && <IslemGrubu anahtar="tasiyicitanim.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!s} title="Kullanılmış taşıyıcı silinmez; pasife alın." onClick={sil} />
        </IslemGrubu>}
      </>}>
        <Durum hata={hata ?? islemHata} yukleniyor={!veri && !hata} />
        {iz.izgara}
        {s && <AltPanel ikon="toplama" baslik={<>{s.kod} · {s.ad} <small>{TASIYICI_TIP_ADLARI[s.tip]}</small></>}>
          <p className="not">Dara {miktar(s.dara)} kg{s.kapasiteAdet ? ` · en çok ${s.kapasiteAdet} kayıt` : ''}{s.kapasiteKg ? ` · en çok ${miktar(s.kapasiteKg)} kg` : ''} · {s.kullanimSayisi} taşıyıcıda kullanıldı{s.aciklama && ` · ${s.aciklama}`}</p>
        </AltPanel>}
        <p className="not">Taşıyıcı, üretim kayıtlarının konduğu palet, kasa ya da kolidir. Her açılan taşıyıcıya SSCC numarası verilir; kapasite dolunca otomatik kapanır
          ve lojistik etiketinde net ağırlığın yanında taşıyıcı darasıyla brüt ağırlık (330n) basılır. Reçetede varsayılan taşıyıcı seçilirse kayıt girişinde kendiliğinden açılır.</p>
        <ListeSecenekleri><SecenekKutusu etiket="Pasifleri de göster" deger={pasif} degistir={setPasif} /></ListeSecenekleri>
      </ListeDuzeni>
      <Pencere baslik={form?.id ? `Taşıyıcı · ${g?.kod ?? ''}` : 'Yeni taşıyıcı tanımı'} acik={!!form} kapat={() => setForm(undefined)} onKaydet={async () => {
        if (!form) return;
        const x = { ...form.g, kod: form.g.kod.trim(), ad: form.g.ad.trim(), aciklama: form.g.aciklama?.trim() || undefined };
        const h = tasiyiciTanimHatasi({ ...x, kapasiteAdet: x.kapasiteAdet ?? null, kapasiteKg: x.kapasiteKg ?? null });
        if (h) throw new Error(h);
        await api.tasiyiciTanimKaydet(firmaId, x, form.id);
        yenile();
      }}>
        {g && <div className="izgara">
          <label>Kod<input id="tanim-kod" required maxLength={30} value={g.kod} onChange={(e) => degis('kod', e.target.value)} /></label>
          <label>Ad<input id="tanim-ad" required value={g.ad} onChange={(e) => degis('ad', e.target.value)} /></label>
          <label>Tip<select id="tanim-tip" value={g.tip} onChange={(e) => degis('tip', e.target.value as TasiyiciTipi)}>
            {TASIYICI_TIPLERI.map((t) => <option key={t} value={t}>{TASIYICI_TIP_ADLARI[t]}</option>)}</select></label>
          <label>Dara (kg)<SayiKutusu id="tanim-dara" deger={g.dara} degistir={(n) => degis('dara', n ?? 0)} /></label>
          <label>Kapasite (kayıt / etiket)<SayiKutusu id="tanim-kap-adet" deger={g.kapasiteAdet ?? null} degistir={(n) => degis('kapasiteAdet', n)} /></label>
          <label>Kapasite (net kg)<SayiKutusu id="tanim-kap-kg" deger={g.kapasiteKg ?? null} degistir={(n) => degis('kapasiteKg', n)} /></label>
          <label className="genis">Açıklama<input value={g.aciklama ?? ''} onChange={(e) => degis('aciklama', e.target.value)} /></label>
          <label className="kutu"><input type="checkbox" checked={g.aktif} onChange={(e) => degis('aktif', e.target.checked)} />Aktif</label>
        </div>}
      </Pencere>
    </>
  );
}

// ------------------------------------------------------------------ Sayfa yönlendirme

export function UretimSayfasi({ rota }: { rota: string }): ReactNode {
  if (rota === 'uretim-recete-yeni') return <ReceteFormu key={rota} />;
  if (rota.startsWith('uretim-recete-yeni~')) return <ReceteFormu key={rota} kopyaId={rota.slice(19)} />;
  if (rota.startsWith('uretim-recete-')) return <ReceteFormu key={rota} id={rota.slice(14)} />;
  if (rota.startsWith('uretim-fis-')) return <UretimFisiSayfasi key={rota} id={rota.slice(11)} />;
  if (rota.startsWith('uretim-fisler~')) return <FisListesi key={rota} receteId={rota.slice(14)} />;
  if (rota === 'uretim-yeni' || rota.startsWith('uretim-yeni-')) return <YeniUretimFisi key={rota} receteId={rota.slice(12) || undefined} />;
  if (rota === 'uretim-kayit' || rota.startsWith('uretim-kayit-')) return <UretimKaydiGirisi key={rota} fisId={rota.slice(13) || undefined} />;
  if (rota === 'uretim-izle' || rota.startsWith('uretim-izle~')) return <Izlenebilirlik key={rota} ilk={rota.slice(12) || undefined} />;
  switch (rota) {
    case 'uretim-receteler': return <ReceteListesi />;
    case 'uretim-rapor': return <UretimRaporuSayfasi />;
    case 'uretim-ayarlar': return <UretimAyarlari />;
    case 'uretim-tasiyicilar': return <TasiyiciTanimlari />;
    default: return <FisListesi key="liste" />;
  }
}

