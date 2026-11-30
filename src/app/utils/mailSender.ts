import nodemailer from 'nodemailer';
import config from '../config';

export const sendEmail = async (to: string, subject: string, html: string) => {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com.',
    port: 587,
    secure: config.NODE_ENV === 'production',
    auth: {
      // TODO: replace `user` and `pass` values from <https://forwardemail.net>
      user: config.nodemailer_host_email,
      pass: config.nodemailer_host_pass,
    },
  });

  await transporter.sendMail({
    // Inboxes show the name ("BetterOffMarket") instead of the bare address.
    // The address must be the authenticated account; Gmail rewrites any other.
    from: {
      name: config.email_from_name,
      address: config.nodemailer_host_email as string,
    },
    to, // list of receivers
    subject,
    text: '', // plain text body
    html, // html body
  });
};
