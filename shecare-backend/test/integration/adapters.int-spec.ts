import { mkdtempSync, readdirSync, readFileSync } from 'fs';
import { createServer, type Server } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';
import { loadEnv } from '../../src/config/configuration';
import { MailService, MailTemplates } from '../../src/infrastructure/mail';
import { MalwareScanner } from '../../src/infrastructure/malware-scanner';
import { startSmtpSink } from '../support/smtp-sink';

/**
 * Production adapters exercised over real sockets without external accounts (docs/API_TESTING_REPORT.md):
 * the SMTP mail adapter against a local SMTP server, and the ClamAV adapter against a clamd-protocol server.
 */
const baseEnv = () => loadEnv({ ...process.env } as NodeJS.ProcessEnv);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n');
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

describe('SMTP mail adapter (MAIL_DRIVER=smtp)', () => {
  let sink: Server;
  const dir = mkdtempSync(join(tmpdir(), 'shecare-smtp-'));
  beforeAll(async () => (sink = await startSmtpSink(2526, dir)));
  afterAll(() => new Promise((ok) => sink.close(ok)));

  it('delivers a verification email over SMTP with a neutral subject and both text and HTML parts', async () => {
    const mail = new MailService({ ...baseEnv(), MAIL_DRIVER: 'smtp', SMTP_URL: 'smtp://127.0.0.1:2526', MAIL_FROM: 'SheCare <no-reply@shecare.test>' });
    expect(mail.providerName).toBe('smtp');
    await mail.send({ ...MailTemplates.verifyEmail('https://app.shecare.test/verify-email?token=abc123abc123abc123abc123'), to: 'ana@example.test' });
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    // Bodies are quoted-printable: undo soft line breaks and =XX escapes before checking the link.
    const eml = readFileSync(join(dir, files[0]), 'utf8').replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
    expect(eml).toContain('X-Envelope-To: <ana@example.test>');
    expect(eml).toMatch(/From: SheCare <no-reply@shecare.test>/);
    expect(eml).toMatch(/Content-Type: multipart\/alternative/);
    expect(eml).toContain('verify-email?token=abc123');
    const subject = /Subject: (.*)/.exec(eml)![1];
    expect(subject).not.toMatch(/period|pregnan|symptom|cycle|health/i);
  });

  it('fails loudly (so the job retries) when the SMTP server is unreachable', async () => {
    const mail = new MailService({ ...baseEnv(), MAIL_DRIVER: 'smtp', SMTP_URL: 'smtp://127.0.0.1:2599' });
    await expect(mail.send({ ...MailTemplates.verifyEmail('https://x.test/v?token=1'), to: 'a@example.test' })).rejects.toThrow();
  });
});

describe('ClamAV adapter (MALWARE_SCANNER=clamav) against a clamd-protocol server', () => {
  let server: Server;
  let received: Buffer[] = [];
  beforeAll(async () => {
    server = createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        if (!buf.subarray(0, 10).equals(Buffer.from('zINSTREAM\0'))) return;
        // Parse length-prefixed chunks until the zero-length terminator.
        let off = 10;
        const chunks: Buffer[] = [];
        while (off + 4 <= buf.length) {
          const len = buf.readUInt32BE(off);
          if (len === 0) {
            const file = Buffer.concat(chunks);
            received.push(file);
            sock.end(file.includes(EICAR) ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0');
            return;
          }
          if (off + 4 + len > buf.length) return;
          chunks.push(buf.subarray(off + 4, off + 4 + len));
          off += 4 + len;
        }
      });
    });
    await new Promise<void>((ok) => server.listen(3399, '127.0.0.1', ok));
  });
  afterAll(() => new Promise((ok) => server.close(ok)));
  beforeEach(() => (received = []));

  const scanner = () => new MalwareScanner({ ...baseEnv(), MALWARE_SCANNER: 'clamav', CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: 3399 });

  it('streams the whole file with INSTREAM framing and accepts a clean result', async () => {
    const big = Buffer.concat([PDF, Buffer.alloc(200_000, 32)]); // > 64 KB → several chunks
    await expect(scanner().scan(big, 'application/pdf')).resolves.toEqual({ clean: true, engine: 'clamav' });
    expect(received[0].equals(big)).toBe(true);
  });

  it('rejects a file the scanner flags (EICAR test signature inside a valid PDF)', async () => {
    const infected = Buffer.concat([PDF, Buffer.from(EICAR)]);
    const r = await scanner().scan(infected, 'application/pdf');
    expect(r.clean).toBe(false);
    expect(r.engine).toBe('clamav');
  });

  it('never marks a file clean when the scanner is down (the scan job retries instead)', async () => {
    const down = new MalwareScanner({ ...baseEnv(), MALWARE_SCANNER: 'clamav', CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: 3398 });
    await expect(down.scan(PDF, 'application/pdf')).rejects.toThrow();
  });
});
