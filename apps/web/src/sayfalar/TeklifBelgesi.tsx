import { useEffect, useRef, useState } from 'react';
import { LOGO_AZAMI, VARSAYILAN_BELGE_RENGI, belgeAyarHatasi, teklifBelgeHtml, type BelgeAyarlari, type TeklifBelgesi, type TeklifFirmasi } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Ikon } from '../bilesenler/Ikon';
import { Pencere, hataMesaji, useVeri } from '../bilesenler/ortak';

const RENKLER = ['#e8730c', '#d8441d', '#c2185b', '#6a3fb5', '#1f6feb', '#0f8b8d', '#2e7d32', '#26221d'];

/**
 * Teklifin A4 PDF önizlemesi: tam ekran, sayfa görünümü. "PDF olarak kaydet" tarayıcının yazdırma
 * penceresini açar (hedef: PDF olarak kaydet); dosya adı teklif numarası ve cari adıdır.
 */
export function TeklifPdfOnizleme({ belge, firma, hazirlayan, durum, kapat, tasarim }: {
  belge: TeklifBelgesi; firma: TeklifFirmasi; hazirlayan?: string | null; durum?: string | null; kapat: () => void; tasarim?: () => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const html = teklifBelgeHtml(belge, firma, { hazirlayan, durum });
  const [uyari, setUyari] = useState<string>();
  useEffect(() => {
    const tus = (e: KeyboardEvent) => { if (e.key === 'Escape') kapat(); };
    addEventListener('keydown', tus);
    return () => removeEventListener('keydown', tus);
  }, [kapat]);
  const yazdir = () => {
    const w = ref.current?.contentWindow;
    try {
      if (!w) throw new Error();
      w.focus(); w.print();
    } catch {
      setUyari('Bu görünümde yazdırma penceresi açılamadı. Programın kendi sürümünde "PDF olarak kaydet" doğrudan çalışır.');
    }
  };
  return (
    <div className="pdf-onizleme" role="dialog" aria-modal="true" aria-label={`${belge.no} PDF önizlemesi`}>
      <div className="pdf-arac">
        <b><Ikon ad="teklif" />{belge.no} · {belge.cariUnvan}</b>
        <span className="pdf-ipucu">Yazdırma penceresinde hedef olarak <b>PDF olarak kaydet</b>'i seçin.</span>
        {tasarim && <button onClick={tasarim}><Ikon ad="ayarlar" />Logo ve tasarım</button>}
        <button className="ana" id="pdf-kaydet" onClick={yazdir}><Ikon ad="indir" />PDF olarak kaydet</button>
        <button onClick={yazdir}><Ikon ad="yazdir" />Yazdır</button>
        <button className="sade" aria-label="Kapat" onClick={kapat}><Ikon ad="kapat" /></button>
      </div>
      {uyari && <div className="uyari-kutu" role="alert"><Ikon ad="uyari" />{uyari}</div>}
      <iframe ref={ref} title="Teklif PDF" srcDoc={html} />
    </div>
  );
}

/** Seçilen görseli en fazla 640×220 piksele küçültüp PNG (gerekirse JPEG) data URL'ye çevirir. */
async function logoHazirla(dosya: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(dosya.type)) throw new Error('PNG, JPEG, WEBP ya da SVG dosyası seçin.');
  if (dosya.size > 5_000_000) throw new Error('Dosya 5 MB\'tan büyük olmamalı.');
  const url = URL.createObjectURL(dosya);
  try {
    const img = await new Promise<HTMLImageElement>((tamam, red) => {
      const i = new Image(); i.onload = () => tamam(i); i.onerror = () => red(new Error('Görsel okunamadı.')); i.src = url;
    });
    const oran = Math.min(1, 640 / (img.naturalWidth || 640), 220 / (img.naturalHeight || 220));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((img.naturalWidth || 640) * oran)); c.height = Math.max(1, Math.round((img.naturalHeight || 220) * oran));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    let sonuc = c.toDataURL('image/png');
    if (sonuc.length > LOGO_AZAMI) sonuc = c.toDataURL('image/webp', 0.9);
    if (sonuc.length > LOGO_AZAMI || !sonuc.startsWith('data:image/webp') && !sonuc.startsWith('data:image/png')) sonuc = c.toDataURL('image/jpeg', 0.85);
    if (sonuc.length > LOGO_AZAMI) throw new Error('Logo küçültüldükten sonra da çok büyük kaldı.');
    return sonuc;
  } finally { URL.revokeObjectURL(url); }
}

const BOS: BelgeAyarlari = { logo: null, telefon: null, eposta: null, web: null, belgeRengi: null, teklifKosullari: null, iban: null };

/** Firma logosu, iletişim bilgileri, belge rengi ve standart teklif koşulları. */
export function BelgeAyarPenceresi({ acik, kapat, kaydedildi }: { acik: boolean; kapat: () => void; kaydedildi?: () => void }) {
  const { api, firmaId, ben, izin } = useBaglam();
  const v = useVeri(() => (acik ? api.belgeAyarlari(firmaId) : Promise.resolve(undefined)), [firmaId, acik]);
  const [a, setA] = useState<BelgeAyarlari>(BOS);
  const [logoHata, setLogoHata] = useState<string>();
  useEffect(() => { if (v.veri) setA({ ...BOS, ...v.veri }); }, [v.veri]);
  const yaz = (x: Partial<BelgeAyarlari>) => setA((o) => ({ ...o, ...x }));
  const unvan = ben.firmalar.find((f) => f.id === firmaId)?.unvan ?? '';
  const renk = a.belgeRengi || VARSAYILAN_BELGE_RENGI;
  const yazabilir = izin('fatura.yaz');
  return (
    <Pencere genis baslik="Logo ve teklif tasarımı" acik={acik} kapat={kapat} kaydetYazi="Kaydet" onKaydet={async () => {
      if (!yazabilir) throw new Error('Bu ayarları değiştirme yetkiniz yok.');
      const h = belgeAyarHatasi(a);
      if (h) throw new Error(h);
      await api.belgeAyarlariKaydet(firmaId, a);
      kaydedildi?.();
    }}>
      {v.hata && <div className="hata">{v.hata}</div>}
      <div className="belge-ayar">
        <div className="belge-onizleme" style={{ borderColor: renk }}>
          <div className="bo-firma">
            {a.logo ? <img src={a.logo} alt="Firma logosu" /> : <div className="bo-logo-yok">Logo</div>}
            <div><b>{unvan}</b><small>{[a.telefon, a.eposta, a.web].filter(Boolean).join(' · ') || 'Telefon · e-posta · web'}</small></div>
          </div>
          <div className="bo-baslik" style={{ color: renk }}>FİYAT TEKLİFİ</div>
        </div>
        <fieldset disabled={!yazabilir}>
          <legend>Logo</legend>
          <div className="logo-sec">
            <label className="dugme"><Ikon ad="indir" />{a.logo ? 'Logoyu değiştir' : 'Logo yükle'}
              <input id="logo-dosya" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={async (e) => {
                const d = e.target.files?.[0]; e.target.value = '';
                if (!d) return;
                setLogoHata(undefined);
                try { yaz({ logo: await logoHazirla(d) }); } catch (x) { setLogoHata(hataMesaji(x)); }
              }} /></label>
            {a.logo && <button type="button" className="sade" onClick={() => yaz({ logo: null })}><Ikon ad="sil" />Logoyu kaldır</button>}
          </div>
          <p className="ipucu">PNG, JPEG, WEBP ya da SVG. Şeffaf arka planlı yatay logo en iyi sonucu verir; görsel otomatik küçültülür.</p>
          {logoHata && <div className="hata" role="alert">{logoHata}</div>}
        </fieldset>
        <fieldset disabled={!yazabilir}>
          <legend>Vurgu rengi</legend>
          <div className="renkler">
            {RENKLER.map((r) => <button type="button" key={r} className={renk.toLowerCase() === r ? 'secili' : ''} style={{ background: r }} aria-label={`Renk ${r}`} onClick={() => yaz({ belgeRengi: r })} />)}
            <input type="color" aria-label="Özel renk" value={renk} onChange={(e) => yaz({ belgeRengi: e.target.value })} />
          </div>
        </fieldset>
        <fieldset disabled={!yazabilir} className="iki-sutun">
          <legend>Belgede görünen iletişim</legend>
          <label>Telefon<input id="ba-tel" maxLength={40} value={a.telefon ?? ''} onChange={(e) => yaz({ telefon: e.target.value })} /></label>
          <label>E-posta<input id="ba-eposta" type="email" maxLength={254} value={a.eposta ?? ''} onChange={(e) => yaz({ eposta: e.target.value })} /></label>
          <label>Web adresi<input maxLength={200} value={a.web ?? ''} onChange={(e) => yaz({ web: e.target.value })} /></label>
          <label>IBAN<input maxLength={40} value={a.iban ?? ''} placeholder="TR.." onChange={(e) => yaz({ iban: e.target.value })} /></label>
        </fieldset>
        <fieldset disabled={!yazabilir}>
          <legend>Standart teklif koşulları</legend>
          <textarea id="ba-kosul" rows={4} maxLength={2000} value={a.teklifKosullari ?? ''} placeholder="Ör. Ödeme 30 gün vadelidir. Nakliye alıcıya aittir."
            onChange={(e) => yaz({ teklifKosullari: e.target.value })} />
          <p className="ipucu">Her teklifin altında, teklifin kendi notundan sonra yazılır.</p>
        </fieldset>
        {!yazabilir && <p className="ipucu">Bu ayarları yalnızca fatura yazma yetkisi olan kullanıcılar değiştirebilir.</p>}
      </div>
    </Pencere>
  );
}
