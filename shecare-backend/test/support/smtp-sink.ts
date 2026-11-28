/**
 * Minimal local SMTP server (RFC 5321 subset: EHLO/HELO, MAIL, RCPT, DATA, RSET, NOOP, QUIT) that stores each message
 * as an .eml file. Used to verify the production SMTP mail adapter end to end without an external provider.
 *   tsx shecare-backend/test/support/smtp-sink.ts 2525 <dir>
 */
import { mkdirSync, writeFileSync } from 'fs';
import { createServer, type Server } from 'net';
import { join } from 'path';

export function startSmtpSink(port: number, dir: string): Promise<Server> {
  mkdirSync(dir, { recursive: true });
  let n = 0;
  const server = createServer((sock) => {
  let buf = '';
  let inData = false;
  let env: { from: string; to: string[] } = { from: '', to: [] };
  const say = (l: string) => sock.write(`${l}\r\n`);
  say('220 shecare-qa-smtp ready');
  sock.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    for (;;) {
      if (inData) {
        const end = buf.indexOf('\r\n.\r\n');
        if (end < 0) return;
        const body = buf.slice(0, end).replace(/^\.\./gm, '.');
        buf = buf.slice(end + 5);
        inData = false;
        writeFileSync(join(dir, `${Date.now()}-${++n}.eml`), `X-Envelope-From: ${env.from}\r\nX-Envelope-To: ${env.to.join(',')}\r\n${body}\r\n`);
        say('250 2.0.0 queued');
        env = { from: '', to: [] };
        continue;
      }
      const i = buf.indexOf('\r\n');
      if (i < 0) return;
      const line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === 'EHLO') { sock.write('250-shecare-qa-smtp\r\n250-8BITMIME\r\n250-SMTPUTF8\r\n250 SIZE 10485760\r\n'); }
      else if (cmd === 'HELO') say('250 shecare-qa-smtp');
      else if (cmd === 'MAIL') { env.from = line.slice(10).trim(); say('250 2.1.0 ok'); }
      else if (cmd === 'RCPT') { env.to.push(line.slice(8).trim()); say('250 2.1.5 ok'); }
      else if (cmd === 'DATA') { inData = true; say('354 end with <CRLF>.<CRLF>'); }
      else if (cmd === 'RSET') { env = { from: '', to: [] }; say('250 ok'); }
      else if (cmd === 'NOOP') say('250 ok');
      else if (cmd === 'QUIT') { say('221 bye'); sock.end(); return; }
      else say('502 5.5.2 command not implemented');
    }
  });
  sock.on('error', () => undefined);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (require.main === module) {
  const port = Number(process.argv[2] ?? 2525);
  const dir = process.argv[3] ?? join(process.env.HOME!, '.shecare/qa/smtp');
  void startSmtpSink(port, dir).then(() => console.warn(`SMTP sink on 127.0.0.1:${port} → ${dir}`));
}
