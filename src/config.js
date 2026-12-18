// Reads environment variables once, with defaults (see SYSTEM_OVERVIEW.md §8).
const path = require('path');

module.exports = {
  port: Number(process.env.PORT) || 3000,
  dbPath: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'taskflow.db'),
  authSecret: process.env.AUTH_SECRET || null,
  tokenTtlHours: Number(process.env.TOKEN_TTL_HOURS) || 12,
  demoEmail: process.env.DEMO_EMAIL || 'admin@taskflow.com',
  demoPassword: process.env.DEMO_PASSWORD || 'Admin123!',
  demoName: process.env.DEMO_NAME || 'Alex Morgan',
  allowDataReset: process.env.ALLOW_DATA_RESET !== 'false',
};
