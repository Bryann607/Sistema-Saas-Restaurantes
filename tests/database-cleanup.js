'use strict';

async function closeTestDatabase(db, schema) {
  if (!db) return;
  try {
    if (db.dialect === 'postgres') await db.exec(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await db.close();
  }
}

module.exports = { closeTestDatabase };
