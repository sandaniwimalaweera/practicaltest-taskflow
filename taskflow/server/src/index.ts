import { createApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';

const db = openDb(config.dbPath);
const server = createApp(db).listen(config.port, () => {
  console.log(`TaskFlow running on http://localhost:${config.port}`);
});

// Docker sends SIGTERM on stop: finish open requests, then close the database cleanly.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => { db.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
