import assert from "node:assert/strict";
import { once } from "node:events";
import { realpath } from "node:fs/promises";

assert.ok(process.connected && /^eva_sepay_[a-f\d]{32}$/.test(process.env.DB_NAME));
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.ok(+process.env.DB_PORT > 1024 && +process.env.DB_PORT !== 3306);
globalThis.fetch = () => assert.fail("External transport is disabled for checkout fixtures");
const { default: db } = await import("../../src/config/database.js");
const [[identity]] = await db.query("SELECT DATABASE() AS name, @@port AS port, @@datadir AS directory");
assert.equal(identity.name, process.env.DB_NAME);
assert.equal(identity.port, +process.env.DB_PORT);
assert.equal(await realpath(identity.directory), await realpath(process.argv[2]));
const { default: app } = await import("../../src/app.js");
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
process.send(server.address().port);
process.once("message", async message => {
  assert.equal(message, "stop");
  const closed = new Promise(resolve => server.close(resolve));
  server.closeAllConnections();
  await closed;
  await db.end();
  process.disconnect();
});
