/**
 * Finans ekranları: kasa / banka / POS hesapları, hesap ekstresi ve hareketleri,
 * finans evrakları (tahsilat, ödeme, havale, virman, çek-senet bordroları, toplu fiş),
 * çek-senet portföyü, vadeli cari hareketler, Ba-Bs mutabakat izleme ve hızlı cari.
 */
import { useMemo, useState } from 'react';
import {
  CARI_SINIFLARI, FINANS_EVRAK_TURLERI, FINANS_HESAP_TURLERI, basitEvrakSatirlari, cekDurumAdi, kurus, vadeDilimi,
  type CariSinifi, type FinansEvrakTuru, type FinansHesapTuru, type FinansSatirGirdisi, type YeniCekGirdisi,
} from '@erp/ortak';
import type { BabsSatiri, Cari, CariTuru, CekSenet, FinansEvrakOzeti, FinansHareket, FinansHesap, VadeliKalem } from '../api/tipler';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { onayla } from '../bilesenler/Onay';
import { HesapSecici, useHesapPlani } from '../bilesenler/HesapSecici';
import { Durum, Pencere, bugun, hataMesaji, tarih, tl, useForm, useVeri } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';
import { BELGE_TURLERI, CARI_TURLERI } from './Cariler';

const ayBasi = () => `${bugun().slice(0, 8)}01`;
const HESAP_IKON: Record<FinansHesapTuru, IkonAdi> = { kasa: 'kasa', banka: 'banka', pos: 'kart' };
const HESAP_BASLIK: Record<FinansHesapTuru, string> = { kasa: 'Kasa hesapları', banka: 'Banka hesapları', pos: 'POS hesapları' };
const evrakAdi = (t: FinansEvrakTuru) => FINANS_EVRAK_TURLERI[t].ad;
const ibanYaz = (i: string | null) => (i ? i.replace(/(.{4})/g, '$1 ').trim() : '');

function Tutar({ n, isaretli }: { n: number; isaretli?: boolean }) {
  if (!isaretli) return <>{tl(n)}</>;
  return <span className={n < 0 ? 'eksi' : n > 0 ? 'arti' : ''}>{tl(n)}</span>;
}
function CariBakiye({ n }: { n: number }) {
  if (Math.round(n * 100) === 0) return <span>{tl(0)}</span>;
  return <span className={n > 0 ? 'arti' : 'eksi'}>{tl(Math.abs(n))} {n > 0 ? '(B)' : '(A)'}</span>;
}

// ===================================================================== Hesaplar (kasa / banka / POS)
export function FinansHesaplari({ tur }: { tur: FinansHesapTuru }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [pasif, setPasif] = useKalici(`erp.finanshesap.${tur}.pasif`, false);
  const { veri, hata, yenile } = useVeri(() => api.finansHesaplari(firmaId, tur), [firmaId, tur]);
  const bankalar = useVeri(() => (tur === 'pos' ? api.finansHesaplari(firmaId, 'banka') : Promise.resolve([] as FinansHesap[])), [firmaId, tur]);
  const [pencere, setPencere] = useState<{ id?: string }>();
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const form = useForm({ kod: '', ad: '', bankaAdi: '', sube: '', hesapNo: '', iban: '', bankaHesapId: '', komisyonOrani: '', aciklama: '', paraBirimi: 'TRY', muhasebeKodu: '' });
  const yazabilir = izin('cari.yaz');
  const plan = useHesapPlani();
  const sutunlar: IzgaraSutunu<FinansHesap>[] = [
    { ad: 'kod', baslik: 'Kod', deger: (h) => h.kod, goster: (h) => <span className="kod">{h.kod}</span> },
    { ad: 'ad', baslik: 'Hesap adı', deger: (h) => h.ad, goster: (h) => <b>{h.ad}</b> },
    ...(tur !== 'kasa' ? [{ ad: 'bankaAdi', baslik: 'Banka', deger: (h: FinansHesap) => h.bankaAdi }] : []),
    ...(tur === 'banka' ? [{ ad: 'sube', baslik: 'Şube', deger: (h: FinansHesap) => h.sube }, { ad: 'iban', baslik: 'IBAN', deger: (h: FinansHesap) => h.iban, goster: (h: FinansHesap) => <span className="kod">{ibanYaz(h.iban)}</span> }] : []),
    ...(tur === 'pos' ? [{ ad: 'bankaHesapAdi', baslik: 'Bağlı banka hesabı', deger: (h: FinansHesap) => h.bankaHesapAdi },
      { ad: 'komisyonOrani', baslik: 'Komisyon %', s: true, deger: (h: FinansHesap) => h.komisyonOrani, metin: (h: FinansHesap) => (h.komisyonOrani == null ? '' : `%${h.komisyonOrani}`), goster: (h: FinansHesap) => (h.komisyonOrani == null ? '' : `%${h.komisyonOrani}`) }] : []),
    { ad: 'paraBirimi', baslik: 'Döviz', deger: (h) => h.paraBirimi },
    { ad: 'giris', baslik: 'Giriş', s: true, deger: (h) => h.giris, metin: (h) => tl(h.giris), goster: (h) => tl(h.giris) },
    { ad: 'cikis', baslik: 'Çıkış', s: true, deger: (h) => h.cikis, metin: (h) => tl(h.cikis), goster: (h) => tl(h.cikis) },
    { ad: 'bakiye', baslik: 'Bakiye', s: true, deger: (h) => h.bakiye, metin: (h) => tl(h.bakiye), goster: (h) => <b><Tutar n={h.bakiye} isaretli /></b> },
    { ad: 'sonHareket', baslik: 'Son hareket', deger: (h) => h.sonHareket ?? '', metin: (h) => (h.sonHareket ? tarih(h.sonHareket) : ''), goster: (h) => (h.sonHareket ? tarih(h.sonHareket) : '') },
    { ad: 'muhasebeKodu', baslik: 'Muhasebe hesabı', deger: (h) => h.muhasebeKodu ?? '', goster: (h) => <span className="kod">{h.muhasebeKodu ?? ''}</span> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (h) => h.aciklama },
  ];
  const iz = useListeIzgarasi<FinansHesap>({
    ad: `finanshesap-${tur}`, satirlar: veri, sutunlar, kimlik: (h) => h.id, gizli: ['aciklama', 'paraBirimi'], ac: (h) => git(`finansekstre-${h.id}`),
    aktif: { deger: (h) => h.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    altBilgi: (l) => <>Toplam bakiye <b>{tl(l.reduce((t, h) => t + h.bakiye, 0))}</b></>,
    bosMetin: `Henüz ${FINANS_HESAP_TURLERI[tur].toLocaleLowerCase('tr')} hesabı yok. "Yeni hesap" ile ekleyin.`,
  });
  const sec = iz.sec;
  const ac = (h?: FinansHesap) => {
    form.sifirla();
    if (h) form.setF({ kod: h.kod, ad: h.ad, bankaAdi: h.bankaAdi ?? '', sube: h.sube ?? '', hesapNo: h.hesapNo ?? '', iban: h.iban ?? '', bankaHesapId: h.bankaHesapId ?? '',
      komisyonOrani: h.komisyonOrani == null ? '' : String(h.komisyonOrani), aciklama: h.aciklama ?? '', paraBirimi: h.paraBirimi, muhasebeKodu: h.muhasebeKodu ?? '' });
    setPencere({ id: h?.id });
  };
  const aktiflik = async () => {
    if (!sec) return;
    if (sec.aktif && !(await onayla(`${sec.ad} pasife alınsın mı?`))) return;
    setMesaj(undefined);
    try {
      await api.finansHesapKaydet(firmaId, { tur, kod: sec.kod, ad: sec.ad, paraBirimi: sec.paraBirimi, bankaAdi: sec.bankaAdi ?? undefined, sube: sec.sube ?? undefined,
        hesapNo: sec.hesapNo ?? undefined, iban: sec.iban ?? undefined, bankaHesapId: sec.bankaHesapId ?? undefined, komisyonOrani: sec.komisyonOrani ?? undefined,
        aciklama: sec.aciklama ?? undefined, muhasebeKodu: sec.muhasebeKodu ?? undefined, aktif: !sec.aktif }, sec.id);
      setMesaj({ metin: `${sec.ad} ${sec.aktif ? 'pasife alındı' : 'aktif edildi'}.` }); yenile();
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const giris: FinansEvrakTuru = tur === 'kasa' ? 'kasa_tahsilat' : tur === 'banka' ? 'banka_gelen' : 'pos_tahsilat';
  useKisayollar({ Insert: yazabilir && (() => ac()), F5: yenile, F4: !!sec && (() => git(`finansekstre-${sec.id}`)) });
  return (
    <>
      <SayfaSerit ikon={HESAP_IKON[tur]} baslik={HESAP_BASLIK[tur]} sayi={`${iz.liste.length} hesap`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="finanshesap.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni hesap" kisayol="Ins" onClick={() => ac()} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" disabled={!sec} onClick={() => ac(sec)} />}
          <Islem ikon="rapor" yazi="Hesap ekstresi" kisayol="F4" disabled={!sec} onClick={() => sec && git(`finansekstre-${sec.id}`)} />
          <Islem ikon="hareket" yazi="Hareketler" onClick={() => git(`finanshareket-${tur}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="finanshesap.evrak" baslik="Evrak işlemleri">
          <Islem ikon="arti" yazi={evrakAdi(giris)} disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-${giris}~~${sec.id}`)} />
          {tur !== 'pos' && <Islem ikon="cikis" yazi={evrakAdi(tur === 'kasa' ? 'kasa_odeme' : 'banka_giden')} disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-${tur === 'kasa' ? 'kasa_odeme' : 'banka_giden'}~~${sec.id}`)} />}
          <Islem ikon="transfer" yazi="Virman" disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-virman~~${sec.id}`)} />
          {tur !== 'pos' && <Islem ikon="cek" yazi="Çek tahsil et" disabled={!sec?.aktif} onClick={() => sec && git(`finansyeni-cek_tahsil~~${sec.id}`)} />}
        </IslemGrubu>}
        {yazabilir && <IslemGrubu anahtar="finanshesap.durum" baslik="Durum işlemleri">
          <Islem ikon={sec && !sec.aktif ? 'onay' : 'kapat'} yazi={sec && !sec.aktif ? 'Aktif et' : 'Pasife al'} disabled={!sec} onClick={aktiflik} title="Bakiyesi sıfır olan hesap pasife alınır" />
        </IslemGrubu>}
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        {veri && <OzetSerit ogeler={[
          { ikon: HESAP_IKON[tur], ad: 'hesap', deger: veri.filter((h) => h.aktif).length },
          { ikon: 'arti', ad: 'toplam giriş', deger: tl(veri.reduce((t, h) => t + h.giris, 0)) },
          { ikon: 'cikis', ad: 'toplam çıkış', deger: tl(veri.reduce((t, h) => t + h.cikis, 0)) },
          { ikon: 'para', ad: 'toplam bakiye', deger: tl(veri.reduce((t, h) => t + h.bakiye, 0)), uyari: veri.some((h) => h.bakiye < 0) },
        ]} />}
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        {sec && (
          <AltPanel ikon={HESAP_IKON[tur]} baslik={<>{sec.kod} · {sec.ad}</>}>
            <div className="alt-kunye">
              <span>Bakiye <b><Tutar n={sec.bakiye} isaretli /></b></span>
              {sec.bankaAdi && <span>Banka <b>{sec.bankaAdi}{sec.sube ? ` / ${sec.sube}` : ''}</b></span>}
              {sec.hesapNo && <span>Hesap no <b>{sec.hesapNo}</b></span>}
              {sec.iban && <span>IBAN <b className="kod">{ibanYaz(sec.iban)}</b></span>}
              {sec.bankaHesapAdi && <span>Bağlı hesap <b>{sec.bankaHesapAdi}</b></span>}
              <span>Son hareket <b>{sec.sonHareket ? tarih(sec.sonHareket) : '–'}</b></span>
            </div>
          </AltPanel>
        )}
        <ListeSecenekleri><SecenekKutusu etiket="Pasif hesapları göster" deger={pasif} degistir={setPasif} /></ListeSecenekleri>
      </ListeDuzeni>
      <Pencere baslik={pencere?.id ? `${FINANS_HESAP_TURLERI[tur]} hesabını düzenle` : `Yeni ${FINANS_HESAP_TURLERI[tur].toLocaleLowerCase('tr')} hesabı`} acik={!!pencere} kapat={() => setPencere(undefined)} onKaydet={async () => {
        const f = form.f;
        const onceki = veri?.find((h) => h.id === pencere?.id);
        await api.finansHesapKaydet(firmaId, { tur, kod: f.kod, ad: f.ad, paraBirimi: f.paraBirimi || 'TRY', bankaAdi: f.bankaAdi || undefined, sube: f.sube || undefined,
          hesapNo: f.hesapNo || undefined, iban: f.iban || undefined, bankaHesapId: f.bankaHesapId || undefined,
          komisyonOrani: f.komisyonOrani ? Number(f.komisyonOrani) : undefined, aciklama: f.aciklama || undefined, muhasebeKodu: f.muhasebeKodu.trim() || undefined, aktif: onceki?.aktif ?? true }, pencere?.id);
        yenile();
      }}>
        <div className="izgara">
          <label>Kod<input required maxLength={30} {...form.alan('kod')} /></label>
          <label>Döviz<select {...form.alan('paraBirimi')}>{['TRY', 'USD', 'EUR', 'GBP'].map((x) => <option key={x}>{x}</option>)}</select></label>
        </div>
        <label>Hesap adı<input required minLength={2} placeholder={tur === 'kasa' ? 'Merkez kasa' : tur === 'banka' ? 'Ziraat Bankası TL' : 'Sanal POS'} {...form.alan('ad')} /></label>
        {tur !== 'kasa' && <div className="izgara">
          <label>Banka<input {...form.alan('bankaAdi')} /></label>
          {tur === 'banka' && <label>Şube<input {...form.alan('sube')} /></label>}
          {tur === 'banka' && <label>Hesap no<input {...form.alan('hesapNo')} /></label>}
          {tur === 'pos' && <label>Komisyon oranı (%)<input type="number" min="0" max="100" step="0.01" {...form.alan('komisyonOrani')} /></label>}
        </div>}
        {tur === 'banka' && <label>IBAN<input placeholder="TR00 0000 0000 0000 0000 0000 00" {...form.alan('iban')} /></label>}
        {tur === 'pos' && <label>Bağlı banka hesabı (blokeler buraya geçer)<select {...form.alan('bankaHesapId')}>
          <option value="">Seçilmedi</option>{(bankalar.veri ?? []).filter((b) => b.aktif).map((b) => <option key={b.id} value={b.id}>{b.kod} · {b.ad}</option>)}
        </select></label>}
        <label>Açıklama<input {...form.alan('aciklama')} /></label>
        {pencere && izin('muhasebe.oku') && <label>Muhasebe hesabı
          <HesapSecici id="f-muhasebeKodu" value={form.f.muhasebeKodu} onChange={(k) => form.setF((x) => ({ ...x, muhasebeKodu: k }))} hesaplar={plan.veri} yalnizMuavin
            placeholder={tur === 'kasa' ? '100.01' : tur === 'banka' ? '102.01' : '108.01'} />
        </label>}
      </Pencere>
    </>
  );
}

// ===================================================================== Hesap ekstresi
export function FinansEkstresiSayfasi({ hesapId }: { hesapId?: string }) {
  const { api, firmaId, git } = useBaglam();
  const [q, setQ] = useState(() => ({ baslangic: ayBasi(), bitis: '' }));
  const hesaplar = useVeri(() => api.finansHesaplari(firmaId), [firmaId]);
  const { veri, hata } = useVeri(() => (hesapId ? api.finansEkstresi(firmaId, hesapId, { baslangic: q.baslangic || undefined, bitis: q.bitis || undefined }) : Promise.resolve(undefined)), [firmaId, hesapId, q]);
  const h = veri?.hesap;
  return (
    <>
      <SayfaSerit ikon={h ? HESAP_IKON[h.tur] : 'rapor'} baslik="Kasa / banka ekstresi" sayi={h && `${h.kod} · ${h.ad}`}>
        {h && <button className="sade" onClick={() => git(`finanshesap-${h.tur}`)}>← {HESAP_BASLIK[h.tur]}</button>}
      </SayfaSerit>
      <div className="filtre">
        <label>Hesap<select id="fe-hesap" value={hesapId ?? ''} onChange={(e) => git(e.target.value ? `finansekstre-${e.target.value}` : 'finansekstre')}>
          <option value="">Hesap seçin</option>
          {(hesaplar.veri ?? []).map((x) => <option key={x.id} value={x.id}>{FINANS_HESAP_TURLERI[x.tur]} · {x.kod} · {x.ad}</option>)}
        </select></label>
        <label>Başlangıç<input type="date" value={q.baslangic} onChange={(e) => setQ({ ...q, baslangic: e.target.value })} /></label>
        <label>Bitiş<input type="date" value={q.bitis} onChange={(e) => setQ({ ...q, bitis: e.target.value })} /></label>
        <div className="hizli-donem">
          <button type="button" className="kucuk" onClick={() => setQ({ baslangic: ayBasi(), bitis: '' })}>Bu ay</button>
          <button type="button" className="kucuk" onClick={() => setQ({ baslangic: `${bugun().slice(0, 4)}-01-01`, bitis: '' })}>Bu yıl</button>
          <button type="button" className="kucuk" onClick={() => setQ({ baslangic: '', bitis: '' })}>Tümü</button>
          {h && <button type="button" className="kucuk" onClick={() => print()}><Ikon ad="yazdir" boyut={14} />Yazdır</button>}
        </div>
      </div>
      {!hesapId && <section className="panel"><p className="bos">Ekstresini görmek istediğiniz kasa, banka ya da POS hesabını seçin.</p></section>}
      {hesapId && <Durum hata={hata} yukleniyor={!veri && !hata} />}
      {veri && h && (
        <section className="panel ekstre">
          <div className="ekstre-baslik">
            <div>
              <small>{FINANS_HESAP_TURLERI[h.tur]} hesabı</small><h2>{h.ad}</h2>
              <span className="kod">{h.kod}{h.bankaAdi ? ` · ${h.bankaAdi}` : ''}{h.iban ? ` · ${ibanYaz(h.iban)}` : ''}</span>
            </div>
            <dl className="ekstre-ozet">
              <div><dt>Devir</dt><dd>{tl(veri.devir)}</dd></div>
              <div><dt>Giriş</dt><dd>{tl(veri.toplamGiris)}</dd></div>
              <div><dt>Çıkış</dt><dd>{tl(veri.toplamCikis)}</dd></div>
              <div><dt>Bakiye</dt><dd><b><Tutar n={veri.sonBakiye} isaretli /></b></dd></div>
            </dl>
          </div>
          {veri.satirlar.length === 0 ? <p className="bos">Bu dönemde hareket yok.</p> : (
            <div className="scroll"><table className="stack">
              <thead><tr><th>Tarih</th><th>Evrak</th><th>İşlem</th><th>Karşı hesap</th><th>Açıklama</th><th className="s">Giriş</th><th className="s">Çıkış</th><th className="s">Bakiye</th></tr></thead>
              <tbody>
                {veri.devir !== 0 && <tr className="devir"><td colSpan={7}>Devreden bakiye</td><td className="s">{tl(veri.devir)}</td></tr>}
                {veri.satirlar.map((s) => (
                  <tr key={s.id} className={`tik${s.iptal ? ' iptal' : ''}`} onClick={() => git(`finansevrakdetay-${s.evrakId}`)}>
                    <td data-l="Tarih">{tarih(s.tarih)}</td>
                    <td data-l="Evrak"><span className="kod">{s.evrakNo}</span></td>
                    <td data-l="İşlem">{FINANS_EVRAK_TURLERI[s.evrakTuru].kisa}</td>
                    <td data-l="Karşı hesap">{s.karsi ?? ''}</td>
                    <td data-l="Açıklama">{s.aciklama ?? ''}</td>
                    <td data-l="Giriş" className="s">{s.giris ? tl(s.giris) : ''}</td>
                    <td data-l="Çıkış" className="s">{s.cikis ? tl(s.cikis) : ''}</td>
                    <td data-l="Bakiye" className="s"><Tutar n={s.bakiye} isaretli /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={5}>Toplam ({veri.satirlar.length} hareket)</td><td className="s">{tl(veri.toplamGiris)}</td><td className="s">{tl(veri.toplamCikis)}</td><td className="s">{tl(veri.sonBakiye)}</td></tr></tfoot>
            </table></div>
          )}
        </section>
      )}
    </>
  );
}

// ===================================================================== Hesap hareketleri
export function FinansHareketListesi({ tur }: { tur?: FinansHesapTuru }) {
  const { api, firmaId, git } = useBaglam();
  const [aralik, setAralik] = useState(() => ({ baslangic: '', bitis: '' }));
  const [yenile, setYenile] = useState(0);
  const { veri, hata } = useVeri(() => api.finansHareketleri(firmaId, { tur, baslangic: aralik.baslangic || undefined, bitis: aralik.bitis || undefined }), [firmaId, tur, aralik, yenile]);
  const sutunlar: IzgaraSutunu<FinansHareket>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (h) => h.tarih, metin: (h) => tarih(h.tarih), goster: (h) => tarih(h.tarih) },
    { ad: 'evrakNo', baslik: 'Evrak no', deger: (h) => h.evrakNo, goster: (h) => <span className="kod">{h.evrakNo}</span> },
    { ad: 'evrakTuru', baslik: 'İşlem', deger: (h) => FINANS_EVRAK_TURLERI[h.evrakTuru].kisa },
    ...(!tur ? [{ ad: 'hesapTuru', baslik: 'Hesap türü', deger: (h: FinansHareket) => FINANS_HESAP_TURLERI[h.hesapTuru] }] : []),
    { ad: 'hesapAdi', baslik: 'Hesap', deger: (h) => h.hesapAdi, goster: (h) => <><b>{h.hesapAdi}</b> <span className="kod">{h.hesapKodu}</span></> },
    { ad: 'karsi', baslik: 'Karşı hesap', deger: (h) => h.karsi },
    { ad: 'belgeNo', baslik: 'Belge no', deger: (h) => h.belgeNo, goster: (h) => <span className="kod">{h.belgeNo ?? ''}</span> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (h) => h.aciklama },
    { ad: 'giris', baslik: 'Giriş', s: true, deger: (h) => h.giris || '', metin: (h) => (h.giris ? tl(h.giris) : ''), goster: (h) => (h.giris ? tl(h.giris) : '') },
    { ad: 'cikis', baslik: 'Çıkış', s: true, deger: (h) => h.cikis || '', metin: (h) => (h.cikis ? tl(h.cikis) : ''), goster: (h) => (h.cikis ? <span className="eksi">{tl(h.cikis)}</span> : '') },
    { ad: 'iptal', baslik: 'Durum', deger: (h) => (h.iptal ? 'İptal' : ''), goster: (h) => (h.iptal ? <span className="etiket durum soluk">İptal</span> : '') },
  ];
  const iz = useListeIzgarasi<FinansHareket>({
    ad: `finanshareket-${tur ?? 'tum'}`, satirlar: veri, sutunlar, kimlik: (h) => h.id, gizli: ['belgeNo'], ac: (h) => git(`finansevrakdetay-${h.evrakId}`),
    satirSinifi: (h) => (h.iptal ? 'iptal' : ''),
    altBilgi: (l) => <>Giriş <b>{tl(l.reduce((t, h) => t + h.giris, 0))}</b> · Çıkış <b>{tl(l.reduce((t, h) => t + h.cikis, 0))}</b> · Fark <b>{tl(l.reduce((t, h) => t + h.giris - h.cikis, 0))}</b></>,
    bosMetin: 'Bu aralıkta hareket yok.',
  });
  const baslik = tur ? `${FINANS_HESAP_TURLERI[tur]} hareket listesi` : 'Tüm hesap hareketleri';
  useKisayollar({ F5: () => setYenile((x) => x + 1), F4: !!iz.sec && (() => git(`finansevrakdetay-${iz.sec!.evrakId}`)) });
  return (
    <>
      <SayfaSerit ikon={tur ? HESAP_IKON[tur] : 'hareket'} baslik={baslik} sayi={`${iz.liste.length} hareket`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="finanshareket.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Evrakı aç" kisayol="F4" disabled={!iz.sec} onClick={() => iz.sec && git(`finansevrakdetay-${iz.sec.evrakId}`)} />
          <Islem ikon="rapor" yazi="Hesap ekstresi" disabled={!iz.sec} onClick={() => iz.sec && git(`finansekstre-${iz.sec.hesapId}`)} />
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={() => setYenile((x) => x + 1)} />
        </IslemGrubu>
        <IslemGrubu anahtar="finanshareket.yardimci" baslik="Yardımcı işlemler">
          {tur && <Islem ikon={HESAP_IKON[tur]} yazi={HESAP_BASLIK[tur]} onClick={() => git(`finanshesap-${tur}`)} />}
          <Islem ikon="not" yazi="Genel evrak listesi" onClick={() => git('finansevrak')} />
        </IslemGrubu>
      </>}>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        <ListeSecenekleri>
          <label className="tarih-secenek">Başlangıç<input type="date" value={aralik.baslangic} onChange={(e) => setAralik({ ...aralik, baslangic: e.target.value })} /></label>
          <label className="tarih-secenek">Bitiş<input type="date" value={aralik.bitis} onChange={(e) => setAralik({ ...aralik, bitis: e.target.value })} /></label>
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Evrak listeleri
type EvrakGrubu = 'kasa' | 'banka' | 'bordro' | 'mahsup' | 'cari';
const GRUP_BASLIK: Record<EvrakGrubu | 'genel', [string, IkonAdi]> = {
  kasa: ['Kasa evrak listesi', 'kasa'], banka: ['Banka evrak listesi', 'banka'], bordro: ['Çek senet bordro listesi', 'cek'],
  mahsup: ['Toplu fiş listesi', 'not'], cari: ['Cari evrak listesi', 'cariler'], genel: ['Genel evrak listesi', 'not'],
};
const grupTurleri = (g?: EvrakGrubu): FinansEvrakTuru[] => (Object.keys(FINANS_EVRAK_TURLERI) as FinansEvrakTuru[])
  .filter((t) => !g || (g === 'cari' ? !['virman', 'cek_tahsil', 'cek_odeme'].includes(t) : FINANS_EVRAK_TURLERI[t].grup === g));

export function FinansEvrakListesi({ grup, cariId }: { grup?: EvrakGrubu; cariId?: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [aralik, setAralik] = useState(() => ({ baslangic: '', bitis: '' }));
  const [iptalGoster, setIptalGoster] = useKalici('erp.finansevrak.iptal', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const cari = useVeri(() => (cariId ? api.cari(firmaId, cariId) : Promise.resolve(undefined)), [firmaId, cariId]);
  const { veri, hata, yenile } = useVeri(() => api.finansEvraklari(firmaId, { grup, cariId, baslangic: aralik.baslangic || undefined, bitis: aralik.bitis || undefined }), [firmaId, grup, cariId, aralik]);
  const sutunlar: IzgaraSutunu<FinansEvrakOzeti>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (e) => e.tarih, metin: (e) => tarih(e.tarih), goster: (e) => tarih(e.tarih) },
    { ad: 'no', baslik: 'Evrak no', deger: (e) => e.no, goster: (e) => <span className="kod">{e.no}</span> },
    { ad: 'tur', baslik: 'Evrak türü', deger: (e) => FINANS_EVRAK_TURLERI[e.tur].ad },
    { ad: 'cariler', baslik: 'Cari', deger: (e) => e.cariler, goster: (e) => <b>{e.cariler ?? ''}</b> },
    { ad: 'hesaplar', baslik: 'Kasa / banka', deger: (e) => e.hesaplar },
    { ad: 'cekSayisi', baslik: 'Çek/senet', s: true, deger: (e) => e.cekSayisi || '', metin: (e) => (e.cekSayisi ? `${e.cekSayisi} adet` : ''), goster: (e) => (e.cekSayisi ? `${e.cekSayisi} adet` : '') },
    { ad: 'belgeNo', baslik: 'Belge no', deger: (e) => e.belgeNo, goster: (e) => <span className="kod">{e.belgeNo ?? ''}</span> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (e) => e.aciklama },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (e) => e.tutar, metin: (e) => tl(e.tutar), goster: (e) => <b>{tl(e.tutar)}</b> },
    { ad: 'durum', baslik: 'Durum', deger: (e) => (e.iptal ? 'İptal edildi' : e.ters ? 'İptal evrakı' : 'Geçerli'),
      goster: (e) => (e.iptal ? <span className="etiket durum soluk">İptal edildi</span> : e.ters ? <span className="etiket durum sari">İptal evrakı</span> : <span className="etiket durum yesil">Geçerli</span>) },
    { ad: 'olusturan', baslik: 'Kaydeden', deger: (e) => e.olusturan },
  ];
  const iz = useListeIzgarasi<FinansEvrakOzeti>({
    ad: `finansevrak-${grup ?? 'genel'}`, satirlar: veri, sutunlar, kimlik: (e) => e.id, gizli: ['belgeNo', 'olusturan', ...(grup === 'mahsup' ? ['hesaplar', 'cekSayisi'] : grup === 'kasa' || grup === 'banka' ? ['cekSayisi'] : [])],
    ac: (e) => git(`finansevrakdetay-${e.id}`), ekKosul: (e) => iptalGoster || (!e.iptal && !e.ters), satirSinifi: (e) => (e.iptal ? 'iptal' : ''),
    altBilgi: (l) => <>Toplam <b>{tl(l.filter((e) => !e.iptal && !e.ters).reduce((t, e) => t + e.tutar, 0))}</b> <small>(iptaller hariç)</small></>,
    bosMetin: 'Bu listede evrak yok. Soldaki "Yeni evrak" işlemleriyle ekleyin.',
  });
  const sec = iz.sec;
  const yazabilir = izin('cari.yaz');
  const iptal = async () => {
    if (!sec) return;
    if (!(await onayla(`${sec.no} iptal edilsin mi? Ters kayıtlı bir iptal evrakı oluşturulur.`))) return;
    setMesaj(undefined);
    try { const r = await api.finansEvrakIptal(firmaId, sec.id); setMesaj({ metin: `${sec.no} iptal edildi; iptal evrakı ${r.iptalEdenNo}.` }); yenile(); }
    catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const [baslik, ikon] = GRUP_BASLIK[grup ?? 'genel'];
  const ek = cariId ? `~${cariId}` : '';
  useKisayollar({ F5: yenile, F4: !!sec && (() => git(`finansevrakdetay-${sec.id}`)) });
  return (
    <>
      <SayfaSerit ikon={ikon} baslik={baslik} sayi={<>{iz.liste.length} evrak{cari.veri ? ` · ${cari.veri.unvan}` : ''}</>}>
        {cariId && <button className="sade" onClick={() => git(`cari-${cariId}`)}>← Cari kartı</button>}
      </SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="finansevrak.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Evrakı aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(`finansevrakdetay-${sec.id}`)} />
          {yazabilir && <Islem ikon="kapat" yazi="İptal et" tehlike disabled={!sec || sec.iptal || sec.ters || FINANS_EVRAK_TURLERI[sec.tur].grup === 'bordro'} onClick={iptal}
            title="Ters kayıtlı iptal evrakı oluşturur; çek/senet bordroları iptal edilmez" />}
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar={`finansevrak.yeni.${grup ?? 'genel'}`} baslik="Yeni evrak">
          {grupTurleri(grup).map((t) => <Islem key={t} ikon="arti" yazi={FINANS_EVRAK_TURLERI[t].ad} onClick={() => git(`finansyeni-${t}${ek}`)} />)}
        </IslemGrubu>}
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        <ListeSecenekleri>
          <SecenekKutusu etiket="İptal edilen evrakları göster" deger={iptalGoster} degistir={setIptalGoster} />
          <label className="tarih-secenek">Başlangıç<input type="date" value={aralik.baslangic} onChange={(e) => setAralik({ ...aralik, baslangic: e.target.value })} /></label>
          <label className="tarih-secenek">Bitiş<input type="date" value={aralik.bitis} onChange={(e) => setAralik({ ...aralik, bitis: e.target.value })} /></label>
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Evrak detayı
export function FinansEvrakDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const { veri, hata, yenile } = useVeri(() => api.finansEvraki(firmaId, id), [firmaId, id]);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const grup = veri ? FINANS_EVRAK_TURLERI[veri.tur].grup : 'mahsup';
  const geri = grup === 'mahsup' ? 'finansevrak-mahsup' : `finansevrak-${grup}`;
  useKisayollar({ Escape: () => git(geri) });
  const iptal = async () => {
    if (!veri || !(await onayla(`${veri.no} iptal edilsin mi? Ters kayıtlı bir iptal evrakı oluşturulur.`))) return;
    try { const r = await api.finansEvrakIptal(firmaId, id); setMesaj({ metin: `İptal edildi; iptal evrakı ${r.iptalEdenNo}.` }); yenile(); }
    catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const borc = veri ? veri.satirlar.filter((s) => s.borc > 0) : [];
  const alacak = veri ? veri.satirlar.filter((s) => s.alacak > 0) : [];
  return (
    <>
      <SayfaSerit ikon="not" baslik={veri ? FINANS_EVRAK_TURLERI[veri.tur].ad : 'Finans evrakı'} sayi={veri?.no}>
        <button className="sade" onClick={() => git(geri)}>← Evrak listesi</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="finansdetay.islem" baslik="İşlemler">
            <Islem ikon="yazdir" yazi="Makbuzu yazdır" onClick={() => print()} />
            {izin('cari.yaz') && <Islem ikon="kapat" yazi="İptal et" tehlike disabled={!!veri.iptalEdenId || !!veri.iptalEdilenId || grup === 'bordro'} onClick={iptal}
              title={grup === 'bordro' ? 'Çek/senet bordroları ters bordroyla düzeltilir' : 'Ters kayıtlı iptal evrakı oluşturur'} />}
            {izin('cari.yaz') && <Islem ikon="kopyala" yazi="Aynı türde yeni evrak" onClick={() => git(`finansyeni-${veri.tur}`)} />}
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git(geri)} />
          </IslemGrubu>
        </>}>
          {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
          {veri.iptalEdenId && <div className="uyari-kutu"><Ikon ad="uyari" />Bu evrak <a href={`#finansevrakdetay-${veri.iptalEdenId}`}>{veri.iptalEdenNo}</a> ile iptal edildi; tutarlar hesaplarda sıfırlandı.</div>}
          {veri.iptalEdilenId && <div className="uyari-kutu"><Ikon ad="uyari" />Bu bir iptal evrakıdır: <a href={`#finansevrakdetay-${veri.iptalEdilenId}`}>{veri.iptalEdilenNo}</a> evrakının ters kaydı.</div>}
          <Kunye ogeler={[
            ['Evrak no', <span className="kod">{veri.no}</span>], ['Tarih', tarih(veri.tarih)], ['Tutar', <b>{tl(veri.tutar)}</b>],
            ['Belge no', veri.belgeNo ?? '–'], ['Kaydeden', veri.olusturan ?? '–'], ['Açıklama', veri.aciklama ?? '–'],
          ]} />
          <section className="panel">
            <div className="scroll"><table className="stack">
              <thead><tr><th>#</th><th>Taraf</th><th>Tür</th><th>Hesap / cari / çek</th><th>Vade</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th></tr></thead>
              <tbody>{[...borc, ...alacak].map((s) => (
                <tr key={s.id} className={s.cariId || s.hesapId ? 'tik' : ''} onClick={() => (s.cariId ? git(`cari-${s.cariId}`) : s.hesapId ? git(`finansekstre-${s.hesapId}`) : undefined)}>
                  <td data-l="#">{s.sira}</td>
                  <td data-l="Taraf">{s.borc > 0 ? 'Borç' : 'Alacak'}</td>
                  <td data-l="Tür">{s.satirTuru === 'cari' ? 'Cari' : s.satirTuru === 'cek' ? 'Çek' : s.satirTuru === 'senet' ? 'Senet' : FINANS_HESAP_TURLERI[s.satirTuru]}</td>
                  <td data-l="Kayıt"><b>{s.ad}</b> {s.kod && <span className="kod">{s.kod}</span>}</td>
                  <td data-l="Vade">{s.vade ? tarih(s.vade) : s.cekVade ? tarih(s.cekVade) : ''}</td>
                  <td data-l="Açıklama">{s.aciklama ?? ''}</td>
                  <td data-l="Borç" className="s">{s.borc ? tl(s.borc) : ''}</td>
                  <td data-l="Alacak" className="s">{s.alacak ? tl(s.alacak) : ''}</td>
                </tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={6}>Toplam</td><td className="s">{tl(veri.tutar)}</td><td className="s">{tl(veri.tutar)}</td></tr></tfoot>
            </table></div>
          </section>
        </ListeDuzeni>
      )}
    </>
  );
}

// ===================================================================== Evrak girişi
interface CekSatiri { tur: 'cek' | 'senet'; no: string; banka: string; sube: string; hesapNo: string; kesideci: string; vade: string; tutar: string }
interface MahsupSatiri { tip: 'cari' | 'kasa' | 'banka'; id: string; borc: string; alacak: string; aciklama: string; vade: string }
const bosCek = (): CekSatiri => ({ tur: 'cek', no: '', banka: '', sube: '', hesapNo: '', kesideci: '', vade: '', tutar: '' });
const bosMahsup = (): MahsupSatiri => ({ tip: 'cari', id: '', borc: '', alacak: '', aciklama: '', vade: '' });
const sayi = (s: string) => (s.trim() === '' ? 0 : Number(s.replace(',', '.')));

/** Evrak türüne göre hangi hesap türleri seçilebilir. */
const HESAP_SECIMI: Partial<Record<FinansEvrakTuru, FinansHesapTuru[]>> = {
  kasa_tahsilat: ['kasa'], kasa_odeme: ['kasa'], banka_gelen: ['banka'], banka_giden: ['banka'], pos_tahsilat: ['pos'],
  virman: ['kasa', 'banka', 'pos'], cek_tahsil: ['banka', 'kasa'], cek_odeme: ['banka', 'kasa'],
};
const CARILI: FinansEvrakTuru[] = ['kasa_tahsilat', 'kasa_odeme', 'banka_gelen', 'banka_giden', 'pos_tahsilat', 'cek_giris', 'cek_cikis'];

export function FinansEvrakFormu({ tur, cariId: ilkCari, hesapId: ilkHesap }: { tur: FinansEvrakTuru; cariId?: string; hesapId?: string }) {
  const { api, firmaId, git } = useBaglam();
  const hesaplar = useVeri(() => api.finansHesaplari(firmaId), [firmaId]);
  const cariler = useVeri(() => api.cariler(firmaId), [firmaId]);
  const cekler = useVeri(() => (FINANS_EVRAK_TURLERI[tur].grup === 'bordro' ? api.cekler(firmaId, { acik: true }) : Promise.resolve([] as CekSenet[])), [firmaId, tur]);
  const [b, setB] = useState(() => ({ tarih: bugun(), belgeNo: '', aciklama: '', hesapId: ilkHesap ?? '', karsiHesapId: '', cariId: ilkCari ?? '', tutar: '', vade: '' }));
  const [cekSatirlari, setCekSatirlari] = useState<CekSatiri[]>(() => (tur === 'cek_giris' ? [bosCek()] : []));
  const [secilenCekler, setSecilenCekler] = useState<string[]>([]);
  const [mahsup, setMahsup] = useState<MahsupSatiri[]>(() => [{ ...bosMahsup(), id: ilkCari ?? '' }, bosMahsup()]);
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const alan = (k: keyof typeof b) => ({ id: `fe-${k}`, value: b[k], onChange: (e: { target: { value: string } }) => setB((x) => ({ ...x, [k]: e.target.value })) });

  const uygunHesaplar = (HESAP_SECIMI[tur] ?? []).flatMap((t) => (hesaplar.veri ?? []).filter((h) => h.tur === t && h.aktif));
  const aktifCariler = (cariler.veri ?? []).filter((c) => c.aktif && c.sinif !== 'aday');
  const secCari = aktifCariler.find((c) => c.id === b.cariId);
  const secHesap = (hesaplar.veri ?? []).find((h) => h.id === b.hesapId);
  const uygunCekler = (cekler.veri ?? []).filter((c) => (tur === 'cek_odeme' ? c.yon === 'verilen' : c.yon === 'alinan'));
  const cekToplam = kurus(cekSatirlari.reduce((t, c) => t + sayi(c.tutar), 0) + uygunCekler.filter((c) => secilenCekler.includes(c.id)).reduce((t, c) => t + c.tutar, 0));
  const mahsupBorc = kurus(mahsup.reduce((t, s) => t + sayi(s.borc), 0));
  const mahsupAlacak = kurus(mahsup.reduce((t, s) => t + sayi(s.alacak), 0));

  const satirlarKur = (): FinansSatirGirdisi[] => {
    const ac = b.aciklama || undefined;
    if (tur === 'mahsup') {
      return mahsup.filter((s) => s.id && (sayi(s.borc) || sayi(s.alacak))).map((s) => ({
        ...(s.tip === 'cari' ? { cariId: s.id } : { hesapId: s.id }), borc: sayi(s.borc), alacak: sayi(s.alacak), aciklama: s.aciklama || ac, vade: s.vade || undefined,
      }));
    }
    if (FINANS_EVRAK_TURLERI[tur].grup !== 'bordro') return basitEvrakSatirlari(tur, { hesapId: b.hesapId, karsiHesapId: b.karsiHesapId, cariId: b.cariId, tutar: sayi(b.tutar), vade: b.vade, aciklama: ac });
    const yeni = cekSatirlari.filter((c) => c.no || sayi(c.tutar)).map((c): FinansSatirGirdisi => {
      const yc: YeniCekGirdisi = { tur: c.tur, no: c.no, vade: c.vade, banka: c.banka || undefined, sube: c.sube || undefined, hesapNo: c.hesapNo || undefined, kesideci: c.kesideci || undefined };
      return tur === 'cek_giris' ? { yeniCek: yc, borc: sayi(c.tutar), alacak: 0 } : { yeniCek: yc, borc: 0, alacak: sayi(c.tutar) };
    });
    const mevcut = uygunCekler.filter((c) => secilenCekler.includes(c.id)).map((c): FinansSatirGirdisi =>
      (tur === 'cek_odeme' ? { cekId: c.id, borc: c.tutar, alacak: 0 } : { cekId: c.id, borc: 0, alacak: c.tutar }));
    const cekTaraf = [...yeni, ...mevcut];
    if (tur === 'cek_giris') return [...cekTaraf, { cariId: b.cariId, borc: 0, alacak: cekToplam, aciklama: ac }];
    if (tur === 'cek_cikis') return [{ cariId: b.cariId, borc: cekToplam, alacak: 0, aciklama: ac }, ...cekTaraf];
    if (tur === 'cek_tahsil') return [{ hesapId: b.hesapId, borc: cekToplam, alacak: 0, aciklama: ac }, ...cekTaraf];
    return [...cekTaraf, { hesapId: b.hesapId, borc: 0, alacak: cekToplam, aciklama: ac }];
  };
  const kaydet = async () => {
    setHata(undefined); setMesgul(true);
    try {
      const r = await api.finansEvrakEkle(firmaId, { tur, tarih: b.tarih || undefined, belgeNo: b.belgeNo || undefined, aciklama: b.aciklama || undefined, satirlar: satirlarKur() });
      git(`finansevrakdetay-${r.id}`);
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  useKisayollar({ F2: () => { void kaydet(); }, Escape: () => history.back() });

  const hesapSecimi = (k: 'hesapId' | 'karsiHesapId', etiket: string, haric?: string) => (
    <label>{etiket}<select required {...alan(k)}>
      <option value="">Seçin</option>
      {uygunHesaplar.filter((h) => h.id !== haric).map((h) => <option key={h.id} value={h.id}>{FINANS_HESAP_TURLERI[h.tur]} · {h.kod} · {h.ad} ({tl(h.bakiye)})</option>)}
    </select></label>
  );
  const cariSecimi = (
    <label>Cari<select required {...alan('cariId')}>
      <option value="">Cari seçin</option>
      {aktifCariler.map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}
    </select></label>
  );
  const evrakTurleri = (Object.keys(FINANS_EVRAK_TURLERI) as FinansEvrakTuru[]).filter((t) => FINANS_EVRAK_TURLERI[t].grup === FINANS_EVRAK_TURLERI[tur].grup);
  const ek = `${ilkCari ? `~${ilkCari}` : ''}`;

  return (
    <>
      <SayfaSerit ikon={FINANS_EVRAK_TURLERI[tur].grup === 'bordro' ? 'cek' : FINANS_EVRAK_TURLERI[tur].grup === 'kasa' ? 'kasa' : FINANS_EVRAK_TURLERI[tur].grup === 'banka' ? 'banka' : 'not'}
        baslik={`Yeni ${FINANS_EVRAK_TURLERI[tur].ad.toLocaleLowerCase('tr')}`} sayi="Numara kayıtta verilir">
        <div className="secmeli sekme" role="tablist" aria-label="Evrak türü">
          {evrakTurleri.map((t) => <button key={t} role="tab" aria-selected={t === tur} className={t === tur ? 'secili' : ''} onClick={() => git(`finansyeni-${t}${ek}`)}>{FINANS_EVRAK_TURLERI[t].kisa}</button>)}
        </div>
      </SayfaSerit>
      <form className="panel finans-form" onSubmit={(e) => { e.preventDefault(); void kaydet(); }}>
        <div className="izgara">
          <label>Tarih<input type="date" required {...alan('tarih')} /></label>
          <label>Belge / dekont no<input maxLength={50} {...alan('belgeNo')} /></label>
          {CARILI.includes(tur) && cariSecimi}
          {HESAP_SECIMI[tur] && hesapSecimi('hesapId', tur === 'virman' ? 'Çıkan hesap (kaynak)' : tur === 'cek_tahsil' ? 'Tahsil edilen hesap' : tur === 'cek_odeme' ? 'Ödemenin yapıldığı hesap' : 'Hesap')}
          {tur === 'virman' && hesapSecimi('karsiHesapId', 'Giren hesap (hedef)', b.hesapId)}
          {FINANS_EVRAK_TURLERI[tur].grup !== 'bordro' && tur !== 'mahsup' && <label>Tutar (TL)<input required type="number" min="0.01" step="0.01" inputMode="decimal" {...alan('tutar')} /></label>}
          {['kasa_odeme', 'banka_giden'].includes(tur) && <label>Vade (isteğe bağlı)<input type="date" {...alan('vade')} /></label>}
        </div>
        <label>Açıklama<input maxLength={500} placeholder={FINANS_EVRAK_TURLERI[tur].ad} {...alan('aciklama')} /></label>
        {(secCari || secHesap) && (
          <div className="alt-kunye">
            {secCari && <span>{secCari.unvan} bakiyesi <b><CariBakiye n={secCari.bakiye} /></b></span>}
            {secCari?.riskLimiti != null && <span>Risk limiti <b>{tl(secCari.riskLimiti)}</b></span>}
            {secHesap && <span>{secHesap.ad} bakiyesi <b><Tutar n={secHesap.bakiye} isaretli /></b></span>}
            {secHesap?.tur === 'pos' && secHesap.komisyonOrani != null && b.tutar && <span>Tahmini komisyon (%{secHesap.komisyonOrani}) <b>{tl(kurus(sayi(b.tutar) * secHesap.komisyonOrani / 100))}</b></span>}
          </div>
        )}

        {(tur === 'cek_giris' || tur === 'cek_cikis') && (
          <fieldset className="finans-satirlar">
            <legend>{tur === 'cek_giris' ? 'Alınan çek / senetler' : 'Firmamızın verdiği çek / senetler'}</legend>
            {cekSatirlari.length > 0 && <div className="scroll"><table className="veri-izgara kucuk-izgara duzenlenebilir">
              <thead><tr><th>Tür</th><th>Seri no</th><th>Banka</th><th>{tur === 'cek_giris' ? 'Şube' : 'Hesap no'}</th>{tur === 'cek_giris' && <th>Keşideci / borçlu</th>}<th>Vade</th><th className="s">Tutar</th><th /></tr></thead>
              <tbody>{cekSatirlari.map((c, i) => {
                const d = (k: keyof CekSatiri) => ({ value: c[k], onChange: (e: { target: { value: string } }) => setCekSatirlari((l) => l.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x))) });
                return (
                  <tr key={i}>
                    <td><select aria-label="Tür" {...d('tur')}><option value="cek">Çek</option><option value="senet">Senet</option></select></td>
                    <td><input aria-label="Seri no" required {...d('no')} /></td>
                    <td><input aria-label="Banka" disabled={c.tur === 'senet'} {...d('banka')} /></td>
                    <td>{tur === 'cek_giris' ? <input aria-label="Şube" {...d('sube')} /> : <input aria-label="Hesap no" {...d('hesapNo')} />}</td>
                    {tur === 'cek_giris' && <td><input aria-label="Keşideci" {...d('kesideci')} /></td>}
                    <td><input aria-label="Vade" type="date" required {...d('vade')} /></td>
                    <td><input aria-label="Tutar" className="s" type="number" min="0.01" step="0.01" required {...d('tutar')} /></td>
                    <td><button type="button" className="sade" aria-label="Satırı sil" onClick={() => setCekSatirlari((l) => l.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={16} /></button></td>
                  </tr>
                );
              })}</tbody>
            </table></div>}
            <button type="button" className="kucuk" onClick={() => setCekSatirlari((l) => [...l, bosCek()])}><Ikon ad="arti" boyut={14} />{tur === 'cek_giris' ? 'Çek / senet ekle' : 'Firma çeki / senedi ekle'}</button>
          </fieldset>
        )}
        {['cek_cikis', 'cek_tahsil', 'cek_odeme'].includes(tur) && (
          <fieldset className="finans-satirlar">
            <legend>{tur === 'cek_cikis' ? 'Portföyden ciro edilecek çek / senetler' : tur === 'cek_tahsil' ? 'Tahsil edilen çek / senetler' : 'Ödenen firma çek / senetleri'}</legend>
            {!cekler.veri ? <p className="bos">Yükleniyor…</p> : uygunCekler.length === 0 ? <p className="bos">{tur === 'cek_odeme' ? 'Ödenecek firma çeki yok.' : 'Portföyde çek / senet yok.'}</p> : (
              <div className="scroll"><table className="veri-izgara kucuk-izgara">
                <thead><tr><th /><th>Tür</th><th>Seri no</th><th>Banka</th><th>{tur === 'cek_odeme' ? 'Verilen cari' : 'Alınan cari'}</th><th>Vade</th><th className="s">Tutar</th></tr></thead>
                <tbody>{uygunCekler.map((c) => {
                  const s = secilenCekler.includes(c.id);
                  return (
                    <tr key={c.id} className={`tik${s ? ' secili' : ''}`} onClick={() => setSecilenCekler((l) => (s ? l.filter((x) => x !== c.id) : [...l, c.id]))}>
                      <td><input type="checkbox" aria-label={`${c.no} seç`} checked={s} readOnly /></td>
                      <td>{c.tur === 'cek' ? 'Çek' : 'Senet'}</td><td className="kod">{c.no}</td><td>{c.banka ?? ''}</td><td>{c.cariUnvan ?? ''}</td>
                      <td>{tarih(c.vade)}</td><td className="s">{tl(c.tutar)}</td>
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
          </fieldset>
        )}
        {FINANS_EVRAK_TURLERI[tur].grup === 'bordro' && <div className="finans-toplam">Bordro toplamı <b>{tl(cekToplam)}</b></div>}

        {tur === 'mahsup' && (
          <fieldset className="finans-satirlar">
            <legend>Fiş satırları</legend>
            <div className="scroll"><table className="veri-izgara kucuk-izgara duzenlenebilir">
              <thead><tr><th>Tür</th><th>Cari / hesap</th><th>Açıklama</th><th>Vade</th><th className="s">Borç</th><th className="s">Alacak</th><th /></tr></thead>
              <tbody>{mahsup.map((s, i) => {
                const d = (k: keyof MahsupSatiri) => ({ value: s[k], onChange: (e: { target: { value: string } }) => setMahsup((l) => l.map((x, j) => (j === i ? { ...x, [k]: e.target.value, ...(k === 'tip' ? { id: '' } : {}) } : x))) });
                return (
                  <tr key={i}>
                    <td><select aria-label="Tür" {...d('tip')}><option value="cari">Cari</option><option value="kasa">Kasa</option><option value="banka">Banka</option></select></td>
                    <td><select aria-label="Kayıt" {...d('id')}><option value="">Seçin</option>
                      {s.tip === 'cari' ? aktifCariler.map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)
                        : (hesaplar.veri ?? []).filter((h) => h.tur === s.tip && h.aktif).map((h) => <option key={h.id} value={h.id}>{h.kod} · {h.ad}</option>)}
                    </select></td>
                    <td><input aria-label="Açıklama" {...d('aciklama')} /></td>
                    <td><input aria-label="Vade" type="date" {...d('vade')} /></td>
                    <td><input aria-label="Borç" className="s" type="number" min="0" step="0.01" {...d('borc')} /></td>
                    <td><input aria-label="Alacak" className="s" type="number" min="0" step="0.01" {...d('alacak')} /></td>
                    <td><button type="button" className="sade" aria-label="Satırı sil" disabled={mahsup.length <= 2} onClick={() => setMahsup((l) => l.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={16} /></button></td>
                  </tr>
                );
              })}</tbody>
              <tfoot><tr><td colSpan={4}>
                <button type="button" className="kucuk" onClick={() => setMahsup((l) => [...l, bosMahsup()])}><Ikon ad="arti" boyut={14} />Satır ekle</button>
                {mahsupBorc !== mahsupAlacak && <span className="eksi"> Fark {tl(Math.abs(mahsupBorc - mahsupAlacak))}: fiş dengede değil</span>}
              </td><td className="s">{tl(mahsupBorc)}</td><td className="s">{tl(mahsupAlacak)}</td><td /></tr></tfoot>
            </table></div>
          </fieldset>
        )}
        {hata && <div className="hata" role="alert">{hata}</div>}
        <div className="dugmeler">
          <button type="submit" className="ana" disabled={mesgul}>{mesgul ? 'Kaydediliyor…' : 'Kaydet (F2)'}</button>
          <button type="button" onClick={() => history.back()}>Vazgeç</button>
        </div>
      </form>
    </>
  );
}

// ===================================================================== Çek-senet
export function CekSenetListesi({ acik }: { acik?: boolean }) {
  const { api, firmaId, git, izin } = useBaglam();
  const [yon, setYon] = useState<'' | 'alinan' | 'verilen'>('');
  const { veri, hata, yenile } = useVeri(() => api.cekler(firmaId, { acik, yon: yon || undefined }), [firmaId, acik, yon]);
  const bugunS = bugun();
  const kalan = (c: CekSenet) => Math.round((Date.parse(`${c.vade}T00:00:00Z`) - Date.parse(`${bugunS}T00:00:00Z`)) / 86400000);
  const sutunlar: IzgaraSutunu<CekSenet>[] = [
    { ad: 'vade', baslik: 'Vade', deger: (c) => c.vade, metin: (c) => tarih(c.vade), goster: (c) => tarih(c.vade) },
    { ad: 'kalan', baslik: 'Kalan gün', s: true, deger: (c) => (c.durum === 'portfoy' ? kalan(c) : ''),
      goster: (c) => (c.durum !== 'portfoy' ? '' : kalan(c) < 0 ? <span className="eksi">{-kalan(c)} gün geçti</span> : `${kalan(c)} gün`) },
    { ad: 'yon', baslik: 'Yön', deger: (c) => (c.yon === 'alinan' ? 'Alınan (müşteri)' : 'Verilen (borç)') },
    { ad: 'tur', baslik: 'Tür', deger: (c) => (c.tur === 'cek' ? 'Çek' : 'Senet') },
    { ad: 'no', baslik: 'Seri no', deger: (c) => c.no, goster: (c) => <span className="kod">{c.no}</span> },
    { ad: 'banka', baslik: 'Banka', deger: (c) => c.banka },
    { ad: 'kesideci', baslik: 'Keşideci', deger: (c) => c.kesideci },
    { ad: 'cariUnvan', baslik: 'Cari', deger: (c) => c.cariUnvan, goster: (c) => <b>{c.cariUnvan ?? ''}</b> },
    { ad: 'durum', baslik: 'Durum', deger: (c) => cekDurumAdi(c.yon, c.durum),
      goster: (c) => <span className={`etiket durum ${c.durum === 'portfoy' ? (c.yon === 'alinan' ? 'mavi' : 'turuncu') : 'yesil'}`}>{cekDurumAdi(c.yon, c.durum)}</span> },
    { ad: 'sonCariUnvan', baslik: 'Ciro edilen', deger: (c) => (c.durum === 'ciro' ? c.sonCariUnvan : '') },
    { ad: 'girisEvrakNo', baslik: 'Giriş bordrosu', deger: (c) => c.girisEvrakNo, goster: (c) => <span className="kod">{c.girisEvrakNo}</span> },
    { ad: 'sonEvrakNo', baslik: 'Son işlem', deger: (c) => c.sonEvrakNo, goster: (c) => <span className="kod">{c.sonEvrakNo}</span> },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (c) => c.tutar, metin: (c) => tl(c.tutar), goster: (c) => <b>{tl(c.tutar)}</b> },
  ];
  const iz = useListeIzgarasi<CekSenet>({
    ad: acik ? 'ceksenet-acik' : 'ceksenet', satirlar: veri, sutunlar, kimlik: (c) => c.id, gizli: ['kesideci', 'sonEvrakNo', ...(acik ? ['sonCariUnvan'] : ['kalan'])],
    ac: (c) => git(`finansevrakdetay-${c.sonEvrakId}`),
    altBilgi: (l) => <>Alınan <b>{tl(l.filter((c) => c.yon === 'alinan').reduce((t, c) => t + c.tutar, 0))}</b> · Verilen <b>{tl(l.filter((c) => c.yon === 'verilen').reduce((t, c) => t + c.tutar, 0))}</b></>,
    bosMetin: acik ? 'Ödenmemiş çek / senet yok.' : 'Kayıtlı çek / senet yok.',
  });
  const sec = iz.sec;
  const yazabilir = izin('cari.yaz');
  const portfoy = (veri ?? []).filter((c) => c.durum === 'portfoy');
  const alinan = portfoy.filter((c) => c.yon === 'alinan');
  const verilen = portfoy.filter((c) => c.yon === 'verilen');
  useKisayollar({ F5: yenile });
  return (
    <>
      <SayfaSerit ikon="cek" baslik={acik ? 'Çek-senetler (ödenmemiş)' : 'Çek-senet listesi'} sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="ceksenet.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Son evrakı aç" disabled={!sec} onClick={() => sec && git(`finansevrakdetay-${sec.sonEvrakId}`)} />
          <Islem ikon="not" yazi="Giriş bordrosu" disabled={!sec} onClick={() => sec && git(`finansevrakdetay-${sec.girisEvrakId}`)} />
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="ceksenet.bordro" baslik="Bordro işlemleri">
          <Islem ikon="arti" yazi="Çek/senet giriş bordrosu" onClick={() => git('finansyeni-cek_giris')} />
          <Islem ikon="cikis" yazi="Çek/senet çıkış bordrosu (ciro)" onClick={() => git('finansyeni-cek_cikis')} />
          <Islem ikon="banka" yazi="Tahsil bordrosu" onClick={() => git('finansyeni-cek_tahsil')} />
          <Islem ikon="onay" yazi="Borç çeki ödeme bordrosu" onClick={() => git('finansyeni-cek_odeme')} />
        </IslemGrubu>}
      </>}>
        {veri && <OzetSerit ogeler={[
          { ikon: 'cek', ad: 'portföydeki alınan', deger: `${alinan.length} · ${tl(alinan.reduce((t, c) => t + c.tutar, 0))}` },
          { ikon: 'cek', ad: 'ödenecek firma çeki', deger: `${verilen.length} · ${tl(verilen.reduce((t, c) => t + c.tutar, 0))}` },
          { ikon: 'uyari', ad: 'vadesi geçmiş', deger: portfoy.filter((c) => kalan(c) < 0).length, uyari: portfoy.some((c) => kalan(c) < 0) },
          { ikon: 'hareket', ad: '30 gün içinde', deger: tl(portfoy.filter((c) => kalan(c) >= 0 && kalan(c) <= 30).reduce((t, c) => t + (c.yon === 'alinan' ? c.tutar : -c.tutar), 0)) },
        ]} />}
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        <ListeSecenekleri>
          <label className="tarih-secenek">Yön<select value={yon} onChange={(e) => setYon(e.target.value as typeof yon)}>
            <option value="">Tümü</option><option value="alinan">Alınan (müşteri çekleri)</option><option value="verilen">Verilen (firma çekleri)</option>
          </select></label>
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Vadeli hareketler
const DILIMLER: { ad: ReturnType<typeof vadeDilimi>; yazi: string }[] = [
  { ad: 'gelmedi', yazi: 'Vadesi gelmedi' }, { ad: 'g30', yazi: '1-30 gün' }, { ad: 'g60', yazi: '31-60 gün' }, { ad: 'g90', yazi: '61-90 gün' }, { ad: 'g90ustu', yazi: '90+ gün' },
];
export function CariVadeliHareketler() {
  const { api, firmaId, git } = useBaglam();
  const [cariId, setCariId] = useState('');
  const [yon, setYon] = useState<'' | 'borc' | 'alacak'>('');
  const cariler = useVeri(() => api.cariler(firmaId), [firmaId]);
  const { veri, hata, yenile } = useVeri(() => api.vadeliHareketler(firmaId, cariId || undefined), [firmaId, cariId]);
  const liste = useMemo(() => (veri ?? []).filter((k) => !yon || k.yon === yon), [veri, yon]);
  const sutunlar: IzgaraSutunu<VadeliKalem>[] = [
    { ad: 'vade', baslik: 'Vade', deger: (k) => k.vade, metin: (k) => tarih(k.vade), goster: (k) => tarih(k.vade) },
    { ad: 'gun', baslik: 'Gecikme', s: true, deger: (k) => k.gun, goster: (k) => (k.gun > 0 ? <span className="eksi">{k.gun} gün</span> : <span className="soluk">{-k.gun} gün kaldı</span>) },
    { ad: 'dilim', baslik: 'Dilim', deger: (k) => DILIMLER.find((d) => d.ad === vadeDilimi(k.gun))!.yazi },
    { ad: 'cariKod', baslik: 'Cari kodu', deger: (k) => k.cariKod, goster: (k) => <span className="kod">{k.cariKod}</span> },
    { ad: 'cariUnvan', baslik: 'Cari', deger: (k) => k.cariUnvan, goster: (k) => <b>{k.cariUnvan}</b> },
    { ad: 'yon', baslik: 'Yön', deger: (k) => (k.yon === 'borc' ? 'Alacağımız' : 'Borcumuz'),
      goster: (k) => <span className={`etiket durum ${k.yon === 'borc' ? 'mavi' : 'turuncu'}`}>{k.yon === 'borc' ? 'Alacağımız' : 'Borcumuz'}</span> },
    { ad: 'tarih', baslik: 'Belge tarihi', deger: (k) => k.tarih, metin: (k) => tarih(k.tarih), goster: (k) => tarih(k.tarih) },
    { ad: 'belgeTuru', baslik: 'Belge', deger: (k) => BELGE_TURLERI[k.belgeTuru] },
    { ad: 'belgeNo', baslik: 'Belge no', deger: (k) => k.belgeNo, goster: (k) => <span className="kod">{k.belgeNo ?? ''}</span> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (k) => k.aciklama },
    { ad: 'tutar', baslik: 'Belge tutarı', s: true, deger: (k) => k.tutar, metin: (k) => tl(k.tutar), goster: (k) => tl(k.tutar) },
    { ad: 'kalan', baslik: 'Açık tutar', s: true, deger: (k) => k.kalan, metin: (k) => tl(k.kalan), goster: (k) => <b>{tl(k.kalan)}</b> },
  ];
  const iz = useListeIzgarasi<VadeliKalem>({
    ad: 'carivadeli', satirlar: liste, sutunlar, kimlik: (k) => k.id, gizli: ['aciklama', 'tarih'], ac: (k) => git(`cariekstre-${k.cariId}`),
    satirSinifi: (k) => (k.gun > 0 ? 'gecikmis' : ''),
    altBilgi: (l) => <>Açık alacak <b>{tl(l.filter((k) => k.yon === 'borc').reduce((t, k) => t + k.kalan, 0))}</b> · Açık borç <b>{tl(l.filter((k) => k.yon === 'alacak').reduce((t, k) => t + k.kalan, 0))}</b></>,
    bosMetin: 'Açık vadeli kalem yok; tüm cari bakiyeler kapanmış.',
  });
  const dilimToplam = (d: string, y: 'borc' | 'alacak') => liste.filter((k) => k.yon === y && vadeDilimi(k.gun) === d).reduce((t, k) => t + k.kalan, 0);
  useKisayollar({ F5: yenile });
  return (
    <>
      <SayfaSerit ikon="hareket" baslik="Cari vadeli hareketler" sayi={`${iz.liste.length} açık kalem`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="carivadeli.islem" baslik="İşlemler">
          <Islem ikon="rapor" yazi="Cari ekstresi" disabled={!iz.sec} onClick={() => iz.sec && git(`cariekstre-${iz.sec.cariId}`)} />
          <Islem ikon="kasa" yazi="Tahsilat al" disabled={!iz.sec || iz.sec.yon !== 'borc'} onClick={() => iz.sec && git(`finansyeni-kasa_tahsilat~${iz.sec.cariId}`)} />
          <Islem ikon="banka" yazi="Ödeme yap" disabled={!iz.sec || iz.sec.yon !== 'alacak'} onClick={() => iz.sec && git(`finansyeni-banka_giden~${iz.sec.cariId}`)} />
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
      </>}>
        <section className="panel yaslandirma">
          <table className="veri-izgara kucuk-izgara">
            <thead><tr><th>Yaşlandırma</th>{DILIMLER.map((d) => <th key={d.ad} className="s">{d.yazi}</th>)}<th className="s">Toplam</th></tr></thead>
            <tbody>
              {(['borc', 'alacak'] as const).map((y) => (
                <tr key={y}><td><b>{y === 'borc' ? 'Alacağımız (müşteriler)' : 'Borcumuz (tedarikçiler)'}</b></td>
                  {DILIMLER.map((d) => <td key={d.ad} className={`s${d.ad !== 'gelmedi' && dilimToplam(d.ad, y) > 0 ? ' eksi' : ''}`}>{tl(dilimToplam(d.ad, y))}</td>)}
                  <td className="s"><b>{tl(liste.filter((k) => k.yon === y).reduce((t, k) => t + k.kalan, 0))}</b></td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        <ListeSecenekleri>
          <label className="tarih-secenek">Cari<select value={cariId} onChange={(e) => setCariId(e.target.value)}>
            <option value="">Tüm cariler</option>{(cariler.veri ?? []).map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}
          </select></label>
          <label className="tarih-secenek">Yön<select value={yon} onChange={(e) => setYon(e.target.value as typeof yon)}>
            <option value="">Tümü</option><option value="borc">Alacağımız</option><option value="alacak">Borcumuz</option>
          </select></label>
          <span className="ipucu">Ödemeler en eski vadeli belgeyi önce kapatır (FIFO). Vadesi girilmemiş belgelerde belge tarihi vade sayılır.</span>
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Ba-Bs izleme
export function BabsIzleme() {
  const { api, firmaId, git } = useBaglam();
  const [ay, setAy] = useState(() => bugun().slice(0, 7));
  const [esik, setEsik] = useState('5000');
  const [form, setForm] = useState<'' | 'Ba' | 'Bs'>('');
  const [sadeceEsik, setSadeceEsik] = useKalici('erp.babs.esik', false);
  const { veri, hata, yenile } = useVeri(() => api.babs(firmaId, ay, Number(esik) || 0), [firmaId, ay, esik]);
  const liste = (veri ?? []).filter((s) => (!form || s.form === form) && (!sadeceEsik || s.esikUstu));
  const sutunlar: IzgaraSutunu<BabsSatiri>[] = [
    { ad: 'form', baslik: 'Form', deger: (s) => s.form, goster: (s) => <span className={`etiket durum ${s.form === 'Ba' ? 'turuncu' : 'mavi'}`}>{s.form === 'Ba' ? 'Ba (alış)' : 'Bs (satış)'}</span> },
    { ad: 'cariKod', baslik: 'Cari kodu', deger: (s) => s.cariKod, goster: (s) => <span className="kod">{s.cariKod}</span> },
    { ad: 'cariUnvan', baslik: 'Unvan', deger: (s) => s.cariUnvan, goster: (s) => <b>{s.cariUnvan}</b> },
    { ad: 'vergiNo', baslik: 'VKN / TCKN', deger: (s) => s.vergiNo, goster: (s) => <span className="kod">{s.vergiNo ?? <span className="eksi">eksik</span>}</span> },
    { ad: 'belgeSayisi', baslik: 'Belge sayısı', s: true, deger: (s) => s.belgeSayisi },
    { ad: 'matrah', baslik: 'Tutar (KDV hariç)', s: true, deger: (s) => s.matrah, metin: (s) => tl(s.matrah), goster: (s) => <b>{tl(s.matrah)}</b> },
    { ad: 'esikUstu', baslik: 'Eşik', deger: (s) => (s.esikUstu ? 'Eşik üstü' : 'Eşik altı'), goster: (s) => (s.esikUstu ? <span className="etiket durum yesil">Eşik üstü</span> : <span className="soluk">Eşik altı</span>) },
    { ad: 'eposta', baslik: 'E-posta', deger: (s) => s.eposta },
  ];
  const iz = useListeIzgarasi<BabsSatiri>({
    ad: 'babs', satirlar: liste, sutunlar, kimlik: (s) => `${s.form}-${s.cariId}`, gizli: ['eposta'], ac: (s) => git(`cariekstre-${s.cariId}`),
    altBilgi: (l) => <>Ba <b>{tl(l.filter((s) => s.form === 'Ba').reduce((t, s) => t + s.matrah, 0))}</b> · Bs <b>{tl(l.filter((s) => s.form === 'Bs').reduce((t, s) => t + s.matrah, 0))}</b></>,
    bosMetin: 'Bu ayda fatura yok.',
  });
  const ayKaydir = (n: number) => { const [y, m] = ay.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); setAy(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  return (
    <>
      <SayfaSerit ikon="rapor" baslik="Online cari Ba-Bs izleme" sayi={`${iz.liste.length} kayıt`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="babs.islem" baslik="İşlemler">
          <Islem ikon="rapor" yazi="Cari ekstresi" disabled={!iz.sec} onClick={() => iz.sec && git(`cariekstre-${iz.sec.cariId}`)} />
          <Islem ikon="fatura" yazi="Faturalar" onClick={() => git('satisfaturalari')} />
          <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
          <Islem ikon="yenile" yazi="Tazele" onClick={yenile} />
        </IslemGrubu>
      </>}>
        <div className="bilgi-kutu"><Ikon ad="uyari" />Ba-Bs formlarının GİB'e verilmesi 565 sıra no.lu VUK Genel Tebliği ile kaldırıldı. Bu ekran faturalardan aylık Ba (alış) ve Bs (satış) toplamlarını çıkarır; karşı firmalarla mutabakat için kullanılır.</div>
        <div className="filtre">
          <label>Dönem<span className="satir-grup"><button type="button" className="kucuk" aria-label="Önceki ay" onClick={() => ayKaydir(-1)}>‹</button>
            <input type="month" value={ay} onChange={(e) => e.target.value && setAy(e.target.value)} />
            <button type="button" className="kucuk" aria-label="Sonraki ay" onClick={() => ayKaydir(1)}>›</button></span></label>
          <label>Eşik (KDV hariç TL)<input type="number" min="0" step="100" value={esik} onChange={(e) => setEsik(e.target.value)} /></label>
          <label>Form<select value={form} onChange={(e) => setForm(e.target.value as typeof form)}><option value="">Ba ve Bs</option><option value="Ba">Ba (alışlar)</option><option value="Bs">Bs (satışlar)</option></select></label>
        </div>
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        <ListeSecenekleri><SecenekKutusu etiket="Yalnızca eşik üstündekileri göster" deger={sadeceEsik} degistir={setSadeceEsik} /></ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Hızlı cari
export function HizliCari() {
  const { api, firmaId, git } = useBaglam();
  const cariler = useVeri(() => api.cariler(firmaId), [firmaId]);
  const form = useForm({ unvan: '', tur: 'musteri', sinif: 'normal', telefon: '', vergiNo: '', eposta: '', il: '', kod: '' });
  const [eklenenler, setEklenenler] = useState<Cari[]>([]);
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const onEk = form.f.sinif === 'aday' ? 'A' : form.f.sinif === 'perakende' ? 'P' : form.f.tur === 'tedarikci' ? 'T' : 'M';
  const otomatikKod = () => {
    const kodlar = new Set([...(cariler.veri ?? []), ...eklenenler].map((c) => c.kod));
    for (let i = 1; ; i++) { const k = `${onEk}-${String(i).padStart(3, '0')}`; if (!kodlar.has(k)) return k; }
  };
  const kaydet = async () => {
    setHata(undefined); setMesgul(true);
    try {
      const f = form.f;
      const c = await api.cariEkle(firmaId, { kod: f.kod || otomatikKod(), unvan: f.unvan, tur: f.tur as CariTuru, sinif: f.sinif as CariSinifi,
        telefon: f.telefon || undefined, vergiNo: f.vergiNo || undefined, eposta: f.eposta || undefined, il: f.il || undefined });
      setEklenenler((l) => [c, ...l]);
      form.setF((x) => ({ ...x, unvan: '', telefon: '', vergiNo: '', eposta: '', kod: '' }));
      document.getElementById('f-unvan')?.focus();
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  return (
    <>
      <SayfaSerit ikon="arti" baslik="Hızlı cari" sayi="Unvanı yazıp Enter'a basın; kod otomatik verilir" />
      <form className="panel finans-form" onSubmit={(e) => { e.preventDefault(); void kaydet(); }}>
        <div className="izgara">
          <label>Unvan / ad soyad<input id="f-unvan" required minLength={2} autoFocus value={form.f.unvan} onChange={form.alan('unvan').onChange} /></label>
          <label>Tür<select {...form.alan('tur')}>{Object.entries(CARI_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Sınıf<select {...form.alan('sinif')}>{Object.entries(CARI_SINIFLARI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Telefon<input type="tel" {...form.alan('telefon')} /></label>
          <label>Vergi / TC kimlik no<input inputMode="numeric" pattern="[0-9]{10,11}" {...form.alan('vergiNo')} /></label>
          <label>E-posta<input type="email" {...form.alan('eposta')} /></label>
          <label>İl<input {...form.alan('il')} /></label>
          <label>Kod<input placeholder={cariler.veri ? otomatikKod() : ''} {...form.alan('kod')} /></label>
        </div>
        {hata && <div className="hata" role="alert">{hata}</div>}
        <div className="dugmeler"><button type="submit" className="ana" disabled={mesgul}>{mesgul ? 'Kaydediliyor…' : 'Kaydet ve yeni'}</button></div>
      </form>
      {eklenenler.length > 0 && (
        <section className="panel">
          <h3>Bu oturumda eklenenler</h3>
          <table className="veri-izgara kucuk-izgara">
            <thead><tr><th>Kod</th><th>Unvan</th><th>Tür</th><th>Sınıf</th><th>Telefon</th></tr></thead>
            <tbody>{eklenenler.map((c) => (
              <tr key={c.id} className="tik" onClick={() => git(`cari-${c.id}`)}><td className="kod">{c.kod}</td><td><b>{c.unvan}</b></td><td>{CARI_TURLERI[c.tur]}</td>
                <td>{CARI_SINIFLARI[c.sinif ?? 'normal']}</td><td>{c.telefon ?? ''}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </>
  );
}
