import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";
import { connect, migrate } from "../src/db.ts";

let container: StartedPostgreSqlContainer | undefined;

declare module "vitest" {
  export interface ProvidedContext {
    dbUrl: string;
  }
}

/** One Postgres with pgvector for the whole run (a throwaway Docker container), already migrated. Set TEST_DATABASE_URL to use an empty database you already have. */
export async function setup(project: TestProject) {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    container = await new PostgreSqlContainer("pgvector/pgvector:pg16").start();
    url = container.getConnectionUri();
  }
  const sql = connect(url, { max: 1 });
  await migrate(sql);
  await sql.end();
  project.provide("dbUrl", url);
}

export async function teardown() {
  await container?.stop();
}
