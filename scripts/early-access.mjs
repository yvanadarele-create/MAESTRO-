// Prints the people who asked for early access, newest first, as CSV.
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const { rows } = await db.query("select created_at, name, email, company, need from early_access order by created_at desc");
await db.end();
// A leading =, +, - or @ would run as a formula when the file is opened in Excel.
const cell = (v) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;
console.log("date,name,email,company,need");
for (const r of rows) console.log([r.created_at.toISOString(), r.name, r.email, r.company, r.need].map(cell).join(","));
