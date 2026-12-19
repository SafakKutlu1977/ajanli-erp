/**
 * Önizleme (tarayıcı) için insan kaynakları: sunucudaki İK rotalarının aynısı.
 * Hesaplar @erp/ortak ik.ts'den gelir; burada yalnızca veri okunur/yazılır.
 */
import {
  IK_TANIM_TURLERI, VARSAYILAN_IK_AYARI, VARSAYILAN_IK_TANIMLARI, aktarimdanBordro, bordroAktarimSatiriDogrula, bordroSatirGirdisi,
  bordroSatirGirdisiHatasi, bordroToplami, donemBasi, donemGecerliMi, donemSonu, ikAyariHatasi, ikFisNo, ikTanimEkiniDogrula, izinDurumu,
  izinGunuSay, pdksHesapla, personelBordrosu, personelHatasi, resmiTatiller, saatGecerliMi,
  type BordroSatirGirdisi, type BordroSonucu, type IkAyari, type IkFisTuru, type IkTanimEk, type IkTanimTuru, type PersonelBordroBilgisi, type ResmiTatil, type VardiyaEk,
} from '@erp/ortak';
import type {
  BordroDetay, BordroDurumu, BordroOzeti, Egitim, EgitimGirdisi, IkApi, IkFisKaydi, IkTanim, Izin, IzinGirdisi, PdksGirdisi, PdksKaydi, Personel, PersonelGirdisi,
} from './ikTipler';

interface DTanim { id: string; firmaId: string; tur: IkTanimTuru; kod: string; ad: string; ek: IkTanimEk; aktif: boolean }
type DPersonel = PersonelGirdisi & { id: string; firmaId: string };
type DIzin = IzinGirdisi & { id: string; firmaId: string; gun: number };
interface DTatil { id: string; firmaId: string; tarih: string; ad: string; yarim: boolean }
type DPdks = PdksGirdisi & { id: string; firmaId: string; kaynak: 'elle' | 'cihaz' | 'aktarim' };
interface DSatir { id: string; personelId: string; girdi: BordroSatirGirdisi; elle: boolean; sonuc: BordroSonucu }
interface DBordro { id: string; firmaId: string; donem: string; durum: BordroDurumu; kaynak: 'hesap' | 'aktarim'; kaynakProgram: string | null; aciklama: string | null; satirlar: DSatir[] }
export interface DIkFis { id: string; firmaId: string; bordroId: string; tur: IkFisTuru; sira: number; no: string; tarih: string; tutar: number; odemeHesabi: 'banka' | 'kasa' | null; aciklama: string | null }
type DEgitim = Omit<EgitimGirdisi, 'katilimcilar'> & { id: string; firmaId: string; katilimcilar: EgitimGirdisi['katilimcilar'] };

export interface IkDurumu {
  ikTanimlar?: DTanim[]; ikAyar?: Record<string, IkAyari>; personeller?: DPersonel[]; ikIzinler?: DIzin[]; ikTatiller?: DTatil[];
  ikPdks?: DPdks[]; ikBordrolar?: DBordro[]; ikFisler?: DIkFis[]; ikEgitimler?: DEgitim[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface IkYardimcilari {
  d: () => IkDurumu & Record<string, any>;
  yeniId: () => string;
  hata: (durum: number, kod: string, mesaj: string) => Error;
  izin: (firmaId: string, i: string) => void;
  bekle: <T>(v: T) => Promise<T>;
  kaydet: () => void;
  bugun: () => string;
  otomatikMuhasebe: (firmaId: string, id: string) => void;
  muhasebeFisSil: (firmaId: string, id: string) => void;
}

const yuvarla = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function ikDemo(y: IkYardimcilari): { api: IkApi; kur: () => boolean; bordroToplamlari: (fisId: string) => { fis: DIkFis; donem: string; satirlar: BordroSonucu[] } | undefined } {
  const { yeniId, hata, izin, bekle, kaydet } = y;
  const d = () => y.d();
  const tanimlar = (firmaId: string) => {
    const t = (d().ikTanimlar ??= []);
    if (!t.some((x) => x.firmaId === firmaId)) for (const v of VARSAYILAN_IK_TANIMLARI) t.push({ id: yeniId(), firmaId, tur: v.tur, kod: v.kod, ad: v.ad, ek: v.ek ?? {}, aktif: true });
    return t.filter((x) => x.firmaId === firmaId);
  };
  const tanim = (id: string | null | undefined) => (id ? (d().ikTanimlar ?? []).find((t) => t.id === id) : undefined);
  const personeller = (firmaId: string) => (d().personeller ??= []).filter((p) => p.firmaId === firmaId);
  const ayar = (firmaId: string): IkAyari => structuredClone(d().ikAyar?.[firmaId] ?? VARSAYILAN_IK_AYARI);
  const tanimDogrula = (firmaId: string, id: string | null | undefined, tur: IkTanimTuru, ne: string) => {
    if (id && !tanimlar(firmaId).some((t) => t.id === id && t.tur === tur)) throw hata(400, 'gecersiz_girdi', `${ne} bulunamadı.`);
  };
  const tatiller = (firmaId: string, bas: string, bit: string): ResmiTatil[] => {
    const r = (d().ikTatiller ?? []).filter((t) => t.firmaId === firmaId && t.tarih >= bas && t.tarih <= bit);
    const yillar = new Set(r.map((t) => t.tarih.slice(0, 4)));
    const ek: ResmiTatil[] = [];
    for (let yl = Number(bas.slice(0, 4)); yl <= Number(bit.slice(0, 4)); yl++) if (!yillar.has(String(yl))) ek.push(...resmiTatiller(yl));
    return [...r, ...ek];
  };

  const personelGorunum = (p: DPersonel): Personel => {
    const yon = p.yoneticiId ? (d().personeller ?? []).find((x) => x.id === p.yoneticiId) : undefined;
    return {
      ...structuredClone(p), adSoyad: `${p.ad} ${p.soyad}`, sube: (d().subeler ?? []).find((s: any) => s.id === p.subeId)?.ad ?? null,
      departman: tanim(p.departmanId)?.ad ?? null, unvan: tanim(p.unvanId)?.ad ?? null, bolum: tanim(p.bolumId)?.ad ?? null, vardiya: tanim(p.vardiyaId)?.ad ?? null,
      yonetici: yon ? `${yon.ad} ${yon.soyad}` : null, aktif: !p.cikisTarihi || p.cikisTarihi >= y.bugun(),
    };
  };
  const personelBul = (firmaId: string, id: string) => {
    const p = personeller(firmaId).find((x) => x.id === id);
    if (!p) throw hata(404, 'bulunamadi', 'Personel bulunamadı.');
    return p;
  };
  const izinGorunum = (i: DIzin): Izin => {
    const p = (d().personeller ?? []).find((x) => x.id === i.personelId)!;
    const t = tanim(i.izinTuruId);
    return { ...structuredClone(i), personelKod: p.kod, adSoyad: `${p.ad} ${p.soyad}`, departman: tanim(p.departmanId)?.ad ?? null,
      izinTuru: t?.ad ?? '', ucretli: t?.ek.ucretli !== false, yillik: !!t?.ek.yillik, aciklama: i.aciklama ?? null };
  };
  const pdksGorunum = (k: DPdks): PdksKaydi => {
    const p = (d().personeller ?? []).find((x) => x.id === k.personelId)!;
    const v = tanim(k.vardiyaId) ?? tanim(p.vardiyaId);
    return { ...structuredClone(k), vardiyaId: k.vardiyaId ?? null, aciklama: k.aciklama ?? null, personelKod: p.kod, adSoyad: `${p.ad} ${p.soyad}`,
      vardiya: v?.ad ?? null, ...pdksHesapla(k.giris, k.cikis, (v?.ek as VardiyaEk) ?? null) };
  };

  // ---------------------------------------------------------- Bordro
  const bordrolar = (firmaId: string) => (d().ikBordrolar ??= []).filter((b) => b.firmaId === firmaId);
  const fisler = (firmaId: string) => (d().ikFisler ??= []).filter((f) => f.firmaId === firmaId);
  const fisGorunum = (f: DIkFis): IkFisKaydi => {
    const b = (d().ikBordrolar ?? []).find((x) => x.id === f.bordroId)!;
    const m = (d().muhFisler ?? []).find((x: any) => x.firmaId === f.firmaId && x.kaynakTur === 'ik' && x.kaynakId === f.id);
    return { id: f.id, bordroId: f.bordroId, donem: b.donem, tur: f.tur, no: f.no, tarih: f.tarih, tutar: f.tutar, odemeHesabi: f.odemeHesabi,
      aciklama: f.aciklama, muhasebeFisId: m?.id ?? null, muhasebeFisNo: m?.no ?? null };
  };
  const ozet = (b: DBordro): BordroOzeti => {
    const t = (k: keyof BordroSonucu) => yuvarla(b.satirlar.reduce((x, s) => x + (s.sonuc[k] as number), 0));
    const f = (tur: IkFisTuru) => { const x = fisler(b.firmaId).find((z) => z.bordroId === b.id && z.tur === tur); return x ? fisGorunum(x) : null; };
    return { id: b.id, donem: b.donem, durum: b.durum, kaynak: b.kaynak, kaynakProgram: b.kaynakProgram, aciklama: b.aciklama, kisi: b.satirlar.length,
      brut: t('brut'), net: t('net'), odenecek: t('odenecek'), maliyet: t('maliyet'), tahakkukFisi: f('tahakkuk'), odemeFisi: f('odeme') };
  };
  const detay = (b: DBordro): BordroDetay => ({
    ...ozet(b), toplam: bordroToplami(b.satirlar.map((s) => s.sonuc)),
    satirlar: b.satirlar.map((s) => {
      const p = (d().personeller ?? []).find((x) => x.id === s.personelId)!;
      return { ...structuredClone(s), personelKod: p.kod, adSoyad: `${p.ad} ${p.soyad}`, tckn: p.tckn, departman: tanim(p.departmanId)?.ad ?? null };
    }).sort((a, c) => a.adSoyad.localeCompare(c.adSoyad, 'tr')),
  });
  const bordroBul = (firmaId: string, id: string) => {
    const b = bordrolar(firmaId).find((x) => x.id === id);
    if (!b) throw hata(404, 'bulunamadi', 'Bordro bulunamadı.');
    return b;
  };
  const kumulatif = (firmaId: string, donem: string, personelId: string) => yuvarla(bordrolar(firmaId)
    .filter((b) => b.donem.slice(0, 4) === donem.slice(0, 4) && b.donem < donem)
    .flatMap((b) => b.satirlar).filter((s) => s.personelId === personelId).reduce((t, s) => t + s.sonuc.gvMatrahi, 0));

  const bordroKur = (firmaId: string, donem: string, tumunu: boolean) => {
    let b = bordrolar(firmaId).find((x) => x.donem === donem);
    if (b && b.durum !== 'taslak') throw hata(409, 'bordro_kesin', 'Bu dönemin bordrosu tahakkuk etmiş; önce tahakkuku geri alın.');
    if (b && b.kaynak === 'aktarim') throw hata(409, 'bordro_aktarim', 'Bu dönemin bordrosu başka programdan aktarıldı; yeniden hesaplamak için önce silin.');
    if (!b) { b = { id: yeniId(), firmaId, donem, durum: 'taslak', kaynak: 'hesap', kaynakProgram: null, aciklama: null, satirlar: [] }; d().ikBordrolar!.push(b); }
    const bas = donemBasi(donem), son = donemSonu(donem);
    const anahtarlar = tanimlar(firmaId).filter((t) => t.tur === 'odeme_anahtari');
    const eski = new Map(b.satirlar.map((s) => [s.personelId, s]));
    b.satirlar = personeller(firmaId).filter((p) => p.iseGiris <= son && (!p.cikisTarihi || p.cikisTarihi >= bas)).map((p) => {
      const m = eski.get(p.id);
      const elle = !tumunu && !!m?.elle;
      let girdi: BordroSatirGirdisi;
      if (elle) girdi = m!.girdi;
      else {
        const izinler = (d().ikIzinler ?? []).filter((i) => i.personelId === p.id && i.baslangic <= son && i.bitis >= bas)
          .map((i) => ({ ...i, ucretli: tanim(i.izinTuruId)?.ek.ucretli !== false }));
        const fm = (d().ikPdks ?? []).filter((k) => k.personelId === p.id && k.tarih >= bas && k.tarih <= son)
          .reduce((t, k) => t + pdksHesapla(k.giris, k.cikis, (tanim(k.vardiyaId ?? p.vardiyaId)?.ek as VardiyaEk) ?? null).fazlaMesai, 0);
        const ucretsiz = izinler.filter((i) => !i.ucretli && i.durum === 'onaylandi');
        girdi = bordroSatirGirdisi(p as PersonelBordroBilgisi, donem, ucretsiz.length ? ucretsizGun(donem, ucretsiz) : 0, fm, anahtarlar);
      }
      return { id: m?.id ?? yeniId(), personelId: p.id, girdi, elle, sonuc: personelBordrosu(p as PersonelBordroBilgisi, donem, girdi, kumulatif(firmaId, donem, p.id)) };
    });
    return b;
  };
  const ucretsizGun = (donem: string, izinler: { baslangic: string; bitis: string; durum: string }[]) => {
    const bas = donemBasi(donem), son = donemSonu(donem);
    let g = 0;
    for (const i of izinler) {
      const b = i.baslangic > bas ? i.baslangic : bas, s = i.bitis < son ? i.bitis : son;
      g += Math.round((Date.parse(s) - Date.parse(b)) / 86400000) + 1;
    }
    return Math.min(30, g);
  };
  const fisOlustur = (b: DBordro, tur: IkFisTuru, tarih: string, odemeHesabi: 'banka' | 'kasa' | null) => {
    const yil = Number(tarih.slice(0, 4));
    const sira = Math.max(0, ...fisler(b.firmaId).filter((f) => f.tur === tur && f.tarih.startsWith(String(yil))).map((f) => f.sira)) + 1;
    const tutar = yuvarla(b.satirlar.reduce((t, s) => t + (tur === 'tahakkuk' ? s.sonuc.maliyet : s.sonuc.odenecek), 0));
    const f: DIkFis = { id: yeniId(), firmaId: b.firmaId, bordroId: b.id, tur, sira, no: ikFisNo(tur, yil, sira), tarih, tutar, odemeHesabi, aciklama: null };
    d().ikFisler!.push(f);
    y.otomatikMuhasebe(b.firmaId, f.id);
  };
  const fisSil = (b: DBordro, tur: IkFisTuru) => {
    const f = fisler(b.firmaId).find((x) => x.bordroId === b.id && x.tur === tur);
    if (!f) return;
    y.muhasebeFisSil(b.firmaId, f.id);
    d().ikFisler = d().ikFisler!.filter((x) => x.id !== f.id);
  };

  const egitimGorunum = (e: DEgitim): Egitim => ({
    ...structuredClone(e), kategori: tanim(e.kategoriId)?.ad ?? null, grup: tanim(e.grupId)?.ad ?? null, soruKategori: tanim(e.soruKategoriId)?.ad ?? null,
    katilimcilar: e.katilimcilar.map((k) => { const p = (d().personeller ?? []).find((x) => x.id === k.personelId); return { ...k, adSoyad: p ? `${p.ad} ${p.soyad}` : '' }; })
      .sort((a, b) => a.adSoyad.localeCompare(b.adSoyad, 'tr')),
  });

  // ---------------------------------------------------------- Örnek veri
  const tckn = (dokuz: string) => {
    const n = dokuz.split('').map(Number);
    const d10 = ((((n[0] + n[2] + n[4] + n[6] + n[8]) * 7 - (n[1] + n[3] + n[5] + n[7])) % 10) + 10) % 10;
    const d11 = (n.reduce((a, b) => a + b, 0) + d10) % 10;
    return `${dokuz}${d10}${d11}`;
  };
  const kur = () => {
    if ((d().personeller ?? []).length || (d().ikTanimlar ?? []).length) return false;
    const F = 'f-merkez';
    const subeler = d().subeler as any[];
    for (const [id, kod, ad] of [['s-gm', 'GM', 'Genel Müdürlük'], ['s-moda', 'MODA', 'Moda Restoran'], ['s-ata', 'ATA', 'Ataşehir Restoran']]) {
      if (!subeler.some((s) => s.id === id)) subeler.push({ id, firmaId: F, kod, ad });
    }
    const t = (tur: IkTanimTuru, kod: string) => tanimlar(F).find((x) => x.tur === tur && x.kod === kod)!.id;
    const bugun = y.bugun();
    const ay = (n: number) => { const x = new Date(`${bugun.slice(0, 7)}-15T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() - n); return x.toISOString().slice(0, 7); };
    const p = (kod: string, ad: string, soyad: string, ek: Partial<PersonelGirdisi>): DPersonel => ({
      id: `p-${kod}`, firmaId: F, kod, ad, soyad, tckn: null, cinsiyet: null, dogumTarihi: null, medeniDurum: null, cocukSayisi: 0, telefon: null, eposta: null,
      adres: null, iban: null, subeId: 's-gm', departmanId: null, unvanId: null, bolumId: null, vardiyaId: null, yoneticiId: null, iseGiris: '2020-01-01',
      cikisTarihi: null, cikisNedeni: null, ucretTipi: 'brut', ucret: 33030, sgkDurumu: 'normal', engellilik: 0, tesvik: true, izinDevir: 0, ekOdemeler: [], notlar: null, ...ek,
    });
    d().personeller = [
      p('0001', 'Elif', 'Kaya', { tckn: tckn('123456780'), cinsiyet: 'K', dogumTarihi: '1979-04-12', medeniDurum: 'evli', cocukSayisi: 2, telefon: '0532 111 22 33',
        eposta: 'elif.kaya@ornekburger.example', iban: 'TR330006100519786457841326', departmanId: t('departman', 'YON'), unvanId: t('unvan', 'GM'),
        vardiyaId: t('vardiya', 'OFS'), iseGiris: '2014-02-03', ucret: 145000, ekOdemeler: [{ anahtarId: t('odeme_anahtari', 'YMK'), tutar: 6600 }] }),
      p('0002', 'Murat', 'Demir', { tckn: tckn('234567891'), cinsiyet: 'E', dogumTarihi: '1986-09-01', departmanId: t('departman', 'MUH'), unvanId: t('unvan', 'UZM'),
        vardiyaId: t('vardiya', 'OFS'), yoneticiId: 'p-0001', iseGiris: '2019-06-17', ucretTipi: 'net', ucret: 52000,
        ekOdemeler: [{ anahtarId: t('odeme_anahtari', 'YMK'), tutar: 6600 }, { anahtarId: t('odeme_anahtari', 'BES'), tutar: 1500 }] }),
      p('0003', 'Zeynep', 'Arslan', { tckn: tckn('345678912'), cinsiyet: 'K', dogumTarihi: '1990-01-22', subeId: 's-moda', departmanId: t('departman', 'OPR'),
        unvanId: t('unvan', 'MDR'), vardiyaId: t('vardiya', 'SAB'), yoneticiId: 'p-0001', iseGiris: '2021-03-01', ucret: 68000,
        ekOdemeler: [{ anahtarId: t('odeme_anahtari', 'PRM'), tutar: 5000 }] }),
      p('0004', 'Ahmet', 'Çelik', { tckn: tckn('456789123'), cinsiyet: 'E', dogumTarihi: '1995-07-30', subeId: 's-moda', departmanId: t('departman', 'MTF'),
        unvanId: t('unvan', 'SEF'), bolumId: t('bolum', 'SICAK'), vardiyaId: t('vardiya', 'SAB'), yoneticiId: 'p-0003', iseGiris: '2022-05-09', ucret: 52000 }),
      p('0005', 'Can', 'Yıldız', { tckn: tckn('567891234'), cinsiyet: 'E', dogumTarihi: '2008-03-15', subeId: 's-moda', departmanId: t('departman', 'MTF'),
        unvanId: t('unvan', 'ASC'), bolumId: t('bolum', 'SICAK'), vardiyaId: t('vardiya', 'AKS'), yoneticiId: 'p-0004', iseGiris: '2025-09-01', ucretTipi: 'net', ucret: 28075.5 }),
      p('0006', 'Selin', 'Aydın', { tckn: tckn('678912345'), cinsiyet: 'K', dogumTarihi: '1999-11-02', subeId: 's-ata', departmanId: t('departman', 'SAT'),
        unvanId: t('unvan', 'KSY'), bolumId: t('bolum', 'SALON'), vardiyaId: t('vardiya', 'AKS'), yoneticiId: 'p-0003', iseGiris: '2023-10-02', ucretTipi: 'net', ucret: 30000 }),
      p('0007', 'Hasan', 'Öztürk', { tckn: tckn('789123456'), cinsiyet: 'E', dogumTarihi: '1962-05-05', subeId: 's-ata', departmanId: t('departman', 'OPR'),
        unvanId: t('unvan', 'UZM'), bolumId: t('bolum', 'DEPO'), vardiyaId: t('vardiya', 'SAB'), yoneticiId: 'p-0003', iseGiris: '2018-01-15', ucret: 42000, sgkDurumu: 'emekli', tesvik: false }),
      p('0008', 'Deniz', 'Koç', { tckn: tckn('891234567'), cinsiyet: 'K', dogumTarihi: '1997-08-19', subeId: 's-ata', departmanId: t('departman', 'SAT'),
        unvanId: t('unvan', 'KSY'), vardiyaId: t('vardiya', 'SAB'), iseGiris: '2024-04-01', cikisTarihi: `${ay(1)}-20`, cikisNedeni: '03', ucretTipi: 'net', ucret: 30000 }),
    ];
    const iz = (pid: string, tur: string, bas: string, bit: string, durum: DIzin['durum'] = 'onaylandi', aciklama: string | null = null) => {
      d().ikIzinler!.push({ id: yeniId(), firmaId: F, personelId: pid, izinTuruId: t('izin_turu', tur), baslangic: bas, bitis: bit, durum, aciklama,
        gun: izinGunuSay(bas, bit, tatiller(F, bas, bit), true) });
    };
    d().ikIzinler = [];
    iz('p-0002', 'YIL', `${ay(2)}-03`, `${ay(2)}-08`);
    iz('p-0004', 'YIL', `${ay(1)}-10`, `${ay(1)}-14`);
    iz('p-0006', 'UCZ', `${ay(1)}-17`, `${ay(1)}-18`, 'onaylandi', 'Ailevi nedenler');
    iz('p-0003', 'RPR', `${ay(0)}-02`, `${ay(0)}-03`);
    iz('p-0007', 'YIL', `${ay(-1)}-05`, `${ay(-1)}-09`, 'talep', 'Yılbaşı sonrası');
    d().ikPdks = [];
    const gunler = Array.from({ length: Number(bugun.slice(8, 10)) - 1 }, (_, i) => `${bugun.slice(0, 7)}-${String(i + 1).padStart(2, '0')}`)
      .filter((g) => new Date(`${g}T00:00:00Z`).getUTCDay() !== 0).slice(-6);
    const saat = (s: string, dk: number) => { const m = Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) + dk; return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
    gunler.forEach((g, i) => {
      d().ikPdks!.push({ id: yeniId(), firmaId: F, personelId: 'p-0004', tarih: g, giris: saat('08:00', i === 2 ? 25 : 0), cikis: saat('16:30', i % 2 ? 90 : 0), vardiyaId: null, aciklama: null, kaynak: 'cihaz' });
      d().ikPdks!.push({ id: yeniId(), firmaId: F, personelId: 'p-0005', tarih: g, giris: saat('15:00', i === 4 ? 12 : 0), cikis: saat('23:30', i === 1 ? 60 : 0), vardiyaId: null, aciklama: null, kaynak: 'cihaz' });
      d().ikPdks!.push({ id: yeniId(), firmaId: F, personelId: 'p-0006', tarih: g, giris: '15:00', cikis: saat('23:30', i === 0 ? -45 : 0), vardiyaId: null, aciklama: null, kaynak: 'cihaz' });
    });
    d().ikBordrolar = []; d().ikFisler = [];
    for (const n of [2, 1]) {
      const b = bordroKur(F, ay(n), false);
      fisOlustur(b, 'tahakkuk', donemSonu(b.donem), null); b.durum = 'tahakkuk';
      if (n === 2) { fisOlustur(b, 'odeme', `${ay(1)}-05`, 'banka'); b.durum = 'odendi'; }
    }
    d().ikEgitimler = [
      { id: yeniId(), firmaId: F, ad: 'Gıda hijyeni ve HACCP temel eğitimi', kategoriId: t('egitim_kategori', 'HIJ'), grupId: t('egitim_grubu', 'YENI'),
        baslangic: `${ay(1)}-12`, bitis: `${ay(1)}-12`, sureSaat: 6, egitmen: 'Dr. Ayten Su', yer: 'Moda Restoran', aciklama: null,
        sinavTarihi: `${ay(1)}-12`, gecmeNotu: 70, soruKategoriId: t('soru_kategori', 'MEV'),
        katilimcilar: [{ personelId: 'p-0004', durum: 'katildi', puan: 92 }, { personelId: 'p-0005', durum: 'katildi', puan: 64 }, { personelId: 'p-0006', durum: 'katildi', puan: 81 }] },
      { id: yeniId(), firmaId: F, ad: 'İş sağlığı ve güvenliği (yıllık)', kategoriId: t('egitim_kategori', 'ISG'), grupId: null,
        baslangic: `${ay(-1)}-08`, bitis: `${ay(-1)}-08`, sureSaat: 8, egitmen: 'OSGB', yer: 'Genel Müdürlük', aciklama: 'Tüm çalışanlar için zorunlu', sinavTarihi: null, gecmeNotu: null, soruKategoriId: null,
        katilimcilar: ['p-0001', 'p-0002', 'p-0003', 'p-0004', 'p-0005', 'p-0006', 'p-0007'].map((personelId) => ({ personelId, durum: 'kayitli' as const, puan: null })) },
    ];
    return true;
  };

  const api: IkApi = {
    async ikTanimlari(firmaId, tur) {
      izin(firmaId, 'ik.oku');
      const ps = personeller(firmaId), iz = d().ikIzinler ?? [], eg = d().ikEgitimler ?? [];
      return bekle(tanimlar(firmaId).filter((t) => !tur || t.tur === tur)
        .sort((a, b) => a.tur.localeCompare(b.tur) || Number(b.aktif) - Number(a.aktif) || a.kod.localeCompare(b.kod))
        .map(({ firmaId: _f, ...t }): IkTanim => ({ ...t, kullanim: ps.filter((p) => [p.departmanId, p.unvanId, p.bolumId, p.vardiyaId].includes(t.id)).length
          + iz.filter((i) => i.izinTuruId === t.id).length + eg.filter((e) => [e.kategoriId, e.grupId, e.soruKategoriId].includes(t.id)).length })));
    },
    async ikTanimKaydet(firmaId, g, id) {
      izin(firmaId, 'ik.yaz');
      if (!IK_TANIM_TURLERI.some((t) => t.tur === g.tur)) throw hata(400, 'gecersiz_girdi', 'Geçersiz tür.');
      if (!g.kod.trim() || g.ad.trim().length < 2) throw hata(400, 'gecersiz_girdi', 'Kod ve ad girilmeli.');
      const e = ikTanimEkiniDogrula(g.tur, g.ek);
      if (e.hata) throw hata(400, 'gecersiz_girdi', e.hata);
      const l = tanimlar(firmaId);
      if (l.some((t) => t.tur === g.tur && t.kod === g.kod.trim() && t.id !== id)) throw hata(409, 'kod_kullaniliyor', `${g.kod} kodu kullanılıyor.`);
      let t = id ? l.find((x) => x.id === id) : undefined;
      if (id && !t) throw hata(404, 'bulunamadi', 'Tanım bulunamadı.');
      if (t && t.tur !== g.tur) throw hata(400, 'gecersiz_girdi', 'Tanım türü değiştirilemez.');
      if (!t) { t = { id: yeniId(), firmaId, tur: g.tur, kod: '', ad: '', ek: {}, aktif: true }; d().ikTanimlar!.push(t); }
      Object.assign(t, { kod: g.kod.trim(), ad: g.ad.trim(), ek: e.ek, aktif: g.aktif });
      kaydet();
      const { firmaId: _f, ...r } = t;
      return bekle({ ...r, kullanim: 0 });
    },
    async ikAyari(firmaId) { izin(firmaId, 'ik.oku'); return bekle(ayar(firmaId)); },
    async ikAyariKaydet(firmaId, a) {
      izin(firmaId, 'ik.yaz');
      const h = ikAyariHatasi(a);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      d().ikAyar = { ...d().ikAyar, [firmaId]: { ...a, yillikIzin: [...a.yillikIzin].sort((x, z) => x.kidemYili - z.kidemYili) } };
      kaydet();
      return bekle(ayar(firmaId));
    },
    async personeller(firmaId) {
      izin(firmaId, 'ik.oku'); tanimlar(firmaId);
      return bekle(personeller(firmaId).map(personelGorunum).sort((a, b) => a.adSoyad.localeCompare(b.adSoyad, 'tr')));
    },
    async personelKaydet(firmaId, g, id) {
      izin(firmaId, 'ik.yaz');
      const v: PersonelGirdisi = { ...g, kod: g.kod.trim(), ad: g.ad.trim(), soyad: g.soyad.trim(), tckn: g.tckn?.trim() || null, iban: g.iban?.replace(/\s+/g, '').toUpperCase() || null,
        cikisNedeni: g.cikisTarihi ? g.cikisNedeni : null };
      const h = personelHatasi(v);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      const p = id ? personelBul(firmaId, id) : undefined;
      tanimDogrula(firmaId, v.departmanId, 'departman', 'Departman'); tanimDogrula(firmaId, v.unvanId, 'unvan', 'Ünvan');
      tanimDogrula(firmaId, v.bolumId, 'bolum', 'Bölüm'); tanimDogrula(firmaId, v.vardiyaId, 'vardiya', 'Vardiya');
      for (const e of v.ekOdemeler) tanimDogrula(firmaId, e.anahtarId, 'odeme_anahtari', 'Ödeme anahtarı');
      for (let yon = v.yoneticiId, i = 0; yon && i < 100; i++) {
        if (yon === id) throw hata(400, 'gecersiz_girdi', 'Personel kendi yöneticisinin yöneticisi olamaz.');
        const x = personeller(firmaId).find((z) => z.id === yon);
        if (!x) throw hata(400, 'gecersiz_girdi', 'Yönetici bulunamadı.');
        yon = x.yoneticiId;
      }
      const k = personeller(firmaId).find((x) => x.id !== id && (x.kod === v.kod || (v.tckn && x.tckn === v.tckn)));
      if (k) throw hata(409, 'kod_kullaniliyor', k.kod === v.kod ? `${v.kod} sicil numarası kullanılıyor.` : 'Bu TC kimlik numarasıyla kayıtlı personel var.');
      const x: DPersonel = p ? Object.assign(p, v) : { ...v, id: yeniId(), firmaId };
      if (!p) d().personeller!.push(x);
      kaydet();
      return bekle(personelGorunum(x));
    },
    async personelSil(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      personelBul(firmaId, id);
      if (bordrolar(firmaId).some((b) => b.satirlar.some((s) => s.personelId === id))) throw hata(409, 'kullaniliyor', 'Bordrosu olan personel silinemez; çıkış tarihi girerek pasife alın.');
      d().personeller = d().personeller!.filter((p) => p.id !== id);
      for (const p of d().personeller!) if (p.yoneticiId === id) p.yoneticiId = null;
      d().ikIzinler = (d().ikIzinler ?? []).filter((i) => i.personelId !== id);
      d().ikPdks = (d().ikPdks ?? []).filter((k) => k.personelId !== id);
      kaydet();
      await bekle(null);
    },
    async izinler(firmaId, q = {}) {
      izin(firmaId, 'ik.oku');
      return bekle((d().ikIzinler ?? []).filter((i) => i.firmaId === firmaId && (!q.personelId || i.personelId === q.personelId)
        && (!q.yil || (i.bitis >= `${q.yil}-01-01` && i.baslangic <= `${q.yil}-12-31`))).map(izinGorunum).sort((a, b) => b.baslangic.localeCompare(a.baslangic)));
    },
    async izinKaydet(firmaId, g, id) {
      izin(firmaId, 'ik.yaz');
      if (!g.baslangic || !g.bitis) throw hata(400, 'gecersiz_girdi', 'Tarihler girilmeli.');
      if (g.bitis < g.baslangic) throw hata(400, 'gecersiz_girdi', 'Bitiş tarihi başlangıçtan önce olamaz.');
      const l = d().ikIzinler ??= [];
      const i = id ? l.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !i) throw hata(404, 'bulunamadi', 'İzin bulunamadı.');
      const p = personelBul(firmaId, g.personelId);
      tanimDogrula(firmaId, g.izinTuruId, 'izin_turu', 'İzin türü');
      if (g.baslangic < p.iseGiris || (p.cikisTarihi && g.bitis > p.cikisTarihi)) throw hata(400, 'gecersiz_girdi', 'İzin, personelin çalıştığı tarihler içinde olmalı.');
      const c = l.find((x) => x.id !== id && x.personelId === g.personelId && x.durum !== 'reddedildi' && x.baslangic <= g.bitis && x.bitis >= g.baslangic);
      if (c && g.durum !== 'reddedildi') throw hata(409, 'izin_cakisiyor', `Bu tarihlerde başka izin var (${c.baslangic} – ${c.bitis}).`);
      const gun = izinGunuSay(g.baslangic, g.bitis, tatiller(firmaId, g.baslangic, g.bitis), ayar(firmaId).cumartesiIsGunu);
      const v = { personelId: g.personelId, izinTuruId: g.izinTuruId, baslangic: g.baslangic, bitis: g.bitis, durum: g.durum, aciklama: g.aciklama?.trim() || null, gun };
      const x: DIzin = i ? Object.assign(i, v) : { ...v, id: yeniId(), firmaId };
      if (!i) l.push(x);
      kaydet();
      return bekle(izinGorunum(x));
    },
    async izinSil(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      if (!(d().ikIzinler ?? []).some((i) => i.id === id && i.firmaId === firmaId)) throw hata(404, 'bulunamadi', 'İzin bulunamadı.');
      d().ikIzinler = d().ikIzinler!.filter((i) => i.id !== id);
      kaydet();
      await bekle(null);
    },
    async izinDurumlari(firmaId, tarih) {
      izin(firmaId, 'ik.oku');
      const t = tarih ?? y.bugun();
      const a = ayar(firmaId);
      return bekle(personeller(firmaId).filter((p) => p.iseGiris <= t && (!p.cikisTarihi || p.cikisTarihi >= t)).map((p) => {
        const kul = (d().ikIzinler ?? []).filter((i) => i.personelId === p.id && i.durum === 'onaylandi' && i.baslangic <= t && tanim(i.izinTuruId)?.ek.yillik)
          .reduce((x, i) => x + i.gun, 0);
        return { personelId: p.id, kod: p.kod, adSoyad: `${p.ad} ${p.soyad}`, departman: tanim(p.departmanId)?.ad ?? null, iseGiris: p.iseGiris, devir: p.izinDevir,
          ...izinDurumu(p.iseGiris, p.dogumTarihi, t, kul, a, p.izinDevir, p.cikisTarihi) };
      }).sort((x, z) => x.adSoyad.localeCompare(z.adSoyad, 'tr')));
    },
    async resmiTatiller(firmaId, yil) {
      izin(firmaId, 'ik.oku');
      return bekle((d().ikTatiller ?? []).filter((t) => t.firmaId === firmaId && t.tarih.startsWith(`${yil}-`)).map(({ firmaId: _f, ...t }) => t).sort((a, b) => a.tarih.localeCompare(b.tarih)));
    },
    async resmiTatilKaydet(firmaId, g, id) {
      izin(firmaId, 'ik.yaz');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(g.tarih) || g.ad.trim().length < 2) throw hata(400, 'gecersiz_girdi', 'Tarih ve ad girilmeli.');
      const l = d().ikTatiller ??= [];
      if (l.some((t) => t.firmaId === firmaId && t.tarih === g.tarih && t.id !== id)) throw hata(409, 'cakisma', 'Bu tarihte tatil zaten var.');
      const t = id ? l.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !t) throw hata(404, 'bulunamadi', 'Tatil bulunamadı.');
      const x = t ? Object.assign(t, { tarih: g.tarih, ad: g.ad.trim(), yarim: g.yarim }) : { id: yeniId(), firmaId, tarih: g.tarih, ad: g.ad.trim(), yarim: g.yarim };
      if (!t) l.push(x);
      kaydet();
      const { firmaId: _f, ...r } = x;
      return bekle(r);
    },
    async resmiTatilSil(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      d().ikTatiller = (d().ikTatiller ?? []).filter((t) => !(t.id === id && t.firmaId === firmaId));
      kaydet();
      await bekle(null);
    },
    async resmiTatilleriYukle(firmaId, yil) {
      izin(firmaId, 'ik.yaz');
      const l = d().ikTatiller ??= [];
      let eklenen = 0;
      for (const t of resmiTatiller(yil)) if (!l.some((x) => x.firmaId === firmaId && x.tarih === t.tarih)) { l.push({ id: yeniId(), firmaId, tarih: t.tarih, ad: t.ad, yarim: !!t.yarim }); eklenen++; }
      kaydet();
      return bekle({ eklenen });
    },
    async pdksKayitlari(firmaId, q) {
      izin(firmaId, 'ik.oku');
      return bekle((d().ikPdks ?? []).filter((k) => k.firmaId === firmaId && k.tarih >= q.baslangic && k.tarih <= q.bitis && (!q.personelId || k.personelId === q.personelId))
        .map(pdksGorunum).sort((a, b) => b.tarih.localeCompare(a.tarih) || a.adSoyad.localeCompare(b.adSoyad, 'tr')));
    },
    async pdksKaydet(firmaId, g, id) {
      izin(firmaId, 'ik.yaz');
      if (!saatGecerliMi(g.giris) || !saatGecerliMi(g.cikis)) throw hata(400, 'gecersiz_girdi', 'Saat SS:DD biçiminde olmalı.');
      const p = personelBul(firmaId, g.personelId);
      if (g.tarih < p.iseGiris || (p.cikisTarihi && g.tarih > p.cikisTarihi)) throw hata(400, 'gecersiz_girdi', 'Tarih personelin çalıştığı dönem dışında.');
      tanimDogrula(firmaId, g.vardiyaId, 'vardiya', 'Vardiya');
      const l = d().ikPdks ??= [];
      if (l.some((k) => k.id !== id && k.personelId === g.personelId && k.tarih === g.tarih)) throw hata(409, 'cakisma', 'Bu personelin o güne ait giriş-çıkış kaydı var.');
      const k = id ? l.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !k) throw hata(404, 'bulunamadi', 'PDKS kaydı bulunamadı.');
      const v = { personelId: g.personelId, tarih: g.tarih, giris: g.giris, cikis: g.cikis, vardiyaId: g.vardiyaId ?? null, aciklama: g.aciklama ?? null };
      const x: DPdks = k ? Object.assign(k, v) : { ...v, id: yeniId(), firmaId, kaynak: 'elle' };
      if (!k) l.push(x);
      kaydet();
      return bekle(pdksGorunum(x));
    },
    async pdksSil(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      d().ikPdks = (d().ikPdks ?? []).filter((k) => !(k.id === id && k.firmaId === firmaId));
      kaydet();
      await bekle(null);
    },
    async bordrolar(firmaId, yil) {
      izin(firmaId, 'ik.oku');
      return bekle(bordrolar(firmaId).filter((b) => !yil || b.donem.startsWith(`${yil}-`)).map(ozet).sort((a, b) => b.donem.localeCompare(a.donem)));
    },
    async bordro(firmaId, id) { izin(firmaId, 'ik.oku'); return bekle(detay(bordroBul(firmaId, id))); },
    async bordroHesapla(firmaId, donem, tumunu) {
      izin(firmaId, 'ik.yaz');
      if (!donemGecerliMi(donem)) throw hata(400, 'gecersiz_girdi', 'Dönem YYYY-AA biçiminde olmalı.');
      const b = bordroKur(firmaId, donem, !!tumunu);
      kaydet();
      return bekle(detay(b));
    },
    async bordroSatirGuncelle(firmaId, bordroId, satirId, g) {
      izin(firmaId, 'ik.yaz');
      const h = bordroSatirGirdisiHatasi(g);
      if (h) throw hata(400, 'gecersiz_girdi', h);
      const b = bordroBul(firmaId, bordroId);
      if (b.durum !== 'taslak') throw hata(409, 'bordro_kesin', 'Tahakkuk etmiş bordro değiştirilemez.');
      if (b.kaynak === 'aktarim') throw hata(409, 'bordro_aktarim', 'Aktarılmış bordronun satırları değiştirilemez.');
      const s = b.satirlar.find((x) => x.id === satirId);
      if (!s) throw hata(404, 'bulunamadi', 'Bordro satırı bulunamadı.');
      const p = personelBul(firmaId, s.personelId);
      Object.assign(s, { girdi: structuredClone(g), elle: true, sonuc: personelBordrosu(p as PersonelBordroBilgisi, b.donem, g, kumulatif(firmaId, b.donem, p.id)) });
      kaydet();
      return bekle(detay(b));
    },
    async bordroSil(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      const b = bordroBul(firmaId, id);
      if (b.durum !== 'taslak') throw hata(409, 'bordro_kesin', 'Tahakkuk etmiş bordro silinemez; önce tahakkuku geri alın.');
      d().ikBordrolar = d().ikBordrolar!.filter((x) => x.id !== id);
      kaydet();
      await bekle(null);
    },
    async bordroTahakkuk(firmaId, id, tarih) {
      izin(firmaId, 'ik.yaz');
      const b = bordroBul(firmaId, id);
      if (b.durum !== 'taslak') throw hata(409, 'bordro_kesin', 'Bordro zaten tahakkuk etmiş.');
      if (!b.satirlar.length) throw hata(400, 'gecersiz_girdi', 'Bordroda personel yok.');
      fisOlustur(b, 'tahakkuk', tarih || donemSonu(b.donem), null);
      b.durum = 'tahakkuk';
      kaydet();
      return bekle(detay(b));
    },
    async bordroOde(firmaId, id, g) {
      izin(firmaId, 'ik.yaz');
      const b = bordroBul(firmaId, id);
      if (b.durum !== 'tahakkuk') throw hata(409, 'bordro_durum', b.durum === 'odendi' ? 'Bordro zaten ödendi.' : 'Önce bordroyu tahakkuk ettirin.');
      const t = fisler(firmaId).find((f) => f.bordroId === id && f.tur === 'tahakkuk');
      const tarih = g.tarih || y.bugun();
      if (t && tarih < t.tarih) throw hata(400, 'gecersiz_girdi', 'Ödeme tarihi tahakkuk tarihinden önce olamaz.');
      fisOlustur(b, 'odeme', tarih, g.hesap);
      b.durum = 'odendi';
      kaydet();
      return bekle(detay(b));
    },
    async bordroGeriAl(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      const b = bordroBul(firmaId, id);
      if (b.durum === 'taslak') throw hata(409, 'bordro_durum', 'Taslak bordroda geri alınacak işlem yok.');
      if (b.durum === 'odendi') { fisSil(b, 'odeme'); b.durum = 'tahakkuk'; } else { fisSil(b, 'tahakkuk'); b.durum = 'taslak'; }
      kaydet();
      return bekle(detay(b));
    },
    async bordroAktar(firmaId, g) {
      izin(firmaId, 'ik.yaz');
      if (!donemGecerliMi(g.donem)) throw hata(400, 'gecersiz_girdi', 'Dönem YYYY-AA biçiminde olmalı.');
      if (!g.satirlar.length) throw hata(400, 'gecersiz_girdi', 'Dosyada satır yok.');
      const ps = personeller(firmaId);
      const gorulen = new Set<string>();
      const satirlar = g.satirlar.map((h, i) => {
        const dg = bordroAktarimSatiriDogrula(h);
        const v = dg.veri;
        const p = v ? ps.find((x) => (v.tckn && x.tckn === v.tckn) || (v.sicil && x.kod === v.sicil)) : undefined;
        const hatalar = [...dg.hatalar];
        if (v && !p && !g.personelAc) hatalar.push('Personel bulunamadı (TC kimlik ya da sicil no ile).');
        if (v && !p && g.personelAc && !v.adSoyad?.trim()) hatalar.push('Yeni personel için ad soyad gerekli.');
        const anahtar = p?.id ?? v?.tckn ?? v?.sicil ?? '';
        if (v && gorulen.has(anahtar)) hatalar.push('Bu personel dosyada iki kez var.');
        gorulen.add(anahtar);
        return { satir: i + 2, v, p, hatalar, uyarilar: dg.uyarilar };
      });
      const gecerli = satirlar.filter((s) => !s.hatalar.length);
      let bordroId: string | undefined;
      if (g.kaydet && gecerli.length) {
        const eski = bordrolar(firmaId).find((b) => b.donem === g.donem);
        if (eski && eski.durum !== 'taslak') throw hata(409, 'bordro_kesin', 'Bu dönemin bordrosu tahakkuk etmiş; önce tahakkuku geri alın.');
        if (eski) d().ikBordrolar = d().ikBordrolar!.filter((b) => b.id !== eski.id);
        const b: DBordro = { id: yeniId(), firmaId, donem: g.donem, durum: 'taslak', kaynak: 'aktarim', kaynakProgram: g.kaynakProgram?.trim() || null, aciklama: null, satirlar: [] };
        const kodlar = new Set(ps.map((p) => p.kod));
        let son = Math.max(0, ...ps.map((p) => Number(p.kod)).filter(Number.isFinite));
        for (const s of gecerli) {
          let pid = s.p?.id;
          if (!pid) {
            const [ad, ...soyad] = s.v!.adSoyad!.trim().split(/\s+/);
            let kod = s.v!.sicil;
            if (!kod || kodlar.has(kod)) { do { son += 1; kod = String(son).padStart(4, '0'); } while (kodlar.has(kod)); }
            kodlar.add(kod);
            const np: DPersonel = { id: yeniId(), firmaId, kod, ad, soyad: soyad.join(' ') || '-', tckn: s.v!.tckn ?? null, cinsiyet: null, dogumTarihi: null, medeniDurum: null,
              cocukSayisi: 0, telefon: null, eposta: null, adres: null, iban: null, subeId: null, departmanId: null, unvanId: null, bolumId: null, vardiyaId: null, yoneticiId: null,
              iseGiris: donemBasi(g.donem), cikisTarihi: null, cikisNedeni: null, ucretTipi: 'brut', ucret: s.v!.brut ?? 0, sgkDurumu: 'normal', engellilik: 0, tesvik: false,
              izinDevir: 0, ekOdemeler: [], notlar: null };
            d().personeller!.push(np);
            pid = np.id;
          }
          const sonuc = aktarimdanBordro(g.donem, s.v!, kumulatif(firmaId, g.donem, pid));
          b.satirlar.push({ id: yeniId(), personelId: pid, elle: true, sonuc,
            girdi: { gun: sonuc.gun, fazlaMesaiSaat: 0, ekOdemeler: [], kesintiler: sonuc.kesinti ? [{ ad: 'Kesintiler', tutar: sonuc.kesinti }] : [] } });
        }
        d().ikBordrolar!.push(b);
        bordroId = b.id;
        kaydet();
      }
      return bekle({
        gecerli: gecerli.length, eslesen: gecerli.filter((s) => s.p).length, yeniPersonel: gecerli.filter((s) => !s.p).length, bordroId,
        uyariSayisi: satirlar.filter((s) => s.uyarilar.length).length,
        satirlar: satirlar.map((s) => ({ satir: s.satir, adSoyad: s.v?.adSoyad ?? (s.p ? `${s.p.ad} ${s.p.soyad}` : ''), personel: s.p ? `${s.p.kod} ${s.p.ad} ${s.p.soyad}` : null,
          yeni: !s.p && !s.hatalar.length, brut: s.v?.brut ?? null, net: s.v?.net ?? null, hatalar: s.hatalar, uyarilar: s.uyarilar })),
      });
    },
    async bordroRaporu(firmaId, yil) {
      izin(firmaId, 'ik.oku');
      return bekle(bordrolar(firmaId).filter((b) => b.donem.startsWith(`${yil}-`)).sort((a, b) => a.donem.localeCompare(b.donem)).flatMap((b) => b.satirlar.map((s) => {
        const p = (d().personeller ?? []).find((x) => x.id === s.personelId)!;
        return { ...s.sonuc, donem: b.donem, personelId: p.id, personelKod: p.kod, adSoyad: `${p.ad} ${p.soyad}`, departman: tanim(p.departmanId)?.ad ?? null };
      })));
    },
    async ikFisleri(firmaId, tur) {
      izin(firmaId, 'ik.oku');
      return bekle(fisler(firmaId).filter((f) => !tur || f.tur === tur).map(fisGorunum).sort((a, b) => b.tarih.localeCompare(a.tarih) || b.no.localeCompare(a.no)));
    },
    async egitimler(firmaId) {
      izin(firmaId, 'ik.oku');
      return bekle((d().ikEgitimler ?? []).filter((e) => e.firmaId === firmaId).map(egitimGorunum).sort((a, b) => b.baslangic.localeCompare(a.baslangic)));
    },
    async egitimKaydet(firmaId, g, id) {
      izin(firmaId, 'ik.yaz');
      if (g.ad.trim().length < 2 || !g.baslangic || !g.bitis) throw hata(400, 'gecersiz_girdi', 'Eğitim adı ve tarihleri girilmeli.');
      if (g.bitis < g.baslangic) throw hata(400, 'gecersiz_girdi', 'Bitiş tarihi başlangıçtan önce olamaz.');
      if (new Set(g.katilimcilar.map((k) => k.personelId)).size !== g.katilimcilar.length) throw hata(400, 'gecersiz_girdi', 'Bir personel eğitime iki kez eklenemez.');
      tanimDogrula(firmaId, g.kategoriId, 'egitim_kategori', 'Eğitim kategorisi'); tanimDogrula(firmaId, g.grupId, 'egitim_grubu', 'Eğitim grubu');
      tanimDogrula(firmaId, g.soruKategoriId, 'soru_kategori', 'Soru kategorisi');
      for (const k of g.katilimcilar) personelBul(firmaId, k.personelId);
      const l = d().ikEgitimler ??= [];
      const e = id ? l.find((x) => x.id === id && x.firmaId === firmaId) : undefined;
      if (id && !e) throw hata(404, 'bulunamadi', 'Eğitim bulunamadı.');
      const v = { ...structuredClone(g), ad: g.ad.trim(), katilimcilar: g.katilimcilar.map((k) => ({ personelId: k.personelId, durum: k.durum, puan: k.puan ?? null })) };
      const x: DEgitim = e ? Object.assign(e, v) : { ...v, id: yeniId(), firmaId };
      if (!e) l.push(x);
      kaydet();
      return bekle(egitimGorunum(x));
    },
    async egitimSil(firmaId, id) {
      izin(firmaId, 'ik.yaz');
      d().ikEgitimler = (d().ikEgitimler ?? []).filter((e) => !(e.id === id && e.firmaId === firmaId));
      kaydet();
      await bekle(null);
    },
  };

  const bordroToplamlari = (fisId: string) => {
    const fis = (d().ikFisler ?? []).find((f) => f.id === fisId);
    const b = fis && (d().ikBordrolar ?? []).find((x) => x.id === fis.bordroId);
    return fis && b ? { fis, donem: b.donem, satirlar: b.satirlar.map((s) => s.sonuc) } : undefined;
  };
  return { api, kur, bordroToplamlari };
}
