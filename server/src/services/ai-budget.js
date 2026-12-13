import db from "../config/database.js";
import { limits, aiError } from "../config/ai-security.js";
// Reserve before every outbound Gemini call. Never refund uncertain outcomes.
export async function reserveProviderCall() {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[clock]] = await connection.query("SELECT DATE_FORMAT(UTC_DATE(), '%Y-%m-%d') AS day_key");
    await connection.execute("INSERT INTO ai_daily_usage (usage_day, provider_calls) VALUES (?, 0) ON DUPLICATE KEY UPDATE usage_day=usage_day", [clock.day_key]);
    const [result] = await connection.execute("UPDATE ai_daily_usage SET provider_calls=provider_calls+1 WHERE usage_day=? AND provider_calls < ?", [clock.day_key, limits.daily]);
    if (result.affectedRows !== 1) {
      const [[row]] = await connection.query("SELECT GREATEST(1, TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), UTC_DATE() + INTERVAL 1 DAY)) AS seconds_left");
      throw aiError(429, "AI_DAILY_LIMIT", Number(row.seconds_left));
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}
