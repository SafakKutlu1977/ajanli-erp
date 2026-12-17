import { useMemo, useRef, useState } from 'react';
import { SEVKIYAT_DURUMLARI } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Baslik, Durum, Pencere, bugun, hataMesaji, miktar, tarih, useVeri } from '../bilesenler/ortak';
import { Islem, IslemGrubu, ListeDuzeni, SayfaSerit, useKisayollar } from '../bilesenler/ListeDuzeni';
import { onayla } from '../bilesenler/Onay';
import { Ikon, type IkonAdi } from '../bilesenler/Ikon';
import { olayYay } from '../bilesenler/olaylar';
import type { Arac, EIrsaliyeDurumu, Sevkiyat, SevkiyatDetay, SevkiyatDurumu, SiparisDetay } from '../api/tipler';

const DURUM_SINIF: Record<SevkiyatDurumu, string> = { planlandi: '', toplandi: 'mavi', yolda: 'turuncu', teslim_edildi: 'yesil', iptal: 'soluk' };
const E_DURUM: Record<EIrsaliyeDurumu, { ad: string; sinif: string }> = {
  hazir: { ad: 'e-İrsaliye hazır', sinif: '' }, gonderiliyor: { ad: 'Gönderiliyor', sinif: 'mavi' }, gonderildi: { ad: 'Alıcıya iletildi', sinif: 'mavi' },
  kabul: { ad: 'e-İrsaliye alındı', sinif: 'yesil' }, red: { ad: 'Reddedildi', sinif: 'v' }, hata: { ad: 'Gönderim hatası', sinif: 'v' },
};
const KOLONLAR: { durum: SevkiyatDurumu; ikon: IkonAdi; bos: string }[] = [
  { durum: 'planlandi', ikon: 'siparisler', bos: 'Planlanmış sevkiyat yok. Satış siparişinden "Sevkiyat planla" ile ekleyin.' },
  { durum: 'toplandi', ikon: 'toplama', bos: 'Toplanmış, yola çıkmayı bekleyen sevkiyat yok.' },
  { durum: 'yolda', ikon: 'kamyon', bos: 'Şu an yolda araç yok.' },
  { durum: 'teslim_edildi', ikon: 'onay', bos: 'Son bir haftada teslim edilen sevkiyat yok.' },
];

export const SevkiyatDurumEtiketi = ({ durum }: { durum: SevkiyatDurumu }) =>
  <span className={`etiket durum ${DURUM_SINIF[durum]}`}>{SEVKIYAT_DURUMLARI[durum]}</span>;
const EDurumEtiketi = ({ d }: { d: EIrsaliyeDurumu }) => <span className={`etiket durum ${E_DURUM[d].sinif}`}>{E_DURUM[d].ad}</span>;
const saatGoster = (s: string | null) => s ? new Date(s).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const sayiOku = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));

type Sekme = 'pano' | 'toplama' | 'araclar';

function SevkiyatSekmeleri({ aktif }: { aktif: Sekme }) {
  const { git } = useBaglam();
  const s: [Sekme, string, IkonAdi, string][] = [
    ['pano', 'Sevkiyat panosu', 'kamyon', 'sevkiyat'], ['toplama', 'Toplama listesi', 'toplama', 'sevkiyat-toplama'], ['araclar', 'Araçlar', 'kamyon', 'sevkiyat-araclar'],
  ];
  return (
    <div className="secmeli sekme" role="tablist" aria-label="Sevkiyat bölümleri">
      {s.map(([k, ad, ikon, rota]) => (
        <button key={k} role="tab" aria-selected={aktif === k} className={aktif === k ? 'secili' : ''} onClick={() => git(rota)}><Ikon ad={ikon} />{ad}</button>
      ))}
    </div>
  );
}

export function Sevkiyatlar({ sekme }: { sekme: Sekme }) {
  return (
    <>
      <Baslik ikon="kamyon" baslik="Sevkiyat" aciklama="Satış siparişlerini depodan çıkışa kadar takip edin: planlayın, raf sırasıyla toplayın, araca yükleyip irsaliyesini kesin, teslimi kaydedin." />
      <SevkiyatSekmeleri aktif={sekme} />
      {sekme === 'pano' && <Pano />}
      {sekme === 'toplama' && <ToplamaListesi />}
      {sekme === 'araclar' && <Araclar />}
    </>
  );
}

function Pano() {
  const { api, firmaId, git } = useBaglam();
  const { veri, hata } = useVeri(() => api.sevkiyatlar(firmaId), [firmaId]);
  const hafta = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString(); }, []);
  const gruplar = useMemo(() => Object.fromEntries(KOLONLAR.map((k) => [k.durum, (veri ?? []).filter((s) => s.durum === k.durum
    && (k.durum !== 'teslim_edildi' || (s.teslimZamani ?? '') >= hafta))])) as Record<SevkiyatDurumu, Sevkiyat[]>, [veri, hafta]);
  const bugunku = (veri ?? []).filter((s) => s.planTarihi === bugun() && s.durum !== 'iptal');
  const bekleyenIrsaliye = (veri ?? []).filter((s) => s.eDurum === 'hazir' || s.eDurum === 'hata');

  return (
    <>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <>
          <div className="rakamlar">
            <div><span className="rakam-ikon"><Ikon ad="siparisler" /></span><b>{bugunku.length}</b><span>Bugün planlanan</span></div>
            <div><span className="rakam-ikon"><Ikon ad="toplama" /></span><b>{gruplar.planlandi.length}</b><span>Toplanmayı bekleyen</span></div>
            <div><span className="rakam-ikon iyi"><Ikon ad="kamyon" /></span><b>{gruplar.yolda.length}</b><span>Yolda</span></div>
            <div className={bekleyenIrsaliye.length ? 'uyari' : ''}><span className="rakam-ikon v"><Ikon ad="gonder" /></span><b>{bekleyenIrsaliye.length}</b><span>Gönderilecek e-İrsaliye</span></div>
          </div>
          <div className="pano">
            {KOLONLAR.map((k) => (
              <section key={k.durum} className={`pano-kolon ${k.durum}`} aria-label={SEVKIYAT_DURUMLARI[k.durum]}>
                <h3><Ikon ad={k.ikon} boyut={18} />{SEVKIYAT_DURUMLARI[k.durum]}<span className="sayac">{gruplar[k.durum].length}</span></h3>
                {gruplar[k.durum].length === 0 && <p className="bos">{k.bos}</p>}
                {gruplar[k.durum].map((s) => (
                  <button key={s.id} className="sevk-kart" onClick={() => git(`sevk-${s.id}`)}>
                    <span className="sk-ust"><b>{s.cariUnvan}</b><span className="kod">{s.no}</span></span>
                    <span className="sk-satir"><Ikon ad="konum" boyut={15} />{[s.ilce, s.il].filter(Boolean).join(', ') || 'Adres yok'}</span>
                    <span className="sk-satir"><Ikon ad="kamyon" boyut={15} />{s.plaka ? `${s.plaka}${s.soforAd ? ` · ${s.soforAd}` : ''}` : 'Araç atanmadı'}</span>
                    <span className="sk-alt">
                      <span>{s.satirSayisi} kalem · {tarih(s.planTarihi)}</span>
                      {s.eDurum ? <EDurumEtiketi d={s.eDurum} /> : s.irsaliyeNo ? <span className="etiket">Kâğıt irsaliye</span> : s.eIrsaliye ? <span className="etiket">e-İrsaliye</span> : null}
                    </span>
                    {s.durum === 'yolda' && <span className="sk-zaman">Çıkış {saatGoster(s.sevkZamani)}</span>}
                    {s.durum === 'teslim_edildi' && <span className="sk-zaman">Teslim {saatGoster(s.teslimZamani)}</span>}
                  </button>
                ))}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function ToplamaListesi() {
  const { api, firmaId } = useBaglam();
  const { veri, hata } = useVeri(() => api.toplamaListesi(firmaId), [firmaId]);
  const [bitti, setBitti] = useState<Record<string, boolean>>({});
  const sevkSayisi = new Set(veri?.flatMap((x) => x.dagilim.map((d) => d.sevkiyatNo))).size;
  return (
    <>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <section className="panel toplama">
          <div className="panel-ust">
            <p className="not">{veri.length ? `${sevkSayisi} sevkiyatın ${veri.length} kalemi, depoda yürüme sırasına (raf/reyon) göre dizildi. Toplanan kalemi işaretleyin.` : 'Toplanmayı bekleyen sevkiyat yok.'}</p>
            {veri.length > 0 && <button onClick={() => print()}><Ikon ad="yazdir" />Yazdır</button>}
          </div>
          {veri.length > 0 && (
            <div className="scroll"><table className="stack">
              <thead><tr><th aria-label="Toplandı" /><th>Raf / reyon</th><th>Ürün</th><th className="s">Toplam</th><th>Dağılım</th></tr></thead>
              <tbody>{veri.map((x) => (
                <tr key={x.urunId} className={bitti[x.urunId] ? 'soluk' : ''}>
                  <td data-l="Toplandı"><input type="checkbox" aria-label={`${x.urunAdi} toplandı`} checked={!!bitti[x.urunId]} onChange={(e) => setBitti((b) => ({ ...b, [x.urunId]: e.target.checked }))} /></td>
                  <td data-l="Raf"><span className="raf">{x.rafReyon || '—'}</span></td>
                  <td data-l="Ürün"><b>{x.urunAdi}</b> <span className="kod">{x.urunKodu}</span></td>
                  <td data-l="Toplam" className="s"><b>{miktar(x.miktar)}</b> {x.birim}</td>
                  <td data-l="Dağılım"><div className="dagilim">{x.dagilim.map((d) => <span key={d.sevkiyatNo} className="etiket">{d.sevkiyatNo} · {d.cari}: {miktar(d.miktar)}</span>)}</div></td>
                </tr>))}</tbody>
            </table></div>
          )}
        </section>
      )}
    </>
  );
}

function Araclar() {
  const { api, firmaId, izin } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [duzenle, setDuzenle] = useState<Arac | 'yeni'>();
  const { veri, hata } = useVeri(() => api.araclar(firmaId), [firmaId, yenile]);
  return (
    <>
      <Durum hata={hata} yukleniyor={!veri} />
      {veri && (
        <section className="panel">
          <div className="panel-ust">
            <p className="not">Araç ve şoför bilgileri irsaliyeye yazılır. e-İrsaliye için şoförün T.C. kimlik numarası gerekir.</p>
            {izin('siparis.yaz') && <button className="ana" onClick={() => setDuzenle('yeni')}><Ikon ad="arti" />Araç ekle</button>}
          </div>
          {veri.length === 0 ? <p className="bos">Henüz araç yok.</p> : (
            <div className="scroll"><table className="stack">
              <thead><tr><th>Plaka</th><th>Araç</th><th>Şoför</th><th className="s">Kapasite</th><th>Durum</th></tr></thead>
              <tbody>{veri.map((a) => (
                <tr key={a.id} className={izin('siparis.yaz') ? 'tik' : ''} onClick={() => izin('siparis.yaz') && setDuzenle(a)}>
                  <td data-l="Plaka"><span className="plaka">{a.plaka}</span></td>
                  <td data-l="Araç">{a.ad ?? '—'}</td>
                  <td data-l="Şoför">{a.soforAd ?? '—'}{a.soforAd && !a.soforTckn && <div className="kod">TCKN eksik</div>}</td>
                  <td data-l="Kapasite" className="s">{a.kapasiteKg ? `${miktar(a.kapasiteKg)} kg` : '—'}</td>
                  <td data-l="Durum">{!a.aktif ? <span className="etiket durum soluk">Pasif</span> : a.yoldaSevkiyat ? <span className="etiket durum turuncu">Yolda</span> : <span className="etiket durum yesil">Müsait</span>}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </section>
      )}
      <AracPenceresi arac={duzenle} kapat={() => setDuzenle(undefined)} kaydedildi={() => setYenile((x) => x + 1)} />
    </>
  );
}

function AracPenceresi({ arac, kapat, kaydedildi }: { arac?: Arac | 'yeni'; kapat: () => void; kaydedildi: () => void }) {
  const { api, firmaId } = useBaglam();
  const a = arac && arac !== 'yeni' ? arac : undefined;
  const [f, setF] = useState({ plaka: '', ad: '', soforAd: '', soforTckn: '', kapasiteKg: '', aktif: true });
  const anahtar = arac === 'yeni' ? 'yeni' : a?.id;
  const son = useRef<string>();
  if (arac && son.current !== anahtar) {
    son.current = anahtar;
    setF({ plaka: a?.plaka ?? '', ad: a?.ad ?? '', soforAd: a?.soforAd ?? '', soforTckn: a?.soforTckn ?? '', kapasiteKg: a?.kapasiteKg ? String(a.kapasiteKg) : '', aktif: a?.aktif ?? true });
  }
  if (!arac && son.current) son.current = undefined;
  const alan = (k: 'plaka' | 'ad' | 'soforAd' | 'soforTckn' | 'kapasiteKg') => ({ id: `arac-${k}`, value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <Pencere baslik={a ? `${a.plaka} aracını düzenle` : 'Yeni araç'} acik={!!arac} kapat={kapat} onKaydet={async () => {
      await api.aracKaydet(firmaId, { plaka: f.plaka, ad: f.ad || undefined, soforAd: f.soforAd || undefined, soforTckn: f.soforTckn || undefined,
        kapasiteKg: f.kapasiteKg ? sayiOku(f.kapasiteKg) : undefined, aktif: f.aktif }, a?.id);
      kaydedildi();
    }}>
      <div className="izgara">
        <label>Plaka<input required placeholder="34 ABC 123" autoCapitalize="characters" {...alan('plaka')} /></label>
        <label>Araç adı<input placeholder="Soğuk zincir kamyonet" {...alan('ad')} /></label>
        <label>Şoför<input {...alan('soforAd')} /></label>
        <label>Şoför T.C. kimlik no<input inputMode="numeric" maxLength={11} pattern="[0-9]{11}" {...alan('soforTckn')} /></label>
        <label>Kapasite (kg)<input inputMode="decimal" {...alan('kapasiteKg')} /></label>
      </div>
      <label className="kutu"><input type="checkbox" checked={f.aktif} onChange={(e) => setF((x) => ({ ...x, aktif: e.target.checked }))} />Araç kullanımda</label>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Sevkiyat detayı

export function SevkiyatDetaySayfasi({ id }: { id: string }) {
  const { api, firmaId, izin, git } = useBaglam();
  const [yenile, setYenile] = useState(0);
  const [mesgul, setMesgul] = useState(false);
  const [islemHata, setIslemHata] = useState<string>();
  const [pencere, setPencere] = useState<'yola' | 'teslim'>();
  const [toplanan, setToplanan] = useState<Record<string, string>>({});
  const [barkod, setBarkod] = useState('');
  const [barkodMesaj, setBarkodMesaj] = useState<{ tur: 'iyi' | 'kotu'; metin: string }>();
  const { veri: s, hata } = useVeri(async () => {
    const d = await api.sevkiyat(firmaId, id);
    setToplanan(Object.fromEntries(d.satirlar.map((x) => [x.id, x.toplanan == null ? '' : String(x.toplanan).replace('.', ',')])));
    return d;
  }, [firmaId, id, yenile]);

  const islem = async (fn: () => Promise<unknown>) => {
    setMesgul(true); setIslemHata(undefined);
    try { await fn(); setYenile((x) => x + 1); } catch (e) { setIslemHata(hataMesaji(e)); } finally { setMesgul(false); }
  };
  const yazabilir = izin('siparis.yaz');
  useKisayollar({ Escape: () => git('sevkiyat') });
  const toplanabilir = s && yazabilir && (s.durum === 'planlandi' || s.durum === 'toplandi');

  const barkodOkut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!s || !barkod.trim()) return;
    const x = s.satirlar.find((y) => y.barkod === barkod.trim() || y.urunKodu.toLocaleUpperCase('tr') === barkod.trim().toLocaleUpperCase('tr'));
    if (!x) {
      setBarkodMesaj({ tur: 'kotu', metin: `${barkod} bu sevkiyatta yok.` });
      olayYay({ tur: 'hata', mesaj: `${barkod} bu sevkiyatta yok.` });
    } else {
      const simdi = sayiOku(toplanan[x.id] || '0') || 0;
      if (simdi + 1 > x.miktar) {
        setBarkodMesaj({ tur: 'kotu', metin: `${x.urunAdi} zaten tamam (${miktar(x.miktar)}).` });
        olayYay({ tur: 'hata', mesaj: `${x.urunAdi} fazla okutuldu.` });
      } else {
        setToplanan((t) => ({ ...t, [x.id]: String(simdi + 1) }));
        setBarkodMesaj({ tur: 'iyi', metin: `${x.urunAdi}: ${miktar(simdi + 1)} / ${miktar(x.miktar)}` });
      }
    }
    setBarkod('');
  };

  const xmlIndir = () => islem(async () => {
    const xml = await api.irsaliyeXml(firmaId, id);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
    a.download = `${s!.irsaliyeNo}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  return (
    <>
      <SayfaSerit ikon="kamyon" baslik={s?.no ?? 'Sevkiyat'} sayi={s && `plan ${tarih(s.planTarihi)} · ${s.depoAdi}`}>
        <button className="sade" onClick={() => git('sevkiyat')}>← Sevkiyat</button>
      </SayfaSerit>
      <Durum hata={hata} yukleniyor={!s && !hata} />
      {s && (
        <ListeDuzeni panel={<>
          <IslemGrubu anahtar="sevkdetay.islem" baslik="İşlemler">
            {toplanabilir && <Islem ikon="toplama" yazi={s.durum === 'planlandi' ? 'Toplamayı bitir' : 'Toplamayı güncelle'} disabled={mesgul} onClick={() => islem(() => api.sevkiyatTopla(firmaId, id,
              s.satirlar.map((x) => ({ satirId: x.id, toplanan: toplanan[x.id] === '' ? x.miktar : sayiOku(toplanan[x.id]) }))))} />}
            {yazabilir && izin('stok.yaz') && s.durum === 'toplandi' && <Islem ikon="kamyon" yazi="Yola çıkar" disabled={mesgul} onClick={() => setPencere('yola')} />}
            {yazabilir && s.durum === 'yolda' && <Islem ikon="onay" yazi="Teslim edildi" disabled={mesgul} onClick={() => setPencere('teslim')} />}
            {yazabilir && (s.eDurum === 'hazir' || s.eDurum === 'hata') && <Islem ikon="gonder" yazi={mesgul ? 'Gönderiliyor…' : 'e-İrsaliye gönder'} disabled={mesgul} onClick={() => islem(() => api.irsaliyeGonder(firmaId, id))} />}
            {yazabilir && s.eDurum === 'gonderildi' && <Islem ikon="yenile" yazi="Durumu sorgula" disabled={mesgul} onClick={() => islem(() => api.irsaliyeDurum(firmaId, id))} />}
            {s.irsaliyeNo && <Islem ikon="indir" yazi="XML indir" disabled={mesgul} onClick={xmlIndir} />}
            {s.irsaliyeNo && <Islem ikon="yazdir" yazi="İrsaliye yazdır" kisayol="Ctrl+P" onClick={() => print()} />}
            <Islem ikon="kapat" yazi="Panoya dön" kisayol="Esc" onClick={() => git('sevkiyat')} />
          </IslemGrubu>
          {yazabilir && (s.durum === 'planlandi' || s.durum === 'toplandi') && <IslemGrubu anahtar="sevkdetay.silme" baslik="Silme işlemleri">
            <Islem ikon="sil" yazi="Sevkiyatı iptal et" tehlike disabled={mesgul} onClick={async () => { if (await onayla(`${s.no} iptal edilsin mi?`, { tehlike: true })) islem(() => api.sevkiyatIptal(firmaId, id)); }} />
          </IslemGrubu>}
          <IslemGrubu anahtar="sevkdetay.yardimci" baslik="Yardımcı işlemler">
            <Islem ikon="siparisler" yazi={`${s.siparisNo} siparişi`} onClick={() => git(`siparis-${s.siparisId}`)} />
            {s.irsaliyeId && <Islem ikon="irsaliye" yazi="İrsaliye" onClick={() => git(`irsaliye-${s.irsaliyeId}`)} />}
            <Islem ikon="toplama" yazi="Toplama listesi" onClick={() => git('sevkiyat-toplama')} />
          </IslemGrubu>
        </>}>
          {islemHata && <div className="hata" role="alert">{islemHata}</div>}
          <SevkiyatAkisi durum={s.durum} />
          {s.eDurum && (
            <div className={`durum-bandi ${E_DURUM[s.eDurum].sinif}`}>
              <EDurumEtiketi d={s.eDurum} />
              <span>{s.entegratorMesaj ?? 'İrsaliye kesildi. Entegratöre gönderilmeyi bekliyor; e-İrsaliye mal yola çıkmadan önce iletilmelidir.'}</span>
              <span className="kod">ETTN {s.ettn}</span>
            </div>
          )}
          <section className="panel irsaliye">
            <div className="fatura-taraflar">
              <div><small>Alıcı</small><b>{s.cariUnvan}</b><span>{s.teslimAdresi ?? 'Adres yok'}{s.il && `, ${[s.ilce, s.il].filter(Boolean).join(' / ')}`}</span></div>
              <div><small>Araç</small><b>{s.plaka ? <span className="plaka">{s.plaka}</span> : 'Atanmadı'}</b><span>{s.soforAd ?? ''}</span></div>
              <div><small>İrsaliye</small><b>{s.irsaliyeId ? <a href={`#irsaliye-${s.irsaliyeId}`}>{s.irsaliyeBelgeNo}</a> : s.irsaliyeNo ?? 'Yola çıkışta kesilir'}</b>
                <span>{s.sevkZamani ? `Çıkış ${saatGoster(s.sevkZamani)}` : s.eIrsaliye ? 'e-İrsaliye' : 'Kâğıt irsaliye'}</span></div>
              {s.teslimZamani && <div><small>Teslim</small><b>{s.teslimAlan}</b><span>{saatGoster(s.teslimZamani)}</span></div>}
            </div>
            {toplanabilir && (
              <form className="barkod-okut" onSubmit={barkodOkut}>
                <label>Barkod okut<input id="sevk-barkod" autoComplete="off" placeholder="Barkodu okutun ya da ürün kodunu yazın, Enter" value={barkod} onChange={(e) => setBarkod(e.target.value)} /></label>
                {barkodMesaj && <span className={barkodMesaj.tur === 'iyi' ? 'iyi' : 'kotu'} role="status">{barkodMesaj.metin}</span>}
              </form>
            )}
            <div className="scroll"><table className="stack veri-izgara sik">
              <thead><tr><th>Raf</th><th>Ürün</th><th className="s">Miktar</th><th className="s">Depoda</th><th>{toplanabilir ? 'Toplanan' : 'Sevk edilen'}</th></tr></thead>
              <tbody>{[...s.satirlar].sort((a, b) => (a.rafReyon ?? '~').localeCompare(b.rafReyon ?? '~', 'tr', { numeric: true })).map((x) => {
                const t = toplanan[x.id] === '' ? null : sayiOku(toplanan[x.id] ?? '');
                const eksik = x.stok < x.miktar && s.durum !== 'yolda' && s.durum !== 'teslim_edildi';
                return (
                  <tr key={x.id}>
                    <td data-l="Raf"><span className="raf">{x.rafReyon || '—'}</span></td>
                    <td data-l="Ürün"><b>{x.urunAdi}</b> <span className="kod">{x.urunKodu}</span></td>
                    <td data-l="Miktar" className="s">{miktar(x.miktar)} {x.birim}</td>
                    <td data-l="Depoda" className={`s ${eksik ? 'kotu' : ''}`}>{miktar(x.stok)}</td>
                    <td data-l={toplanabilir ? 'Toplanan' : 'Sevk edilen'}>
                      {toplanabilir ? (
                        <div className="toplama-hucre">
                          <input aria-label={`${x.urunAdi} toplanan`} id={`topla-${x.id}`} inputMode="decimal" placeholder={miktar(x.miktar)} value={toplanan[x.id] ?? ''}
                            onChange={(e) => setToplanan((v) => ({ ...v, [x.id]: e.target.value }))} />
                          {t != null && t < x.miktar && <small className="kotu">{miktar(x.miktar - t)} eksik</small>}
                          {t != null && t === x.miktar && <Ikon ad="onay" boyut={16} />}
                        </div>
                      ) : <b>{miktar(x.toplanan ?? x.miktar)}</b>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table></div>
            {toplanabilir && <p className="not">Boş bırakılan satır tam toplanmış sayılır. Eksik toplanan miktar sevk edilmez, siparişte açık kalır.</p>}
            {s.aciklama && <p className="not">{s.aciklama}</p>}
          </section>
          <YolaCikisPenceresi s={s} acik={pencere === 'yola'} kapat={() => setPencere(undefined)} tamam={() => setYenile((x) => x + 1)} />
          <TeslimPenceresi s={s} acik={pencere === 'teslim'} kapat={() => setPencere(undefined)} tamam={() => setYenile((x) => x + 1)} />
        </ListeDuzeni>
      )}
    </>
  );
}

function SevkiyatAkisi({ durum }: { durum: SevkiyatDurumu }) {
  if (durum === 'iptal') return <div className="hata">Bu sevkiyat iptal edildi.</div>;
  const adimlar: SevkiyatDurumu[] = ['planlandi', 'toplandi', 'yolda', 'teslim_edildi'];
  const aktif = adimlar.indexOf(durum);
  return (
    <ol className="akis" aria-label="Sevkiyat durumu">
      {adimlar.map((a, i) => <li key={a} className={i < aktif || durum === 'teslim_edildi' ? 'gecti' : i === aktif ? 'simdi' : ''}>
        <span>{i < aktif || durum === 'teslim_edildi' ? <Ikon ad="onay" boyut={16} /> : i + 1}</span>{SEVKIYAT_DURUMLARI[a]}</li>)}
    </ol>
  );
}

function YolaCikisPenceresi({ s, acik, kapat, tamam }: { s: SevkiyatDetay; acik: boolean; kapat: () => void; tamam: () => void }) {
  const { api, firmaId } = useBaglam();
  const { veri: araclar } = useVeri(() => acik ? api.araclar(firmaId) : Promise.resolve([] as Arac[]), [firmaId, acik]);
  const [aracId, setAracId] = useState('');
  const [f, setF] = useState({ plaka: '', soforAd: '', soforTckn: '' });
  const secili = araclar?.find((a) => a.id === (aracId || s.aracId));
  return (
    <Pencere genis baslik={`${s.no} yola çıkıyor`} kaydetYazi="Stoktan düş ve irsaliyeyi kes" acik={acik} kapat={kapat} onKaydet={async () => {
      await api.sevkiyatYolaCikar(firmaId, s.id, { aracId: aracId || undefined, plaka: f.plaka || undefined, soforAd: f.soforAd || undefined, soforTckn: f.soforTckn || undefined });
      tamam();
    }}>
      <p className="not">Toplanan miktarlar {s.depoAdi} deposundan düşülür, siparişin teslim miktarı artar ve irsaliye numarası verilir.
        {s.eIrsaliye ? ' Alıcı e-İrsaliye kullanıyor; şoför adı ve T.C. kimlik numarası zorunlu.' : ' Alıcının e-İrsaliye etiketi yok; kâğıt irsaliye basılır.'}</p>
      <label>Araç
        <select id="yola-arac" value={aracId || s.aracId || ''} onChange={(e) => setAracId(e.target.value)}>
          <option value="">Listede olmayan araç</option>
          {araclar?.filter((a) => a.aktif).map((a) => <option key={a.id} value={a.id}>{a.plaka}{a.ad ? ` · ${a.ad}` : ''}{a.soforAd ? ` · ${a.soforAd}` : ''}</option>)}
        </select>
      </label>
      <div className="izgara">
        <label>Plaka<input id="yola-plaka" placeholder={secili?.plaka ?? '34 ABC 123'} value={f.plaka} onChange={(e) => setF((x) => ({ ...x, plaka: e.target.value }))} required={!secili && !s.plaka} /></label>
        <label>Şoför<input id="yola-sofor" placeholder={secili?.soforAd ?? ''} value={f.soforAd} onChange={(e) => setF((x) => ({ ...x, soforAd: e.target.value }))} /></label>
        <label>Şoför T.C. kimlik no<input id="yola-tckn" inputMode="numeric" maxLength={11} placeholder={secili?.soforTckn ? '•••••••••••' : ''} value={f.soforTckn} onChange={(e) => setF((x) => ({ ...x, soforTckn: e.target.value }))} /></label>
      </div>
      <p className="not">Boş bıraktığınız alanlar seçili aracın kayıtlı bilgisinden alınır.</p>
    </Pencere>
  );
}

function TeslimPenceresi({ s, acik, kapat, tamam }: { s: SevkiyatDetay; acik: boolean; kapat: () => void; tamam: () => void }) {
  const { api, firmaId } = useBaglam();
  const [teslimAlan, setTeslimAlan] = useState('');
  return (
    <Pencere baslik={`${s.no} teslim edildi`} kaydetYazi="Teslimi kaydet" acik={acik} kapat={kapat} onKaydet={async () => {
      await api.sevkiyatTeslim(firmaId, s.id, teslimAlan);
      tamam();
    }}>
      <p className="not">{s.cariUnvan} adresine teslim edilen sevkiyatı kapatır.</p>
      <label>Teslim alan kişi<input id="teslim-alan" required minLength={2} maxLength={100} value={teslimAlan} onChange={(e) => setTeslimAlan(e.target.value)} /></label>
    </Pencere>
  );
}

// ------------------------------------------------------------------ Siparişten planlama

/** Satış siparişi ekranındaki "Sevkiyat planla" penceresi ve siparişin sevkiyat listesi. */
export function SevkiyatPlanPenceresi({ sp, acik, kapat }: { sp: SiparisDetay; acik: boolean; kapat: () => void }) {
  const { api, firmaId, git } = useBaglam();
  const { veri: araclar } = useVeri(() => acik ? api.araclar(firmaId) : Promise.resolve([] as Arac[]), [firmaId, acik]);
  const { veri: acikSevk } = useVeri(() => acik ? api.sevkiyatlar(firmaId, { siparisId: sp.id, durum: 'planlandi,toplandi' }) : Promise.resolve([]), [firmaId, acik, sp.id]);
  const [planTarihi, setPlanTarihi] = useState(bugun());
  const [aracId, setAracId] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [miktarlar, setMiktarlar] = useState<Record<string, string>>({});
  const acikVar = (acikSevk?.length ?? 0) > 0;
  return (
    <Pencere genis baslik={`${sp.no} için sevkiyat planla`} kaydetYazi="Sevkiyatı planla" acik={acik} kapat={kapat} onKaydet={async () => {
      const girilen = Object.entries(miktarlar).filter(([, m]) => m.trim() !== '');
      const sv = await api.sevkiyatPlanla(firmaId, sp.id, { planTarihi, aracId: aracId || undefined, aciklama: aciklama || undefined,
        satirlar: girilen.length ? sp.satirlar.map((x) => ({ satirId: x.id, miktar: miktarlar[x.id]?.trim() ? sayiOku(miktarlar[x.id]) : 0 })) : undefined });
      git(`sevk-${sv.id}`);
    }}>
      <p className="not">Sevkiyat depoda toplama listesine düşer. Stok, araç yola çıktığında düşülür.
        {acikVar && ` Bu siparişin açık sevkiyatı var (${acikSevk!.map((x) => x.no).join(', ')}); oradaki miktarlar yeniden planlanamaz.`}</p>
      <div className="izgara">
        <label>Sevk tarihi<input id="plan-tarih" type="date" required value={planTarihi} onChange={(e) => setPlanTarihi(e.target.value)} /></label>
        <label>Araç
          <select id="plan-arac" value={aracId} onChange={(e) => setAracId(e.target.value)}>
            <option value="">Sonra seçilecek</option>
            {araclar?.filter((a) => a.aktif).map((a) => <option key={a.id} value={a.id}>{a.plaka}{a.soforAd ? ` · ${a.soforAd}` : ''}</option>)}
          </select>
        </label>
      </div>
      <div className="scroll"><table>
        <thead><tr><th>Ürün</th><th className="s">Kalan</th><th>Bu sevkiyat</th></tr></thead>
        <tbody>{sp.satirlar.filter((s) => s.teslimMiktar < s.miktar).map((s) => (
          <tr key={s.id}>
            <td>{s.urunAdi}</td><td className="s">{miktar(s.miktar - s.teslimMiktar)} {s.birim}</td>
            <td><input aria-label={`${s.urunAdi} sevk miktarı`} id={`plan-${s.id}`} inputMode="decimal" placeholder="Kalanın tamamı" value={miktarlar[s.id] ?? ''}
              onChange={(e) => setMiktarlar((x) => ({ ...x, [s.id]: e.target.value }))} /></td>
          </tr>))}</tbody>
      </table></div>
      <label>Not<input id="plan-not" maxLength={500} placeholder="Ör. arka kapıdan teslim, 09:00'dan önce" value={aciklama} onChange={(e) => setAciklama(e.target.value)} /></label>
    </Pencere>
  );
}

export function SiparisSevkiyatlari({ siparisId, yenile }: { siparisId: string; yenile: number }) {
  const { api, firmaId, git } = useBaglam();
  const { veri } = useVeri(() => api.sevkiyatlar(firmaId, { siparisId }), [firmaId, siparisId, yenile]);
  if (!veri?.length) return null;
  return (
    <section className="panel">
      <h3 className="ara-baslik"><Ikon ad="kamyon" boyut={18} /> Sevkiyatlar</h3>
      <div className="scroll"><table className="stack">
        <thead><tr><th>No</th><th>Tarih</th><th>Araç</th><th>İrsaliye</th><th>Durum</th></tr></thead>
        <tbody>{veri.map((s) => (
          <tr key={s.id} className="tik" onClick={() => git(`sevk-${s.id}`)}>
            <td data-l="No" className="kod"><a href={`#sevk-${s.id}`} onClick={(e) => e.stopPropagation()}>{s.no}</a></td>
            <td data-l="Tarih">{tarih(s.planTarihi)}</td>
            <td data-l="Araç">{s.plaka ?? '—'}</td>
            <td data-l="İrsaliye" className="kod">{s.irsaliyeBelgeNo ?? s.irsaliyeNo ?? '—'}</td>
            <td data-l="Durum"><SevkiyatDurumEtiketi durum={s.durum} /></td>
          </tr>))}</tbody>
      </table></div>
    </section>
  );
}
