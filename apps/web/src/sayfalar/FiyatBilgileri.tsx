import { useState } from 'react';
import { hedefSatisFiyati, karOrani } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Pencere, tarih, tl, useVeri } from '../bilesenler/ortak';
import { Grup, SayiKutusu } from '../bilesenler/kartAraclari';
import { bosFiyatAyar } from '../api/urunKarti';
import type { Birim, FiyatAyar, ParaBirimi, UrunFiyat, UrunKarti } from '../api/tipler';

type AltSekme = 'satis' | 'alis' | 'maliyet';
const DOVIZLER: ParaBirimi[] = ['TRY', 'USD', 'EUR'];

const para = (n: number | null | undefined, d: ParaBirimi = 'TRY') =>
  n == null ? '—' : d === 'TRY' ? tl(n) : `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${d}`;
const netFiyat = (f: number, kdvDahil: boolean, kdv: number) => (kdvDahil ? f / (1 + kdv / 100) : f);

/**
 * Stok kartının "Fiyat bilgileri" sekmesi: üstte varsayılan satış/alış fiyatı ve hedef kârlılık,
 * altta fiyat gruplarına, birime, miktar kademesine ve tarihe göre fiyat listesi.
 */
export function FiyatBilgileri(p: {
  fiyatlar: UrunFiyat[]; ayar?: FiyatAyar; kart?: UrunKarti; birimler: Birim[]; anaBirim: Birim;
  kdvOrani: number; alisKdv: number; kilitli: boolean; merkez: boolean;
  fiyatlarDegisti: (f: UrunFiyat[]) => void; ayarDegisti: (a: FiyatAyar) => void;
}) {
  const { api, firmaId, git, izin } = useBaglam();
  const [alt, setAlt] = useState<AltSekme>('satis');
  const [grupYenile, setGrupYenile] = useState(0);
  const gruplar = useVeri(() => api.fiyatGruplari(firmaId), [firmaId, grupYenile]);
  /** Yeni grup penceresi: hangi satıra (ya da yeni satıra: -1) bağlanacağı. */
  const [yeniGrup, setYeniGrup] = useState<number>();
  const [grupAd, setGrupAd] = useState('');
  const [grupKod, setGrupKod] = useState('');
  const a = p.ayar ?? bosFiyatAyar();
  const yazA = (y: Partial<FiyatAyar>) => p.ayarDegisti({ ...a, ...y });

  const maliyet = p.kart?.maliyet;
  const maliyetTaban = maliyet?.ortalama ?? maliyet?.sonAlis ?? (a.alisFiyati != null && a.alisDoviz === 'TRY' ? netFiyat(a.alisFiyati, a.alisKdvDahil, p.alisKdv) : null);
  const satisNet = a.satisFiyati != null && a.satisDoviz === 'TRY' ? netFiyat(a.satisFiyati, a.satisKdvDahil, p.kdvOrani) * (1 - a.satisIskonto / 100) : null;
  const kar = satisNet != null && maliyetTaban ? karOrani(satisNet, maliyetTaban) : null;
  const hedef = maliyetTaban && a.hedefKarlilik != null ? hedefSatisFiyati(maliyetTaban, a.hedefKarlilik) : null;

  const tur = alt === 'alis' ? 'alis' : 'satis';
  const satirlar = p.fiyatlar.map((f, i) => ({ f, i })).filter((x) => x.f.tur === tur);
  const turGruplari = (gruplar.veri ?? []).filter((g) => g.tur === tur);
  const yazF = (i: number, y: Partial<UrunFiyat>) => p.fiyatlarDegisti(p.fiyatlar.map((x, j) => (j === i ? { ...x, ...y } : x)));
  const ekle = () => p.fiyatlarDegisti([...p.fiyatlar, {
    tur, liste: 'Genel', fiyatGrubuId: null, birim: p.anaBirim, minMiktar: 1, fiyat: 0, paraBirimi: 'TRY', kdvDahil: false,
  }]);
  const sayi = (t: 'satis' | 'alis') => p.fiyatlar.filter((f) => f.tur === t).length;
  const grupEkle = () => {
    const g = turGruplari.find((x) => x.aktif && !satirlar.some(({ f }) => f.fiyatGrubuId === x.id));
    if (!g) { setGrupAd(''); setGrupKod(''); setYeniGrup(-1); return; }
    p.fiyatlarDegisti([...p.fiyatlar, { tur, liste: g.ad, fiyatGrubuId: g.id, birim: p.anaBirim, minMiktar: 1, fiyat: tur === 'satis' ? a.satisFiyati ?? 0 : a.alisFiyati ?? 0, paraBirimi: 'TRY', kdvDahil: tur === 'satis' ? a.satisKdvDahil : a.alisKdvDahil, ortak: false }]);
  };
  // Normal (kart) fiyatına göre fark: yalnız TL ve aynı KDV durumundaki temel fiyat için.
  const normal = tur === 'satis' ? (a.satisDoviz === 'TRY' ? a.satisFiyati : null) : (a.alisDoviz === 'TRY' ? a.alisFiyati : null);
  const normalKdv = tur === 'satis' ? a.satisKdvDahil : a.alisKdvDahil;
  const fark = (f: UrunFiyat) => {
    if (!f.fiyatGrubuId || normal == null || !normal || f.paraBirimi !== 'TRY') return null;
    const kdv = tur === 'satis' ? p.kdvOrani : p.alisKdv;
    const net = netFiyat(f.fiyat, f.kdvDahil, kdv); const nNet = netFiyat(normal, normalKdv, kdv);
    return Math.round((net / nNet - 1) * 1000) / 10;
  };

  return (
    <div className="gruplar tek">
      <Grup baslik="Fiyat bilgileri" ikon="para" aciklama="Fiyat grubu tanımlı olmayan cariler ve yeni siparişler bu fiyatları kullanır.">
        <div className="fiyat-ust">
          <div className="fiyat-blok">
            <h3>Satış</h3>
            <label>Satış fiyatı<SayiKutusu id="fa-satis" deger={a.satisFiyati} disabled={p.kilitli} degistir={(n) => yazA({ satisFiyati: n })} /></label>
            <label>Satış döviz<select value={a.satisDoviz} disabled={p.kilitli} onChange={(e) => yazA({ satisDoviz: e.target.value as ParaBirimi })}>{DOVIZLER.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label>Satış iskonto %<SayiKutusu deger={a.satisIskonto} disabled={p.kilitli} degistir={(n) => yazA({ satisIskonto: n ?? 0 })} /></label>
            <label className="kutu"><input type="checkbox" checked={a.satisKdvDahil} disabled={p.kilitli} onChange={(e) => yazA({ satisKdvDahil: e.target.checked })} /> Satış KDV dahil</label>
          </div>
          <div className="fiyat-blok">
            <h3>Alış</h3>
            <label>Alış fiyatı<SayiKutusu id="fa-alis" deger={a.alisFiyati} disabled={p.kilitli} degistir={(n) => yazA({ alisFiyati: n })} /></label>
            <label>Alış döviz<select value={a.alisDoviz} disabled={p.kilitli} onChange={(e) => yazA({ alisDoviz: e.target.value as ParaBirimi })}>{DOVIZLER.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label>Alış iskonto %<SayiKutusu deger={a.alisIskonto} disabled={p.kilitli} degistir={(n) => yazA({ alisIskonto: n ?? 0 })} /></label>
            <label className="kutu"><input type="checkbox" checked={a.alisKdvDahil} disabled={p.kilitli} onChange={(e) => yazA({ alisKdvDahil: e.target.checked })} /> Alış KDV dahil</label>
          </div>
          <div className="fiyat-blok kar">
            <h3>Kârlılık</h3>
            <label>Hedef kârlılık oranı %<SayiKutusu id="fa-hedef" deger={a.hedefKarlilik} disabled={p.kilitli} degistir={(n) => yazA({ hedefKarlilik: n })} /></label>
            <dl>
              <dt>Maliyet{maliyet?.ortalama != null ? ' (ortalama)' : maliyet?.sonAlis != null ? ' (son alış)' : maliyetTaban != null ? ' (alış fiyatı)' : ''}</dt><dd>{para(maliyetTaban)}</dd>
              <dt>Şu anki kâr</dt><dd className={kar == null ? '' : kar < (a.hedefKarlilik ?? 0) ? 'eksi' : 'arti'}>{kar == null ? '—' : `%${kar.toLocaleString('tr-TR')}`}</dd>
              <dt>Hedefe göre satış</dt><dd>{hedef == null ? '—' : (
                <>{tl(hedef)} {!p.kilitli && <button type="button" className="kucuk" onClick={() => yazA({ satisFiyati: a.satisKdvDahil ? Math.round(hedef * (1 + p.kdvOrani / 100) * 100) / 100 : Math.round(hedef * 100) / 100, satisDoviz: 'TRY', satisIskonto: 0 })}>Uygula</button>}</>
              )}</dd>
            </dl>
          </div>
        </div>
      </Grup>

      <section className="panel fiyat-liste">
        <div className="panel-ust">
          <div className="secmeli sekme" role="tablist" aria-label="Fiyat listeleri">
            <button role="tab" aria-selected={alt === 'satis'} className={alt === 'satis' ? 'secili' : ''} onClick={() => setAlt('satis')}><Ikon ad="satis" />Satış fiyatları <span className="sayi">{sayi('satis')}</span></button>
            <button role="tab" aria-selected={alt === 'alis'} className={alt === 'alis' ? 'secili' : ''} onClick={() => setAlt('alis')}><Ikon ad="satinalma" />Alış fiyatları <span className="sayi">{sayi('alis')}</span></button>
            <button role="tab" aria-selected={alt === 'maliyet'} className={alt === 'maliyet' ? 'secili' : ''} onClick={() => setAlt('maliyet')}><Ikon ad="rapor" />Maliyet fiyatları</button>
          </div>
          <button type="button" className="bag" onClick={() => git('fiyatgruplari')}><Ikon ad="etiket" />Fiyat grupları</button>
        </div>

        {alt !== 'maliyet' && (
          <>
            <p className="ipucu">
              Fiyat grubu “Genel” olan satır tüm cariler içindir. Miktar kademeli fiyat içindir: ör. 500 ve üstü alana ayrı fiyat.
              Cariye uygulanan gruptaki fiyat, genel fiyattan önce gelir.
            </p>
            {satirlar.length === 0 ? <p className="bos">{tur === 'satis' ? 'Satış' : 'Alış'} fiyatı tanımlı değil. Üstteki varsayılan fiyat kullanılır.</p> : (
              <div className="scroll"><table className="fiyat-tablo">
                <thead><tr>
                  <th>Fiyat grubu</th><th>Birim</th><th className="s">Miktar ≥</th><th className="orta" title="Fiyata KDV dahil mi?">KDV dahil</th><th>Döviz</th><th className="s">Fiyat</th>
                  <th className="s" title="Kartın normal fiyatına göre (KDV hariç karşılaştırılır)">Normale göre</th>
                  <th>Geçerlilik</th>{p.merkez && <th className="orta" title="Franchise firmalar bu fiyatı tavsiye olarak görür">Tavsiye</th>}{!p.kilitli && <th />}
                </tr></thead>
                <tbody>{satirlar.map(({ f, i }) => {
                  const gecmis = !!f.bitis && f.bitis < new Date().toISOString().slice(0, 10);
                  return (
                    <tr key={i} className={gecmis ? 'soluk' : ''}>
                      <td data-l="Fiyat grubu">
                        <select className="grup" aria-label="Fiyat grubu" value={f.fiyatGrubuId ?? ''} disabled={p.kilitli} onChange={(e) => {
                          if (e.target.value === '__yeni') { setGrupAd(''); setGrupKod(''); setYeniGrup(i); return; }
                          const g = turGruplari.find((x) => x.id === e.target.value);
                          yazF(i, { fiyatGrubuId: g?.id ?? null, liste: g?.ad ?? 'Genel', ortak: g ? false : f.ortak });
                        }}>
                          <option value="">Genel</option>
                          {turGruplari.map((g) => <option key={g.id} value={g.id} disabled={!g.aktif}>{g.ad}{g.aktif ? '' : ' (pasif)'}</option>)}
                          {f.fiyatGrubuId && !turGruplari.some((g) => g.id === f.fiyatGrubuId) && <option value={f.fiyatGrubuId}>{f.liste}</option>}
                          {izin('stok.yaz') && <option value="__yeni">+ Yeni fiyat grubu…</option>}
                        </select>
                      </td>
                      <td data-l="Birim"><select className="birim" aria-label="Birim" value={f.birim} disabled={p.kilitli} onChange={(e) => yazF(i, { birim: e.target.value as Birim })}>{p.birimler.map((b) => <option key={b}>{b}</option>)}</select></td>
                      <td data-l="Miktar ≥" className="s"><SayiKutusu aria-label="Asgari miktar" className="kisa" deger={f.minMiktar ?? 1} disabled={p.kilitli} degistir={(n) => yazF(i, { minMiktar: n && n > 0 ? n : 1 })} /></td>
                      <td data-l="KDV dahil" className="orta"><input type="checkbox" aria-label="KDV dahil" checked={f.kdvDahil} disabled={p.kilitli} onChange={(e) => yazF(i, { kdvDahil: e.target.checked })} /></td>
                      <td data-l="Döviz"><select className="doviz" aria-label="Döviz" value={f.paraBirimi} disabled={p.kilitli} onChange={(e) => yazF(i, { paraBirimi: e.target.value as ParaBirimi })}>{DOVIZLER.map((d) => <option key={d}>{d}</option>)}</select></td>
                      <td data-l="Fiyat" className="s"><SayiKutusu aria-label="Fiyat" className="fiyat-kutu" deger={f.fiyat} disabled={p.kilitli} degistir={(n) => yazF(i, { fiyat: n ?? 0 })} /></td>
                      <td data-l="Normale göre" className="s fark">{(() => { const x = fark(f); return x == null ? '' : <span className={x < 0 ? 'arti' : x > 0 ? 'eksi' : ''}>{x > 0 ? '+' : ''}%{x.toLocaleString('tr-TR')}</span>; })()}</td>
                      <td data-l="Geçerlilik" className="tarihler">
                        <input aria-label="Başlangıç" title="Başlangıç (boşsa hemen)" type="date" value={f.baslangic ?? ''} disabled={p.kilitli} onChange={(e) => yazF(i, { baslangic: e.target.value || null })} />
                        <input aria-label="Bitiş" title="Bitiş (boşsa süresiz)" type="date" value={f.bitis ?? ''} disabled={p.kilitli} onChange={(e) => yazF(i, { bitis: e.target.value || null })} />
                      </td>
                      {p.merkez && <td data-l="Ağa tavsiye" className="orta"><input type="checkbox" aria-label="Ağa tavsiye et" checked={!!f.ortak} disabled={p.kilitli || !!f.fiyatGrubuId}
                        title={f.fiyatGrubuId ? 'Yalnızca genel fiyat ağa tavsiye edilebilir' : 'Franchise firmalar bu fiyatı tavsiye olarak görür'}
                        onChange={(e) => yazF(i, { ortak: e.target.checked })} /></td>}
                      {!p.kilitli && <td><button type="button" className="ikon-dugme" aria-label="Satırı sil" title="Satırı sil" onClick={() => p.fiyatlarDegisti(p.fiyatlar.filter((_, j) => j !== i))}><Ikon ad="sil" /></button></td>}
                    </tr>
                  );
                })}</tbody>
              </table></div>
            )}
            {!p.kilitli && (
              <div className="dugme-satiri">
                <button type="button" className="ana" id="fiyat-grup-ekle" onClick={grupEkle}><Ikon ad="etiket" />Fiyat grubu fiyatı ekle</button>
                <button type="button" onClick={ekle}><Ikon ad="arti" />Genel {tur === 'satis' ? 'satış' : 'alış'} fiyatı ekle</button>
              </div>
            )}
            <p className="not">
              <b>Nasıl çalışır?</b> Burada bir fiyat grubu seçip (ya da “+ Yeni fiyat grubu…” ile oluşturup) bu stok için farklı fiyatı yazın ve kartı kaydedin.
              Sonra cari kartında <b>Fiyat grubunu değiştir</b> ile bu grubu seçin: o cari {tur === 'satis' ? 'sipariş ve teklifte bu ürünü' : 'satınalmada bu ürünü'} bu fiyattan alır.
            </p>
          </>
        )}

        {alt === 'maliyet' && (
          !maliyet ? <p className="bos">Kart kaydedildikten sonra maliyet bilgisi burada görünür.</p> : (
            <>
              <div className="ozet-kutular">
                <div><span>Son alış</span><b>{para(maliyet.sonAlis)}</b>{maliyet.sonAlisTarihi && <small>{tarih(maliyet.sonAlisTarihi)}</small>}</div>
                <div><span>Ağırlıklı ortalama</span><b>{para(maliyet.ortalama)}</b><small>maliyetli girişlerden</small></div>
                <div><span>Varsayılan alış</span><b>{para(a.alisFiyati, a.alisDoviz)}</b>{a.alisKdvDahil && <small>KDV dahil</small>}</div>
              </div>
              {maliyet.girisler.length === 0 ? <p className="bos">Maliyetli stok girişi yok.</p> : (
                <div className="scroll"><table className="stack">
                  <thead><tr><th>Tarih</th><th>Belge</th><th>Depo</th><th className="s">Miktar</th><th className="s">Birim maliyet</th></tr></thead>
                  <tbody>{maliyet.girisler.map((h, i) => (
                    <tr key={i}><td data-l="Tarih">{tarih(h.tarih)}</td><td data-l="Belge" className="kod">{h.belgeNo ?? '—'}</td><td data-l="Depo">{h.depo}</td>
                      <td data-l="Miktar" className="s">{h.miktar.toLocaleString('tr-TR')}</td><td data-l="Birim maliyet" className="s">{tl(h.birimMaliyet)}</td></tr>
                  ))}</tbody>
                </table></div>
              )}
            </>
          )
        )}
      </section>

      <Pencere baslik={`Yeni ${tur === 'satis' ? 'satış' : 'alış'} fiyat grubu`} acik={yeniGrup !== undefined} kapat={() => setYeniGrup(undefined)} kaydetYazi="Grubu oluştur" onKaydet={async () => {
        const g = await api.fiyatGrubuKaydet(firmaId, { kod: grupKod.trim() || grupAd.trim().toLocaleUpperCase('tr').replace(/[^A-Z0-9ÇĞİÖŞÜ]/g, '').slice(0, 10) || 'GRUP', ad: grupAd.trim(), tur, aktif: true });
        setGrupYenile((x) => x + 1);
        const satir: UrunFiyat = { tur, liste: g.ad, fiyatGrubuId: g.id, birim: p.anaBirim, minMiktar: 1, fiyat: tur === 'satis' ? a.satisFiyati ?? 0 : a.alisFiyati ?? 0, paraBirimi: 'TRY', kdvDahil: tur === 'satis' ? a.satisKdvDahil : a.alisKdvDahil, ortak: false };
        if (yeniGrup === -1 || yeniGrup === undefined) p.fiyatlarDegisti([...p.fiyatlar, satir]);
        else p.fiyatlarDegisti(p.fiyatlar.map((x, j) => (j === yeniGrup ? { ...x, fiyatGrubuId: g.id, liste: g.ad, ortak: false } : x)));
      }}>
        <label>Grup adı<input id="yeni-grup-ad" required maxLength={50} autoFocus value={grupAd} placeholder="ör. Bayi, Toptan, Personel" onChange={(e) => setGrupAd(e.target.value)} /></label>
        <label>Kod<input id="yeni-grup-kod" maxLength={20} value={grupKod} placeholder="Boşsa addan üretilir" onChange={(e) => setGrupKod(e.target.value)} /></label>
        <p className="ipucu">Grup tüm stoklarda kullanılabilir. Bu stokun grup fiyatını tabloya yazıp kartı kaydedin, sonra grubu cari kartında seçin.</p>
      </Pencere>

      {!!p.kart?.tavsiyeFiyatlar.length && (
        <Grup baslik="Merkezin tavsiye fiyatları" ikon="firma">
          <div className="scroll"><table>
            <thead><tr><th>Tür</th><th>Liste</th><th>Birim</th><th className="s">Fiyat</th><th>Geçerlilik</th></tr></thead>
            <tbody>{p.kart.tavsiyeFiyatlar.map((f, i) => (
              <tr key={i}><td>{f.tur === 'satis' ? 'Satış' : 'Alış'}</td><td>{f.liste}</td><td>{f.birim}</td>
                <td className="s">{para(f.fiyat, f.paraBirimi)}{f.kdvDahil ? ' (KDV dahil)' : ''}</td>
                <td className="kod">{f.baslangic || f.bitis ? `${f.baslangic ? tarih(f.baslangic) : '…'} – ${f.bitis ? tarih(f.bitis) : '…'}` : 'Süresiz'}</td></tr>
            ))}</tbody>
          </table></div>
        </Grup>
      )}
    </div>
  );
}
