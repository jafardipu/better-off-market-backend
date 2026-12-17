import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.join((process.cwd(), '.env')) });

// Live admin dashboard, used when ADMIN_DASHBOARD_URL is missing or isn't a
// full http(s) URL, so the buttons in admin emails always open a real page.
const DEFAULT_ADMIN_DASHBOARD_URL = 'https://admin.betteroffmarket.com';
const adminDashboardUrl = (process.env.ADMIN_DASHBOARD_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
const isAdminDashboardUrlValid = /^https?:\/\/[^\s/]/i.test(adminDashboardUrl);

const aws = {
  accessKeyId: process.env.S3_BUCKET_ACCESS_KEY,
  secretAccessKey: process.env.S3_BUCKET_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
  bucket: process.env.AWS_BUCKET_NAME,
  s3_api: process.env.S3_API,
  s3BaseUrl: process.env.S3_BASE_URL,
};

const stripe = {
  stripe_api_key: process.env.STRIPE_API_KEY,
  stripe_api_secret: process.env.STRIPE_API_SECRET,
};

export default {
  NODE_ENV: process.env.NODE_ENV,
  port: process.env.PORT,
  ip: process.env.IP,
  database_url: process.env.DATABASE_URL,
  server_url: process.env.SERVER_URL,
  client_Url: process.env.CLIENT_URL,
  // Base URL of the admin dashboard for links in admin emails, without a
  // trailing slash. Never falls back to the user website (CLIENT_URL).
  // server.ts logs it at startup and warns when the default is used.
  admin_dashboard_url: isAdminDashboardUrlValid
    ? adminDashboardUrl
    : DEFAULT_ADMIN_DASHBOARD_URL,
  is_default_admin_dashboard_url: !isAdminDashboardUrlValid,
  bcrypt_salt_rounds: process.env.BCRYPT_SALT_ROUNDS,
  jwt_access_secret: process.env.JWT_ACCESS_SECRET,
  jwt_refresh_secret: process.env.JWT_REFRESH_SECRET,
  jwt_access_expires_in: process.env.JWT_ACCESS_EXPIRES_IN,
  jwt_refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN,
  nodemailer_host_email: process.env.NODEMAILER_HOST_EMAIL,
  nodemailer_host_pass: process.env.NODEMAILER_HOST_PASS,
  // Parent domain for the refreshToken cookie (e.g. ".betteroffmarket.com")
  // so admin.<domain> and api.<domain> share it. Unset = host-only cookie.
  cookie_domain: process.env.COOKIE_DOMAIN || '',
  // Sender name shown in recipients' inboxes.
  email_from_name: process.env.EMAIL_FROM_NAME || 'BetterOffMarket',
  socket_port: process.env.SOCKET_PORT,
  // Text alerts to area subscribers (modules/sms). Off unless
  // SMS_ALERTS_ENABLED=true AND all three Twilio values are set; while off,
  // phones and consent are still saved but nothing is sent. Turn it on only
  // after US carrier registration (A2P 10DLC) is approved.
  twilio: {
    account_sid: (process.env.TWILIO_ACCOUNT_SID ?? '').trim(),
    auth_token: (process.env.TWILIO_AUTH_TOKEN ?? '').trim(),
    messaging_service_sid: (process.env.TWILIO_MESSAGING_SERVICE_SID ?? '').trim(),
    // Exact URL set as the Messaging Service's incoming-message webhook, e.g.
    // https://api.example.com/api/v1/sms/inbound. Twilio signs this URL, so
    // set it when the API runs behind a proxy (else it is rebuilt from the
    // request).
    webhook_url: (process.env.TWILIO_WEBHOOK_URL ?? '').trim(),
  },
  sms_alerts_enabled: /^(true|1|yes|on)$/i.test((process.env.SMS_ALERTS_ENABLED ?? '').trim()),
  stripe_secret: process.env.STRIPE_API_SECRET,
  stripe_key: process.env.STRIPE_API_KEY,
  aws,
  stripe,
};
