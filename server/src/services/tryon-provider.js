import { randomUUID } from "node:crypto";

/** @typedef {{submit(job: {fixtureId: string}): Promise<string>, status(id: string): Promise<string>,
 * result(id: string): Promise<{fixtureId: string}|null>, reconcile(id: string): Promise<string>}} TryOnProvider */

/** @returns {TryOnProvider} */
export function createMockTryOnProvider() {
  if (process.env.NODE_ENV !== "test") throw new Error("Try-On mock provider requires NODE_ENV=test");
  const jobs = new Map();
  const status = async id => jobs.has(id) ? "SUCCEEDED" : "UNKNOWN";
  return Object.freeze({
    async submit({ fixtureId }) {
      if (typeof fixtureId !== "string" || !/^fixture-[a-z0-9-]{1,64}$/.test(fixtureId)) {
        throw new Error("Invalid Try-On fixture identifier");
      }
      const id = randomUUID();
      jobs.set(id, { fixtureId });
      return id;
    },
    status,
    async result(id) { return jobs.has(id) ? { ...jobs.get(id) } : null; },
    reconcile: status,
  });
}
