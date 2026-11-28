import { Inject, Injectable, Logger } from '@nestjs/common';
import { promises as fs } from 'fs';
import nodemailer, { type Transporter } from 'nodemailer';
import { homedir } from 'os';
import { join } from 'path';
import { ENV, type Env } from '../config/configuration';
import { randomToken } from '../common/crypto';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Adapter interface (NFR-PORT-01, §17). The vendor is not chosen yet (G-04); any SMTP relay works. */
export interface MailProvider {
  readonly name: string;
  send(message: MailMessage & { from: string }): Promise<void>;
}

class SmtpProvider implements MailProvider {
  readonly name = 'smtp';
  private readonly transport: Transporter;
  constructor(url: string) {
    this.transport = nodemailer.createTransport(url);
  }
  async send(m: MailMessage & { from: string }) {
    await this.transport.sendMail(m);
  }
}

/** Development and E2E: writes .eml files (default ~/.shecare/mail-outbox) so links can be opened locally. Never logs content. */
class OutboxProvider implements MailProvider {
  readonly name = 'outbox';
  constructor(private readonly dir = join(homedir(), '.shecare', 'mail-outbox')) {}
  async send(m: MailMessage & { from: string }) {
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    const file = join(this.dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomToken(4)}.eml`);
    const eml = `From: ${m.from}\r\nTo: ${m.to}\r\nSubject: ${m.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${m.text}\r\n`;
    await fs.writeFile(file, eml, { mode: 0o600 });
  }
}

/** Tests: captured in memory. */
export class MemoryProvider implements MailProvider {
  readonly name = 'memory';
  static readonly sent: (MailMessage & { from: string })[] = [];
  async send(m: MailMessage & { from: string }) {
    MemoryProvider.sent.push(m);
  }
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly provider: MailProvider;

  constructor(@Inject(ENV) private readonly env: Env) {
    if (env.MAIL_DRIVER === 'smtp') {
      if (!env.SMTP_URL) throw new Error('SMTP_URL is required when MAIL_DRIVER=smtp');
      this.provider = new SmtpProvider(env.SMTP_URL);
    } else if (env.MAIL_DRIVER === 'memory') {
      this.provider = new MemoryProvider();
    } else {
      this.provider = new OutboxProvider(env.MAIL_OUTBOX_DIR || undefined);
    }
  }

  get providerName() {
    return this.provider.name;
  }

  async send(message: MailMessage) {
    await this.provider.send({ ...message, from: this.env.MAIL_FROM });
    this.logger.log(`Email sent via ${this.provider.name}`);
  }
}

/**
 * Email templates. Subjects and previews never contain health details (FR-NOTIF-04, §14.5).
 * Copy is neutral: no streaks, guilt or pressure (NN-5).
 */
export const MailTemplates = {
  verifyEmail(link: string): MailMessage {
    return wrap('Confirm your SheCare email address', [
      'Welcome to SheCare.',
      'Please confirm your email address to start keeping your records. This link expires in 24 hours.',
    ], { label: 'Confirm email address', href: link }, 'If you did not create a SheCare account, you can ignore this email.');
  },
  passwordReset(link: string): MailMessage {
    return wrap('Reset your SheCare password', [
      'We received a request to reset your password. This link expires in 30 minutes and can be used once.',
      'Resetting your password signs you out of every other device.',
    ], { label: 'Choose a new password', href: link }, 'If you did not ask for this, you can ignore this email. Your password has not changed.');
  },
  passwordChanged(): MailMessage {
    return wrap('Your SheCare password was changed', ['The password for your SheCare account was just changed and other devices were signed out.'], null, 'If this was not you, reset your password straight away and contact support.');
  },
  notification(appUrl: string): MailMessage {
    return wrap('You have a new reminder from SheCare', ['You have a new reminder waiting. Sign in to SheCare to view it.'], { label: 'Open SheCare', href: `${appUrl}/dashboard` }, 'You can change reminder categories, quiet hours and frequency in Settings → Notifications.');
  },
  privacyUpdate(appUrl: string): MailMessage {
    return wrap('An update on your SheCare privacy request', ['There is an update on a privacy request you made. Sign in to view its status.'], { label: 'Open Privacy Center', href: `${appUrl}/privacy` }, null);
  },
  supportReply(appUrl: string): MailMessage {
    return wrap('SheCare support replied to your request', ['Our support team replied to your request. Sign in to read it.'], { label: 'View request', href: `${appUrl}/settings/support` }, null);
  },
};

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function wrap(subject: string, paragraphs: string[], cta: { label: string; href: string } | null, footer: string | null): MailMessage {
  const text = [...paragraphs, cta ? `${cta.label}: ${cta.href}` : '', footer ?? '', '— SheCare'].filter(Boolean).join('\n\n');
  const html = `<!doctype html><html><body style="margin:0;background:#FAF8F3;font-family:Arial,Helvetica,sans-serif;color:#282D2A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;padding:32px">
<tr><td style="font-size:20px;font-weight:bold;color:#355E50;padding-bottom:16px">SheCare</td></tr>
${paragraphs.map((p) => `<tr><td style="font-size:15px;line-height:1.6;padding-bottom:12px">${escapeHtml(p)}</td></tr>`).join('')}
${cta ? `<tr><td style="padding:12px 0 20px"><a href="${escapeHtml(cta.href)}" style="background:#355E50;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold;display:inline-block">${escapeHtml(cta.label)}</a></td></tr>` : ''}
${footer ? `<tr><td style="font-size:13px;color:#5b625e;line-height:1.5">${escapeHtml(footer)}</td></tr>` : ''}
</table></td></tr></table></body></html>`;
  return { to: '', subject, text, html };
}
