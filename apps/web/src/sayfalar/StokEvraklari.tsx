import { useEffect, useMemo, useRef, useState } from 'react';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Baslik, Durum, bugun, hataMesaji, miktar, tarih, tl, useVeri } from '../bilesenler/ortak';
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
  const [f, setF] = useState<{ ara?: string; tur?: string; depoId?: string; baslangic?: string; bitis?: string }>({});
  const depolar = useVeri(() => api.depolar(firmaId), [firmaId]);
  const { veri, hata } = useVeri(() => api.evraklar(firmaId, f), [firmaId, f]);
  return (
    <>
      <Baslik ikon="stok" baslik="Stok" aciklama="Giriş, çıkış, fire, sayım, transfer ve açılış evrakları. Evrakı açıp düzenleyebilir ya da silebilirsiniz.">
        {izin('stok.yaz') && <button className="ana" onClick={() => git('evrak-yeni-giris')}><Ikon ad="arti" />Yeni evrak</button>}
      </Baslik>
      <StokSekmeleri aktif="evraklar" />
      <div className="filtre">
        <label>Ara<input id="evrak-ara" placeholder="Evrak no, belge no, açıklama" value={f.ara ?? ''} onChange={(e) => setF({ ...f, ara: e.target.value || undefined })} /></label>
        <label>Tür<select id="evrak-tur" value={f.tur ?? ''} onChange={(e) => setF({ ...f, tur: e.target.value || undefined })}>
          <option value="">Tümü</option>{Object.entries(EVRAK_ADLARI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
        <label>Depo<select value={f.depoId ?? ''} onChange={(e) => setF({ ...f, depoId: e.target.value || undefined })}>
          <option value="">Tüm depolar</option>{(depolar.veri ?? []).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
        </select></label>
        <label>Başlangıç<input type="date" value={f.baslangic ?? ''} onChange={(e) => setF({ ...f, baslangic: e.target.value || undefined })} /></label>
        <label>Bitiş<input type="date" value={f.bitis ?? ''} onChange={(e) => setF({ ...f, bitis: e.target.value || undefined })} /></label>
      </div>
      <section className="panel">
        <Durum hata={hata} yukleniyor={!veri} />
        {veri && (veri.length === 0 ? <p className="bos">Evrak bulunamadı.</p> : (
          <div className="scroll"><table className="stack evrak-liste">
            <thead><tr><th>Tarih</th><th>Evrak no</th><th>Tür</th><th>Depo</th><th>Belge no</th><th>Açıklama</th><th className="s">Satır</th><th className="s">Miktar</th><th>Kaynak</th></tr></thead>
            <tbody>{veri.map((e) => (
              <tr key={e.id} className="tik" onClick={() => git(evrakAdresi(e))}>
                <td data-l="Tarih">{tarih(e.tarih)}</td>
                <td data-l="Evrak no" className="kod"><a href={`#${evrakAdresi(e)}`} onClick={(x) => x.stopPropagation()}>{e.no}</a></td>
                <td data-l="Tür"><span className={`etiket durum ${['giris', 'acilis', 'kabul'].includes(e.tur) ? 'yesil' : e.tur === 'transfer' ? 'mavi' : e.tur === 'sayim' ? 'sari' : 'v'}`}>{EVRAK_ADLARI[e.tur] ?? e.tur}</span></td>
                <td data-l="Depo">{e.depoAdi}{e.hedefDepoAdi && <> → {e.hedefDepoAdi}</>}</td>
                <td data-l="Belge no" className="kod">{e.belgeNo ?? ''}</td>
                <td data-l="Açıklama" className="acik">{e.aciklama ?? ''}</td>
                <td data-l="Satır" className="s">{e.satirSayisi}</td>
                <td data-l="Miktar" className="s">{miktar(e.toplamMiktar)}</td>
                <td data-l="Kaynak">{e.duzenlenebilir ? <span className="kaynak">{KAYNAK_ADI[e.kaynak]}</span> : <span className="kaynak sistem" title="Kaynak belgesinden yönetilir">{KAYNAK_ADI[e.kaynak]} ›</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ))}
      </section>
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
  const [b, setB] = useState({ tur: (EVRAK_TURLERI as string[]).includes(ilkTur) ? ilkTur as EvrakTuru : 'giris' as EvrakTuru, tarih: bugun(), depoId: '', hedefDepoId: '', belgeNo: '', aciklama: '' });
  const [satirlar, setSatirlar] = useState<FormSatiri[]>(() => [bosSatir(ilkUrun)]);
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
    if (!evrak || !confirm(`${evrak.no} evrakı ve stok hareketleri silinsin mi?`)) return;
    setMesgul(true); setHata(undefined);
    try { await api.evrakSil(firmaId, evrak.id); git('stokevraklari'); } catch (e) { setHata(hataMesaji(e)); olayYay({ tur: 'hata', mesaj: hataMesaji(e) }); setMesgul(false); }
  }
  const kisayol = useRef({ kaydet });
  kisayol.current = { kaydet };
  useEffect(() => {
    const dinle = (e: KeyboardEvent) => { if (e.key === 'F2') { e.preventDefault(); kisayol.current.kaydet(); } };
    addEventListener('keydown', dinle);
    return () => removeEventListener('keydown', dinle);
  }, []);
  const urunSecenekleri = useMemo(() => urunler.map((u: Urun) => <option key={u.id} value={u.id}>{u.kod} · {u.ad}</option>), [urunler]);

  if (yukHata) return <><div className="geri"><button className="sade" onClick={() => git('stokevraklari')}>← Stok evrakları</button></div><div className="hata">{yukHata}</div></>;
  if (!yeni && !evrak) return <Durum yukleniyor />;
  return (
    <>
      <div className="geri"><button className="sade" onClick={() => (degisti && !confirm('Kaydedilmemiş değişiklikler silinecek. Çıkılsın mı?') ? null : git('stokevraklari'))}>← Stok evrakları</button></div>
      <Baslik ikon="not" baslik={yeni ? `Yeni ${EVRAK_ADLARI[b.tur].toLocaleLowerCase('tr')} evrakı` : `${evrak!.no}`}
        aciklama={yeni ? 'Satırları girip kaydedin; stok hemen güncellenir. Barkod okutarak da satır ekleyebilirsiniz.' : `${EVRAK_ADLARI[b.tur]} evrakı · ${tarih(b.tarih)} · değişiklikler kaydedilince stok yeniden hesaplanır.`}>
        {!yeni && <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>}
        {!yeni && yazabilir && <button onClick={sil} disabled={mesgul}><Ikon ad="sil" />Sil</button>}
        {yazabilir && <button className="ana" onClick={kaydet} disabled={mesgul || (!yeni && !degisti)}><Ikon ad="kaydet" />{mesgul ? 'Kaydediliyor…' : 'Kaydet (F2)'}</button>}
      </Baslik>

      <section className="panel evrak-ust">
        <div className="izgara">
          <label>Evrak türü
            <select id="ev-tur" value={b.tur} disabled={!yeni} onChange={(e) => setB({ ...b, tur: e.target.value as EvrakTuru })}>
              {EVRAK_TURLERI.map((t) => <option key={t} value={t}>{EVRAK_ADLARI[t]}</option>)}
            </select>
          </label>
          <label>Tarih<input id="ev-tarih" type="date" max={bugun()} value={b.tarih} disabled={!yazabilir} onChange={(e) => setB({ ...b, tarih: e.target.value })} /></label>
          <label>{b.tur === 'transfer' ? 'Çıkış deposu' : 'Depo'}
            <select id="ev-depo" value={b.depoId} disabled={!yazabilir} onChange={(e) => setB({ ...b, depoId: e.target.value })}>
              {(yardimci.veri?.depolar ?? []).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
            </select>
          </label>
          {b.tur === 'transfer' && (
            <label>Giriş deposu
              <select id="ev-hedef" value={b.hedefDepoId} disabled={!yazabilir} onChange={(e) => setB({ ...b, hedefDepoId: e.target.value })}>
                <option value="">Seçin</option>
                {(yardimci.veri?.depolar ?? []).filter((d) => d.id !== b.depoId).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
              </select>
            </label>
          )}
          <label>Belge no<input id="ev-belge" maxLength={50} placeholder="İrsaliye, fiş no" value={b.belgeNo} disabled={!yazabilir} onChange={(e) => setB({ ...b, belgeNo: e.target.value })} /></label>
        </div>
        <label>Açıklama<input id="ev-aciklama" maxLength={500} value={b.aciklama} disabled={!yazabilir} onChange={(e) => setB({ ...b, aciklama: e.target.value })} /></label>
      </section>

      <section className="panel">
        <div className="panel-ust">
          <h2>Satırlar</h2>
          {yazabilir && (
            <form className="barkod-okut" onSubmit={(e) => { e.preventDefault(); barkodla(okut); }}>
              <Ikon ad="barkod" />
              <input id="ev-okut" placeholder="Barkod ya da stok kodu okutun, Enter" value={okut} onChange={(e) => setOkut(e.target.value)} />
            </form>
          )}
        </div>
        <div className="scroll"><table className="evrak-tablo">
          <thead><tr>
            <th>Stok</th>{b.tur === 'sayim' && <th>Sayım</th>}<th className="s">Miktar</th><th>Birim</th>
            {girisli && <th className="s">Birim maliyet</th>}<th>Lot no</th><th>SKT</th><th>Açıklama</th>
            <th className="s" title="Seçili depodaki güncel stok">Depoda</th>{yazabilir && <th />}
          </tr></thead>
          <tbody>{satirlar.map((s, i) => {
            const u = urunBul(s.urunId);
            return (
              <tr key={s.anahtar}>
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
                <td data-l="Açıklama"><input aria-label="Satır açıklaması" value={s.aciklama} disabled={!yazabilir} maxLength={500} onChange={(e) => yaz(s.anahtar, { aciklama: e.target.value })} /></td>
                <td data-l="Depoda" className="s kod">{s.urunId ? miktar(bakiye(s.urunId)) : ''}</td>
                {yazabilir && <td><button type="button" className="ikon-dugme" aria-label="Satırı sil" title="Satırı sil" onClick={() => setSatirlar((x) => (x.length === 1 ? [bosSatir()] : x.filter((y) => y.anahtar !== s.anahtar)))}><Ikon ad="sil" /></button></td>}
              </tr>
            );
          })}</tbody>
        </table></div>
        {yazabilir && <button type="button" onClick={() => setSatirlar((x) => [...x, bosSatir()])}><Ikon ad="arti" />Satır ekle</button>}
        <div className="toplamlar">
          <span>Satır <b>{dolu.length}</b></span><span>Toplam miktar <b>{miktar(toplamMiktar)}</b></span>
          {girisli && toplamTutar > 0 && <span className="genel">Toplam maliyet <b>{tl(toplamTutar)}</b></span>}
        </div>
      </section>
      {hata && <div className="hata" role="alert">{hata}</div>}
      {bilgi && !hata && <div className="basari" role="status"><Ikon ad="onay" />{bilgi}</div>}
    </>
  );
}
