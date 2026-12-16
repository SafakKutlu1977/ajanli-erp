/**
 * Ajan çekirdeği: Claude ile araç kullanan bir döngü.
 *
 * Döngüyü bilerek kendimiz çalıştırıyoruz (Messages API + tool use): her araç
 * çağrısı, isteği yapan kullanıcının RLS bağlamında ve kısa bir transaction
 * içinde çalışır; her adım ajan_calisma kaydına yazılır. Ajanların serbest SQL
 * yazma imkânı yoktur, yalnızca burada tanımlı araçları çağırabilirler.
 */
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlock, BetaMessage, MessageCreateParamsNonStreaming as BetaMessageCreateParamsNonStreaming, BetaMessageParam, BetaTool, BetaToolResultBlockParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { TxSql } from '@erp/db';
import { ZodError } from 'zod';
import { IsHatasi } from '../hata.js';
import type { Yetki } from '../yetki.js';

export const AJAN_MODELI = 'claude-opus-5-5';

/** Modele istek atan fonksiyon. Testlerde sahte bir sürümle değiştirilir. */
export type MesajOlustur = (p: BetaMessageCreateParamsNonStreaming) => Promise<BetaMessage>;

export function claudeIstemcisi(): MesajOlustur {
  // Kimlik bilgisi ANTHROPIC_API_KEY ya da `ant auth login` profilinden okunur.
  const istemci = new Anthropic({ maxRetries: 2, timeout: 120_000 });
  return (p) => istemci.beta.messages.create(p);
}

export interface Adim {
  ajan: string;
  tur: 'arac' | 'alt_ajan' | 'yanit';
  ad?: string;
  girdi?: unknown;
  ozet: string;
  hata?: boolean;
}

/** Bir ajan çalışması boyunca paylaşılan durum. */
export interface CalismaBaglami {
  yetki: Yetki;
  /** Kullanıcının RLS bağlamıyla kısa bir transaction açar. */
  tx<T>(fn: (tx: TxSql) => Promise<T>): Promise<T>;
  model: MesajOlustur;
  adimlar: Adim[];
  kullanim: { giris: number; cikis: number };
  /** Ajanların ürettiği, arayüzün kullanacağı yapılandırılmış sonuçlar. */
  ciktilar: { raporOnerisi?: unknown; stokUyarilari?: unknown };
}

export interface Arac {
  ad: string;
  aciklama: string;
  /** strict: true ile gönderilir; tüm alanlar zorunlu, additionalProperties: false. */
  sema: Record<string, unknown>;
  calistir(girdi: Record<string, unknown>, b: CalismaBaglami): Promise<unknown>;
}

export interface AjanTanimi {
  ad: string;
  sistem: string;
  araclar: Arac[];
  efor: 'low' | 'medium' | 'high';
  azamiTur: number;
}

export class AjanHatasi extends Error {
  constructor(public kod: 'reddedildi' | 'sinir' | 'yapilandirma' | 'servis', mesaj: string) { super(mesaj); }
}

const SONUC_SINIRI = 30_000;

function aracSonucuMetni(v: unknown): string {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > SONUC_SINIRI ? `${s.slice(0, SONUC_SINIRI)}… (kesildi)` : s;
}

function hataMetni(e: unknown): string {
  if (e instanceof IsHatasi) return e.message;
  if (e instanceof ZodError) return `Girdi geçersiz: ${e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`;
  return 'Araç çalışırken beklenmeyen bir hata oluştu.';
}

function metin(icerik: BetaContentBlock[]): string {
  return icerik.filter((b): b is Extract<BetaContentBlock, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n').trim();
}

async function modelCagir(b: CalismaBaglami, p: BetaMessageCreateParamsNonStreaming): Promise<BetaMessage> {
  try {
    return await b.model(p);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      throw new AjanHatasi('yapilandirma', 'Ajan servisi için Claude erişimi yapılandırılmamış.');
    }
    if (e instanceof Anthropic.APIError || e instanceof Anthropic.APIConnectionError) {
      throw new AjanHatasi('servis', 'Ajan servisine şu an ulaşılamıyor, biraz sonra tekrar deneyin.');
    }
    throw e;
  }
}

/** Bir ajanı verilen görevle sonuna kadar çalıştırır ve son metin yanıtını döner. */
export async function ajanCalistir(ajan: AjanTanimi, gorev: string, b: CalismaBaglami): Promise<string> {
  const araclar: BetaTool[] = ajan.araclar.map((a) => ({
    name: a.ad, description: a.aciklama, input_schema: a.sema as BetaTool['input_schema'], strict: true,
  }));
  const mesajlar: BetaMessageParam[] = [{ role: 'user', content: gorev }];

  for (let tur = 0; tur < ajan.azamiTur; tur++) {
    const yanit = await modelCagir(b, {
      model: AJAN_MODELI,
      max_tokens: 8000,
      thinking: { type: 'adaptive' },
      output_config: { effort: ajan.efor },
      // Güvenlik sınıflandırıcısı reddederse istek sunucu tarafında yedek modele yönlenir.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      // Sistem istemi ve araç listesi sabit; önbelleğe alınır.
      system: [{ type: 'text', text: ajan.sistem, cache_control: { type: 'ephemeral' } }],
      tools: araclar,
      messages: mesajlar,
    });
    b.kullanim.giris += yanit.usage.input_tokens + (yanit.usage.cache_read_input_tokens ?? 0) + (yanit.usage.cache_creation_input_tokens ?? 0);
    b.kullanim.cikis += yanit.usage.output_tokens;

    if (yanit.stop_reason === 'refusal') throw new AjanHatasi('reddedildi', 'Ajan bu isteği yanıtlayamadı.');
    if (yanit.stop_reason === 'max_tokens') throw new AjanHatasi('sinir', 'Ajanın yanıtı çok uzadı; isteği daraltmayı deneyin.');

    // Düşünce blokları dahil yanıt olduğu gibi geçmişe eklenir.
    mesajlar.push({ role: 'assistant', content: yanit.content });
    if (yanit.stop_reason === 'pause_turn') continue;

    const cagrilar = yanit.content.filter((x): x is Extract<BetaContentBlock, { type: 'tool_use' }> => x.type === 'tool_use');
    if (!cagrilar.length) {
      const son = metin(yanit.content);
      b.adimlar.push({ ajan: ajan.ad, tur: 'yanit', ozet: son.slice(0, 300) });
      return son;
    }

    const sonuclar: BetaToolResultBlockParam[] = [];
    for (const c of cagrilar) {
      const arac = ajan.araclar.find((a) => a.ad === c.name);
      try {
        if (!arac) throw new IsHatasi(400, 'gecersiz_girdi', `Bilinmeyen araç: ${c.name}`);
        const sonuc = await arac.calistir(c.input as Record<string, unknown>, b);
        b.adimlar.push({ ajan: ajan.ad, tur: 'arac', ad: c.name, girdi: c.input, ozet: aracSonucuMetni(sonuc).slice(0, 200) });
        sonuclar.push({ type: 'tool_result', tool_use_id: c.id, content: aracSonucuMetni(sonuc) });
      } catch (e) {
        if (e instanceof AjanHatasi) throw e;
        const m = hataMetni(e);
        b.adimlar.push({ ajan: ajan.ad, tur: 'arac', ad: c.name, girdi: c.input, ozet: m, hata: true });
        sonuclar.push({ type: 'tool_result', tool_use_id: c.id, content: m, is_error: true });
      }
    }
    mesajlar.push({ role: 'user', content: sonuclar });
  }
  throw new AjanHatasi('sinir', 'Ajan izin verilen adım sayısında işi bitiremedi.');
}
