/**
 * Muhasebe ekranları: hesap planı, muhasebe hareketleri (muavin), muhasebe fişleri ve elle fiş,
 * evrak muhasebeleştirme, stok / cari muhasebe bağlantıları, genel ve KDV bağlantıları, mizan.
 * Fatura, finans, stok ve cari evrakları kaydedilirken fişleri arka planda oluşur; burada izlenir ve düzeltilir.
 */
import { useMemo, useState } from 'react';
import {
  BAGLANTI_ROLLERI, BAKIYE_TURLERI, KDV_ORANLARI, MUHASEBE_AYAR_ALANLARI, MUH_FIS_TURLERI, MUH_KAYNAK_TURLERI, hesapKoduKarsilastir,
  sonrakiAltKod, varsayilanBakiyeTuru,
  type BakiyeTuru, type BaglantiTuru, type KdvBaglantisi, type MizanSatiri, type MuhFisTuru, type MuhKaynakTuru, type MuhasebeAyari,
} from '@erp/ortak';
import type { MuhasebeBaglantisi, MuhasebeBekleyen, MuhasebeFisOzeti, MuhasebeHesabi } from '../api/tipler';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { Ikon } from '../bilesenler/Ikon';
import { AltPanel, Islem, IslemGrubu, Kunye, ListeDuzeni, ListeSecenekleri, OzetSerit, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { HesapSecici, useHesapPlani } from '../bilesenler/HesapSecici';
import { onayla } from '../bilesenler/Onay';
import { Durum, Pencere, bugun, hataMesaji, tarih, tl, useForm, useVeri } from '../bilesenler/ortak';
import { useBaglam } from '../baglam';

const yilBasi = () => `${bugun().slice(0, 4)}-01-01`;
const tutar = (n: number) => (Math.round(n * 100) === 0 ? '' : tl(n));
function Bakiye({ n }: { n: number }) {
  if (Math.round(n * 100) === 0) return <span>{tl(0)}</span>;
  return <span className={n > 0 ? 'arti' : 'eksi'}>{tl(Math.abs(n))} {n > 0 ? '(B)' : '(A)'}</span>;
}
type Mesaj = { hata?: boolean; metin: string } | undefined;
function MesajKutusu({ m }: { m: Mesaj }) {
  if (!m) return null;
  return <div className={m.hata ? 'hata' : 'basari'} role="status">{!m.hata && <Ikon ad="onay" />}{m.metin}</div>;
}

/** Fişin kaynağı olan evrakın ekranı. */
export function kaynakRotasi(tur: MuhKaynakTuru | null, id: string | null): string | undefined {
  if (!tur || !id) return undefined;
  if (tur === 'fatura') return `fatura-${id}`;
  if (tur === 'finans') return `finansevrakdetay-${id}`;
  if (tur === 'stok') return `evrak-${id}`;
  if (tur === 'ik') return 'ik-fisler-tahakkuk';
  return undefined;
}
const kaynakYazi = (tur: MuhKaynakTuru | null, no: string | null) => (tur ? `${MUH_KAYNAK_TURLERI[tur]}${no ? ` · ${no}` : ''}` : 'Elle fiş');

// ===================================================================== Hesap planı
export function MuhasebeHesaplari() {
  const { api, firmaId, git, izin } = useBaglam();
  const yazabilir = izin('muhasebe.yaz');
  const [pasif, setPasif] = useKalici('erp.muhhesap.pasif', false);
  const [yalnizHareketli, setYalnizHareketli] = useKalici('erp.muhhesap.hareketli', false);
  const { veri, hata, yenile } = useVeri(() => api.muhasebeHesaplari(firmaId), [firmaId]);
  const [pencere, setPencere] = useState<{ id?: string }>();
  const [mesaj, setMesaj] = useState<Mesaj>();
  const form = useForm({ kod: '', ad: '', bakiyeTuru: 'borclu', aciklama: '', aktif: true as boolean });
  const sirali = useMemo(() => veri && [...veri].sort((a, b) => hesapKoduKarsilastir(a.kod, b.kod)), [veri]);
  const sutunlar: IzgaraSutunu<MuhasebeHesabi>[] = [
    { ad: 'kod', baslik: 'Kodu', deger: (h) => h.kod, goster: (h) => <span className="kod" style={{ paddingLeft: `${(h.seviye - 1) * 14}px`, fontWeight: h.seviye === 1 ? 700 : undefined }}>{h.kod}</span> },
    { ad: 'ad', baslik: 'Adı', deger: (h) => h.ad, goster: (h) => (h.altVar ? <b>{h.ad}</b> : h.ad) },
    { ad: 'bakiyeTuru', baslik: 'Bakiye türü', deger: (h) => BAKIYE_TURLERI[h.bakiyeTuru] },
    { ad: 'seviye', baslik: 'Seviye', s: true, deger: (h) => h.seviye },
    { ad: 'borc', baslik: 'Borç', s: true, deger: (h) => h.borc, metin: (h) => tl(h.borc), goster: (h) => tutar(h.borc) },
    { ad: 'alacak', baslik: 'Alacak', s: true, deger: (h) => h.alacak, metin: (h) => tl(h.alacak), goster: (h) => tutar(h.alacak) },
    { ad: 'bakiye', baslik: 'Bakiye', s: true, deger: (h) => h.bakiye, metin: (h) => tl(h.bakiye), goster: (h) => (h.borc || h.alacak ? <Bakiye n={h.bakiye} /> : '') },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (h) => h.aciklama },
  ];
  const iz = useListeIzgarasi<MuhasebeHesabi>({
    ad: 'muhhesap', satirlar: sirali, sutunlar, kimlik: (h) => h.id, gizli: ['seviye', 'aciklama'], ac: (h) => git(`muhhareket-${h.kod}`),
    aktif: { deger: (h) => h.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    ekKosul: (h) => !yalnizHareketli || h.borc !== 0 || h.alacak !== 0,
    satirSinifi: (h) => (h.seviye === 1 ? 'ana-hesap' : ''),
    bosMetin: 'Hesap planı boş. "Standart hesap planını yükle" ya da "Excel\'den aktar" ile başlayın.',
  });
  const sec = iz.sec;
  const ac = (h?: MuhasebeHesabi, ust?: MuhasebeHesabi) => {
    form.sifirla();
    if (h) form.setF({ kod: h.kod, ad: h.ad, bakiyeTuru: h.bakiyeTuru, aciklama: h.aciklama ?? '', aktif: h.aktif });
    else if (ust) {
      const kod = sonrakiAltKod(ust.kod, (veri ?? []).map((x) => x.kod));
      form.setF({ kod, ad: '', bakiyeTuru: ust.bakiyeTuru, aciklama: '', aktif: true });
    }
    setPencere({ id: h?.id });
  };
  const sil = async () => {
    if (!sec || !(await onayla(`${sec.kod} ${sec.ad} hesabı silinsin mi?`))) return;
    setMesaj(undefined);
    try { await api.muhasebeHesapSil(firmaId, sec.id); setMesaj({ metin: `${sec.kod} silindi.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const standart = async () => {
    if (!(await onayla('Tek Düzen Hesap Planı\'nın standart hesapları eklensin mi? Var olan hesaplarınız değişmez.'))) return;
    setMesaj(undefined);
    try { const r = await api.standartHesapPlani(firmaId); setMesaj({ metin: `${r.eklenen} hesap eklendi.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ Insert: yazabilir && (() => ac()), F5: yenile, F4: !!sec && (() => git(`muhhareket-${sec.kod}`)), 'Ctrl+Delete': yazabilir && !!sec && sil });
  const muavin = (veri ?? []).filter((h) => !h.altVar);
  const toplamB = muavin.reduce((t, h) => t + h.borc, 0);
  const toplamA = muavin.reduce((t, h) => t + h.alacak, 0);
  return (
    <>
      <SayfaSerit ikon="muhasebe" baslik="Muhasebe hesapları" sayi={`${iz.liste.length} hesap`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="muhhesap.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni hesap" kisayol="Ins" onClick={() => ac()} />}
          {yazabilir && <Islem ikon="arti" yazi="Alt hesap aç" disabled={!sec} onClick={() => sec && ac(undefined, sec)} title="Seçili hesabın altına sıradaki kodla hesap açar" />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" disabled={!sec} onClick={() => ac(sec)} />}
          {yazabilir && <Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!sec} onClick={sil} />}
          <Islem ikon="hareket" yazi="Muavin (hareketler)" kisayol="F4" disabled={!sec} onClick={() => sec && git(`muhhareket-${sec.kod}`)} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="muhhesap.plan" baslik="Hesap planı">
          <Islem ikon="muhasebe" yazi="Standart hesap planını yükle" onClick={standart} />
          <Islem ikon="aktarim" yazi="Excel'den aktar" onClick={() => git('aktarim-hesap')} />
        </IslemGrubu>}
        <IslemGrubu anahtar="muhhesap.rapor" baslik="Raporlar">
          <Islem ikon="rapor" yazi="Mizan" onClick={() => git('mizan')} />
          <Islem ikon="not" yazi="Muhasebe fişleri" onClick={() => git('muhfisler')} />
        </IslemGrubu>
      </>}>
        <MesajKutusu m={mesaj} />
        {veri && <OzetSerit ogeler={[
          { ikon: 'muhasebe', ad: 'hesap', deger: veri.length },
          { ikon: 'arti', ad: 'toplam borç', deger: tl(toplamB) },
          { ikon: 'cikis', ad: 'toplam alacak', deger: tl(toplamA) },
          { ikon: Math.round((toplamB - toplamA) * 100) === 0 ? 'onay' : 'uyari', ad: Math.round((toplamB - toplamA) * 100) === 0 ? 'denk' : 'fark', deger: tl(Math.abs(toplamB - toplamA)), uyari: Math.round((toplamB - toplamA) * 100) !== 0 },
        ]} />}
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        {sec && (
          <AltPanel ikon="muhasebe" baslik={<>{sec.kod} · {sec.ad}</>}>
            <div className="alt-kunye">
              <span>Bakiye türü <b>{BAKIYE_TURLERI[sec.bakiyeTuru]}</b></span>
              <span>Borç <b>{tl(sec.borc)}</b></span>
              <span>Alacak <b>{tl(sec.alacak)}</b></span>
              <span>Bakiye <b><Bakiye n={sec.bakiye} /></b></span>
              <span>{sec.altVar ? 'Ana / grup hesap: kayıt alt hesaplara yapılır' : 'Muavin hesap: fişlere yazılabilir'}</span>
            </div>
          </AltPanel>
        )}
        <ListeSecenekleri>
          <SecenekKutusu etiket="Pasif hesapları göster" deger={pasif} degistir={setPasif} />
          <SecenekKutusu etiket="Yalnızca hareket görenler" deger={yalnizHareketli} degistir={setYalnizHareketli} />
        </ListeSecenekleri>
      </ListeDuzeni>
      <Pencere baslik={pencere?.id ? 'Muhasebe hesabını düzenle' : 'Yeni muhasebe hesabı'} acik={!!pencere} kapat={() => setPencere(undefined)} onKaydet={async () => {
        const f = form.f;
        await api.muhasebeHesapKaydet(firmaId, { kod: f.kod.trim(), ad: f.ad.trim(), bakiyeTuru: f.bakiyeTuru as BakiyeTuru, aciklama: f.aciklama || undefined, aktif: f.aktif }, pencere?.id);
        setMesaj({ metin: `${f.kod} kaydedildi.` });
        yenile();
      }}>
        <div className="izgara">
          <label>Hesap kodu<input required className="kod" placeholder="120.01.001" pattern="[0-9]{3}(\.[0-9A-Za-z]{1,10}){0,5}" title="Üç haneli ana hesap, noktayla ayrılmış alt kırılımlar (ör. 600.01.20)"
            {...form.alan('kod')} onChange={(e) => { const kod = e.target.value; form.setF((x) => ({ ...x, kod, bakiyeTuru: pencere?.id || x.ad ? x.bakiyeTuru : varsayilanBakiyeTuru(kod) })); }} /></label>
          <label>Bakiye türü<select {...form.alan('bakiyeTuru')}>{Object.entries(BAKIYE_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <label>Hesap adı<input required minLength={2} {...form.alan('ad')} /></label>
        <label>Açıklama<input {...form.alan('aciklama')} /></label>
        <label className="kutu"><input {...form.kutu('aktif')} />Aktif</label>
        <p className="ipucu">Üst hesabı olmayan alt hesap açılamaz. Kayıtlar yalnızca alt hesabı olmayan (muavin) hesaplara yapılır.</p>
      </Pencere>
    </>
  );
}

// ===================================================================== Muhasebe hareketleri / muavin
export function MuhasebeHareketleri({ kod }: { kod?: string }) {
  const { api, firmaId, git } = useBaglam();
  const plan = useHesapPlani();
  const [q, setQ] = useState(() => ({ baslangic: yilBasi(), bitis: '', ara: '' }));
  const [hesap, setHesap] = useState(kod ?? '');
  const { veri, hata } = useVeri(() => api.muhasebeHareketleri(firmaId, { kod: kod || undefined, baslangic: q.baslangic || undefined, bitis: q.bitis || undefined, ara: q.ara || undefined }), [firmaId, kod, q]);
  const h = plan.veri?.find((x) => x.kod === kod);
  const toplamB = veri?.satirlar.reduce((t, s) => t + s.borc, 0) ?? 0;
  const toplamA = veri?.satirlar.reduce((t, s) => t + s.alacak, 0) ?? 0;
  useKisayollar({ Escape: () => git('muhhesaplar') });
  return (
    <>
      <SayfaSerit ikon="hareket" baslik={kod ? 'Muavin defter' : 'Muhasebe hareketleri'} sayi={h ? `${h.kod} · ${h.ad}` : kod}>
        <button className="sade" onClick={() => git('muhhesaplar')}>← Muhasebe hesapları</button>
      </SayfaSerit>
      <form className="filtre" onSubmit={(e) => { e.preventDefault(); git(hesap.trim() ? `muhhareket-${hesap.trim()}` : 'muhhareket'); }}>
        <label>Hesap<HesapSecici id="mh-hesap" value={hesap} onChange={setHesap} hesaplar={plan.veri} placeholder="Tüm hesaplar" adGizle /></label>
        <label>Başlangıç<input type="date" value={q.baslangic} onChange={(e) => setQ({ ...q, baslangic: e.target.value })} /></label>
        <label>Bitiş<input type="date" value={q.bitis} onChange={(e) => setQ({ ...q, bitis: e.target.value })} /></label>
        <label>Ara<input placeholder="Açıklama, fiş no" value={q.ara} onChange={(e) => setQ({ ...q, ara: e.target.value })} /></label>
        <button type="submit" className="ana">Getir</button>
      </form>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && <>
        <OzetSerit ogeler={[
          { ikon: 'hareket', ad: 'hareket', deger: veri.satirlar.length },
          { ikon: 'not', ad: 'devir', deger: <Bakiye n={veri.devir} /> },
          { ikon: 'arti', ad: 'borç', deger: tl(toplamB) },
          { ikon: 'cikis', ad: 'alacak', deger: tl(toplamA) },
          { ikon: 'para', ad: 'bakiye', deger: <Bakiye n={veri.devir + toplamB - toplamA} /> },
        ]} />
        <section className="panel">
          <div className="scroll"><table className="stack veri-izgara sik" id="muh-hareketler">
            <thead><tr><th>Tarih</th><th>Fiş no</th><th>Fiş türü</th>{!kod || h?.altVar ? <th>Hesap</th> : null}<th>Açıklama</th><th>Kaynak evrak</th><th className="s">Borç</th><th className="s">Alacak</th><th className="s">Bakiye</th></tr></thead>
            <tbody>
              {q.baslangic && <tr className="devir"><td data-l="Tarih">{tarih(q.baslangic)}</td><td colSpan={!kod || h?.altVar ? 5 : 4}><i>Devreden bakiye</i></td><td /><td /><td className="s"><Bakiye n={veri.devir} /></td></tr>}
              {veri.satirlar.map((s) => {
                const r = kaynakRotasi(s.kaynakTur, s.kaynakId);
                return (
                  <tr key={s.id} onDoubleClick={() => git(`muhfis-${s.fisId}`)}>
                    <td data-l="Tarih">{tarih(s.tarih)}</td>
                    <td data-l="Fiş no"><a className="kod" href={`#muhfis-${s.fisId}`}>{s.fisNo}</a></td>
                    <td data-l="Tür">{MUH_FIS_TURLERI[s.fisTuru].ad}</td>
                    {!kod || h?.altVar ? <td data-l="Hesap"><a className="kod" href={`#muhhareket-${s.hesapKodu}`}>{s.hesapKodu}</a> {s.hesapAdi}</td> : null}
                    <td data-l="Açıklama" className="sar">{s.aciklama ?? ''}</td>
                    <td data-l="Kaynak">{r ? <a href={`#${r}`}>{kaynakYazi(s.kaynakTur, s.kaynakNo)}</a> : kaynakYazi(s.kaynakTur, s.kaynakNo)}</td>
                    <td data-l="Borç" className="s">{tutar(s.borc)}</td>
                    <td data-l="Alacak" className="s">{tutar(s.alacak)}</td>
                    <td data-l="Bakiye" className="s"><Bakiye n={s.bakiye} /></td>
                  </tr>
                );
              })}
              {veri.satirlar.length === 0 && <tr><td colSpan={9} className="bos">Bu aralıkta hareket yok.</td></tr>}
            </tbody>
            {veri.satirlar.length > 0 && <tfoot><tr><th colSpan={!kod || h?.altVar ? 6 : 5}>Toplam</th><th className="s">{tl(toplamB)}</th><th className="s">{tl(toplamA)}</th><th className="s"><Bakiye n={veri.devir + toplamB - toplamA} /></th></tr></tfoot>}
          </table></div>
        </section>
      </>}
    </>
  );
}

// ===================================================================== Muhasebe fişleri
export function MuhasebeFisleri() {
  const { api, firmaId, git, izin } = useBaglam();
  const yazabilir = izin('muhasebe.yaz');
  const [q, setQ] = useState<{ baslangic: string; bitis: string; tur: string; kaynakTur: string }>(() => ({ baslangic: yilBasi(), bitis: '', tur: '', kaynakTur: '' }));
  const { veri, hata, yenile } = useVeri(() => api.muhasebeFisleri(firmaId, {
    baslangic: q.baslangic || undefined, bitis: q.bitis || undefined, tur: (q.tur || undefined) as MuhFisTuru | undefined, kaynakTur: (q.kaynakTur || undefined) as MuhKaynakTuru | 'elle' | undefined,
  }), [firmaId, q]);
  const [mesaj, setMesaj] = useState<Mesaj>();
  const sutunlar: IzgaraSutunu<MuhasebeFisOzeti>[] = [
    { ad: 'no', baslik: 'Fiş no', deger: (f) => f.no, goster: (f) => <span className="kod">{f.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (f) => f.tarih, metin: (f) => tarih(f.tarih), goster: (f) => tarih(f.tarih) },
    { ad: 'tur', baslik: 'Fiş türü', deger: (f) => MUH_FIS_TURLERI[f.tur].ad },
    { ad: 'kaynak', baslik: 'Kaynak evrak', deger: (f) => kaynakYazi(f.kaynakTur, f.kaynakNo) },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (f) => f.aciklama },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (f) => f.tutar, metin: (f) => tl(f.tutar), goster: (f) => tl(f.tutar) },
    { ad: 'olusturan', baslik: 'Oluşturan', deger: (f) => f.olusturan ?? 'Otomatik' },
  ];
  const iz = useListeIzgarasi<MuhasebeFisOzeti>({
    ad: 'muhfis', satirlar: veri, sutunlar, kimlik: (f) => f.id, ac: (f) => git(`muhfis-${f.id}`),
    altBilgi: (l) => <>Toplam <b>{tl(l.reduce((t, f) => t + f.tutar, 0))}</b></>,
    bosMetin: 'Bu aralıkta muhasebe fişi yok.',
  });
  const sec = iz.sec;
  const sil = async () => {
    if (!sec) return;
    if (!(await onayla(sec.kaynakTur ? `${sec.no} silinsin mi? Kaynak evrak (${kaynakYazi(sec.kaynakTur, sec.kaynakNo)}) muhasebeleştirilmemiş duruma döner.` : `${sec.no} silinsin mi?`))) return;
    setMesaj(undefined);
    try { await api.muhasebeFisSil(firmaId, sec.id); setMesaj({ metin: `${sec.no} silindi.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ Insert: yazabilir && (() => git('muhfisyeni-mahsup')), F5: yenile, 'Ctrl+Delete': yazabilir && !!sec && sil });
  return (
    <>
      <SayfaSerit ikon="not" baslik="Muhasebe fişleri" sayi={`${iz.liste.length} fiş`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="muhfis.islem" baslik="İşlemler">
          <Islem ikon="not" yazi="Fişi aç" kisayol="Enter" disabled={!sec} onClick={() => sec && git(`muhfis-${sec.id}`)} />
          {yazabilir && <Islem ikon="sil" yazi="Sil / geri al" kisayol="Ctrl+Del" tehlike disabled={!sec} onClick={sil} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="muhfis.yeni" baslik="Yeni fiş">
          {(['mahsup', 'tahsil', 'tediye', 'acilis'] as MuhFisTuru[]).map((t) => <Islem key={t} ikon="arti" yazi={MUH_FIS_TURLERI[t].ad} kisayol={t === 'mahsup' ? 'Ins' : undefined} onClick={() => git(`muhfisyeni-${t}`)} />)}
        </IslemGrubu>}
        <IslemGrubu anahtar="muhfis.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="onay" yazi="Evrak muhasebeleştirme" onClick={() => git('muhbekleyen')} />
          <Islem ikon="rapor" yazi="Mizan" onClick={() => git('mizan')} />
        </IslemGrubu>
      </>}>
        <div className="filtre">
          <label>Başlangıç<input type="date" value={q.baslangic} onChange={(e) => setQ({ ...q, baslangic: e.target.value })} /></label>
          <label>Bitiş<input type="date" value={q.bitis} onChange={(e) => setQ({ ...q, bitis: e.target.value })} /></label>
          <label>Fiş türü<select id="mf-tur" value={q.tur} onChange={(e) => setQ({ ...q, tur: e.target.value })}>
            <option value="">Tümü</option>{Object.entries(MUH_FIS_TURLERI).map(([k, v]) => <option key={k} value={k}>{v.ad}</option>)}
          </select></label>
          <label>Kaynak<select id="mf-kaynak" value={q.kaynakTur} onChange={(e) => setQ({ ...q, kaynakTur: e.target.value })}>
            <option value="">Tümü</option>{Object.entries(MUH_KAYNAK_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="elle">Elle girilen</option>
          </select></label>
        </div>
        <MesajKutusu m={mesaj} />
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
      </ListeDuzeni>
    </>
  );
}

export function MuhasebeFisDetay({ id }: { id: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const { veri, hata } = useVeri(() => api.muhasebeFisi(firmaId, id), [firmaId, id]);
  const [mesaj, setMesaj] = useState<Mesaj>();
  const yazabilir = izin('muhasebe.yaz');
  const r = veri && kaynakRotasi(veri.kaynakTur, veri.kaynakId);
  const sil = async (yeniden: boolean) => {
    if (!veri) return;
    const soru = yeniden ? `${veri.no} silinip kaynak evrak güncel bağlantılarla yeniden muhasebeleştirilsin mi?`
      : veri.kaynakTur ? `${veri.no} silinsin mi? Kaynak evrak muhasebeleştirilmemiş duruma döner.` : `${veri.no} silinsin mi?`;
    if (!(await onayla(soru))) return;
    setMesaj(undefined);
    try {
      await api.muhasebeFisSil(firmaId, veri.id);
      if (yeniden && veri.kaynakTur && veri.kaynakId) {
        const s = await api.muhasebelestir(firmaId, [{ tur: veri.kaynakTur, id: veri.kaynakId }]);
        if (s.fisler[0]) { git(`muhfis-${s.fisler[0]}`); return; }
        setMesaj({ hata: true, metin: `Yeniden muhasebeleştirilemedi: ${s.hatali[0]?.hatalar.join(' ') ?? 'bilinmeyen hata'}. Evrak muhasebeleştirme ekranından düzeltebilirsiniz.` });
        return;
      }
      git('muhfisler');
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  const tb = veri?.satirlar.reduce((t, s) => t + s.borc, 0) ?? 0;
  const ta = veri?.satirlar.reduce((t, s) => t + s.alacak, 0) ?? 0;
  useKisayollar({ Escape: () => git('muhfisler') });
  return (
    <>
      <SayfaSerit ikon="not" baslik={veri ? `${MUH_FIS_TURLERI[veri.tur].ad} ${veri.no}` : 'Muhasebe fişi'}>
        <button className="sade" onClick={() => git('muhfisler')}>← Muhasebe fişleri</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="muhfisdetay.islem" baslik="İşlemler">
            {r && <Islem ikon="rapor" yazi="Kaynak evrakı aç" onClick={() => git(r)} />}
            {yazabilir && veri.kaynakTur && <Islem ikon="yenile" yazi="Yeniden muhasebeleştir" onClick={() => sil(true)} title="Kart veya bağlantı hesapları değiştiyse fişi güncel hesaplarla yeniden oluşturur" />}
            {yazabilir && <Islem ikon="sil" tehlike yazi={veri.kaynakTur ? 'Muhasebeleştirmeyi geri al' : 'Fişi sil'} onClick={() => sil(false)} />}
            <Islem ikon="yazdir" yazi="Yazdır" onClick={() => print()} />
            <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={() => git('muhfisler')} />
          </IslemGrubu>
        </>}>
          <Kunye ogeler={[
            ['Fiş no', veri.no], ['Fiş türü', MUH_FIS_TURLERI[veri.tur].ad], ['Tarih', tarih(veri.tarih)],
            ['Kaynak evrak', r ? <a href={`#${r}`}>{kaynakYazi(veri.kaynakTur, veri.kaynakNo)}</a> : kaynakYazi(veri.kaynakTur, veri.kaynakNo)],
            ['Açıklama', veri.aciklama], ['Oluşturan', veri.olusturan ?? 'Otomatik'], ['Oluşturma', tarih(veri.olusturmaZamani)],
          ]} />
          <MesajKutusu m={mesaj} />
          <section className="panel">
            <div className="scroll"><table className="stack veri-izgara sik" id="muh-fis-satirlari">
              <thead><tr><th className="no">#</th><th>Hesap kodu</th><th>Hesap adı</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th></tr></thead>
              <tbody>{veri.satirlar.map((s) => (
                <tr key={s.sira}>
                  <td className="no">{s.sira}</td>
                  <td data-l="Hesap"><a className="kod" href={`#muhhareket-${s.hesapKodu}`}>{s.hesapKodu}</a></td>
                  <td data-l="Hesap adı">{s.hesapAdi}</td>
                  <td data-l="Açıklama" className="sar">{s.aciklama ?? ''}</td>
                  <td data-l="Borç" className="s">{tutar(s.borc)}</td>
                  <td data-l="Alacak" className="s">{tutar(s.alacak)}</td>
                </tr>))}</tbody>
              <tfoot><tr><th colSpan={4}>Toplam</th><th className="s">{tl(tb)}</th><th className="s">{tl(ta)}</th></tr></tfoot>
            </table></div>
          </section>
        </ListeDuzeni>
      )}
    </>
  );
}

// ===================================================================== Elle fiş
interface FormSatiri { hesapKodu: string; aciklama: string; borc: string; alacak: string }
const bosSatir = (): FormSatiri => ({ hesapKodu: '', aciklama: '', borc: '', alacak: '' });

export function MuhasebeFisFormu({ tur }: { tur: MuhFisTuru }) {
  const { api, firmaId, git } = useBaglam();
  const plan = useHesapPlani();
  const [ust, setUst] = useState({ tarih: bugun(), aciklama: '' });
  const [satirlar, setSatirlar] = useState<FormSatiri[]>([bosSatir(), bosSatir()]);
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const sayi = (s: string) => Math.round((Number(s.replace(',', '.')) || 0) * 100) / 100;
  const tb = satirlar.reduce((t, s) => t + sayi(s.borc), 0);
  const ta = satirlar.reduce((t, s) => t + sayi(s.alacak), 0);
  const fark = Math.round((tb - ta) * 100) / 100;
  const degis = (i: number, x: Partial<FormSatiri>) => setSatirlar((l) => l.map((s, j) => (j === i ? { ...s, ...x } : s)));
  const kaydet = async () => {
    setHata(undefined); setMesgul(true);
    try {
      const dolu = satirlar.filter((s) => s.hesapKodu.trim() || sayi(s.borc) || sayi(s.alacak));
      const f = await api.muhasebeFisEkle(firmaId, { tur, tarih: ust.tarih, aciklama: ust.aciklama || undefined,
        satirlar: dolu.map((s) => ({ hesapKodu: s.hesapKodu.trim(), aciklama: s.aciklama || undefined, borc: sayi(s.borc), alacak: sayi(s.alacak) })) });
      git(`muhfis-${f.id}`);
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  return (
    <>
      <SayfaSerit ikon="not" baslik={`Yeni ${MUH_FIS_TURLERI[tur].ad.toLocaleLowerCase('tr')}`}>
        <button className="sade" onClick={() => git('muhfisler')}>← Muhasebe fişleri</button>
      </SayfaSerit>
      <form className="muh-fis-form" onSubmit={(e) => { e.preventDefault(); kaydet(); }}>
        <section className="panel">
          <div className="izgara">
            <label>Fiş türü<select id="mff-tur" value={tur} onChange={(e) => git(`muhfisyeni-${e.target.value}`)}>
              {(['mahsup', 'tahsil', 'tediye', 'acilis', 'kapanis'] as MuhFisTuru[]).map((t) => <option key={t} value={t}>{MUH_FIS_TURLERI[t].ad}</option>)}
            </select></label>
            <label>Tarih<input type="date" required value={ust.tarih} onChange={(e) => setUst({ ...ust, tarih: e.target.value })} /></label>
          </div>
          <label>Açıklama<input id="mff-aciklama" value={ust.aciklama} onChange={(e) => setUst({ ...ust, aciklama: e.target.value })} /></label>
        </section>
        <section className="panel">
          <div className="scroll"><table className="veri-izgara sik muh-fis-satir" id="mff-satirlar">
            <thead><tr><th className="no">#</th><th>Hesap</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th><th /></tr></thead>
            <tbody>{satirlar.map((s, i) => (
              <tr key={i}>
                <td className="no">{i + 1}</td>
                <td><HesapSecici id={`mff-hesap-${i}`} value={s.hesapKodu} onChange={(k) => degis(i, { hesapKodu: k })} hesaplar={plan.veri} yalnizMuavin /></td>
                <td><input aria-label="Satır açıklaması" value={s.aciklama} onChange={(e) => degis(i, { aciklama: e.target.value })} /></td>
                <td><input aria-label="Borç" id={`mff-borc-${i}`} className="s" inputMode="decimal" value={s.borc} onChange={(e) => degis(i, { borc: e.target.value, alacak: e.target.value ? '' : s.alacak })} /></td>
                <td><input aria-label="Alacak" id={`mff-alacak-${i}`} className="s" inputMode="decimal" value={s.alacak}
                  onFocus={() => { if (!s.alacak && !s.borc && fark > 0) degis(i, { alacak: String(fark) }); }}
                  onChange={(e) => degis(i, { alacak: e.target.value, borc: e.target.value ? '' : s.borc })} /></td>
                <td><button type="button" className="sade" aria-label="Satırı sil" disabled={satirlar.length <= 2} onClick={() => setSatirlar((l) => l.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={16} /></button></td>
              </tr>))}</tbody>
            <tfoot><tr>
              <th colSpan={3}><button type="button" className="sade" id="mff-satir-ekle" onClick={() => setSatirlar((l) => [...l, bosSatir()])}><Ikon ad="arti" boyut={16} />Satır ekle</button></th>
              <th className="s">{tl(tb)}</th><th className="s">{tl(ta)}</th><th />
            </tr></tfoot>
          </table></div>
          <p className={fark === 0 ? 'ipucu' : 'uyari-yazi'} id="mff-fark">{fark === 0 ? (tb > 0 ? 'Fiş denk.' : 'Satırları girin; borç ve alacak toplamı eşit olmalı.') : `Fark: ${tl(Math.abs(fark))} (${fark > 0 ? 'borç fazla' : 'alacak fazla'})`}</p>
        </section>
        {hata && <div className="hata" role="alert">{hata}</div>}
        <div className="dugmeler">
          <button type="submit" className="ana" id="mff-kaydet" disabled={mesgul || fark !== 0 || tb === 0}>{mesgul ? 'Kaydediliyor…' : 'Fişi kaydet'}</button>
          <button type="button" onClick={() => git('muhfisler')}>Vazgeç</button>
        </div>
      </form>
    </>
  );
}

// ===================================================================== Evrak muhasebeleştirme
export function EvrakMuhasebelestirme() {
  const { api, firmaId, git, izin } = useBaglam();
  const yazabilir = izin('muhasebe.yaz');
  const [tur, setTur] = useState('');
  const { veri, hata, yenile } = useVeri(() => api.muhasebeBekleyenler(firmaId, { tur: (tur || undefined) as MuhKaynakTuru | undefined }), [firmaId, tur]);
  const [secili, setSecili] = useState<string[]>([]);
  const [mesaj, setMesaj] = useState<Mesaj>();
  const [mesgul, setMesgul] = useState(false);
  const anahtar = (b: MuhasebeBekleyen) => `${b.kaynakTur}:${b.kaynakId}`;
  const sutunlar: IzgaraSutunu<MuhasebeBekleyen>[] = [
    { ad: 'durum', baslik: 'Durum', deger: (b) => (b.hatalar.length ? 'Hatalı' : 'Hazır'), goster: (b) => (b.hatalar.length ? <span className="eksi"><Ikon ad="uyari" boyut={14} /> Hatalı</span> : <span className="arti"><Ikon ad="onay" boyut={14} /> Hazır</span>) },
    { ad: 'kaynakTur', baslik: 'Evrak türü', deger: (b) => MUH_KAYNAK_TURLERI[b.kaynakTur] },
    { ad: 'no', baslik: 'Evrak no', deger: (b) => b.no, goster: (b) => <span className="kod">{b.no}</span> },
    { ad: 'tarih', baslik: 'Tarih', deger: (b) => b.tarih, metin: (b) => tarih(b.tarih), goster: (b) => tarih(b.tarih) },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (b) => b.aciklama },
    { ad: 'fisTuru', baslik: 'Oluşacak fiş', deger: (b) => MUH_FIS_TURLERI[b.fisTuru].ad },
    { ad: 'tutar', baslik: 'Tutar', s: true, deger: (b) => b.tutar, metin: (b) => tl(b.tutar), goster: (b) => tl(b.tutar) },
    { ad: 'hata', baslik: 'Hata', deger: (b) => b.hatalar.join(' '), goster: (b) => <span className="sar">{b.hatalar.join(' ')}</span> },
  ];
  const iz = useListeIzgarasi<MuhasebeBekleyen>({
    ad: 'muhbekleyen', satirlar: veri, sutunlar, kimlik: anahtar, ac: (b) => { const r = kaynakRotasi(b.kaynakTur, b.kaynakId); if (r) git(r); },
    isaret: yazabilir ? { secili, degistir: setSecili, secilebilir: (b) => !b.hatalar.length } : undefined,
    satirSinifi: (b) => (b.hatalar.length ? 'uyari-satir' : ''),
    bosMetin: 'Muhasebeleştirilmemiş evrak yok. Bütün evraklar fişe bağlı.',
  });
  const sec = iz.sec;
  const calistir = async (hepsi: boolean) => {
    const liste = (veri ?? []).filter((b) => !b.hatalar.length && (hepsi || secili.includes(anahtar(b))));
    if (!liste.length) return;
    setMesgul(true); setMesaj(undefined);
    try {
      const r = await api.muhasebelestir(firmaId, liste.map((b) => ({ tur: b.kaynakTur, id: b.kaynakId })));
      setMesaj({ hata: r.hatali.length > 0, metin: `${r.olusan} evrak muhasebeleştirildi.${r.hatali.length ? ` ${r.hatali.length} evrakta hata var.` : ''}` });
      setSecili([]); yenile();
    } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); } finally { setMesgul(false); }
  };
  const hazir = (veri ?? []).filter((b) => !b.hatalar.length).length;
  useKisayollar({ F5: yenile });
  return (
    <>
      <SayfaSerit ikon="onay" baslik="Evrak muhasebeleştirme" sayi={`${iz.liste.length} bekleyen evrak`} />
      <ListeDuzeni panel={<>
        {yazabilir && <IslemGrubu anahtar="muhbekleyen.islem" baslik="Muhasebeleştir">
          <Islem ikon="onay" yazi={`Seçilenleri muhasebeleştir${secili.length ? ` (${secili.length})` : ''}`} disabled={mesgul || !secili.length} onClick={() => calistir(false)} />
          <Islem ikon="onay" yazi={`Hazır olanların hepsi (${hazir})`} disabled={mesgul || !hazir} onClick={() => calistir(true)} />
        </IslemGrubu>}
        <IslemGrubu anahtar="muhbekleyen.yardimci" baslik="Hataları düzelt">
          <Islem ikon="ayarlar" yazi="Genel ve KDV bağlantıları" onClick={() => git('muhayar')} />
          <Islem ikon="stok" yazi="Stok muhasebe bağlantıları" onClick={() => git('muhbaglanti-stok')} />
          <Islem ikon="cariler" yazi="Cari muhasebe bağlantıları" onClick={() => git('muhbaglanti-cari')} />
          <Islem ikon="muhasebe" yazi="Muhasebe hesapları" onClick={() => git('muhhesaplar')} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
      </>}>
        <div className="filtre">
          <label>Evrak türü<select id="mb-tur" value={tur} onChange={(e) => { setTur(e.target.value); setSecili([]); }}>
            <option value="">Tümü</option>{Object.entries(MUH_KAYNAK_TURLERI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        </div>
        <p className="ipucu">Evraklar kaydedilirken arka planda muhasebeleştirilir. Hesabı bulunamayan evraklar burada bekler; kart veya bağlantı hesabını tanımlayıp yeniden muhasebeleştirin.</p>
        <MesajKutusu m={mesaj} />
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        {sec && (
          <AltPanel ikon={sec.hatalar.length ? 'uyari' : 'not'} baslik={<>{MUH_KAYNAK_TURLERI[sec.kaynakTur]} {sec.no} · fiş önizlemesi</>}>
            {sec.hatalar.length > 0 && <ul className="hata-listesi">{sec.hatalar.map((h) => <li key={h}>{h}</li>)}</ul>}
            {sec.yeniHesaplar.length > 0 && <p className="ipucu">Açılacak yeni hesaplar: {sec.yeniHesaplar.join(', ')}</p>}
            {sec.satirlar.length > 0 && <div className="scroll"><table className="veri-izgara sik" id="muh-onizleme">
              <thead><tr><th>Hesap</th><th>Açıklama</th><th className="s">Borç</th><th className="s">Alacak</th></tr></thead>
              <tbody>{sec.satirlar.map((s, i) => <tr key={i}><td className="kod">{s.hesapKodu}</td><td>{s.aciklama ?? ''}</td><td className="s">{tutar(s.borc)}</td><td className="s">{tutar(s.alacak)}</td></tr>)}</tbody>
            </table></div>}
          </AltPanel>
        )}
      </ListeDuzeni>
    </>
  );
}

// ===================================================================== Muhasebe bağlantı kodları
const BAGLANTI_BASLIK: Record<BaglantiTuru, string> = { stok: 'Stok muhasebe bağlantıları', cari: 'Cari muhasebe bağlantıları', finans: 'Finans muhasebe bağlantıları' };

export function MuhasebeBaglantilari({ tur }: { tur: BaglantiTuru }) {
  const { api, firmaId, git, izin } = useBaglam();
  const yazabilir = izin('muhasebe.yaz');
  const plan = useHesapPlani();
  const { veri, hata, yenile } = useVeri(() => api.muhasebeBaglantilari(firmaId, tur), [firmaId, tur]);
  const [pasif, setPasif] = useKalici(`erp.muhbaglanti.${tur}.pasif`, false);
  const [pencere, setPencere] = useState<{ id?: string }>();
  const [g, setG] = useState<{ kod: string; ad: string; aktif: boolean; hesaplar: Record<string, string> }>({ kod: '', ad: '', aktif: true, hesaplar: {} });
  const [mesaj, setMesaj] = useState<Mesaj>();
  const roller = BAGLANTI_ROLLERI[tur];
  const sutunlar: IzgaraSutunu<MuhasebeBaglantisi>[] = [
    { ad: 'kod', baslik: 'Bağlantı kodu', deger: (b) => b.kod, goster: (b) => <span className="kod">{b.kod}</span> },
    { ad: 'ad', baslik: 'Adı', deger: (b) => b.ad, goster: (b) => <b>{b.ad}</b> },
    ...roller.map((r) => ({ ad: `h-${r.ad}`, baslik: r.baslik, deger: (b: MuhasebeBaglantisi) => b.hesaplar[r.ad] ?? '', goster: (b: MuhasebeBaglantisi) => <span className="kod">{b.hesaplar[r.ad] ?? ''}</span> })),
    { ad: 'kullanim', baslik: tur === 'stok' ? 'Stok kartı' : 'Cari kartı', s: true, deger: (b) => b.kullanim ?? 0 },
  ];
  const iz = useListeIzgarasi<MuhasebeBaglantisi>({
    ad: `muhbaglanti-${tur}`, satirlar: veri, sutunlar, kimlik: (b) => b.id, ac: (b) => yazabilir && ac(b),
    aktif: { deger: (b) => b.aktif, pasifGoster: pasif, setPasifGoster: setPasif },
    bosMetin: 'Bağlantı kodu yok. Kartlarda hesap seçilmezse genel bağlantılar kullanılır.',
  });
  const sec = iz.sec;
  function ac(b?: MuhasebeBaglantisi) {
    setG(b ? { kod: b.kod, ad: b.ad, aktif: b.aktif, hesaplar: { ...b.hesaplar } } : { kod: '', ad: '', aktif: true, hesaplar: {} });
    setPencere({ id: b?.id });
  }
  const sil = async () => {
    if (!sec || !(await onayla(`${sec.kod} bağlantısı silinsin mi?`))) return;
    setMesaj(undefined);
    try { await api.muhasebeBaglantiSil(firmaId, sec.id); setMesaj({ metin: `${sec.kod} silindi.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); }
  };
  useKisayollar({ Insert: yazabilir && (() => ac()), F5: yenile });
  return (
    <>
      <SayfaSerit ikon={tur === 'cari' ? 'cariler' : 'stok'} baslik={BAGLANTI_BASLIK[tur]} sayi={`${iz.liste.length} bağlantı`} />
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="muhbaglanti.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="arti" yazi="Yeni bağlantı" kisayol="Ins" onClick={() => ac()} />}
          {yazabilir && <Islem ikon="not" yazi="Düzenle" disabled={!sec} onClick={() => ac(sec)} />}
          {yazabilir && <Islem ikon="sil" yazi="Sil" tehlike disabled={!sec} onClick={sil} />}
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        <IslemGrubu anahtar="muhbaglanti.diger" baslik="Diğer bağlantılar">
          {tur !== 'stok' && <Islem ikon="stok" yazi="Stok bağlantıları" onClick={() => git('muhbaglanti-stok')} />}
          {tur !== 'cari' && <Islem ikon="cariler" yazi="Cari bağlantıları" onClick={() => git('muhbaglanti-cari')} />}
          <Islem ikon="ayarlar" yazi="Genel ve KDV bağlantıları" onClick={() => git('muhayar')} />
        </IslemGrubu>
      </>}>
        <p className="ipucu">{tur === 'stok'
          ? 'Stok kartının Ayarlar sekmesinde "Muh. bağlantısı" olarak seçilir. Kartta doğrudan muhasebe hesabı yazılıysa o önce gelir; boş rol için genel bağlantı kullanılır.'
          : 'Cari kartında "Muh. bağlantısı" olarak seçilir. Ana hesap verilirse her cariye bunun altında kendi alt hesabı otomatik açılır.'}</p>
        <MesajKutusu m={mesaj} />
        <Durum hata={hata} yukleniyor={!veri && !hata} />
        {veri && iz.izgara}
        <ListeSecenekleri><SecenekKutusu etiket="Pasifleri göster" deger={pasif} degistir={setPasif} /></ListeSecenekleri>
      </ListeDuzeni>
      <Pencere baslik={pencere?.id ? 'Bağlantıyı düzenle' : 'Yeni muhasebe bağlantısı'} acik={!!pencere} kapat={() => setPencere(undefined)} onKaydet={async () => {
        const hesaplar = Object.fromEntries(Object.entries(g.hesaplar).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
        await api.muhasebeBaglantiKaydet(firmaId, { tur, kod: g.kod.trim(), ad: g.ad.trim(), aktif: g.aktif, hesaplar }, pencere?.id);
        setMesaj({ metin: `${g.kod} kaydedildi.` }); yenile();
      }}>
        <div className="izgara">
          <label>Bağlantı kodu<input id="mbg-kod" required maxLength={30} value={g.kod} onChange={(e) => setG({ ...g, kod: e.target.value })} /></label>
          <label>Adı<input id="mbg-ad" required minLength={2} value={g.ad} onChange={(e) => setG({ ...g, ad: e.target.value })} /></label>
        </div>
        {roller.map((r) => (
          <label key={r.ad} title={r.aciklama}>{r.baslik}
            <HesapSecici id={`mbg-${r.ad}`} value={g.hesaplar[r.ad] ?? ''} onChange={(k) => setG({ ...g, hesaplar: { ...g.hesaplar, [r.ad]: k } })} hesaplar={plan.veri} yalnizMuavin={tur !== 'cari'} />
            <small className="ipucu">{r.aciklama}</small>
          </label>
        ))}
        <label className="kutu"><input type="checkbox" checked={g.aktif} onChange={(e) => setG({ ...g, aktif: e.target.checked })} />Aktif</label>
      </Pencere>
    </>
  );
}

// ===================================================================== Genel ve KDV bağlantıları
const KDV_ALANLARI: { ad: keyof KdvBaglantisi; baslik: string }[] = [
  { ad: 'satis', baslik: 'Satış hesabı' }, { ad: 'hesaplanan', baslik: 'Hesaplanan KDV' }, { ad: 'indirilecek', baslik: 'İndirilecek KDV' }, { ad: 'satisIadeKdv', baslik: 'İade KDV' },
];

export function MuhasebeGenelBaglantilar() {
  const { api, firmaId, git, izin } = useBaglam();
  const yazabilir = izin('muhasebe.yaz');
  const plan = useHesapPlani();
  const [a, setA] = useState<MuhasebeAyari>();
  const { hata } = useVeri(() => api.muhasebeAyari(firmaId).then((x) => { setA(x); return x; }), [firmaId]);
  const [mesaj, setMesaj] = useState<Mesaj>();
  const [mesgul, setMesgul] = useState(false);
  const gruplar = [...new Set(MUHASEBE_AYAR_ALANLARI.map((x) => x.grup))];
  const kaydet = async () => {
    if (!a) return;
    setMesgul(true); setMesaj(undefined);
    try { setA(await api.muhasebeAyarKaydet(firmaId, a)); setMesaj({ metin: 'Muhasebe bağlantıları kaydedildi.' }); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); } finally { setMesgul(false); }
  };
  return (
    <>
      <SayfaSerit ikon="ayarlar" baslik="Genel ve KDV muhasebe bağlantıları" />
      <Durum hata={hata} yukleniyor={!a && !hata} />
      {a && (
        <form className="muh-ayar" onSubmit={(e) => { e.preventDefault(); kaydet(); }}>
          <section className="panel">
            <h2>Muhasebeleştirme</h2>
            <label className="kutu"><input id="ma-otomatik" type="checkbox" disabled={!yazabilir} checked={a.otomatik} onChange={(e) => setA({ ...a, otomatik: e.target.checked })} />Evrakları kaydederken arka planda otomatik muhasebeleştir</label>
            <label className="kutu"><input id="ma-carihesap" type="checkbox" disabled={!yazabilir} checked={a.cariHesapAc} onChange={(e) => setA({ ...a, cariHesapAc: e.target.checked })} />Muhasebe hesabı olmayan cariye otomatik alt hesap aç (120.01.001, 320.01.001…)</label>
            <p className="ipucu">Hesap sırası: önce kartın kendi muhasebe hesabı, sonra kartın bağlantı kodu, en son aşağıdaki genel ve KDV bağlantıları.</p>
          </section>
          {gruplar.map((gr) => (
            <section className="panel" key={gr}>
              <h2>{gr}</h2>
              <div className="izgara muh-ayar-izgara">
                {MUHASEBE_AYAR_ALANLARI.filter((x) => x.grup === gr).map((x) => (
                  <label key={x.ad} title={x.aciklama}>{x.baslik}
                    <HesapSecici id={`ma-${x.ad}`} value={a.hesaplar[x.ad] ?? ''} disabled={!yazabilir} hesaplar={plan.veri} yalnizMuavin={!x.ad.endsWith('Ana')}
                      onChange={(k) => setA({ ...a, hesaplar: { ...a.hesaplar, [x.ad]: k } })} />
                  </label>
                ))}
              </div>
            </section>
          ))}
          <section className="panel">
            <h2>KDV bağlantıları</h2>
            <div className="scroll"><table className="veri-izgara sik" id="ma-kdv">
              <thead><tr><th>KDV oranı</th>{KDV_ALANLARI.map((k) => <th key={k.ad}>{k.baslik}</th>)}</tr></thead>
              <tbody>{KDV_ORANLARI.map((o) => (
                <tr key={o}>
                  <td><b>%{o}</b></td>
                  {KDV_ALANLARI.map((k) => (
                    <td key={k.ad}><HesapSecici id={`ma-kdv-${o}-${k.ad}`} value={a.kdv[o]?.[k.ad] ?? ''} disabled={!yazabilir} hesaplar={plan.veri} yalnizMuavin
                      placeholder={o === 0 && k.ad !== 'satis' ? '—' : 'Hesap kodu'}
                      onChange={(v) => setA({ ...a, kdv: { ...a.kdv, [o]: { ...a.kdv[o], [k.ad]: v } } })} /></td>
                  ))}
                </tr>))}</tbody>
            </table></div>
            <p className="ipucu">Satış faturasında satır KDV oranına göre satış ve hesaplanan KDV hesabı seçilir (ör. %20: 600.20 / 391.20). Alışta indirilecek KDV (191) kullanılır.</p>
          </section>
          <MesajKutusu m={mesaj} />
          {yazabilir && <div className="dugmeler">
            <button type="submit" className="ana" id="ma-kaydet" disabled={mesgul}>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</button>
            <button type="button" onClick={() => git('muhbekleyen')}>Bekleyen evraklar ›</button>
          </div>}
        </form>
      )}
    </>
  );
}

// ===================================================================== Mizan
export function Mizan() {
  const { api, firmaId, git } = useBaglam();
  const [q, setQ] = useState(() => ({ baslangic: yilBasi(), bitis: '', seviye: 1, hareketsiz: false }));
  const { veri, hata } = useVeri(() => api.mizan(firmaId, { baslangic: q.baslangic || undefined, bitis: q.bitis || undefined, seviye: q.seviye, hareketsiz: q.hareketsiz }), [firmaId, q]);
  const ana = (veri ?? []).filter((s) => s.seviye === 1);
  const t = ana.reduce((x, s) => ({ borc: x.borc + s.borc, alacak: x.alacak + s.alacak, bb: x.bb + s.borcBakiye, ab: x.ab + s.alacakBakiye }), { borc: 0, alacak: 0, bb: 0, ab: 0 });
  const denk = Math.round((t.borc - t.alacak) * 100) === 0;
  const satir = (s: MizanSatiri) => (
    <tr key={s.kod} className={s.seviye === 1 ? 'ana-hesap' : ''} onDoubleClick={() => git(`muhhareket-${s.kod}`)}>
      <td data-l="Kod"><a className="kod" href={`#muhhareket-${s.kod}`} style={{ paddingLeft: `${(s.seviye - 1) * 14}px` }}>{s.kod}</a></td>
      <td data-l="Hesap">{s.seviye === 1 ? <b>{s.ad}</b> : s.ad}</td>
      <td data-l="Borç" className="s">{tutar(s.borc)}</td><td data-l="Alacak" className="s">{tutar(s.alacak)}</td>
      <td data-l="Borç bakiye" className="s">{tutar(s.borcBakiye)}</td><td data-l="Alacak bakiye" className="s">{tutar(s.alacakBakiye)}</td>
    </tr>
  );
  return (
    <>
      <SayfaSerit ikon="rapor" baslik="Mizan" sayi={veri && `${veri.length} hesap`}>
        <button className="sade" onClick={() => print()}><Ikon ad="yazdir" boyut={16} />Yazdır</button>
      </SayfaSerit>
      <div className="filtre">
        <label>Başlangıç<input type="date" value={q.baslangic} onChange={(e) => setQ({ ...q, baslangic: e.target.value })} /></label>
        <label>Bitiş<input type="date" value={q.bitis} onChange={(e) => setQ({ ...q, bitis: e.target.value })} /></label>
        <label>Kırılım<select id="mz-seviye" value={q.seviye} onChange={(e) => setQ({ ...q, seviye: Number(e.target.value) })}>
          <option value={1}>Ana hesaplar</option><option value={2}>2. seviye</option><option value={3}>3. seviye</option><option value={0}>Tüm seviyeler</option>
        </select></label>
        <label className="kutu"><input type="checkbox" checked={q.hareketsiz} onChange={(e) => setQ({ ...q, hareketsiz: e.target.checked })} />Hareketsiz hesapları göster</label>
      </div>
      <Durum hata={hata} yukleniyor={!veri && !hata} />
      {veri && <>
        <OzetSerit ogeler={[
          { ikon: 'arti', ad: 'borç toplamı', deger: tl(t.borc) },
          { ikon: 'cikis', ad: 'alacak toplamı', deger: tl(t.alacak) },
          { ikon: denk ? 'onay' : 'uyari', ad: denk ? 'mizan denk' : 'mizan denk değil', deger: denk ? '✓' : tl(Math.abs(t.borc - t.alacak)), uyari: !denk },
        ]} />
        <section className="panel">
          <div className="scroll"><table className="stack veri-izgara sik" id="mizan">
            <thead><tr><th>Hesap kodu</th><th>Hesap adı</th><th className="s">Borç</th><th className="s">Alacak</th><th className="s">Borç bakiye</th><th className="s">Alacak bakiye</th></tr></thead>
            <tbody>{veri.map(satir)}{veri.length === 0 && <tr><td colSpan={6} className="bos">Bu aralıkta muhasebe hareketi yok.</td></tr>}</tbody>
            <tfoot><tr><th colSpan={2}>Genel toplam</th><th className="s">{tl(t.borc)}</th><th className="s">{tl(t.alacak)}</th><th className="s">{tl(t.bb)}</th><th className="s">{tl(t.ab)}</th></tr></tfoot>
          </table></div>
        </section>
      </>}
    </>
  );
}
