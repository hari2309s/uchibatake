#!/usr/bin/env node
// `pnpm db:status`: prints a query for the Supabase SQL editor that lists the migrations the
// database hasn't run yet, oldest first. No rows: it's up to date. It reads public.uchi_migrations
// (20261218000000_uchi_migrations.sql); a database without that table needs that file first.
// An index built concurrently can't run in a transaction, so it can't record itself: for those,
// the index itself is looked for.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "migrations");
const quote = (s) => `'${s.replace(/'/g, "''")}'`;
const rows = readdirSync(dir)
  .filter((f) => /^\d{14}_.+\.sql$/.test(f))
  .sort()
  .map((f) => {
    const index = /create\s+index\s+concurrently\s+(?:if\s+not\s+exists\s+)?"?(\w+)"?/i.exec(readFileSync(join(dir, f), "utf8"))?.[1];
    return `(${quote(f.slice(0, 14))}, ${quote(f)}, ${index ? quote(index) : "null"})`;
  })
  .join(",\n  ");

process.stdout.write(`-- Paste into the Supabase SQL editor: the migrations this database hasn't run, oldest first.
select f.file as "not run yet"
from (values
  ${rows}
) as f(version, file, index_name)
where case
  when f.index_name is not null then to_regclass('public.' || f.index_name) is null
  else not exists (select 1 from public.uchi_migrations m where m.version = f.version)
end
order by f.version;
`);
