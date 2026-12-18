import path from 'node:path';

const env = process.env;
const root = path.resolve(import.meta.dirname, '../..');

// `||` (not `??`) so that empty values in .env also fall back to the default.
export const config = {
  port: Number(env.PORT || 3000),
  dbPath: env.DB_PATH || path.join(root, 'data/taskflow.db'),
  clientDist: env.CLIENT_DIST || path.join(root, 'client/dist'),
  authSecret: env.AUTH_SECRET || '',
  tokenTtlHours: Number(env.TOKEN_TTL_HOURS || 12),
  allowReset: env.ALLOW_DATA_RESET !== 'false',
  demo: {
    email: env.DEMO_EMAIL || 'admin@taskflow.com',
    password: env.DEMO_PASSWORD || 'Admin123!',
    name: env.DEMO_NAME || 'Alex Morgan',
  },
};
