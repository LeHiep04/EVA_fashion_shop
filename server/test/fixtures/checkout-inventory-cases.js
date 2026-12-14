import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function run({ admin, check, drop, expect, ids, origin, quote, request, state, startWorker, withConnectionFault }) {
  const sku = 40, secondSku = 41, voucher = 30, flash = 31;
  const owner = "2", other = ids.other;
  const cart = (fields = {}) => ({ phuong_thuc: "COD", ma_dia_chi: 1, ma_voucher: voucher,
    items: [{ ma_bien_the: sku, so_luong: 1 }], ...fields });
  const quoteCod = (fields, customer = owner) => quote(cart(fields), customer);
  const keyOrder = (draft, key, customer = owner, target = origin) => request("/api/checkout", { body: draft, key, owner: customer, target });
  const resolve = (key, customer = owner) => request("/api/checkout/recover", { key, owner: customer, method: "POST" });
  const stock = async (id = sku) => (await admin.execute(`SELECT so_luong_ton AS quantity, CAST(stock_version AS CHAR) AS version
    FROM bien_the_san_pham WHERE ma_bien_the = CAST(? AS UNSIGNED)`, [String(id)]))[0][0];
  const setStock = (id, quantity, version) => request(`/api/inventory/${id}`, {
    method: "PATCH", role: "ADMIN", body: { so_luong_ton: quantity, stock_version: version },
  });
  const cancel = id => request(`/api/orders/my/${id}/cancel`, { method: "POST", owner });
  const intentCount = async () => (await admin.query("SELECT COUNT(*) AS total FROM checkout_intent"))[0][0].total;
  const uses = async () => (await admin.query(`SELECT da_su_dung FROM voucher WHERE ma_voucher IN (${voucher},${flash}) ORDER BY ma_voucher`))[0]
    .map(row => row.da_su_dung);
  const cartForOther = { ma_dia_chi: 11 };

  await admin.query(`INSERT INTO dia_chi (ma_dia_chi,ma_kh,nguoi_nhan,so_dien_thoai,dia_chi_chi_tiet,phuong_xa,quan_huyen,tinh_thanh,
      ghn_province_id,ghn_district_id,ghn_ward_code,ghn_address_version)
    SELECT 11,ma_kh,nguoi_nhan,so_dien_thoai,dia_chi_chi_tiet,phuong_xa,quan_huyen,tinh_thanh,
      ghn_province_id,ghn_district_id,ghn_ward_code,ghn_address_version FROM dia_chi WHERE ma_dia_chi = CAST(? AS UNSIGNED)`, [ids.otherAddress]);
  await admin.query("INSERT INTO kich_thuoc (ma_size,ten_size) VALUES (40,'Size fixture A'),(41,'Size fixture B'),(42,'Size fixture C')");
  await admin.query("INSERT INTO san_pham (ma_sp,ma_dm,ten_sp,slug,gia) VALUES (40,1,'Inventory fixture','inventory-fixture',150000)");
  await admin.query(`INSERT INTO bien_the_san_pham (ma_bien_the,ma_sp,ma_mau,ma_size,sku,so_luong_ton) VALUES
    (${sku},40,1,40,'STOCK-A',100),(${secondSku},40,1,41,'STOCK-B',100)`);
  await admin.query("UPDATE voucher SET trang_thai=0");
  await admin.query(`INSERT INTO voucher (ma_voucher,ma_code,ten_voucher,loai_giam,gia_tri_giam,so_luong,da_su_dung,ngay_bat_dau,ngay_ket_thuc,is_flash_sale)
    VALUES (${voucher},'GROUP4','Group4 regular','FIXED',10000,200,0,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 1 HOUR,0),
      (${flash},'GROUP4FLASH','Group4 flash','PERCENT',20,200,0,NOW()-INTERVAL 1 HOUR,NOW()+INTERVAL 1 HOUR,1)`);

  await check("G4-01", "valid COD, required UUID, stable fingerprint, conflict and once-only stock/voucher/flash", async () => {
    const draft = await quoteCod({ items: [{ ma_bien_the: sku, so_luong: 2 }] });
    const key = randomUUID(), before = await stock(), promotions = await uses();
    expect(await keyOrder(draft, undefined), 400, "IDEMPOTENCY_KEY_REQUIRED");
    for (const invalid of ["invalid", "a".repeat(1024)]) expect(await keyOrder(draft, invalid), 400, "IDEMPOTENCY_KEY_INVALID");
    const created = expect(await keyOrder(draft, key), 201);
    assert.equal(created.phuong_thuc, "COD");
    const normalized = { ...draft, ma_dia_chi: "1", ghi_chu: " ", items: [{ ma_bien_the: sku, so_luong: 1 }, { ma_bien_the: String(sku), so_luong: "1" }] };
    assert.equal(expect(await keyOrder(normalized, key), 200).ma_dh, created.ma_dh);
    for (const changed of [{ ghi_chu: "Changed" }, { ma_voucher: null }, { items: [{ ma_bien_the: sku, so_luong: 1 }] },
      { ma_dia_chi: 11 }, { phuong_thuc: "BANKING" }]) {
      expect(await keyOrder({ ...draft, ...changed }, key), 409, "CHECKOUT_IDEMPOTENCY_CONFLICT");
    }
    assert.equal((await stock()).quantity, before.quantity - 2);
    assert.deepEqual(await uses(), [promotions[0] + 1, promotions[1] + 2]);
  });

  await check("G4-02", "eight checkout requests across two processes, worker restart, expired quote and changed catalog", async () => {
    const draft = await quoteCod(), key = randomUUID(), before = await state();
    const worker = await startWorker();
    let created;
    try {
      const outcomes = await Promise.all(Array.from({ length: 8 }, (_, i) => keyOrder(draft, key, owner, i % 2 ? worker.origin : origin)));
      assert.deepEqual(outcomes.map(outcome => outcome.status).sort(), [200,200,200,200,200,200,200,201]);
      created = outcomes.find(outcome => outcome.status === 201).body.data;
      assert.ok(outcomes.every(outcome => outcome.body.data.ma_dh === created.ma_dh));
      assert.equal((await state()).orders, before.orders + 1);
    } finally { await worker.stop(); }
    const restarted = await startWorker();
    try {
      await admin.execute("UPDATE checkout_shipping_quote SET expires_ms = 1 WHERE quote_id = ?", [Buffer.from(draft.quote_id, "base64url")]);
      await admin.query("UPDATE san_pham SET gia=180000 WHERE ma_sp=40");
      await admin.query("UPDATE bien_the_san_pham SET so_luong_ton=0 WHERE ma_bien_the=40");
      const replay = expect(await keyOrder(draft, key, owner, restarted.origin), 200);
      assert.equal(replay.ma_dh, created.ma_dh);
      assert.equal(replay.tong_tien, created.tong_tien);
      assert.equal((await state()).orders, before.orders + 1);
    } finally {
      await restarted.stop();
      await admin.query("UPDATE san_pham SET gia=150000 WHERE ma_sp=40");
      await admin.query("UPDATE bien_the_san_pham SET so_luong_ton=90 WHERE ma_bien_the=40");
    }
  });

  await check("G4-03", "owner-scoped recovery, separate same key, closes empty attempts before any delayed POST", async () => {
    const key = randomUUID();
    const a = expect(await keyOrder(await quoteCod(), key), 201);
    expect(await resolve(key, other), 200);
    assert.equal((await resolve(key, other)).body.data, null);
    assert.equal(expect(await resolve(key), 200).ma_dh, a.ma_dh);
    const otherDraft = await quoteCod(cartForOther, other);
    expect(await keyOrder(otherDraft, key, other), 409, "CHECKOUT_INTENT_CLOSED");
    const separateKey = randomUUID();
    const [first, second] = await Promise.all([keyOrder(await quoteCod(), separateKey), keyOrder(otherDraft, separateKey, other)]);
    assert.notEqual(expect(first, 201).ma_dh, expect(second, 201).ma_dh);
  });

  await check("G4-04", "rollback after stock writes restores promotion, stock version, intent and quote", async () => {
    const draft = await quoteCod(), key = randomUUID(), before = await state(), inventory = await stock(), intents = await intentCount();
    await withConnectionFault((_conn, method, [sql], execute) => {
      if (method === "execute" && sql.includes("INSERT INTO checkout_intent")) throw new Error("Fixture checkout intent failure");
      return execute();
    }, async () => expect(await keyOrder(draft, key), 500, "SHIPPING_CHECKOUT_FAILED"));
    assert.deepEqual(await state(), before);
    assert.deepEqual(await stock(), inventory);
    assert.equal(await intentCount(), intents);
    expect(await keyOrder(draft, key), 201);
  });

  await check("G4-05", "lost response preserves COD order and a genuinely different intent can create a new one", async () => {
    const draft = await quoteCod(), key = randomUUID(), before = await state();
    drop();
    await assert.rejects(() => keyOrder(draft, key), { name: "TypeError" });
    const received = expect(await keyOrder(draft, key), 200);
    assert.equal(expect(await resolve(key), 200).ma_dh, received.ma_dh);
    expect(await keyOrder(draft, randomUUID()), 409, "SHIPPING_QUOTE_ALREADY_USED");
    assert.notEqual(expect(await keyOrder(await quoteCod(), randomUUID()), 201).ma_dh, received.ma_dh);
    assert.equal((await state()).orders, before.orders + 2);
  });

  const existing = (id, size, label, extra = {}) => ({ ma_bien_the: id, ma_mau: 1, ma_size: size, sku: label, gia_rieng: "", ...extra });
  const variants = () => [existing(sku, 40, "STOCK-A"), existing(secondSku, 41, "STOCK-B")];
  const product = (name, rows, removed = []) => {
    const body = new FormData();
    for (const [key, value] of Object.entries({ ten_sp: name, slug: "inventory-fixture", ma_dm: "1", gia: "150000",
      variants: JSON.stringify(rows), removedStockVersions: JSON.stringify(removed) })) {
      body.set(key, value);
    }
    return request("/api/products/40", { method: "PUT", body, role: "ADMIN" });
  };

  await check("G4-06", "metadata and price edits preserve quantity and version, new variants keep their identity", async () => {
    const initial = await stock();
    const rows = variants();
    rows[0].gia_rieng = "151000";
    rows.push({ ma_mau: 1, ma_size: 42, sku: "STOCK-NEW", so_luong_ton: 7, gia_rieng: "" });
    expect(await product("Inventory fixture updated", rows), 200);
    assert.deepEqual(await stock(), initial);
    const [[added]] = await admin.query("SELECT CAST(ma_bien_the AS CHAR) AS ma_bien_the FROM bien_the_san_pham WHERE sku='STOCK-NEW'");
    assert.deepEqual(await stock(added.ma_bien_the), { quantity: 7, version: "0" });
    const detail = expect(await request("/api/products/admin/40", { role: "ADMIN" }), 200);
    assert.equal(detail.variants.find(variant => variant.sku === "STOCK-NEW").ma_bien_the, added.ma_bien_the);
    expect(await product("Must not delete an unseen variant", variants()), 409, "STOCK_VERSION_CONFLICT");
    expect(await product("Inventory fixture updated", variants(), [[added.ma_bien_the, "0"]]), 200);
  });

  await check("G4-07", "one CAS winner across Admin updates, stale and negative writes declined", async () => {
    const initial = await stock();
    expect(await setStock(sku, -1, initial.version), 400);
    expect(await setStock(sku, 20, undefined), 428, "STOCK_VERSION_REQUIRED");
    const outcomes = await Promise.all([setStock(sku, 70, initial.version), setStock(sku, 71, initial.version)]);
    assert.deepEqual(outcomes.map(outcome => outcome.status).sort(), [200,409]);
    expect(outcomes.find(outcome => outcome.status === 409), 409, "STOCK_VERSION_CONFLICT");
    assert.equal(BigInt((await stock()).version), BigInt(initial.version) + 1n);
  });

  await check("G4-08", "purchase followed by concurrent cancellations detects ABA and keeps historical variant", async () => {
    const initial = await stock(), full = await quoteCod();
    const purchased = expect(await keyOrder(full, randomUUID()), 201);
    expect(await setStock(sku, initial.quantity + 1, initial.version), 409, "STOCK_VERSION_CONFLICT");
    const cancelled = await Promise.all([cancel(purchased.ma_dh), cancel(purchased.ma_dh)]);
    assert.deepEqual(cancelled.map(result => result.status), [200,200]);
    const restored = await stock();
    assert.equal(restored.quantity, initial.quantity);
    assert.equal(BigInt(restored.version), BigInt(initial.version) + 2n);
    expect(await setStock(sku, initial.quantity + 1, initial.version), 409, "STOCK_VERSION_CONFLICT");
    expect(await product("Inventory fixture updated", [variants()[1]], [[sku, initial.version]]), 409, "STOCK_VERSION_CONFLICT");
    expect(await product("Inventory fixture updated", [variants()[1]], [[sku, restored.version]]), 200);
    const [[linked]] = await admin.execute(`SELECT bt.ma_bien_the, bt.trang_thai FROM chi_tiet_don_hang ct
      JOIN bien_the_san_pham bt ON bt.ma_bien_the=ct.ma_bien_the WHERE ct.ma_dh=CAST(? AS UNSIGNED)`, [String(purchased.ma_dh)]);
    assert.deepEqual(linked, { ma_bien_the: sku, trang_thai: 0 });
    await admin.query("UPDATE bien_the_san_pham SET trang_thai=1 WHERE ma_bien_the=40");
  });

  await check("G4-09", "multi-variant change is atomic when one version is stale", async () => {
    const [first, second] = await Promise.all([stock(), stock(secondSku)]);
    expect(await setStock(secondSku, second.quantity - 1, second.version), 200);
    const update = [existing(sku, 40, "STOCK-A", { so_luong_ton: 12, stock_version: first.version }),
      existing(secondSku, 41, "STOCK-B", { so_luong_ton: 22, stock_version: second.version })];
    expect(await product("Must roll back", update), 409, "STOCK_VERSION_CONFLICT");
    assert.deepEqual(await stock(), first);
    assert.equal((await stock(secondSku)).quantity, second.quantity - 1);
    const [[row]] = await admin.query("SELECT ten_sp FROM san_pham WHERE ma_sp=40");
    assert.equal(row.ten_sp, "Inventory fixture updated");
  });

  await check("G4-10", "simultaneous Admin change and checkout conserve stock in either lock order", async () => {
    const initial = await stock(), draft = await quoteCod();
    const [adminUpdate, customerOrder] = await Promise.all([
      setStock(sku, 50, initial.version), keyOrder(draft, randomUUID()),
    ]);
    expect(customerOrder, 201);
    if (adminUpdate.status === 200) assert.equal((await stock()).quantity, 49);
    else {
      expect(adminUpdate, 409, "STOCK_VERSION_CONFLICT");
      assert.equal((await stock()).quantity, initial.quantity - 1);
    }
  });

  await check("G4-11", "two Customer connections contend for last unit without oversell or negative stock", async () => {
    expect(await setStock(sku, 1, (await stock()).version), 200);
    const [a, b] = await Promise.all([quoteCod(), quoteCod(cartForOther, other)]);
    const worker = await startWorker();
    try {
      const results = await Promise.all([keyOrder(a, randomUUID()), keyOrder(b, randomUUID(), other, worker.origin)]);
      assert.deepEqual(results.map(result => result.status).sort(), [201,400]);
      assert.equal((await stock()).quantity, 0);
    } finally { await worker.stop(); }
  });

  await check("G4-12", "two expiry jobs restore banking stock and increment the version exactly once", async () => {
    const { expireBankingOrder } = await import("../../src/services/order.service.js");
    const initial = await stock(secondSku);
    const draft = await quote(cart({ phuong_thuc: "BANKING", items: [{ ma_bien_the: String(secondSku), so_luong: 1 }] }), owner);
    const key = randomUUID();
    const { ma_dh, payment } = expect(await keyOrder(draft, key), 201);
    await admin.execute(`UPDATE yeu_cau_thanh_toan SET tao_luc=UTC_TIMESTAMP(6)-INTERVAL 16 MINUTE,
      het_han_luc=tao_luc+INTERVAL 15 MINUTE, thu_lai_sau=het_han_luc, cap_nhat_luc=tao_luc
      WHERE ma_yeu_cau=CAST(? AS UNSIGNED)`, [payment.request_id]);
    await Promise.all([expireBankingOrder(ma_dh, payment.request_id), expireBankingOrder(ma_dh, payment.request_id)]);
    const restored = await stock(secondSku);
    assert.equal(restored.quantity, initial.quantity);
    assert.equal(BigInt(restored.version), BigInt(initial.version) + 2n);
    const replay = expect(await keyOrder(draft, key), 200);
    assert.equal(replay.payment.request_id, payment.request_id);
    assert.equal(replay.payment.request_status, "EXPIRED");
  });
}
