import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { z, ZodError } from 'zod';
import { baglamIleCalistir, type Sql } from '@erp/db';
import { IsHatasi, yetkisiz } from './hata.js';
import { yetkiYukle, type Yetki } from './yetki.js';
import { organizasyonRotalari } from './rotalar/organizasyon.js';
import { cariRotalari } from './rotalar/cari.js';
import { satisRotalari } from './rotalar/satis.js';
import { numaralandirmaRotalari } from './rotalar/numaralandirma.js';
import { satinalmaRotalari } from './rotalar/satinalma.js';
import { stokRotalari } from './rotalar/stok.js';
import { urunRotalari } from './rotalar/urun.js';
import { aktarimRotalari } from './rotalar/aktarim.js';
import { raporRotalari } from './rotalar/rapor.js';
import { ajanRotalari } from './rotalar/ajan.js';
import { siparisRotalari } from './rotalar/siparis.js';
import { sevkiyatRotalari } from './rotalar/sevkiyat.js';
import { fiyatRotalari } from './rotalar/fiyat.js';
import { evrakRotalari } from './rotalar/evrak.js';
import { envanterRotalari } from './rotalar/envanter.js';
import { yonetimRotalari } from './rotalar/yonetim.js';
import { analizRotalari } from './rotalar/analiz.js';
import { maliyetRotalari } from './rotalar/maliyet.js';
import { ikRotalari } from './rotalar/ik.js';
import { irsaliyeRotalari } from './rotalar/irsaliye.js';
import { faturaRotalari, type EntegratorFabrikasi } from './rotalar/fatura.js';
import { teklifRotalari } from './rotalar/teklif.js';
import { stokTanimRotalari } from './rotalar/stokTanim.js';
import { finansRotalari } from './rotalar/finans.js';
import { muhasebeRotalari } from './rotalar/muhasebe.js';
import { wmsRotalari } from './rotalar/wms.js';
import { tmsRotalari } from './rotalar/tms.js';
import { uretimRotalari } from './rotalar/uretim.js';
import { smtpGondericisi, type EpostaGonderici } from './eposta.js';
import { claudeIstemcisi, type MesajOlustur } from './ajan/cekirdek.js';

export interface UygulamaAyarlari {
  sql: Sql;
  jwtGizli: string;
  /** Oturum süresi, ör. '8h'. */
  oturumSuresi?: string;
  /** Ajanların modele istek attığı fonksiyon; verilmezse Claude istemcisi kullanılır. */
  ajanModeli?: MesajOlustur;
  /** e-Fatura entegratörü; testlerde değiştirilir. */
  entegratorFabrikasi?: EntegratorFabrikasi;
  /** Teklif e-postalarını gönderen servis; verilmezse SMTP_* ortam değişkenleri, null ise kapalı. */
  epostaGonderici?: EpostaGonderici | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    yetki?: Yetki;
  }
  interface FastifyInstance {
    /** İsteğin kullanıcısının yetki bağlamıyla RLS'li transaction açar. */
    baglamla<T>(istek: FastifyRequest, fn: Parameters<typeof baglamIleCalistir<T>>[2]): Promise<T>;
  }
}

export function uygulamaOlustur(ayar: UygulamaAyarlari): FastifyInstance {
  if (ayar.jwtGizli.length < 32) throw new Error('JWT gizli anahtarı en az 32 karakter olmalı');
  const anahtar = new TextEncoder().encode(ayar.jwtGizli);
  const app = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 });
  const sahteOzet = bcrypt.hashSync('kullanici-yok', 10);

  app.setErrorHandler((hata, _istek, yanit) => {
    if (hata instanceof IsHatasi) {
      return yanit.status(hata.durum).send({ kod: hata.kod, mesaj: hata.message });
    }
    if (hata instanceof ZodError) {
      return yanit.status(400).send({ kod: 'gecersiz_girdi', mesaj: 'Girdi geçersiz.', detay: hata.issues });
    }
    const pg = hata as { code?: string };
    if (pg.code === '23505') {
      return yanit.status(409).send({ kod: 'cakisma', mesaj: 'Bu kayıt zaten var.' });
    }
    if (pg.code === '23503') {
      return yanit.status(409).send({ kod: 'kullaniliyor', mesaj: 'Bu kayıt başka belgelerde kullanıldığı için silinemez.' });
    }
    if (pg.code === '42501') {
      return yanit.status(403).send({ kod: 'yasak', mesaj: 'Bu işlem için yetkiniz yok.' });
    }
    app.log.error(hata);
    return yanit.status(500).send({ kod: 'sunucu_hatasi', mesaj: 'Beklenmeyen bir hata oluştu.' });
  });

  app.decorate('baglamla', function <T>(istek: FastifyRequest, fn: Parameters<typeof baglamIleCalistir<T>>[2]) {
    if (!istek.yetki) throw yetkisiz();
    return baglamIleCalistir<T>(ayar.sql, istek.yetki, fn);
  });

  // Kimlik doğrulama: /saglik ve /auth/giris dışındaki her istek Bearer token ister.
  app.addHook('onRequest', async (istek) => {
    if (istek.url === '/saglik' || istek.url === '/auth/giris') return;
    const baslik = istek.headers.authorization;
    if (!baslik?.startsWith('Bearer ')) throw yetkisiz();
    try {
      const { payload } = await jwtVerify(baslik.slice(7), anahtar);
      if (typeof payload.sub !== 'string' || typeof payload.ag !== 'string') throw yetkisiz();
      istek.yetki = await yetkiYukle(ayar.sql, payload.ag, payload.sub);
    } catch (e) {
      if (e instanceof IsHatasi) throw e;
      throw yetkisiz();
    }
  });

  app.get('/saglik', async () => {
    await ayar.sql`SELECT 1`;
    return { durum: 'ok' };
  });

  const girisGirdisi = z.object({ eposta: z.string().email(), parola: z.string().min(1) });
  app.post('/auth/giris', async (istek, yanit) => {
    const { eposta, parola } = girisGirdisi.parse(istek.body);
    const [k] = await ayar.sql<{ id: string; ag_id: string; ad_soyad: string; parola_ozeti: string; aktif: boolean }[]>`
      SELECT * FROM erp.giris_bilgisi(${eposta})`;
    // Kullanıcı yoksa da bcrypt çalıştırılır; yanıt süresi e-postanın varlığını ele vermesin.
    const ozet = k?.parola_ozeti ?? sahteOzet;
    const dogru = await bcrypt.compare(parola, ozet);
    if (!k || !k.aktif || !dogru) {
      return yanit.status(401).send({ kod: 'giris_hatali', mesaj: 'E-posta veya parola hatalı.' });
    }
    const token = await new SignJWT({ ag: k.ag_id })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(k.id)
      .setIssuedAt()
      .setExpirationTime(ayar.oturumSuresi ?? '8h')
      .sign(anahtar);
    return { token, kullanici: { id: k.id, adSoyad: k.ad_soyad } };
  });

  app.get('/ben', async (istek) => {
    const y = istek.yetki!;
    return app.baglamla(istek, async (tx) => {
      const [k] = await tx`SELECT ad_soyad AS "adSoyad", eposta FROM erp.kullanici WHERE id = ${y.kullaniciId}`;
      const firmalar = await tx<{ id: string; unvan: string; tur: string }[]>`
        SELECT id, unvan, tur FROM erp.firma WHERE id = ANY(${y.firmaIdler}::uuid[]) ORDER BY tur, unvan`;
      return {
        kullaniciId: y.kullaniciId,
        adSoyad: k?.adSoyad,
        eposta: k?.eposta,
        agId: y.agId,
        merkezYetkili: y.merkezYetkili,
        firmalar: firmalar.map((f) => ({ ...f, izinler: [...(y.izinler.get(f.id) ?? [])] })),
      };
    });
  });

  app.register(organizasyonRotalari);
  app.register(cariRotalari);
  app.register(satisRotalari);
  app.register(numaralandirmaRotalari);
  app.register(satinalmaRotalari);
  app.register(stokRotalari);
  app.register(urunRotalari);
  app.register(aktarimRotalari);
  app.register(raporRotalari);
  app.register(siparisRotalari);
  app.register(faturaRotalari(ayar.entegratorFabrikasi));
  app.register(sevkiyatRotalari(ayar.entegratorFabrikasi));
  app.register(fiyatRotalari);
  app.register(stokTanimRotalari);
  app.register(finansRotalari);
  app.register(muhasebeRotalari);
  app.register(evrakRotalari);
  app.register(envanterRotalari);
  app.register(yonetimRotalari);
  app.register(analizRotalari);
  app.register(maliyetRotalari);
  app.register(ikRotalari);
  app.register(irsaliyeRotalari);
  app.register(wmsRotalari);
  app.register(tmsRotalari);
  app.register(uretimRotalari);
  app.register(teklifRotalari(ayar.epostaGonderici === undefined ? smtpGondericisi() : ayar.epostaGonderici));
  app.register(ajanRotalari({ sql: ayar.sql, model: ayar.ajanModeli ?? claudeIstemcisi() }));
  return app;
}
