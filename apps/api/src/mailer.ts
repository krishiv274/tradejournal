import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Outbound email seam. Auth flows depend on this, never on a transport directly. */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Sends through SMTP (e.g. Mailpit locally, any provider in production). */
export function createSmtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(message) {
      await transport.sendMail({ from, ...message });
    },
  };
}

/** Dev fallback when SMTP_URL is unset: the message (including any link) goes to the log. */
export function createLogMailer(log: (obj: object, msg: string) => void): Mailer {
  return {
    async send(message) {
      log({ to: message.to, subject: message.subject, text: message.text }, 'email (not sent)');
    },
  };
}

/** Test mailer: keeps every message in memory. */
export function createMemoryMailer(): Mailer & { outbox: MailMessage[] } {
  const outbox: MailMessage[] = [];
  return {
    outbox,
    async send(message) {
      outbox.push(message);
    },
  };
}
