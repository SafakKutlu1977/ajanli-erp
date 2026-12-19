import { useState } from 'react';
import { HEDEF_ALANLAR, otomatikEsle, sadelestir, type AktarimSonucu, type AktarimTuru, type HamSatir } from '@erp/ortak';
import { useBaglam } from '../baglam';
import { Baslik, Durum, hataMesaji, useVeri } from '../bilesenler/ortak';
import { dosyaIndir, XLSX_TURU } from '../bilesenler/xlsxYaz';
import { ORNEK_ADI, SABLON_ADI, ornekXlsx, sablonXlsx } from './aktarimOrnekleri';

export interface Dosya { ad: string; sutunlar: string[]; satirlar: Record<string, unknown>[] }

/** Excel (.xlsx) veya CSV dosyasını başlık satırı + veri satırları olarak okur. */
export async function dosyaOku(f: File): Promise<Dosya> {
  const ad = f.name;
  let tablo: unknown[][];
  if (/\.xlsx$/i.test(ad)) {
    const { default: readXlsxFile } = await import('read-excel-file');
    tablo = (await readXlsxFile(f)) as unknown[][];
  } else if (/\.(csv|txt)$/i.test(ad)) {
    const { default: Papa } = await import('papaparse');
    const metin = await f.text();
    tablo = Papa.parse<unknown[]>(metin, { skipEmptyLines: true }).data;
  } else {
    throw new Error('Yalnızca .xlsx ve .csv dosyaları okunabilir. Eski .xls dosyasını Excel\'de .xlsx olarak kaydedin.');
  }
  const baslikIndeksi = tablo.findIndex((r) => r.filter((h) => String(h ?? '').trim()).length >= 2);
  if (baslikIndeksi < 0) throw new Error('Dosyada başlık satırı bulunamadı.');
  const sutunlar = tablo[baslikIndeksi].map((h, i) => String(h ?? '').trim() || `Sütun ${i + 1}`);
  const satirlar = tablo.slice(baslikIndeksi + 1).map((r) => Object.fromEntries(sutunlar.map((s, i) => [s, r[i]])));
  return { ad, sutunlar, satirlar };
}

// Önizlemede dosya yüklemeden denemek için Logo / Mikro dışa aktarımına benzeyen örnekler.
const ORNEK_HESAP_SUTUNLARI = ['Aktif', 'Kodu', 'Adı', 'Bakiye Türü', 'Aciklama'];
const ORNEK: Record<AktarimTuru, Dosya> = {
  cari: {
    ad: 'logo-cari-listesi.xlsx (örnek)',
    sutunlar: ['Cari Kodu', 'Cari Adı/Ünvanı', 'Cari Tipi', 'Vergi No', 'Vergi Dairesi', 'Telefon 1', 'Bakiye'],
    satirlar: [
      ['120.01.001', 'Moda Kafe Gıda Ltd. Şti.', 'Alıcı', '6110012345', 'Kadıköy', '0216 555 21 21', '4.250,00'],
      ['120.01.002', 'Yeldeğirmeni Pastanesi', 'Alıcı', '', '', '0216 555 22 22', '1.180,50'],
      ['320.01.001', 'Ege Sebze Meyve Toptan', 'Satıcı', '3330098765', 'Bornova', '0232 555 30 30', '-7.940,00'],
      ['320.01.002', 'Marmara Ambalaj San.', 'Satıcı', '12345', 'Gebze', '', '-2.300,00'],
      ['320.01.003', 'Kuzey İçecek Dağıtım', 'Toptancı', '4567890123', 'Ümraniye', '', ''],
      ['120.01.001', 'Moda Kafe (mükerrer)', 'Alıcı', '', '', '', ''],
    ].map((r) => Object.fromEntries(['Cari Kodu', 'Cari Adı/Ünvanı', 'Cari Tipi', 'Vergi No', 'Vergi Dairesi', 'Telefon 1', 'Bakiye'].map((s, i) => [s, r[i]]))),
  },
  hesap: {
    ad: 'hesap-plani.xlsx (örnek)',
    sutunlar: ORNEK_HESAP_SUTUNLARI,
    satirlar: [
      ['Seçili', '', 'ÖRNEK FİRMA', 'Serbest', ''],
      ['Seçili', '100', 'KASA HESABI', 'Borclu', ''],
      ['Seçili', '100.01', 'MERKEZ KASA HESABI', 'Borclu', ''],
      ['Seçili', '100.01.001', 'MERKEZ TL KASA', 'Borclu', ''],
      ['Seçili', '120', 'ALICILAR', 'Borclu', ''],
      ['Seçili', '120.01', 'YURT İÇİ MÜŞTERİLER', 'Borclu', ''],
      ['Seçili', '120.01.0001', 'A SANAYİ TİCARET LTD. ŞTİ.', 'Borclu', ''],
      ['Seçili', '320.01.0001', 'B MARKETÇİLİK A.Ş.', 'Alacakli', 'Üst hesabı (320, 320.01) dosyada yok'],
      ['Seçili', '391.01.020', 'HESAPLANAN KDV %20', 'Alacaklı', ''],
      ['Seçili', '600.03.20', '%20 KDV\'Lİ TİCARİ MAL SATIŞLARI', 'Alacakli', ''],
    ].map((r) => Object.fromEntries(ORNEK_HESAP_SUTUNLARI.map((s, i) => [s, r[i]]))),
  },
  urun: {
    ad: 'mikro-stok-listesi.xlsx (örnek)',
    sutunlar: ['STOK KODU', 'STOK İSMİ', 'BİRİM', 'KDV %', 'MİN. STOK', 'MİKTAR', 'ALIŞ FİYATI'],
    satirlar: [
      ['SOS-001', 'Burger sosu 1 kg', 'KG', '1', '10', '24', '185,00'],
      ['SOS-002', 'Acı sos', 'Şişe', '1', '5', '12', '64,90'],
      ['ICE-001', 'Kola 330 ml', 'Adet', '20', '48', '240', '17,25'],
      ['ICE-002', 'Ayran 300 ml', 'Adet', '1', '48', '96', '11,40'],
      ['HAM-001', 'Burger köftesi (merkezde var)', 'Adet', '1', '', '', ''],
      ['TEM-001', 'Yüzey temizleyici', 'Lt', '18', '', '6', '95'],
    ].map((r) => Object.fromEntries(['STOK KODU', 'STOK İSMİ', 'BİRİM', 'KDV %', 'MİN. STOK', 'MİKTAR', 'ALIŞ FİYATI'].map((s, i) => [s, r[i]]))),
  },
};

const sablonAnahtari = (tur: AktarimTuru, sutunlar: string[]) => `erp.aktarim.${tur}.${sutunlar.map(sadelestir).join('|')}`;
function sablonOku(tur: AktarimTuru, sutunlar: string[]): Record<string, string> | undefined {
  try { const s = localStorage.getItem(sablonAnahtari(tur, sutunlar)); return s ? JSON.parse(s) : undefined; } catch { return undefined; }
}
function sablonYaz(tur: AktarimTuru, sutunlar: string[], esleme: Record<string, string>) {
  try { localStorage.setItem(sablonAnahtari(tur, sutunlar), JSON.stringify(esleme)); } catch { /* yok say */ }
}

export function Aktarim() {
  const { api, firmaId, izin, git } = useBaglam();
  const ilkTur = (): AktarimTuru => {
    const h = location.hash.replace(/^#/, '');
    if (h === 'aktarim-hesap' && izin('muhasebe.yaz')) return 'hesap';
    return izin('cari.yaz') ? 'cari' : izin('stok.yaz') ? 'urun' : 'hesap';
  };
  const [tur, setTur] = useState<AktarimTuru>(ilkTur);
  const TUR_ADI: Record<AktarimTuru, { sablon: string; ornek: string; hedef: string; git: string }> = {
    cari: { sablon: 'cari', ornek: 'Logo cari', hedef: 'Carilere', git: 'cariler' },
    urun: { sablon: 'stok', ornek: 'Mikro stok', hedef: 'Stok kartlarına', git: 'stokkartlari' },
    hesap: { sablon: 'hesap planı', ornek: 'hesap planı', hedef: 'Hesap planına', git: 'muhhesaplar' },
  };
  const [dosya, setDosya] = useState<Dosya>();
  const [esleme, setEsleme] = useState<Record<string, string>>({});
  const [sablondan, setSablondan] = useState(false);
  const [depoId, setDepoId] = useState('');
  const [sonuc, setSonuc] = useState<AktarimSonucu>();
  const [hata, setHata] = useState<string>();
  const [mesgul, setMesgul] = useState(false);
  const depolar = useVeri(() => (izin('stok.oku') ? api.depolar(firmaId) : Promise.resolve([])), [firmaId]);
  const alanlar = HEDEF_ALANLAR[tur];

  function yukle(d: Dosya, t = tur) {
    const kayitli = sablonOku(t, d.sutunlar);
    setDosya(d); setSonuc(undefined); setHata(undefined);
    setEsleme(kayitli ?? otomatikEsle(t, d.sutunlar)); setSablondan(!!kayitli);
    if (!depoId && depolar.veri?.[0]) setDepoId(depolar.veri[0].id);
  }
  async function indir(ad: string, veri: Uint8Array) {
    try { await dosyaIndir(ad, veri, XLSX_TURU); } catch (x) { setHata(hataMesaji(x)); }
  }
  const eslenmis = (): HamSatir[] => dosya!.satirlar.map((r) => Object.fromEntries(Object.entries(esleme).filter(([, s]) => s).map(([a, s]) => [a, r[s]])));
  const eksikZorunlu = alanlar.filter((a) => a.zorunlu && !esleme[a.ad]);

  async function calistir(kaydet: boolean) {
    setMesgul(true); setHata(undefined);
    try {
      const r = await api.aktar(firmaId, tur, { satirlar: eslenmis(), kaydet, depoId: depoId || undefined, kaynak: dosya!.ad });
      setSonuc(r);
      if (kaydet && r.kaydedildi) sablonYaz(tur, dosya!.sutunlar, esleme);
    } catch (e) { setHata(hataMesaji(e)); } finally { setMesgul(false); }
  }

  return (
    <>
      <Baslik ikon="aktarim" baslik="Veri aktarımı" aciklama="Logo, Mikro, Netsis veya Excel'den cari ve ürün listelerini içeri alın. Önce önizleme yapılır, onaylamadan hiçbir şey kaydedilmez." />

      <section className="panel adim">
        <h2>1. Ne aktarılacak?</h2>
        <div className="secenekler">
          {izin('cari.yaz') && <label className="kutu"><input type="radio" name="tur" id="tur-cari" checked={tur === 'cari'} onChange={() => { setTur('cari'); setDosya(undefined); setSonuc(undefined); }} /> Cariler ve açılış bakiyeleri</label>}
          {izin('stok.yaz') && <label className="kutu"><input type="radio" name="tur" id="tur-urun" checked={tur === 'urun'} onChange={() => { setTur('urun'); setDosya(undefined); setSonuc(undefined); }} /> Stok kartları ve açılış stoğu</label>}
          {izin('muhasebe.yaz') && <label className="kutu"><input type="radio" name="tur" id="tur-hesap" checked={tur === 'hesap'} onChange={() => { setTur('hesap'); setDosya(undefined); setSonuc(undefined); }} /> Muhasebe hesap planı</label>}
        </div>
        <div className="filtre">
          <label>Dosya (.xlsx veya .csv)
            <input type="file" id="aktarim-dosya" accept=".xlsx,.csv,.txt" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { yukle(await dosyaOku(f)); } catch (x) { setHata(hataMesaji(x)); }
            }} />
          </label>
          <div><button type="button" onClick={() => yukle(ORNEK[tur])}>Örnek {TUR_ADI[tur].ornek} dosyasıyla dene</button></div>
        </div>
        <div className="ornek-dosyalar">
          <span className="ipucu">Örnek Excel dosyaları:</span>
          <button type="button" id="sablon-indir" onClick={() => indir(SABLON_ADI[tur], sablonXlsx(tur))}>
            ⬇ Dawn {TUR_ADI[tur].sablon} şablonu (.xlsx)
          </button>
          <button type="button" id="ornek-indir" onClick={() => indir(ORNEK_ADI[tur], ornekXlsx(tur, { sutunlar: ORNEK[tur].sutunlar, satirlar: ORNEK[tur].satirlar.map((r) => ORNEK[tur].sutunlar.map((s) => r[s] as string)) }))}>
            ⬇ {TUR_ADI[tur].ornek} örneği (.xlsx)
          </button>
          <small className="ipucu">Şablonu indirip kendi kayıtlarınızla doldurun, sonra yukarıdan yükleyin. Sütunlar otomatik eşleşir; ikinci sayfada her sütunun açıklaması var.</small>
        </div>
        {hata && !dosya && <div className="hata" role="alert">{hata}</div>}
      </section>

      {dosya && (
        <section className="panel adim">
          <h2>2. Sütunları eşleştir</h2>
          <p className="not">{dosya.ad}: {dosya.satirlar.length} satır, {dosya.sutunlar.length} sütun.{' '}
            {sablondan ? 'Bu dosya düzeni için daha önce kaydettiğiniz eşleştirme uygulandı.' : 'Sütun başlıklarına göre otomatik eşleştirildi; kontrol edin.'}</p>
          <div className="esleme">
            {alanlar.map((a) => (
              <label key={a.ad}>{a.baslik}{a.zorunlu && ' *'}
                <select id={`esle-${a.ad}`} value={esleme[a.ad] ?? ''} onChange={(e) => { setEsleme({ ...esleme, [a.ad]: e.target.value }); setSonuc(undefined); }}>
                  <option value="">Aktarma</option>
                  {dosya.sutunlar.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                {esleme[a.ad] && <small className="not">ör. {String(dosya.satirlar.find((r) => r[esleme[a.ad]] != null && r[esleme[a.ad]] !== '')?.[esleme[a.ad]] ?? '')}</small>}
              </label>
            ))}
          </div>
          {tur === 'urun' && esleme.miktar && (
            <div className="filtre"><label>Açılış stoğu hangi depoya girilsin?
              <select id="aktarim-depo" value={depoId} onChange={(e) => setDepoId(e.target.value)}>
                {depolar.veri?.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
              </select></label></div>
          )}
          {eksikZorunlu.length > 0 && <div className="hata">Zorunlu alanlar eşleşmedi: {eksikZorunlu.map((a) => a.baslik).join(', ')}</div>}
          <div className="dugmeler"><button className="ana" disabled={mesgul || eksikZorunlu.length > 0} onClick={() => calistir(false)}>{mesgul ? 'Kontrol ediliyor…' : 'Önizle ve kontrol et'}</button></div>
        </section>
      )}

      {dosya && sonuc && (
        <section className="panel adim">
          <h2>3. {sonuc.kaydedildi ? 'Aktarım tamamlandı' : 'Kontrol sonucu'}</h2>
          <div className="rakamlar">
            <div><b className="arti">{sonuc.eklenecek}</b><span>{sonuc.kaydedildi ? 'Kayıt eklendi' : 'Eklenecek kayıt'}</span></div>
            <div><b>{sonuc.atlanacak}</b><span>Sistemde zaten var, atlanacak</span></div>
            <div className={sonuc.hatali ? 'uyari' : ''}><b>{sonuc.hatali}</b><span>Hatalı satır, aktarılmayacak</span></div>
          </div>
          {sonuc.hatalar.length > 0 && (
            <div className="scroll"><table>
              <thead><tr><th>Satır</th><th>Kod</th><th>Sorun</th></tr></thead>
              <tbody>{sonuc.hatalar.map((h) => (
                <tr key={h.satir}><td>{h.satir}</td><td className="kod">{String(dosya.satirlar[h.satir - 1]?.[esleme.kod] ?? '')}</td><td className="eksi">{h.mesajlar.join('; ')}</td></tr>
              ))}</tbody>
            </table></div>
          )}
          {sonuc.atlananlar.length > 0 && <p className="not">Atlanan kodlar: {sonuc.atlananlar.map((a) => a.kod).join(', ')}</p>}
          {hata && <div className="hata" role="alert">{hata}</div>}
          <div className="dugmeler">
            {!sonuc.kaydedildi && <button className="ana" disabled={mesgul || sonuc.eklenecek === 0} onClick={() => calistir(true)}>
              {mesgul ? 'Aktarılıyor…' : `${sonuc.eklenecek} kaydı aktar`}</button>}
            {sonuc.kaydedildi && <button className="ana" onClick={() => git(TUR_ADI[tur].git)}>{TUR_ADI[tur].hedef} git</button>}
            {sonuc.kaydedildi && <button onClick={() => { setDosya(undefined); setSonuc(undefined); }}>Yeni aktarım</button>}
          </div>
        </section>
      )}
      <Durum hata={depolar.hata} yukleniyor={false} />
    </>
  );
}
