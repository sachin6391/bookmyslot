import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';

let transporter: Transporter | undefined;

/** SMTP when configured; otherwise emails are printed to the console (handy in development). */
function getTransporter(): Transporter {
  transporter ??= env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : nodemailer.createTransport({ jsonTransport: true });
  return transporter;
}

export async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  await getTransporter().sendMail({ from: env.EMAIL_FROM, to, subject, html });
  if (!env.SMTP_HOST) console.log(`[email] to=${to} subject="${subject}"`);
}
