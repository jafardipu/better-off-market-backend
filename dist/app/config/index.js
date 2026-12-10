"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config({ path: path_1.default.join((process.cwd(), '.env')) });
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
exports.default = {
    NODE_ENV: process.env.NODE_ENV,
    port: process.env.PORT,
    ip: process.env.IP,
    database_url: process.env.DATABASE_URL,
    server_url: process.env.SERVER_URL,
    client_Url: process.env.CLIENT_URL,
    // Base URL of the admin dashboard for links in admin emails, without a
    // trailing slash. No fallback: admin links must never point to the user
    // website (CLIENT_URL). server.ts warns at startup when it is missing.
    admin_dashboard_url: ((_a = process.env.ADMIN_DASHBOARD_URL) !== null && _a !== void 0 ? _a : '')
        .trim()
        .replace(/\/+$/, ''),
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
    stripe_secret: process.env.STRIPE_API_SECRET,
    stripe_key: process.env.STRIPE_API_KEY,
    aws,
    stripe,
};
