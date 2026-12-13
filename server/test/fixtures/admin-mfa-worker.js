import assert from "node:assert/strict";
import { once } from "node:events";
import { realpath } from "node:fs/promises";
import mysql from "mysql2/promise";

assert.ok(process.connected);
assert.equal(process.env.DB_NAME, "eva_auth_fixture");
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.ok(Number(process.env.DB_PORT) > 1024 && Number(process.env.DB_PORT) !== 3306);
const witness = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
try {
  const [[row]] = await witness.query("SELECT @@datadir AS dir, @@port AS port");
  assert.equal(await realpath(row.dir), await realpath(process.argv[2]));
  assert.equal(row.port, Number(process.env.DB_PORT));
} finally { await witness.end(); }
globalThis.fetch = () => assert.fail("No external transport allowed in Admin MFA fixture");
const { default: app } = await import("../../src/app.js");
const { default: pool } = await import("../../src/config/database.js");
const listener = app.listen(0, "127.0.0.1");
await once(listener, "listening");
process.send({ port: listener.address().port });
let disconnected = false;
process.on("message", async action => {
  if (action === "db-down") {
    await pool.end();
    disconnected = true;
    process.send({ disconnected });
  }
  if (action === "stop") {
    listener.close();
    listener.closeAllConnections();
    if (!disconnected) await pool.end();
    process.disconnect();
  }
});
