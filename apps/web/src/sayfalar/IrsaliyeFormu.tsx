/**
 * Siparişsiz irsaliye formu (Desen'deki Satış / Satınalma "Yeni İrsaliye"): türü seçilir, stok irsaliyeyle girer ya da çıkar,
 * fatura sonradan İrsaliyeler ekranından bir ya da birkaç irsaliye seçilerek kesilir.
 */
import { useEffect, useState } from 'react';
import { useBaglam } from '../baglam';
import { Durum, bugun, hataMesaji, tl, useVeri } from '../bilesenler/ortak';
import { Ikon } from '../bilesenler/Ikon';
import { useKisayollar } from '../bilesenler/ListeDuzeni';
import { IRSALIYE_TURLERI, irsaliyeTuru, satirTutari, siparisToplamlari, type IrsaliyeTuru } from '@erp/ortak';

/** "1.234,5" Türkçe yazımı; virgül yoksa nokta ondalık sayılır ("8.4"). */
const sayiOku = (s: string) => (String(s).includes(',') ? Number(String(s).replace(/\./g, '').replace(',', '.')) : Number(s)) || 0;
interface FormSatiri { urunId: string; miktar: string; birimFiyat: string; iskontoOrani: string; kdvOrani: string; not?: string }
const bosSatir = (): FormSatiri => ({ urunId: '', miktar: '1', birimFiyat: '', iskontoOrani: '', kdvOrani: '20' });

export function IrsaliyeFormu({ tur: ilkTur, yon = 'satis' }: { tur?: string; yon?: 'satis' | 'alis' }) {
  const { api, firmaId, git } = useBaglam();
  const turler = IRSALIYE_TURLERI.filter((x) => x.yon === yon);
  const [tur, setTur] = useState<IrsaliyeTuru>(turler.some((x) => x.kod === ilkTur) ? ilkTur as IrsaliyeTuru : turler[0].kod);
  const t = irsaliyeTuru(tur, yon);
  const satis = yon === 'satis';
  const [ust, setUst] = useState({ tarih: bugun(), cariId: '', depoId: '', personelId: '', belgeNo: '', iadeNedeniId: '', plaka: '', soforAd: '', soforTckn: '', teslimAdresi: '', aciklama: '' });
  const [satirlar, setSatirlar] = useState<FormSatiri[]>([bosSatir()]);
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const kaynak = useVeri(() => Promise.all([api.cariler(firmaId), api.urunler(firmaId), api.depolar(firmaId), api.satisTanimlari(firmaId)]), [firmaId]);
  const [cariler, urunler, depolar, tanimlar] = kaynak.veri ?? [[], [], [], []];
  const uygunCariler = cariler.filter((c) => c.aktif && c.sinif !== 'aday' && (t.cari === 'musteri' ? c.tur !== 'tedarikci' : c.tur !== 'musteri'));
  const personel = tanimlar.filter((x) => x.tur === (satis ? 'personel' : 'sa_personel') && x.aktif);
  const nedenler = tanimlar.filter((x) => x.tur === (satis ? 'iade_nedeni' : 'sa_iade_nedeni') && x.aktif);
  const stokluUrunler = urunler.filter((x) => x.aktif && !['hizmet', 'demirbas'].includes(x.hesapTuru ?? ''));
  const set = (k: keyof typeof ust, v: string) => setUst((u) => ({ ...u, [k]: v }));
  const degis = (i: number, x: Partial<FormSatiri>) => setSatirlar((l) => l.map((s, j) => (j === i ? { ...s, ...x } : s)));

  useEffect(() => { if (!ust.depoId && depolar[0]) set('depoId', depolar[0].id); }, [depolar.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ust.cariId && !uygunCariler.some((c) => c.id === ust.cariId)) set('cariId', ''); }, [tur]); // eslint-disable-line react-hooks/exhaustive-deps

  const sayisal = satirlar.filter((s) => s.urunId).map((s) => ({
    urunId: s.urunId, miktar: sayiOku(s.miktar), birimFiyat: sayiOku(s.birimFiyat), iskontoOrani: sayiOku(s.iskontoOrani), kdvOrani: sayiOku(s.kdvOrani),
  }));
  const toplam = siparisToplamlari(sayisal);

  const urunSec = async (i: number, urunId: string) => {
    const u = urunler.find((x) => x.id === urunId);
    degis(i, { urunId, kdvOrani: String(u?.kdvOrani ?? 20), birimFiyat: '', not: undefined });
    if (!u) return;
    // Satış iadesinde müşteriye satış fiyatı, satınalma iadesinde alış fiyatı önerilir.
    try {
      const f = await api.fiyat(firmaId, { urunId, cariId: ust.cariId || undefined, tur: satis ? 'satis' : 'alis', miktar: sayiOku(satirlar[i]?.miktar ?? '1') || 1 });
      setSatirlar((l) => l.map((s, j) => (j !== i || s.urunId !== urunId ? s
        : f.birimFiyat == null ? { ...s, not: 'Fiyat tanımlı değil' }
        : { ...s, birimFiyat: String(f.birimFiyat), iskontoOrani: f.iskontoOrani ? String(f.iskontoOrani) : s.iskontoOrani, not: f.grupAdi ? `${f.grupAdi} fiyatı` : undefined })));
    } catch { /* fiyat bulunamazsa elle yazılır */ }
  };
  const kaydet = async () => {
    setHata(undefined); setMesgul(true);
    try {
      const ir = await api.siparissizIrsaliye(firmaId, {
        evrakTuru: tur, cariId: ust.cariId, depoId: ust.depoId, tarih: ust.tarih, belgeNo: ust.belgeNo || null, aciklama: ust.aciklama || null,
        plaka: ust.plaka || null, soforAd: ust.soforAd || null, soforTckn: ust.soforTckn || null, teslimAdresi: ust.teslimAdresi || null,
        iadeNedeniId: t.iade ? ust.iadeNedeniId || null : null, personelId: ust.personelId || null, satirlar: sayisal,
      });
      git(`irsaliye-${ir.id}`);
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const vazgec = () => git(satis ? 'irsaliyeler-satis' : 'irsaliyeler-alis');
  useKisayollar({ F2: !mesgul && kaydet, Escape: vazgec });

  return (
    <div className="kart-duzen satis-formu irsaliye-formu">
      <aside className="islemler" aria-label="İşlemler">
        <div className="islem-baslik">İşlemler</div>
        <button className="ana" id="irf-kaydet" onClick={kaydet} disabled={mesgul}><Ikon ad="kaydet" /><span>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</span><kbd>F2</kbd></button>
        <button onClick={vazgec}><Ikon ad="kapat" /><span>Vazgeç</span><kbd>Esc</kbd></button>
        <div className="islem-baslik ikinci">Yardımcı işlemler</div>
        <button onClick={() => setSatirlar((l) => [...l, bosSatir()])}><Ikon ad="arti" /><span>Satır ekle</span></button>
        {ust.cariId && <button onClick={() => git(`cariekstre-${ust.cariId}`)}><Ikon ad="rapor" /><span>Cari ekstresi</span></button>}
        <button onClick={() => git(satis ? 'siparisler' : 'siparisler-satinalma')}><Ikon ad="siparisler" /><span>Siparişten irsaliye</span></button>
        <p className="ipucu kisayollar">{t.aciklama}</p>
      </aside>
      <div className="kart-govde">
        <section className="panel kart-ust">
          <div className="kart-kimlik">
            <span className="cari-logo" aria-hidden><Ikon ad={t.iade ? 'transfer' : 'irsaliye'} boyut={26} /></span>
            <div>
              <h1>{t.ad}</h1>
              <div className="kart-rozetler">
                <span className={`etiket durum ${t.stok === 'cikis' ? 'sari' : 'yesil'}`}>{t.stok === 'cikis' ? 'Stok çıkışı' : 'Stok girişi'}</span>
                <span className="etiket">Faturalanınca: {t.faturaTuru === 'iade' ? 'Satış iade fişi' : t.faturaTuru === 'alis_iade' ? 'Satınalma iade fişi'
                  : t.faturaTuru === 'perakende' ? 'Perakende satış faturası' : t.faturaTuru === 'alis' ? 'Toptan alış faturası' : 'Toptan satış faturası'}</span>
                {t.stok === 'cikis' && <span className="etiket">{satis ? 'e-İrsaliye ön eki varsa GİB numarası' : 'Numara kayıtta verilir'}</span>}
              </div>
            </div>
          </div>
          {hata && <div className="hata" role="alert">{hata}</div>}
          <Durum hata={kaynak.hata} yukleniyor={!kaynak.veri && !kaynak.hata} />
          <div className="kart-alanlar">
            <label className="zorunlu">İrsaliye türü
              <select id="irf-tur" value={tur} onChange={(e) => setTur(e.target.value as IrsaliyeTuru)}>
                {turler.map((x) => <option key={x.kod} value={x.kod}>{x.ad}</option>)}
              </select>
            </label>
            <label className="zorunlu">Tarih<input id="irf-tarih" type="date" required value={ust.tarih} max={bugun()} onChange={(e) => set('tarih', e.target.value)} /></label>
            {t.belgeNoZorunlu ? <label className="zorunlu">{satis ? 'Müşterinin iade irsaliye no' : 'Tedarikçinin irsaliye no'}<input id="irf-belge" required maxLength={30} value={ust.belgeNo} onChange={(e) => set('belgeNo', e.target.value)} /></label>
              : <label>Belge no<input id="irf-belge" maxLength={30} value={ust.belgeNo} placeholder="İsteğe bağlı" onChange={(e) => set('belgeNo', e.target.value)} /></label>}
            <label className="zorunlu genis2">{t.cari === 'musteri' ? 'Cari (müşteri)' : 'Cari (tedarikçi)'}
              <select id="irf-cari" required value={ust.cariId} onChange={(e) => set('cariId', e.target.value)}>
                <option value="">Seçin…</option>
                {uygunCariler.map((c) => <option key={c.id} value={c.id}>{c.kod} · {c.unvan}</option>)}
              </select>
            </label>
            <label className="zorunlu">{t.stok === 'cikis' ? 'Çıkış deposu' : 'Giriş deposu'}
              <select id="irf-depo" value={ust.depoId} onChange={(e) => set('depoId', e.target.value)}>
                {depolar.filter((x) => x.aktif).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
              </select>
            </label>
            <label>{satis ? 'Satış' : 'Satınalma'} personeli
              <select id="irf-personel" value={ust.personelId} onChange={(e) => set('personelId', e.target.value)}>
                <option value="">–</option>
                {personel.map((p) => <option key={p.id} value={p.id}>{p.kod} · {p.ad}</option>)}
              </select>
            </label>
            {t.iade && (
              <label className="zorunlu">İade nedeni
                <select id="irf-neden" value={ust.iadeNedeniId} onChange={(e) => set('iadeNedeniId', e.target.value)}>
                  <option value="">Seçin…</option>
                  {nedenler.map((n) => <option key={n.id} value={n.id}>{n.ad}</option>)}
                </select>
              </label>
            )}
            {t.stok === 'cikis' && <>
              <label>Plaka<input id="irf-plaka" maxLength={12} placeholder="34 ABC 123" value={ust.plaka} onChange={(e) => set('plaka', e.target.value)} /></label>
              <label>Şoför adı<input id="irf-sofor" maxLength={100} value={ust.soforAd} onChange={(e) => set('soforAd', e.target.value)} /></label>
              <label>Şoför T.C. no<input id="irf-tckn" inputMode="numeric" maxLength={11} value={ust.soforTckn} onChange={(e) => set('soforTckn', e.target.value.replace(/\D/g, ''))} /></label>
              <label className="genis2">Teslim adresi<input id="irf-adres" maxLength={500} value={ust.teslimAdresi} onChange={(e) => set('teslimAdresi', e.target.value)} /></label>
            </>}
            <label className="genis2">Açıklama<input id="irf-aciklama" maxLength={500} value={ust.aciklama} onChange={(e) => set('aciklama', e.target.value)} /></label>
          </div>
        </section>

        <section className="panel kart-icerik">
          <div className="scroll"><table className="veri-izgara sik satis-satirlar" id="irf-satirlar">
            <thead><tr><th className="no">#</th><th>Stok</th><th className="s">Miktar</th><th className="s">Birim fiyat</th><th className="s">İsk. %</th><th className="s">KDV %</th><th className="s">Tutar</th><th /></tr></thead>
            <tbody>{satirlar.map((s, i) => {
              const u = urunler.find((x) => x.id === s.urunId);
              return (
                <tr key={i}>
                  <td className="no">{i + 1}</td>
                  <td>
                    <select aria-label="Stok" id={`irf-urun-${i}`} value={s.urunId} onChange={(e) => urunSec(i, e.target.value)}>
                      <option value="">Stok seçin…</option>
                      {stokluUrunler.map((x) => <option key={x.id} value={x.id}>{x.kod} · {x.ad}</option>)}
                    </select>
                    {s.not && <small className="ipucu">{s.not}</small>}
                  </td>
                  <td><span className="yan-yana"><input aria-label="Miktar" id={`irf-miktar-${i}`} className="s" inputMode="decimal" value={s.miktar} onChange={(e) => degis(i, { miktar: e.target.value })} /><small>{u?.birim ?? ''}</small></span></td>
                  <td><input aria-label="Birim fiyat" id={`irf-fiyat-${i}`} className="s" inputMode="decimal" value={s.birimFiyat} onChange={(e) => degis(i, { birimFiyat: e.target.value, not: undefined })} /></td>
                  <td><input aria-label="İskonto" className="s" inputMode="decimal" value={s.iskontoOrani} onChange={(e) => degis(i, { iskontoOrani: e.target.value })} /></td>
                  <td><input aria-label="KDV" className="s" inputMode="decimal" value={s.kdvOrani} onChange={(e) => degis(i, { kdvOrani: e.target.value })} /></td>
                  <td className="s"><b>{s.urunId ? tl(satirTutari({ miktar: sayiOku(s.miktar), birimFiyat: sayiOku(s.birimFiyat), iskontoOrani: sayiOku(s.iskontoOrani), kdvOrani: 0 })) : ''}</b></td>
                  <td><button type="button" className="sade" aria-label="Satırı sil" disabled={satirlar.length <= 1} onClick={() => setSatirlar((l) => l.filter((_, j) => j !== i))}><Ikon ad="sil" boyut={16} /></button></td>
                </tr>
              );
            })}</tbody>
            <tfoot><tr><th colSpan={8}><button type="button" className="sade" id="irf-satir-ekle" onClick={() => setSatirlar((l) => [...l, bosSatir()])}><Ikon ad="arti" boyut={16} />Satır ekle</button></th></tr></tfoot>
          </table></div>
          <div className="toplamlar satis-toplamlar" id="irf-toplamlar">
            <span>Kalem <b>{sayisal.length}</b></span>
            <span>Ara toplam <b>{tl(toplam.araToplam)}</b></span>
            <span>KDV <b>{tl(toplam.kdvToplam)}</b></span>
            <span className="genel">Tutar <b>{tl(toplam.genelToplam)}</b></span>
          </div>
          <p className="ipucu">Fiyatlar irsaliyede saklanır; fatura kesilirken bu fiyatlar kullanılır. İrsaliye stoğu hemen {t.stok === 'cikis' ? 'düşürür' : 'artırır'}, fatura stoğa ikinci kez dokunmaz.</p>
        </section>
      </div>
    </div>
  );
}

