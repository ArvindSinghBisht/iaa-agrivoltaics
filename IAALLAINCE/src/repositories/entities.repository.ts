import { execute } from "@/infrastructure/database/connection";
import { identifier, selectColumns } from "./resource-sql";
import definitions from "@/generated/resources.json";
function checked(key: string) {
  if (!Object.hasOwn(definitions, key))
    throw new Error("Unknown internal resource");
  return definitions[key as keyof typeof definitions];
}
export async function byId(key: string, id: string) {
  checked(key);
  return execute(`SELECT ${selectColumns(key)} FROM ${key} t WHERE t.id=$1`, [
    id,
  ]);
}
export async function list(
  key: string,
  limit: number,
  offset: number,
  q: string,
  filters: Record<string, string>,
) {
  const d = checked(key);
  const values: unknown[] = [limit, offset];
  const conditions: string[] = [];
  for (const [field, value] of Object.entries(filters)) {
    if (!Object.hasOwn(d.columns, field))
      throw new Error("Unknown internal column");
    values.push(value);
    conditions.push(`t.${identifier(field)}=$${values.length}`);
  }
  const search = ["name", "title", "code", "metric_code"].filter((n) =>
    Object.hasOwn(d.columns, n),
  );
  if (q && search.length) {
    values.push("%" + q + "%");
    conditions.push(
      "(" +
        search
          .map((n) => `t.${identifier(n)} ILIKE $${values.length}`)
          .join(" OR ") +
        ")",
    );
  }
  return execute(
    `SELECT ${selectColumns(key)} FROM ${key} t ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""} ORDER BY t.id LIMIT $1 OFFSET $2`,
    values,
  );
}
export const project = (id: string) =>
  execute(
    "SELECT id,code,owner_organisation_id,is_demo,archived_at FROM project.projects WHERE id=$1",
    [id],
  );
export const profileProject = (id: string) =>
  execute("SELECT project_id FROM project.versions WHERE id=$1", [id]);
export const returnProject = (id: string) =>
  execute("SELECT project_id FROM mon.submission_versions WHERE id=$1", [id]);
export const projectReturns = (id: string) =>
  execute(
    `SELECT s.id AS submission_id,s.obligation_id,v.id AS revision_id,v.revision,v.status,v.validation_status,v.submitted_at,v.approved_at,p.code AS period_code,o.reporting_stream FROM mon.submissions s JOIN LATERAL(SELECT * FROM mon.submission_versions WHERE submission_id=s.id ORDER BY revision DESC LIMIT 1) v ON true JOIN mon.obligations o ON o.id=s.obligation_id JOIN mon.periods p ON p.id=o.period_id WHERE s.project_id=$1 ORDER BY p.start_date DESC,s.id LIMIT 200`,
    [id],
  );
