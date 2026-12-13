import { userInfo } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readOrderId } from "../src/utils/order-id.js";

export async function runOperator(args, output = process.stdout) {
  const [action, ...options] = args;
  if (!["bootstrap", "reset"].includes(action) || !output.isTTY) throw new Error("INTERACTIVE_OPERATOR_REQUIRED");
  const { values } = parseArgs({ args: options, options: {
    account: { type: "string" }, environment: { type: "string" }, ticket: { type: "string" },
    database: { type: "string" },
  } });
  const operator = userInfo().username;
  if (!/^[\w.@ -]{1,96}$/.test(operator) || operator !== process.env.ADMIN_MFA_OPERATOR_OS_USER) {
    throw new Error("OPERATOR_IDENTITY_UNVERIFIED");
  }
  const id = readOrderId(values.account);
  const { adminMfaConfig } = await import("../src/config/admin-mfa.js");
  if (!id || !/^[\w.-]{1,96}$/.test(values.ticket ?? "") ||
      !adminMfaConfig.enabled || values.environment !== adminMfaConfig.environment ||
      !process.env.DB_NAME || values.database !== process.env.DB_NAME || !process.env.DB_HOST || !process.env.DB_USER) {
    throw new Error("VERIFY_ACCOUNT_TICKET_ENVIRONMENT_AND_DATABASE");
  }
  const { issueOperatorGrant } = await import("../src/services/admin-mfa.service.js");
  const grant = await issueOperatorGrant({ action, id, operator, ticket: values.ticket });
  output.write("Mã cấp quyền dùng một lần (15 phút)\n" + grant.challenge + "\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await import("dotenv/config");
  try { await runOperator(process.argv.slice(2)); }
  catch {
    process.stderr.write("Không thể cấp mã MFA. Xác minh terminal, người vận hành, tài khoản, ticket, môi trường và DB.\n");
    process.exitCode = 1;
  } finally { await (await import("../src/config/database.js")).default.end(); }
}
