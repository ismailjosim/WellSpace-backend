// Sets isolated test-only environment variables before importing any Backend module
// so dotenv.config() does not load production/Neon credentials.
process.env.PORT = '5001';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/wellspace_test';
process.env.DIRECT_URL = 'postgresql://test:test@127.0.0.1:5432/wellspace_test';
process.env.BCRYPT_SALT_ROUND = '4';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-cloudinary-key';
process.env.CLOUDINARY_API_SECRET = 'test-cloudinary-secret';
process.env.ACCESS_TOKEN_SECRET = 'test-access-secret-only-for-unit-tests-123456';
process.env.ACCESS_TOKEN_EXPIRES = '1d';
process.env.REFRESH_TOKEN_SECRET = 'test-refresh-secret-only-for-unit-tests-123456';
process.env.REFRESH_TOKEN_EXPIRES = '30d';
process.env.MFA_TOKEN_SECRET = 'test-mfa-secret-only-for-unit-tests-123456';
process.env.RESET_PASSWORD_TOKEN_SECRET = 'test-reset-secret-only-for-unit-tests-123456';
process.env.OPEN_ROUTER_API_KEY = 'test-openrouter-key';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_key_for_unit_tests';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_dummy_secret_for_unit_tests';
process.env.SMTP_HOST = 'localhost';
process.env.SMTP_PORT = '1025';
process.env.SMTP_USER = 'test@example.com';
process.env.SMTP_PASS = 'test-smtp-pass';
process.env.SMTP_FROM = 'test@example.com';

import http from 'node:http';
import type { Express } from 'express';

export const startTestServer = async (app: Express) => {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral test port');
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
};
