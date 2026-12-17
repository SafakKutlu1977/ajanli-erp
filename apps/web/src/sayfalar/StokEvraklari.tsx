import { useEffect, useMemo, useRef, useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import type { IzgaraSutunu } from '../bilesenler/IzgaraAraclari';
import { AltPanel, Islem, IslemGrubu, ListeDuzeni, ListeSecenekleri, SayfaSerit, SecenekKutusu, useKalici, useKisayollar, useListeIzgarasi } from '../bilesenler/ListeDuzeni';
import { Baslik, Durum, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
import { onayla } from '../bilesenler/Onay';
import { SayiKutusu } from '../bilesenler/kartAraclari';
import { StokSekmeleri } from '../bilesenler/StokSekmeleri';
import { olayYay } from '../bilesenler/olaylar';
import type { EvrakTuru, StokEvrak, StokEvrakGirdisi, StokEvrakOzeti, Urun } from '../api/tipler';

export const EVRAK_ADLARI: Record<string, string> = {
  acilis: 'Açılış', giris: 'Giriş', cikis: 'Çıkış', fire: 'Fire', sayim: 'Sayım', transfer: 'Transfer',
  sevk: 'Satış sevki', kabul: 'Mal kabul',
};
const EVRAK_TURLERI: EvrakTuru[] = ['giris', 'cikis', 'fire', 'sayim', 'transfer', 'acilis'];
const KAYNAK_ADI = { evrak: 'Stok evrakı', siparis: 'Sipariş', sevkiyat: 'Sevkiyat' } as const;

const evrakAdresi = (e: StokEvrakOzeti) => (e.kaynak === 'evrak' ? `evrak-${e.id}` : e.kaynak === 'siparis' ? `siparis-${e.kaynakId}` : `sevk-${e.kaynakId}`);

/** Stok evrakları listesi: elle girilenler düzenlenebilir; sipariş ve sevkiyat belgeleri kaynağına gider. */
export function StokEvraklari() {
  const { api, firmaId, git, izin } = useBaglam();
  const [tarihAraligi, setTarihAraligi] = useState<{ baslangic?: string; bitis?: string }>({});
  const [altGoster, setAltGoster] = useKalici('erp.evrakliste.alt', true);
  const [mesaj, setMesaj] = useState<{ hata?: boolean; metin: string }>();
  const { veri, hata, yenile } = useVeri(() => api.evraklar(firmaId, tarihAraligi), [firmaId, tarihAraligi]);
  const yazabilir = izin('stok.yaz');
  const sutunlar: IzgaraSutunu<StokEvrakOzeti>[] = [
    { ad: 'tarih', baslik: 'Tarih', deger: (e) => e.tarih, metin: (e) => tarih(e.tarih), goster: (e) => tarih(e.tarih) },
    { ad: 'no', baslik: 'Evrak no', deger: (e) => e.no, goster: (e) => <span className="kod">{e.no}</span> },
    { ad: 'tur', baslik: 'Tür', deger: (e) => EVRAK_ADLARI[e.tur] ?? e.tur,
      goster: (e) => <span className={`etiket durum ${['giris', 'acilis', 'kabul'].includes(e.tur) ? 'yesil' : e.tur === 'transfer' ? 'mavi' : e.tur === 'sayim' ? 'sari' : 'v'}`}>{EVRAK_ADLARI[e.tur] ?? e.tur}</span> },
    { ad: 'depo', baslik: 'Depo', deger: (e) => e.depoAdi },
    { ad: 'hedef', baslik: 'Hedef depo', deger: (e) => e.hedefDepoAdi },
    { ad: 'belgeNo', baslik: 'Belge no', deger: (e) => e.belgeNo, goster: (e) => <span className="kod">{e.belgeNo ?? ''}</span> },
    { ad: 'aciklama', baslik: 'Açıklama', deger: (e) => e.aciklama },
    { ad: 'satir', baslik: 'Satır', s: true, deger: (e) => e.satirSayisi },
    { ad: 'miktar', baslik: 'Miktar', s: true, deger: (e) => e.toplamMiktar, metin: (e) => miktar(e.toplamMiktar), goster: (e) => miktar(e.toplamMiktar) },
    { ad: 'kaynak', baslik: 'Kaynak', deger: (e) => KAYNAK_ADI[e.kaynak],
      goster: (e) => (e.duzenlenebilir ? <span className="kaynak">{KAYNAK_ADI[e.kaynak]}</span> : <span className="kaynak sistem" title="Kaynak belgesinden yönetilir">{KAYNAK_ADI[e.kaynak]} ›</span>) },
  ];
  const iz = useListeIzgarasi<StokEvrakOzeti>({
    ad: 'evrakliste', satirlar: veri, sutunlar, kimlik: (e) => `${e.kaynak}-${e.id}`, ac: (e) => git(evrakAdresi(e)), bosMetin: 'Evrak bulunamadı.',
  });
  const sec = iz.sec;
  const detay = useVeri(() => (sec && altGoster && sec.kaynak === 'evrak' ? api.evrak(firmaId, sec.id) : Promise.resolve(undefined)), [firmaId, sec?.id, altGoster, veri]);
  const sil = async () => {
    if (!sec || !sec.duzenlenebilir || !(await onayla(`${sec.no} evrakı silinsin mi? Stok hareketleri geri alınır.`, { tehlike: true }))) return;
    setMesaj(undefined);
    try { await api.evrakSil(firmaId, sec.id); setMesaj({ metin: `${sec.no} silindi.` }); yenile(); } catch (e) { setMesaj({ hata: true, metin: hataMesaji(e) }); olayYay({ tur: 'hata', mesaj: hataMesaji(e) }); }
  };
  useKisayollar({ Insert: yazabilir && (() => git('evrak-yeni-giris')), F5: yenile, F4: !!sec && (() => git(evrakAdresi(sec))), 'Ctrl+Delete': yazabilir && sil });

  return (
    <>
      <SayfaSerit ikon="not" baslik="Stok evrakları" sayi={`${iz.liste.length} kayıt`}><StokSekmeleri aktif="evraklar" /></SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="evrak.islem" baslik="İşlemler">
          {yazabilir && EVRAK_TURLERI.map((t) => <Islem key={t} ikon="arti" yazi={`Yeni ${EVRAK_ADLARI[t].toLocaleLowerCase('tr')} evrakı`} kisayol={t === 'giris' ? 'Ins' : undefined} onClick={() => git(`evrak-yeni-${t}`)} />)}
          <Islem ikon="not" yazi="Aç" kisayol="F4" disabled={!sec} onClick={() => sec && git(evrakAdresi(sec))} />
          <Islem ikon="yenile" yazi="Tazele" kisayol="F5" onClick={yenile} />
        </IslemGrubu>
        {yazabilir && <IslemGrubu anahtar="evrak.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="Sil" kisayol="Ctrl+Del" tehlike disabled={!sec?.duzenlenebilir} onClick={sil}
            title={sec && !sec.duzenlenebilir ? 'Sipariş ve sevkiyat belgeleri kaynağından yönetilir' : undefined} />
        </IslemGrubu>}
        <IslemGrubu anahtar="evrak.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
          <Islem ikon="stok" yazi="Depo stok durumu" onClick={() => git('stok')} />
          <Islem ikon="rapor" yazi="Envanter raporu" onClick={() => git('rapor-envanter')} />
        </IslemGrubu>
      </>}>
        {mesaj && <div className={mesaj.hata ? 'hata' : 'basari'} role="status">{!mesaj.hata && <Ikon ad="onay" />}{mesaj.metin}</div>}
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && iz.izgara}
        {altGoster && sec && (
          <AltPanel ikon="not" baslik={<>{sec.no} <small>{sec.kaynak === 'evrak' ? 'evrak satırları' : `${KAYNAK_ADI[sec.kaynak].toLocaleLowerCase('tr')} belgesi`}</small></>}>
            {sec.kaynak !== 'evrak' ? <p className="bos">Bu hareket {KAYNAK_ADI[sec.kaynak].toLocaleLowerCase('tr')} belgesinden geliyor; satırlarını görmek için açın.</p>
              : !detay.veri ? <p className="bos">Yükleniyor…</p> : (
              <table className="veri-izgara kucuk-izgara">
                <thead><tr><th>Kod</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Birim maliyet</th><th>Lot</th><th>Açıklama</th></tr></thead>
                <tbody>{detay.veri.satirlar.map((x, i) => (
                  <tr key={i}><td className="kod">{x.urunKodu}</td><td>{x.urunAdi}</td><td className="s">{x.yon === -1 ? '−' : ''}{miktar(x.miktar)} {x.birim}</td>
                    <td className="s">{x.birimMaliyet != null ? tl(x.birimMaliyet) : ''}</td><td className="kod">{x.lotNo ?? ''}</td><td>{x.aciklama ?? ''}</td></tr>
                ))}</tbody>
              </table>
            )}
          </AltPanel>
        )}
        <ListeSecenekleri>
          <label className="kutu tarih-secenek">Başlangıç<input type="date" value={tarihAraligi.baslangic ?? ''} onChange={(e) => setTarihAraligi((x) => ({ ...x, baslangic: e.target.value || undefined }))} /></label>
          <label className="kutu tarih-secenek">Bitiş<input type="date" value={tarihAraligi.bitis ?? ''} onChange={(e) => setTarihAraligi((x) => ({ ...x, bitis: e.target.value || undefined }))} /></label>
          <SecenekKutusu etiket="Evrak satırlarını göster" deger={altGoster} degistir={setAltGoster} />
        </ListeSecenekleri>
      </ListeDuzeni>
    </>
  );
}

interface FormSatiri { anahtar: number; urunId: string; miktar: number | null; yon: 1 | -1; birimMaliyet: number | null; lotNo: string; skt: string; aciklama: string }
let sayac = 0;
const bosSatir = (urunId = ''): FormSatiri => ({ anahtar: ++sayac, urunId, miktar: null, yon: 1, birimMaliyet: null, lotNo: '', skt: '', aciklama: '' });

/** Evrak formu. id: 'yeni-<tür>' (isteğe bağlı '.<ürünId>') ya da evrak id'si. */
export function EvrakSayfasi({ id }: { id: string }) {
  const { api, firmaId, git, izin } = useBaglam();
  const yeni = id.startsWith('yeni');
  const [ilkTur, ilkUrun] = yeni ? id.slice(5).split('.') : [];
  const yazabilir = izin('stok.yaz');
  const [evrak, setEvrak] = useState<StokEvrak>();
  const [yukHata, setYukHata] = useState<string>();
  // Parti toplu işlem gibi ekranlar yeni evrak için satır taslağı bırakabilir (tek kullanımlık).
  const [taslak] = useState(() => {
    if (!yeni) return undefined;
    try {
      const t = JSON.parse(sessionStorage.getItem('erp.evrak.taslak') ?? 'null') as { tur: string; depoId: string; aciklama?: string; satirlar: { urunId: string; miktar: number; lotNo?: string; skt?: string }[] } | null;
      sessionStorage.removeItem('erp.evrak.taslak');
      return t && t.tur === ilkTur ? t : undefined;
    } catch { return undefined; }
  });
  const [b, setB] = useState({ tur: (EVRAK_TURLERI as string[]).includes(ilkTur) ? ilkTur as EvrakTuru : 'giris' as EvrakTuru, tarih: bugun(), depoId: taslak?.depoId ?? '', hedefDepoId: '', belgeNo: '', aciklama: taslak?.aciklama ?? '' });
  const [satirlar, setSatirlar] = useState<FormSatiri[]>(() => (taslak?.satirlar.length
    ? taslak.satirlar.map((x) => ({ ...bosSatir(x.urunId), miktar: x.miktar, lotNo: x.lotNo ?? '', skt: x.skt ?? '' }))
    : [bosSatir(ilkUrun)]));
  const [hata, setHata] = useState<string>();
  const [bilgi, setBilgi] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const [okut, setOkut] = useState('');
  const ilk = useRef('');

  const yardimci = useVeri(async () => {
    const [urunler, depolar] = await Promise.all([api.urunler(firmaId), api.depolar(firmaId)]);
    return { urunler: urunler.filter((u) => u.aktif), depolar: depolar.filter((d) => d.aktif) };
  }, [firmaId]);
  const stok = useVeri(async () => (b.depoId ? api.stok(firmaId, b.depoId) : []), [firmaId, b.depoId, evrak?.id, bilgi]);

  useEffect(() => {
    if (yeni) return;
    api.evrak(firmaId, id).then((e) => {
      setEvrak(e);
      const bb = { tur: e.tur, tarih: e.tarih, depoId: e.depoId, hedefDepoId: e.hedefDepoId ?? '', belgeNo: e.belgeNo ?? '', aciklama: e.aciklama ?? '' };
      const ss = e.satirlar.map((s) => ({ anahtar: ++sayac, urunId: s.urunId, miktar: s.miktar, yon: (s.yon ?? 1) as 1 | -1, birimMaliyet: s.birimMaliyet ?? null,
        lotNo: s.lotNo ?? '', skt: s.skt ?? '', aciklama: s.aciklama ?? '' }));
      setB(bb); setSatirlar(ss); ilk.current = JSON.stringify([bb, ss.map(({ anahtar: _a, ...x }) => x)]);
    }).catch((e) => setYukHata(hataMesaji(e)));
  }, [id, firmaId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Yeni evrakta ilk depo seçili gelir
  useEffect(() => {
    if (yeni && !b.depoId && yardimci.veri?.depolar[0]) setB((x) => ({ ...x, depoId: yardimci.veri!.depolar[0].id }));
  }, [yardimci.veri]); // eslint-disable-line react-hooks/exhaustive-deps

  const urunler = yardimci.veri?.urunler ?? [];
  const urunBul = (uid: string) => urunler.find((u) => u.id === uid);
  const bakiye = (uid: string) => stok.veri?.find((s) => s.urunId === uid)?.miktar ?? 0;
  const degisti = JSON.stringify([b, satirlar.map(({ anahtar: _a, ...x }) => x)]) !== ilk.current;
  const girisli = b.tur === 'giris' || b.tur === 'acilis' || b.tur === 'sayim';
  const dolu = satirlar.filter((s) => s.urunId);
  const toplamMiktar = dolu.reduce((t, s) => t + (s.miktar ?? 0), 0);
  const toplamTutar = dolu.reduce((t, s) => t + (s.miktar ?? 0) * (s.birimMaliyet ?? 0), 0);
  const yaz = (k: number, y: Partial<FormSatiri>) => setSatirlar((x) => x.map((s) => (s.anahtar === k ? { ...s, ...y } : s)));

  const barkodla = (metin: string) => {
    const t = metin.trim().toLocaleUpperCase('tr');
    if (!t) return;
    const u = urunler.find((x) => x.barkod === metin.trim() || x.kod.toLocaleUpperCase('tr') === t);
    if (!u) { setHata(`"${metin}" barkodlu ya da kodlu stok bulunamadı.`); olayYay({ tur: 'hata', mesaj: 'Stok bulunamadı.' }); return; }
    setHata(undefined);
    setSatirlar((x) => {
      const var_ = x.find((s) => s.urunId === u.id);
      if (var_) return x.map((s) => (s === var_ ? { ...s, miktar: (s.miktar ?? 0) + 1 } : s));
      const bos = x.find((s) => !s.urunId);
      return bos ? x.map((s) => (s === bos ? { ...s, urunId: u.id, miktar: 1 } : s)) : [...x, { ...bosSatir(u.id), miktar: 1 }];
    });
    setOkut('');
  };

  async function kaydet() {
    if (mesgul || !yazabilir) return;
    const g: StokEvrakGirdisi = {
      tur: b.tur, tarih: b.tarih, depoId: b.depoId, hedefDepoId: b.tur === 'transfer' ? b.hedefDepoId || undefined : undefined,
      belgeNo: b.belgeNo || undefined, aciklama: b.aciklama || undefined,
      satirlar: dolu.map((s) => ({ urunId: s.urunId, miktar: s.miktar ?? 0, yon: b.tur === 'sayim' ? s.yon : undefined,
        birimMaliyet: girisli && s.birimMaliyet != null ? s.birimMaliyet : undefined, lotNo: s.lotNo || undefined, skt: s.skt || undefined, aciklama: s.aciklama || undefined })),
    };
    if (!g.satirlar.length) { setHata('En az bir stok satırı girin.'); olayYay({ tur: 'hata', mesaj: 'Evrakta satır yok.' }); return; }
    if (g.satirlar.some((s) => !(s.miktar > 0))) { setHata('Her satırda miktar sıfırdan büyük olmalı.'); olayYay({ tur: 'hata', mesaj: 'Miktar eksik.' }); return; }
    setMesgul(true); setHata(undefined); setBilgi(undefined);
    try {
      const e = await api.evrakKaydet(firmaId, g, yeni ? undefined : id);
      if (yeni) { git(`evrak-${e.id}`); return; }
      setEvrak(e);
      const ss = e.satirlar.map((s) => ({ anahtar: ++sayac, urunId: s.urunId, miktar: s.miktar, yon: (s.yon ?? 1) as 1 | -1, birimMaliyet: s.birimMaliyet ?? null, lotNo: s.lotNo ?? '', skt: s.skt ?? '', aciklama: s.aciklama ?? '' }));
      setSatirlar(ss); ilk.current = JSON.stringify([b, ss.map(({ anahtar: _a, ...x }) => x)]);
      setBilgi('Evrak kaydedildi, stoklar güncellendi.');
    } catch (e) {
      setHata(hataMesaji(e)); olayYay({ tur: 'hata', mesaj: hataMesaji(e) });
    } finally { setMesgul(false); }
  }
  async function sil() {
    if (!evrak || !(await onayla(`${evrak.no} evrakı ve stok hareketleri silinsin mi?`, { tehlike: true }))) return;
    setMesgul(true); setHata(undefined);
    try { await api.evrakSil(firmaId, evrak.id); git('stokevraklari'); } catch (e) { setHata(hataMesaji(e)); olayYay({ tur: 'hata', mesaj: hataMesaji(e) }); setMesgul(false); }
  }
  const geri = async () => { if (!degisti || (await onayla('Kaydedilmemiş değişiklikler silinecek. Çıkılsın mı?'))) git('stokevraklari'); };
  const satirEkle = () => setSatirlar((x) => [...x, bosSatir()]);
  useKisayollar({ F2: yazabilir && kaydet, Insert: yazabilir && satirEkle, 'Ctrl+Delete': !yeni && yazabilir && sil, Escape: geri });
  const urunSecenekleri = useMemo(() => urunler.map((u: Urun) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>), [urunler]);

  if (yukHata) return <><SayfaSerit ikon="not" baslik="Stok evrakı"><button className="sade" onClick={() => git('stokevraklari')}>← Stok evrakları</button></SayfaSerit><div className="hata">{yukHata}</div></>;
  if (!yeni && !evrak) return <Durum yukleniyor />;
  const depolar = yardimci.veri?.depolar ?? [];
  return (
    <>
      <SayfaSerit ikon="not" baslik={yeni ? `Yeni ${EVRAK_ADLARI[b.tur].toLocaleLowerCase('tr')} evrakı` : evrak!.no}
        sayi={yeni ? 'Kaydedilmedi' : degisti ? 'Değişiklik var' : `${EVRAK_ADLARI[b.tur]} · ${tarih(b.tarih)}`}>
        <button className="sade" onClick={geri}>← Stok evrakları</button>
        {yazabilir && <button className="ana yalniz-mobil" onClick={kaydet} disabled={mesgul || (!yeni && !degisti)}><Ikon ad="kaydet" />Kaydet</button>}
      </SayfaSerit>
      <ListeDuzeni panel={<>
        <IslemGrubu anahtar="evrak.islem" baslik="İşlemler">
          {yazabilir && <Islem ikon="kaydet" yazi={mesgul ? 'Kaydediliyor…' : 'Kaydet'} kisayol="F2" disabled={mesgul || (!yeni && !degisti)} onClick={kaydet} />}
          {yazabilir && <Islem ikon="arti" yazi="Satır ekle" kisayol="Ins" onClick={satirEkle} />}
          {!yeni && <Islem ikon="yazdir" yazi="Yazdır" kisayol="Ctrl+P" onClick={() => print()} />}
          <Islem ikon="kapat" yazi="Listeye dön" kisayol="Esc" onClick={geri} />
        </IslemGrubu>
        {!yeni && yazabilir && <IslemGrubu anahtar="evrak.silme" baslik="Silme işlemleri">
          <Islem ikon="sil" yazi="Evrakı sil" kisayol="Ctrl+Del" tehlike disabled={mesgul} onClick={sil} />
        </IslemGrubu>}
        <IslemGrubu anahtar="evrak.yardimci" baslik="Yardımcı işlemler">
          <Islem ikon="urunler" yazi="Stok listesi" onClick={() => git('stokkartlari')} />
          <Islem ikon="depo" yazi="Depo stok durumu" onClick={() => git('stok')} />
          {yazabilir && !yeni && <Islem ikon="kopyala" yazi="Yeni evrak (aynı tür)" onClick={() => git(`evrak-yeni-${b.tur}`)} />}
        </IslemGrubu>
      </>}>
        <section className="panel form-kunye" aria-label="Evrak bilgileri">
          <label>Evrak türü
            <select id="ev-tur" value={b.tur} disabled={!yeni} onChange={(e) => setB({ ...b, tur: e.target.value as EvrakTuru })}>
              {EVRAK_TURLERI.map((t) => <option key={t} value={t}>{EVRAK_ADLARI[t]}</option>)}
            </select>
          </label>
          <label>Tarih<input id="ev-tarih" type="date" max={bugun()} value={b.tarih} disabled={!yazabilir} onChange={(e) => setB({ ...b, tarih: e.target.value })} /></label>
          <label>{b.tur === 'transfer' ? 'Çıkış deposu' : 'Depo'}
            <select id="ev-depo" value={b.depoId} disabled={!yazabilir} onChange={(e) => setB({ ...b, depoId: e.target.value })}>
              {depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
            </select>
          </label>
          {b.tur === 'transfer' && (
            <label>Giriş deposu
              <select id="ev-hedef" value={b.hedefDepoId} disabled={!yazabilir} onChange={(e) => setB({ ...b, hedefDepoId: e.target.value })}>
                <option value="">Seçin</option>
                {depolar.filter((d) => d.id !== b.depoId).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
              </select>
            </label>
          )}
          <label>Belge no<input id="ev-belge" maxLength={50} placeholder="İrsaliye, fiş no" value={b.belgeNo} disabled={!yazabilir} onChange={(e) => setB({ ...b, belgeNo: e.target.value })} /></label>
          <label className="genis">Açıklama<input id="ev-aciklama" maxLength={500} value={b.aciklama} disabled={!yazabilir} onChange={(e) => setB({ ...b, aciklama: e.target.value })} /></label>
        </section>

        <section className="panel evrak-satirlar">
          <div className="panel-ust">
            <h2><Ikon ad="stok" boyut={18} />Satırlar</h2>
            {yazabilir && (
              <form className="barkod-okut" onSubmit={(e) => { e.preventDefault(); barkodla(okut); }}>
                <Ikon ad="barkod" />
                <input id="ev-okut" placeholder="Barkod ya da stok kodu okutun, Enter" value={okut} onChange={(e) => setOkut(e.target.value)} />
              </form>
            )}
          </div>
          <div className="izgara-kaydir"><table className="veri-izgara sik evrak-tablo">
            <thead><tr>
              <th className="no">#</th><th>Stok</th>{b.tur === 'sayim' && <th>Sayım</th>}<th className="s">Miktar</th><th>Birim</th>
              {girisli && <th className="s">Birim maliyet</th>}<th>Lot no</th><th>SKT</th><th>Açıklama</th>
              <th className="s" title="Seçili depodaki güncel stok">Depoda</th>{yazabilir && <th aria-label="Sil" />}
            </tr></thead>
            <tbody>{satirlar.map((s, i) => {
              const u = urunBul(s.urunId);
              return (
                <tr key={s.anahtar}>
                  <td className="no">{i + 1}</td>
                  <td data-l="Stok">
                    <select aria-label="Stok" id={`ev-urun-${i}`} value={s.urunId} disabled={!yazabilir} onChange={(e) => yaz(s.anahtar, { urunId: e.target.value })}>
                      <option value="">Stok seçin</option>{urunSecenekleri}
                    </select>
                  </td>
                  {b.tur === 'sayim' && <td data-l="Sayım"><select aria-label="Sayım yönü" value={s.yon} disabled={!yazabilir} onChange={(e) => yaz(s.anahtar, { yon: Number(e.target.value) as 1 | -1 })}>
                    <option value={1}>Fazla (+)</option><option value={-1}>Eksik (−)</option></select></td>}
                  <td data-l="Miktar" className="s"><SayiKutusu aria-label="Miktar" id={`ev-miktar-${i}`} className="kisa" deger={s.miktar} disabled={!yazabilir} degistir={(n) => yaz(s.anahtar, { miktar: n })} /></td>
                  <td data-l="Birim">{u?.birim ?? ''}</td>
                  {girisli && <td data-l="Birim maliyet" className="s">{(b.tur !== 'sayim' || s.yon === 1) && <SayiKutusu aria-label="Birim maliyet" className="kisa" deger={s.birimMaliyet} disabled={!yazabilir} degistir={(n) => yaz(s.anahtar, { birimMaliyet: n })} />}</td>}
                  <td data-l="Lot no"><input aria-label="Lot no" className="kisa-metin" value={s.lotNo} disabled={!yazabilir} maxLength={50} onChange={(e) => yaz(s.anahtar, { lotNo: e.target.value })} /></td>
                  <td data-l="SKT"><input aria-label="Son kullanma tarihi" type="date" value={s.skt} disabled={!yazabilir} onChange={(e) => yaz(s.anahtar, { skt: e.target.value })} /></td>
                  <td data-l="Açıklama"><input aria-label="Satır açıklaması" className="aciklama" value={s.aciklama} disabled={!yazabilir} maxLength={500} onChange={(e) => yaz(s.anahtar, { aciklama: e.target.value })} /></td>
                  <td data-l="Depoda" className="s kod">{s.urunId ? miktar(bakiye(s.urunId)) : ''}</td>
                  {yazabilir && <td><button type="button" className="ikon-dugme" aria-label="Satırı sil" title="Satırı sil" onClick={() => setSatirlar((x) => (x.length === 1 ? [bosSatir()] : x.filter((y) => y.anahtar !== s.anahtar)))}><Ikon ad="sil" /></button></td>}
                </tr>
              );
            })}</tbody>
          </table></div>
          {yazabilir && <button type="button" className="satir-ekle" onClick={satirEkle}><Ikon ad="arti" />Satır ekle <kbd>Ins</kbd></button>}
        </section>
        <div className="ozet-serit">
          <span><Ikon ad="not" boyut={16} /><b>{dolu.length}</b>satır</span>
          <span><Ikon ad="stok" boyut={16} /><b>{miktar(toplamMiktar)}</b>toplam miktar</span>
          {girisli && toplamTutar > 0 && <span><Ikon ad="para" boyut={16} /><b>{tl(toplamTutar)}</b>toplam maliyet</span>}
        </div>
        {hata && <div className="hata" role="alert">{hata}</div>}
        {bilgi && !hata && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
      </ListeDuzeni>
    </>
  );
}
