import nodemailer from 'nodemailer';

export interface EpostaMesaji {
  kime: string;
  bilgi?: string;
  konu: string;
  html: string;
  metin: string;
  /** Müşterinin "Yanıtla" ile ulaşacağı adres (gönderen kullanıcı). */
  yanitAdresi?: string;
  gonderenAdi?: string;
}

/** E-posta gönderen servis. Testlerde sahtesi verilir. */
export interface EpostaGonderici {
  gonder(m: EpostaMesaji): Promise<void>;
}

/**
 * SMTP ayarları ortam değişkenlerinden okunur:
 * SMTP_HOST, SMTP_PORT (587), SMTP_KULLANICI, SMTP_PAROLA, SMTP_GONDEREN (ör. teklif@firma.com).
 * SMTP_HOST yoksa null döner; e-posta gönderimi kapalıdır.
 */
export function smtpGondericisi(ortam: NodeJS.ProcessEnv = process.env): EpostaGonderici | null {
  if (!ortam.SMTP_HOST || !ortam.SMTP_GONDEREN) return null;
  const port = Number(ortam.SMTP_PORT ?? 587);
  const tasiyici = nodemailer.createTransport({
    host: ortam.SMTP_HOST,
    port,
    secure: port === 465,
    auth: ortam.SMTP_KULLANICI ? { user: ortam.SMTP_KULLANICI, pass: ortam.SMTP_PAROLA ?? '' } : undefined,
  });
  const gonderen = ortam.SMTP_GONDEREN;
  return {
    async gonder(m) {
      await tasiyici.sendMail({
        from: m.gonderenAdi ? { name: m.gonderenAdi, address: gonderen } : gonderen,
        to: m.kime,
        cc: m.bilgi || undefined,
        replyTo: m.yanitAdresi,
        subject: m.konu,
        html: m.html,
        text: m.metin,
      });
    },
  };
}
