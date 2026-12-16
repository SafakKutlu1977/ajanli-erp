import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MesajOlustur } from '../src/ajan/cekirdek.js';
import { testOrtamiKur, type TestOrtami } from './kurulum.js';

type Istek = Parameters<MesajOlustur>[0];
type Senaryo = (p: Istek, ajan: string, tur: number) => BetaMessage;

let senaryo: Senaryo;
const istekler: Istek[] = [];
const sahteModel: MesajOlustur = async (p) => {
  istekler.push(structuredClone(p));
  const sistem = Array.isArray(p.system) ? p.system[0].text : '';
  const ajan = sistem.includes('raporlama ajanı') ? 'raporlama' : sistem.includes('stok ajanı') ? 'stok' : 'orkestrator';
  return senaryo(p, ajan, (p.messages.length - 1) / 2);
};

let n = 0;
const mesaj = (content: unknown[], stop_reason = 'end_turn'): BetaMessage => ({
  id: `msg_${++n}`, type: 'message', role: 'assistant', model: 'claude-opus-5-5', content, stop_reason, stop_sequence: null,
  usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
} as unknown as BetaMessage);
const yazi = (text: string) => mesaj([{ type: 'text', text }]);
const arac = (name: string, input: object) => mesaj([{ type: 'tool_use', id: `toolu_${++n}`, name, input }], 'tool_use');

/** Son kullanıcı mesajındaki araç sonucu. */
const sonSonuc = (p: Istek) => {
  const c = p.messages.at(-1)!.content as { type: string; content: string; is_error?: boolean }[];
  return c[0];
};

const TANIM = {
  veriSeti: 'stok_hareketleri', satirlar: ['urun'], sutunlar: [], degerler: ['fire'],
  filtreler: [{ alan: 'tur', degerler: ['Fire'] }], tarihBaslangic: null, tarihBitis: null,
  siralamaAlani: 'fire', siralamaYonu: 'azalan', gorunum: 'cubuk',
};

let o: TestOrtami;
let merkez: string;
let kadikoy: string;
beforeAll(async () => {
  o = await testOrtamiKur({ ajanModeli: sahteModel });
  merkez = await o.giris('merkez@ornek.test');
  kadikoy = await o.giris('kadikoy@ornek.test');
});
afterAll(() => o?.kapat());
beforeEach(() => { istekler.length = 0; });

describe('ajanlar', () => {
  it('orkestratör raporlama ajanına devreder, ajan doğrulanmış bir rapor önerisi üretir', async () => {
    senaryo = (p, ajan, tur) => {
      if (ajan === 'orkestrator') return tur === 0 ? arac('raporlama_ajani', { gorev: 'Ürün bazında fire raporu' }) : yazi('Fire raporu hazır.');
      if (tur === 0) return arac('alan_degerleri', { veriSeti: 'stok_hareketleri', alan: 'tur' });
      if (tur === 1) {
        expect(JSON.parse(sonSonuc(p).content)).toContain('Açılış');
        return arac('rapor_dene', { tanim: TANIM });
      }
      if (tur === 2) return arac('rapor_onerisi_sun', { baslik: 'Ürün bazında fire', aciklama: 'Fire miktarları', tanim: TANIM });
      return yazi('Rapor ürünlere göre fireyi gösteriyor.');
    };
    const r = await o.istek(merkez, 'POST', '/ajan/sor', { mesaj: 'Hangi üründe ne kadar fire var?' });
    expect(r.statusCode).toBe(200);
    const g = r.json();
    expect(g.yanit).toBe('Fire raporu hazır.');
    expect(g.raporOnerisi.baslik).toBe('Ürün bazında fire');
    expect(g.raporOnerisi.tanim).toMatchObject({ veriSeti: 'stok_hareketleri', siralama: { alan: 'fire', yon: 'azalan' }, gorunum: 'cubuk' });
    expect(g.adimlar.map((a: { ad?: string; tur: string }) => a.ad ?? a.tur))
      .toEqual(['alt_ajan', 'alan_degerleri', 'rapor_dene', 'rapor_onerisi_sun', 'yanit', 'raporlama_ajani', 'yanit']);

    // İstek ayarları: model, efor, yedek model, sıkı araç şeması
    const ilk = istekler[0];
    expect(ilk.model).toBe('claude-opus-5-5');
    expect(ilk.output_config?.effort).toBe('low');
    expect((ilk as { fallbacks?: unknown }).fallbacks).toBe('default');
    expect(ilk.tools?.every((t) => (t as { strict?: boolean }).strict)).toBe(true);
    expect(ilk.tool_choice).toBeUndefined();

    const [k] = await o.admin`SELECT durum, giris_token, cikis_token, sonuc FROM erp.ajan_calisma WHERE id = ${g.calismaId}`;
    expect(k.durum).toBe('tamamlandi');
    expect(k.giris_token).toBe(600);
    expect(k.sonuc.raporOnerisi.baslik).toBe('Ürün bazında fire');
  });

  it('geçersiz araç girdisi hata olarak modele geri döner ve döngü sürer', async () => {
    senaryo = (p, _a, tur) => {
      if (tur === 0) return arac('rapor_dene', { tanim: { ...TANIM, satirlar: ['firma_id"; DROP TABLE erp.firma; --'] } });
      const s = sonSonuc(p);
      expect(s.is_error).toBe(true);
      return yazi('Bu alan kullanılamıyor.');
    };
    const r = await o.istek(merkez, 'POST', '/ajan/sor', { mesaj: 'rapor', ajan: 'raporlama' });
    expect(r.statusCode).toBe(200);
    expect(r.json().adimlar[0].hata).toBe(true);
    const [{ say }] = await o.admin`SELECT count(*)::int AS say FROM erp.firma`;
    expect(say).toBeGreaterThan(0);
  });

  it('stok ajanı yalnızca kullanıcının firmasındaki kritik stokları görür', async () => {
    senaryo = (_p, _a, tur) => (tur === 0 ? arac('kritik_stoklar', {}) : yazi('İki ürün kritik.'));
    const r = await o.istek(kadikoy, 'POST', '/ajan/sor', { mesaj: 'Kritik stoklar?', ajan: 'stok' });
    expect(r.statusCode).toBe(200);
    const uyarilar = r.json().stokUyarilari as { firma: string; urunKodu: string }[];
    expect(uyarilar.map((u) => u.urunKodu).sort()).toEqual(['HAM-002', 'HAM-004']);
    expect(new Set(uyarilar.map((u) => u.firma))).toEqual(new Set(['Kadıköy Burger Ltd. Şti.']));
  });

  it('tüketim özeti son günlerin çıkışlarını verir', async () => {
    senaryo = (p, _a, tur) => {
      if (tur === 0) return arac('tuketim_ozeti', { gun: 7 });
      expect(JSON.parse(sonSonuc(p).content).gun).toBe(7);
      return yazi('Tamam');
    };
    const r = await o.istek(merkez, 'POST', '/ajan/sor', { mesaj: 'tüketim', ajan: 'stok' });
    expect(r.statusCode).toBe(200);
  });

  it('model reddederse 422 döner ve çalışma reddedildi olarak kaydedilir', async () => {
    senaryo = () => mesaj([], 'refusal');
    const r = await o.istek(merkez, 'POST', '/ajan/sor', { mesaj: 'x' });
    expect(r.statusCode).toBe(422);
    const [k] = await o.admin`SELECT durum FROM erp.ajan_calisma ORDER BY baslangic DESC, id LIMIT 1`;
    expect(['reddedildi']).toContain(k.durum);
  });

  it('Claude erişimi yoksa 503 döner', async () => {
    senaryo = () => { throw new Anthropic.AuthenticationError(401, undefined, 'yetkisiz', new Headers()); };
    const r = await o.istek(merkez, 'POST', '/ajan/sor', { mesaj: 'x' });
    expect(r.statusCode).toBe(503);
    expect(r.json().kod).toBe('ajan_yapilandirma');
  });

  it('adım sınırı aşılırsa döngü durur', async () => {
    senaryo = () => arac('kritik_stoklar', {});
    const r = await o.istek(merkez, 'POST', '/ajan/sor', { mesaj: 'x', ajan: 'stok' });
    expect(r.statusCode).toBe(422);
    expect(istekler.length).toBe(8);
  });

  it('franchise kullanıcısı merkezin ajan çalışmalarını göremez, merkez tümünü görür', async () => {
    const f = (await o.istek(kadikoy, 'GET', '/ajan/calismalar')).json() as { kullanici: string }[];
    const m = (await o.istek(merkez, 'GET', '/ajan/calismalar')).json() as { kullanici: string }[];
    expect(f.length).toBe(1);
    expect(m.length).toBeGreaterThan(f.length);
    expect(new Set(m.map((x) => x.kullanici)).size).toBe(2);
  });
});
