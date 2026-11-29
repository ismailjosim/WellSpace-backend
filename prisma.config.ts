import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema',
  migrations: {
    path: 'prisma/schema/migrations',
  },
  datasource: {
    url: env('DIRECT_URL') || env('DATABASE_URL'),
  },
});
