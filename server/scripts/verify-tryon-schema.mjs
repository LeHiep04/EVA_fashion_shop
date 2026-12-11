import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import mysql from "mysql2/promise";

const [mysqld, fixturePath, auditPath] = process.argv.slice(2);
assert.ok(mysqld && fixturePath && auditPath, "Usage: verify-tryon-schema.mjs <mysqld> <schema-only fixture JSON> <ignored audit dir>");
const out = resolve(auditPath);
assert.equal(out, resolve("backup/eva-1.3.1-audit"));
const schema = "eva_tryon_" + randomUUID().replaceAll("-", "");
const restored = schema + "_restore";
const host = "127.0.0.1";
const marker = randomBytes(16);
const exec = promisify(execFile);
const zero = Buffer.alloc(16);
const sqlMode = "STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,NO_ENGINE_SUBSTITUTION";
const usage = "luot_su_dung_thu_do";
const history = "lich_su_thu_do";
const results = [];
const statements = await readFile(new URL("../migrations/011_create_virtual_tryon_tables.sql", import.meta.url), "utf8");
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
assert.equal(Object.keys(fixture).length, 31);
for (const [table, ddl] of Object.entries(fixture)) {
  assert.match(table, /^[a-z][a-z_0-9]+$/);
  assert.ok(ddl.startsWith("CREATE TABLE `" + table + "` ("));
}
const datadir = await mkdtemp(join(await realpath(out), "mysql-"));
const listener = createServer().listen(0, host);
await once(listener, "listening");
const port = listener.address().port;
assert.ok(port > 1024 && port !== 3306);
const settings = { host, port, user: "root", password: "", dateStrings: true, multipleStatements: false, connectTimeout: 800 };
const baseArgs = ["--no-defaults", `--datadir=${datadir}`, "--innodb-buffer-pool-size=64M", "--innodb-redo-log-capacity=32M"];
const connections = new Set();
let engine, stopped, uuid, admin, ready = false;

async function check(name, work) {
  try {
    await work();
    results.push({ name, result: "PASS" });
    console.log("PASS", name);
  } catch (error) {
    results.push({ name, result: "FAIL", code: error.code ?? error.name });
    throw error;
  }
}

async function identify(connection, database) {
  const [[identity]] = await connection.query("SELECT DATABASE() db,@@port port,@@datadir dir,@@server_uuid uuid");
  assert.equal(identity.port, port);
  assert.equal(await realpath(identity.dir), await realpath(datadir));
  assert.equal(identity.db, database ?? null);
  if (uuid) assert.equal(identity.uuid, uuid);
  return identity.uuid;
}

async function open(database, credentials = {}) {
  assert.ok(database === undefined || database === schema || database === restored);
  const c = await mysql.createConnection({ ...settings, ...credentials, database });
  connections.add(c);
  await identify(c, database);
  if (database) {
    // The marker lives in a scratch table outside the audited 31/33 table count.
  const [[row]] = await c.query("SELECT token FROM " + schema + "_guard.identity");
    assert.ok(marker.equals(row.token));
  }
  await c.query("SET SESSION sql_mode=?, time_zone='+00:00'", [sqlMode]);
  return c;
}

async function start() {
  engine = spawn(mysqld, [...baseArgs, `--port=${port}`, `--bind-address=${host}`, "--mysqlx=OFF",
    "--skip-log-bin", "--event-scheduler=OFF", "--default-time-zone=+00:00", `--sql-mode=${sqlMode}`],
  { windowsHide: true, stdio: "ignore" });
  stopped = once(engine, "exit");
  for (let i = 0; i < 100; i++) {
    try { admin = await open(); break; }
    catch (e) {
      if (!["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET"].includes(e.code)) throw e;
      assert.equal(engine.exitCode, null);
      await delay(150);
    }
  }
  assert.ok(admin);
  uuid = await identify(admin);
}

async function stop() {
  for (const c of connections) if (c !== admin) await c.end().catch(() => {});
  if (engine && engine.exitCode === null) {
    // Re-attest even at cleanup. Never send SHUTDOWN to an unidentified server.
    if (admin && ready) {
      await identify(admin);
      await admin.query("SHUTDOWN");
    } else engine.kill(); // Owned child only, before the SQL identity check.
    await stopped;
  }
  await admin?.end().catch(() => {});
  admin = undefined;
  connections.clear();
}

async function createFixture(database) {
  assert.ok(database === schema || database === restored);
  await admin.query("CREATE DATABASE " + database + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
  const c = await open(database);
  await c.query("SET SESSION foreign_key_checks=0");
  for (const ddl of Object.values(fixture)) await c.query(ddl);
  await c.query("SET SESSION foreign_key_checks=1");
  await c.query("INSERT INTO danh_muc (ma_dm,ten_dm) VALUES (1,'Try-On fixture')");
  await c.query("INSERT INTO san_pham (ma_sp,ma_dm,ten_sp,slug,gia) VALUES (1,1,'Fixture','fixture',1),(2,1,'Removable','removable',1)");
  for (let i = 1; i <= 26; i++) {
    await c.execute("INSERT INTO tai_khoan (ma_tk,email,mat_khau) VALUES (?,?,'fixture-only')", [i, `customer-${i}@example.invalid`]);
    await c.execute("INSERT INTO khach_hang (ma_kh,ma_tk,ho_ten) VALUES (?,?,'Fixture customer')", [i, i]);
  }
  return c;
}

async function snapshot(c, names) {
  const tables = {};
  for (const name of names) {
    const ident = c.escapeId(name);
    const [[ddl]] = await c.query("SHOW CREATE TABLE " + ident);
    const [[count]] = await c.query("SELECT COUNT(*) n FROM " + ident);
    const [[checksum]] = await c.query("CHECKSUM TABLE " + ident + " EXTENDED");
    tables[name] = { ddl: ddl["Create Table"], count: count.n, checksum: checksum.Checksum };
  }
  return tables;
}

async function cli(c, sql) {
  const [[{ db }]] = await c.query("SELECT DATABASE() db");
  await identify(c, db);
  const [[row]] = await c.query("SELECT token FROM " + schema + "_guard.identity");
  assert.ok(marker.equals(row.token));
  assert.ok(db === schema || db === restored);
  const child = spawn(join(dirname(mysqld), "mysql.exe"), [
    "--no-defaults", "--protocol=TCP", "--host=" + host, "--port=" + port,
    "--user=root", "--default-character-set=utf8mb4", "--database=" + db,
  ], { windowsHide: true, stdio: ["pipe", "ignore", "pipe"] });
  let err = "";
  child.stderr.setEncoding("utf8").on("data", part => { err += part; });
  child.stdin.on("error", () => {});
  child.stdin.end(sql);
  const [code] = await once(child, "close");
  assert.equal(code, 0, err);
}

const stamp = "2026-12-10 16:59:30.000000";
const later = "2026-12-10 17:01:30.000000";
const old = "2025-01-01 00:00:00.000000";

function row(overrides = {}) {
  return {
    ma_luot: randomBytes(16), loai: "REQUEST", ma_kh: 1, ma_sp: 1,
    khoa_yeu_cau: randomBytes(16), dau_vet: randomBytes(32), phien_ban_dau_vet: 1,
    phien_ban_dong_y: "v1", model_id: "fal-ai/fashn/tryon/v1.6", category: "tops",
    provider_scope: "MOCK", ngay_quota: "2026-12-10", trang_thai: "RESERVED",
    quota: "HELD", tinh_phi: "NOT_SENT", giu_slot: 1, uoc_tinh_usd: "0.075",
    giu_cho_den: later, tao_luc: stamp, cap_nhat_luc: stamp, ...overrides,
  };
}

function sent(overrides = {}) {
  return { trang_thai: "SUBMITTING", tinh_phi: "POSSIBLE", ma_dispatch: randomBytes(16),
    cho_phep_gui_luc: stamp, ...overrides };
}

function output(state = "SUCCEEDED", overrides = {}) {
  return sent({ trang_thai: state, quota: "COUNTED", tinh_phi: "OUTPUT_CONFIRMED",
    giu_slot: 0, provider_request_id: randomUUID(), da_nhan_id_luc: stamp,
    provider_xong_luc: later, dong_luc: state === "STORING" ? null : later,
    cap_nhat_luc: later, ...overrides });
}

async function insert(c, table, obj) {
  const fields = Object.keys(obj);
  await c.query("INSERT INTO " + table + " (" + fields.map(f => c.escapeId(f)).join(",") + ") VALUES ("
    + fields.map(() => "?").join(",") + ")", Object.values(obj));
  return obj.ma_luot;
}

function image(id, overrides = {}) {
  return { ma_luot: id, storage_key: "fixture/" + id.toString("hex"), mime: "image/jpeg",
    kich_thuoc_byte: 100, chieu_rong: 20, chieu_cao: 20, tao_luc: later,
    het_han_luc: "2027-01-09 17:01:30.000000", trang_thai_anh: "READY", ...overrides };
}

const rejected = (fn, code) => assert.rejects(fn, { code });
const checkReject = "ER_CHECK_CONSTRAINT_VIOLATED";
const triggerReject = "ER_SIGNAL_EXCEPTION";
const fkReject = "ER_ROW_IS_REFERENCED_2";

async function underMutex(c, action) {
  await c.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
  await c.beginTransaction();
  try {
    const [[lock]] = await c.execute("SELECT loai FROM " + usage + " WHERE ma_luot=? FOR UPDATE", [zero]);
    assert.equal(lock?.loai, "LOCK", "Missing quota sentinel");
    const value = await action();
    await c.commit();
    return value;
  } catch (e) { await c.rollback(); throw e; }
}

async function count(c, where, args = []) {
  const [[r]] = await c.query("SELECT COUNT(*) n FROM " + usage + " WHERE loai='REQUEST' AND " + where, args);
  return r.n;
}

// Independent SQL harness. Clock injection is confined to the fixture.
async function admit(c, candidate) {
  return underMutex(c, async () => {
    const [[prior]] = await c.execute("SELECT ma_luot, dau_vet FROM " + usage + " WHERE ma_kh=? AND khoa_yeu_cau=?",
      [candidate.ma_kh, candidate.khoa_yeu_cau]);
    if (prior) return prior.dau_vet.equals(candidate.dau_vet) ? "REPLAY" : "CONFLICT";
    const [[{ day }]] = await c.query("SELECT DATE(DATE_ADD(CAST(? AS DATETIME), INTERVAL 7 HOUR)) day", [candidate.tao_luc]);
    assert.equal(day, candidate.ngay_quota);
    const eligible = "ngay_quota=? AND quota IN ('HELD','COUNTED')";
    if (await count(c, eligible, [day]) >= 20) return "GLOBAL_QUOTA";
    if (await count(c, eligible + " AND ma_kh=?", [day, candidate.ma_kh]) >= 3) return "CUSTOMER_QUOTA";
    if (await count(c, "giu_slot=1") >= 2) return "GLOBAL_SLOT";
    if (await count(c, "giu_slot=1 AND ma_kh=?", [candidate.ma_kh])) return "CUSTOMER_SLOT";
    await insert(c, usage, candidate);
    return "RESERVED";
  });
}
try {
  try {
    await exec(mysqld, [...baseArgs, "--initialize-insecure"], { windowsHide: true, timeout: 60000 });
  } finally { await new Promise(resolveClose => listener.close(resolveClose)); }
  await start();
  ready = true;
  await admin.query("CREATE DATABASE " + schema + "_guard");
  await admin.query("CREATE TABLE " + schema + "_guard.identity (token BINARY(16) PRIMARY KEY)");
  await admin.execute("INSERT INTO " + schema + "_guard.identity VALUES (?)", [marker]);
  console.log("Verified isolated", host, port, uuid, basename(datadir), schema);
  let db = await createFixture(schema);
  const prior = await snapshot(db, Object.keys(fixture));
  await check("migration, additive 31→33, data/DDL stable, one sentinel and five triggers", async () => {
    await cli(db, statements);
    assert.equal((await db.query("SHOW TABLES"))[0].length, 33);
    assert.deepEqual(await snapshot(db, Object.keys(fixture)), prior);
    assert.equal(await count(db, "1"), 0);
    const [[sentinel]] = await db.execute("SELECT loai FROM " + usage + " WHERE ma_luot=?", [zero]);
    assert.equal(sentinel.loai, "LOCK");
    assert.equal((await db.query("SELECT ma_luot FROM " + usage))[0].length, 1);
    assert.equal((await db.query("SELECT ma_luot FROM " + history))[0].length, 0);
    const [triggers] = await db.query("SHOW TRIGGERS");
    assert.equal(triggers.length, 5);
    assert.ok(triggers.every(t => [usage, history].includes(t.Table) && t.sql_mode.includes("STRICT_ALL_TABLES")));
    assert.ok(triggers.every(t => /^root@localhost$/.test(t.Definer)));
    const [indexes] = await db.query("SHOW INDEX FROM " + usage);
    for (const key of ["uq_tryon_idempotency", "uq_tryon_provider", "idx_tryon_quota_global", "idx_tryon_quota_customer",
      "idx_tryon_slots", "idx_tryon_reconcile", "idx_tryon_history_owner", "idx_tryon_orphan_cleanup"]) {
      assert.ok(indexes.some(n => n.Key_name === key));
    }
  });
  await check("reapply fails without hiding a partial schema", async () => {
    await assert.rejects(() => cli(db,statements), /ERROR 1050/);
  });
  await check("runtime DML executes definer guards without granting DDL or TRIGGER", async () => {
    const password = randomBytes(20).toString("hex");
    await admin.query("CREATE USER 'tryon_fixture'@'localhost' IDENTIFIED BY ?", [password]);
    await admin.query("GRANT SELECT ON " + schema + "_guard.identity TO 'tryon_fixture'@'localhost'");
    await admin.query("GRANT SELECT, INSERT, UPDATE, DELETE ON " + schema + "." + usage + " TO 'tryon_fixture'@'localhost'");
    const runtime=await open(schema,{user:"tryon_fixture",password});
    await runtime.beginTransaction();
    try{
      await insert(runtime,usage,row());
      await rejected(() => runtime.query("DELETE FROM "+usage+" WHERE loai='LOCK'"),triggerReject);
      const grants=JSON.stringify((await runtime.query("SHOW GRANTS"))[0]);
      assert.doesNotMatch(grants, /(?:CREATE|DROP|ALTER|TRIGGER|ALL PRIVILEGES)/i);
    }finally{await runtime.rollback();await runtime.end();connections.delete(runtime)}
  });

  // Keep isolated constraint cases independent from quota fixtures.
  await db.beginTransaction();
  try {
    await check("customer/product FK, owner required, primary and scoped idempotency key", async () => {
      const job = row();
      await insert(db, usage, job);
      await rejected(() => insert(db, usage, job), "ER_DUP_ENTRY");
      await rejected(() => insert(db, usage, {...job, ma_luot:randomBytes(16)}), "ER_DUP_ENTRY");
      await insert(db, usage, {...job, ma_luot:randomBytes(16), ma_kh:2});
      for (const field of ["ma_kh","ma_sp"]) {
        await rejected(() => insert(db, usage, row({[field]:null})), triggerReject);
        await rejected(() => insert(db, usage, row({[field]:999999})), "ER_NO_REFERENCED_ROW_2");
      }
    });
    await check("LOCK protected from UPDATE/DELETE, duplicate insertion and history", async () => {
      await rejected(() => db.query("DELETE FROM " + usage + " WHERE loai='LOCK'"), triggerReject);
      for (const assign of ["loai='REQUEST'", "ma_kh=1", "giu_slot=2"]) {
        await rejected(() => db.query("UPDATE " + usage + " SET " + assign + " WHERE loai='LOCK'"), triggerReject);
      }
      await rejected(() => insert(db, usage, row({ma_luot:zero, loai:"LOCK"})), triggerReject);
      await rejected(() => insert(db, usage, row({ma_luot:zero})), checkReject);
      await rejected(() => insert(db, history, image(zero)), triggerReject);
    });
    await check("NULL, slot, time, lease, invalid category and ACK checks", async () => {
      for (const fields of [{quota:null}, {dau_vet:null}, {giu_slot:2}, {cap_nhat_luc:old},
        {lease_token:randomBytes(16)}, {provider_request_id:"missing-ack"}, {giu_cho_den:stamp}]) {
        await rejected(() => insert(db, usage, row(fields)), checkReject);
      }
      await rejected(() => insert(db, usage, row({category:"shoes"})), "WARN_DATA_TRUNCATED");
    });
    await check("provider ID unique by scope and PROCESSING requires ID", async () => {
      const fields=sent({trang_thai:"PROCESSING",provider_request_id:"fixture-provider",da_nhan_id_luc:stamp});
      await insert(db,usage,row(fields));
      await rejected(() => insert(db,usage,row(fields)), "ER_DUP_ENTRY");
      await insert(db,usage,row({...fields,provider_scope:"FAL_LIVE"}));
      await rejected(() => insert(db,usage,row(sent({trang_thai:"PROCESSING"}))),checkReject);
    });
    await check("SUBMITTING and UNKNOWN require hold, token and slot; UNKNOWN can lack provider ID", async () => {
      for(const state of ["SUBMITTING","UNKNOWN"]){
        await insert(db,usage,row(sent({trang_thai:state})));
        for(const fields of [{giu_slot:0},{quota:"RELEASED"},{ma_dispatch:null},{dong_luc:later}])
          await rejected(() => insert(db,usage,row(sent({trang_thai:state,...fields}))),checkReject);
      }
    });
    await check("FAILED no-dispatch, verified nonbillable, terminal unknown fee and billed", async () => {
      const failed={trang_thai:"FAILED",giu_slot:0,dong_luc:later,cap_nhat_luc:later};
      await insert(db,usage,row({...failed,quota:"RELEASED"}));
      const reported=sent({...failed,provider_xong_luc:later,bang_chung_ref:"fixture-terminal",
        doi_soat_boi:"fixture-reviewer",doi_soat_ly_do:"TEST",quota:"COUNTED",tinh_phi:"UNDETERMINED"});
      await insert(db,usage,row(reported));
      await rejected(() => insert(db,usage,row({...reported,quota:"RELEASED"})), checkReject);
      await rejected(() => insert(db,usage,row({...reported,provider_xong_luc:null})), checkReject);
      await rejected(() => insert(db,usage,row({...reported,tinh_phi:"BILLED"})), checkReject);
      await insert(db,usage,row({...reported,tinh_phi:"BILLED",thuc_te_usd:"0.075",doi_soat_luc:later}));
      await insert(db,usage,row({...reported,tinh_phi:"NO_CHARGE",quota:"RELEASED",doi_soat_luc:later}));
    });
    await check("output/storage lifecycle, one history, image metadata and delete invariants", async () => {
      const pending=await insert(db,usage,row());
      const job=row(output("STORAGE_FAILED"));
      await insert(db,usage,job);
      await insert(db,usage,row(output("STORING")));
      await rejected(() => insert(db,usage,row(output("SUCCEEDED",{dong_luc:null}))),checkReject);
      for (const id of [pending,job.ma_luot,randomBytes(16)]) await rejected(() => insert(db,history,image(id)),triggerReject);
      await db.execute("UPDATE " + usage + " SET trang_thai='STORING',dong_luc=NULL WHERE ma_luot=?", [job.ma_luot]);
      await db.execute("UPDATE " + usage + " SET trang_thai='SUCCEEDED',dong_luc=? WHERE ma_luot=?", [later,job.ma_luot]);
      for (const fields of [{chieu_rong:0},{het_han_luc:later},{yeu_cau_xoa_luc:later}])
        await rejected(() => insert(db,history,image(job.ma_luot,fields)),checkReject);
      await insert(db,history,image(job.ma_luot));
      await rejected(() => insert(db,history,image(job.ma_luot)), "ER_DUP_ENTRY");
      await rejected(() => db.execute("UPDATE "+history+" SET trang_thai_anh='EXPIRED' WHERE ma_luot=?", [job.ma_luot]),checkReject);
      await rejected(() => db.execute("UPDATE "+history+" SET storage_key='different' WHERE ma_luot=?", [job.ma_luot]),triggerReject);
      const [[paid]]=await db.execute("SELECT tinh_phi,thuc_te_usd FROM "+usage+" WHERE ma_luot=?", [job.ma_luot]);
      assert.deepEqual(paid,{tinh_phi:"OUTPUT_CONFIRMED",thuc_te_usd:null});
    });
    await check("OWNER RESTRICT for history, UNKNOWN, unresolved ledger and account cascade", async () => {
      const cases=[
        row(output("SUCCEEDED",{ma_kh:23})),
        row(sent({trang_thai:"UNKNOWN",ma_kh:24})),
        row(output("STORAGE_FAILED",{ma_kh:25})),
      ];
      for(const job of cases){
        await insert(db,usage,job);
        if(job.ma_kh===23) await insert(db,history,image(job.ma_luot));
        await rejected(() => db.execute("DELETE FROM khach_hang WHERE ma_kh=?", [job.ma_kh]),fkReject);
        await rejected(() => db.execute("DELETE FROM tai_khoan WHERE ma_tk=?", [job.ma_kh]),fkReject);
      }
      const [[fk]]=await db.query("SELECT COUNT(*) n FROM khach_hang WHERE ma_kh BETWEEN 23 AND 25");
      assert.equal(fk.n,3);
    });
    await check("product delete SET NULL keeps history; product rekey is restricted", async () => {
      const job=row(output("SUCCEEDED",{ma_sp:2}));
      await insert(db,usage,job);
      await insert(db,history,image(job.ma_luot,{ten_sp_snapshot:"Removable"}));
      await rejected(() => db.query("UPDATE san_pham SET ma_sp=22 WHERE ma_sp=2"),fkReject);
      await db.query("DELETE FROM san_pham WHERE ma_sp=2");
      const [[result]]=await db.execute("SELECT ma_sp,ten_sp_snapshot FROM "+usage+" JOIN "+history+" USING(ma_luot) WHERE ma_luot=?", [job.ma_luot]);
      assert.deepEqual(result,{ma_sp:null,ten_sp_snapshot:"Removable"});
    });
    await check("guarded purge preserves ledger; authorized age and cleanup permits eventual account deletion", async () => {
      const job=row({ma_kh:26,ngay_quota:"2025-01-01",tao_luc:old,cap_nhat_luc:old,
        giu_cho_den:null,dong_luc:old,trang_thai:"FAILED",quota:"RELEASED",giu_slot:0});
      await insert(db,usage,job);
      await rejected(() => db.execute("DELETE FROM "+usage+" WHERE ma_luot=?", [job.ma_luot]),triggerReject);
      await db.execute("UPDATE "+usage+" SET don_dep_anh='VERIFIED' WHERE ma_luot=?", [job.ma_luot]);
      await db.execute("DELETE FROM "+usage+" WHERE ma_luot=?", [job.ma_luot]);
      await db.query("DELETE FROM tai_khoan WHERE ma_tk=26");
      assert.equal((await db.query("SELECT ma_kh FROM khach_hang WHERE ma_kh=26"))[0].length,0);
    });
  } finally { await db.rollback(); }

  let peers = await Promise.all(Array.from({length:21}, () => open(schema)));
  await check("SQL HARNESS replay, customer slot, 2 global slots and UNKNOWN across midnight", async () => {
    const first=row(), other=row({ma_kh:2});
    assert.equal(await admit(db,first),"RESERVED");
    assert.equal(await admit(peers[0],first),"REPLAY");
    assert.equal(await admit(peers[0],{...first,dau_vet:randomBytes(32)}),"CONFLICT");
    assert.equal(await admit(peers[0],row()),"CUSTOMER_SLOT");
    assert.equal(await admit(peers[1],other),"RESERVED");
    await underMutex(db,()=>db.query("UPDATE "+usage+" SET ? WHERE ma_luot=?", [sent({trang_thai:"UNKNOWN"}),first.ma_luot]));
    await underMutex(db,()=>db.query("UPDATE "+usage+" SET ? WHERE ma_luot=?", [sent({trang_thai:"UNKNOWN"}),other.ma_luot]));
    assert.equal(await admit(peers[2],row({ma_kh:3,tao_luc:later,cap_nhat_luc:later,
      giu_cho_den:"2026-12-10 17:10:00.000000",ngay_quota:"2026-12-11"})),"GLOBAL_SLOT");
    await underMutex(db,()=>db.query("UPDATE "+usage+" SET trang_thai='FAILED',quota='COUNTED',tinh_phi='UNDETERMINED',giu_slot=0,"
      +"dong_luc=?,provider_xong_luc=?,bang_chung_ref='fixture-terminal',doi_soat_boi='fixture',doi_soat_ly_do='TEST' WHERE trang_thai='UNKNOWN'",[later,later]));
  });
  await check("SQL HARNESS customer quota and history delete do not refund quota", async () => {
    const succeeded=row(output());
    await underMutex(db,async()=>{await insert(db,usage,succeeded); await insert(db,history,image(succeeded.ma_luot));});
    await rejected(()=>db.execute("DELETE FROM "+usage+" WHERE ma_luot=?", [succeeded.ma_luot]),triggerReject);
    await db.execute("DELETE FROM "+history+" WHERE ma_luot=?", [succeeded.ma_luot]);
    await underMutex(db,()=>insert(db,usage,row(output())));
    assert.equal(await admit(peers[0],row()),"CUSTOMER_QUOTA");
  });
  await check("SQL HARNESS 21 independent contenders, only one twentieth admission", async () => {
    const current=await count(db,"ngay_quota='2026-12-10'");
    await underMutex(db,async()=>{
      for(let i=current;i<19;i++) await insert(db,usage,row(output("SUCCEEDED",{ma_kh:i+2})));
    });
    const replies=await Promise.all(peers.map((c,i)=>admit(c,row({ma_kh:i+3}))));
    assert.equal(replies.filter(s=>s==="RESERVED").length,1);
    assert.equal(replies.filter(s=>s==="GLOBAL_QUOTA").length,20);
    assert.equal(await count(db,"ngay_quota='2026-12-10' AND quota IN ('HELD','COUNTED')"),20);
  });
  await check("SQL HARNESS stale REPEATABLE READ contrasted with READ COMMITTED", async () => {
    const c=peers[0];
    await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await c.beginTransaction();
    const filter="ngay_quota='2025-01-01'";
    try{
      assert.equal(await count(c,filter),0);
      await underMutex(db,()=>insert(db,usage,row(output("SUCCEEDED",{ngay_quota:"2025-01-01"}))));
      await c.execute("SELECT ma_luot FROM "+usage+" WHERE ma_luot=? FOR UPDATE",[zero]);
      assert.equal(await count(c,filter),0);
    }finally{await c.rollback()}
    assert.equal(await underMutex(c,()=>count(c,filter)),1);
  });
  await check("SQL HARNESS expiry and dispatch race through mutex and CAS; retain original day", async () => {
    const job=row({ma_kh:26,giu_cho_den:"2026-12-10 17:02:00.000000"});
    await underMutex(db,()=>insert(db,usage,job));
    const race=await Promise.all([
      underMutex(peers[0],async()=> (await peers[0].query("UPDATE "+usage+" SET ? WHERE ma_luot=? AND trang_thai='RESERVED' AND giu_cho_den>?",
        [sent({cho_phep_gui_luc:later}),job.ma_luot,later]))[0].affectedRows),
      underMutex(peers[1],async()=> (await peers[1].execute("UPDATE "+usage+" SET trang_thai='FAILED',quota='RELEASED',giu_slot=0,dong_luc=? WHERE ma_luot=? AND trang_thai='RESERVED' AND giu_cho_den<=?",
        ["2026-12-10 17:02:01.000000",job.ma_luot,"2026-12-10 17:02:01.000000"]))[0].affectedRows),
    ]);
    assert.equal(race.reduce((a,b)=>a+b,0),1);
    const [[proof]]=await db.execute("SELECT ngay_quota FROM "+usage+" WHERE ma_luot=?", [job.ma_luot]);
    assert.equal(proof.ngay_quota,"2026-12-10");
  });
  const residentJob=row(output());
  await underMutex(db,async()=>{await insert(db,usage,residentJob); await insert(db,history,image(residentJob.ma_luot));});
  await check("SQL HARNESS refuses admission when sentinel is missing", async () => {
    const probe=peers[0];
    await probe.query("CREATE TEMPORARY TABLE " + usage + " (ma_luot BINARY(16) PRIMARY KEY, loai VARCHAR(8))");
    try { await assert.rejects(() => admit(probe,row()), /Missing quota sentinel/); }
    finally { await probe.query("DROP TEMPORARY TABLE " + usage); }
  });
  await check("dump/restore with MySQL CLI preserves rows, DDL, index, FK, checks and trigger guards", async () => {
    const copy=await createFixture(restored);
    await identify(db,schema);
    const {stdout}=await exec(join(dirname(mysqld),"mysqldump.exe"),[
      "--no-defaults","--protocol=TCP","--host="+host,"--port="+port,"--user=root","--triggers",
      "--single-transaction","--no-tablespaces","--set-gtid-purged=OFF","--hex-blob",schema,usage,history,
    ],{windowsHide:true,encoding:"utf8",timeout:20000});
    const source=await snapshot(db,[usage,history]);
    await cli(copy,stdout);
    const explicitCharset = tables => Object.fromEntries(Object.entries(tables).map(([table, item]) => [
      table, {...item, ddl:item.ddl.replaceAll(" CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci", " COLLATE utf8mb4_unicode_ci")},
    ]));
    assert.deepEqual(explicitCharset(await snapshot(copy,[usage,history])),explicitCharset(source));
    const columnTypes = async connection => (await connection.query(`SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,
      CHARACTER_SET_NAME,COLLATION_NAME,IS_NULLABLE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (?,?) ORDER BY TABLE_NAME,ORDINAL_POSITION`,[usage,history]))[0];
    assert.deepEqual(await columnTypes(copy),await columnTypes(db));
    const [triggers1]=await db.query("SHOW TRIGGERS");
    const [triggers2]=await copy.query("SHOW TRIGGERS");
    const normalize=rows=>rows.map(({Created,...t})=>t).sort((a,b)=>a.Trigger.localeCompare(b.Trigger));
    assert.deepEqual(normalize(triggers2),normalize(triggers1));
    await rejected(()=>copy.query("DELETE FROM "+usage+" WHERE loai='LOCK'"),triggerReject);
    await rejected(()=>insert(copy,history,image(zero)),triggerReject);
    await rejected(()=>insert(copy,usage,row({giu_slot:2})),checkReject);
  });
  const persisted=await snapshot(db,[usage,history]);
  await check("SQL HARNESS server restart preserves quotas, sentinel, jobs and history", async () => {
    await stop();
    await start();
    db=await open(schema);
    assert.deepEqual(await snapshot(db,[usage,history]),persisted);
    assert.equal(await admit(db,row({ma_kh:26})),"GLOBAL_QUOTA");
  });
} catch (e) {
  console.error(e.stack);
  if (!results.some(r=>r.result==="FAIL")) results.push({name:"fixture infrastructure",result:"FAIL",code:e.code??e.name});
  process.exitCode=1;
} finally {
  try {await stop()} catch(e){console.error(e.code??e.name);process.exitCode=1}
  await writeFile(join(out,"test-results.json"),JSON.stringify({kind:"SQL HARNESS",sha256:createHash("sha256").update(statements).digest("hex"),
    fixture:basename(datadir),port,uuid,schema,pass:results.filter(x=>x.result==="PASS").length,
    fail:results.filter(x=>x.result==="FAIL").length,skip:0,results},null,2)+"\n");
}
