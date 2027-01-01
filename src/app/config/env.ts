import dotenv from 'dotenv';
dotenv.config();
interface EnvConfig {
  PORT: string;
  DATABASE_URL: string;
  NODE_ENV: string;
  BCRYPT_SALT_ROUND: string;
  FRONTEND_URL: string;
  CLOUDINARY: {
    CLOUDINARY_CLOUD_NAME: string;
    CLOUDINARY_API_KEY: string;
    CLOUDINARY_API_SECRET: string;
  };
  JWT: {
    ACCESS_TOKEN_SECRET: string;
    ACCESS_TOKEN_EXPIRES: string;
    REFRESH_TOKEN_SECRET: string;
    REFRESH_TOKEN_EXPIRES: string;
    MFA_TOKEN_SECRET: string;
    RESET_PASSWORD_TOKEN_SECRET: string;
  };
  OPEN_ROUTER_API_KEY: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  EMAIL_SENDER: {
    SMTP_HOST: string;
    SMTP_PORT: string;
    SMTP_USER: string;
    SMTP_PASS: string;
    SMTP_FROM: string;
  };
  SUPER_ADMIN_EMAIL?: string;
  SUPER_ADMIN_PASS?: string;
}

const loadEnvVars = (): EnvConfig => {
  const requiredEnvVars: string[] = [
    'PORT',
    'DATABASE_URL',
    'NODE_ENV',
    'BCRYPT_SALT_ROUND',
    'FRONTEND_URL',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'ACCESS_TOKEN_SECRET',
    'ACCESS_TOKEN_EXPIRES',
    'REFRESH_TOKEN_SECRET',
    'REFRESH_TOKEN_EXPIRES',
    'MFA_TOKEN_SECRET',
    'RESET_PASSWORD_TOKEN_SECRET',
    'OPEN_ROUTER_API_KEY',
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'SMTP_FROM',
  ];
  requiredEnvVars.forEach((key) => {
    if (!process.env[key]) {
      throw new Error(`Missing required environment variable ${key}`);
    }
  });

  return {
    NODE_ENV: process.env.NODE_ENV as string,
    PORT: process.env.PORT as string,
    DATABASE_URL: process.env.DATABASE_URL as string,
    BCRYPT_SALT_ROUND: process.env.BCRYPT_SALT_ROUND as string,
    FRONTEND_URL: process.env.FRONTEND_URL as string,
    CLOUDINARY: {
      CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME as string,
      CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY as string,
      CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET as string,
    },
    JWT: {
      ACCESS_TOKEN_SECRET: process.env.ACCESS_TOKEN_SECRET as string,
      ACCESS_TOKEN_EXPIRES: process.env.ACCESS_TOKEN_EXPIRES as string,
      REFRESH_TOKEN_SECRET: process.env.REFRESH_TOKEN_SECRET as string,
      REFRESH_TOKEN_EXPIRES: process.env.REFRESH_TOKEN_EXPIRES as string,
      MFA_TOKEN_SECRET: process.env.MFA_TOKEN_SECRET as string,
      RESET_PASSWORD_TOKEN_SECRET: process.env.RESET_PASSWORD_TOKEN_SECRET as string,
    },
    OPEN_ROUTER_API_KEY: process.env.OPEN_ROUTER_API_KEY as string,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY as string,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET as string,
    EMAIL_SENDER: {
      SMTP_HOST: process.env.SMTP_HOST as string,
      SMTP_PORT: process.env.SMTP_PORT as string,
      SMTP_USER: process.env.SMTP_USER as string,
      SMTP_PASS: process.env.SMTP_PASS as string,
      SMTP_FROM: process.env.SMTP_FROM as string,
    },
    SUPER_ADMIN_EMAIL: process.env.SUPER_ADMIN_EMAIL || 'super@wellspace.com',
    SUPER_ADMIN_PASS: process.env.SUPER_ADMIN_PASS || '123456',
  };
};

export const envVars = loadEnvVars();
