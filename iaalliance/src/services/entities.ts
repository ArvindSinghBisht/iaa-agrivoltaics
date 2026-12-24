import { z } from "zod";
import groups from "@/generated/business-entities.json";
import * as repository from "@/repositories/entities.repository";
import { resourceWrite, resourceList, definition } from "./resources";
import { getProfile, myProjects, createProject } from "./project-editor";
import { projectVersions, submission } from "./system";
import { projectAccess, type Actor } from "@/lib/auth";
import { admin } from "@/lib/governance";
import { ApiError, pageQuery, uuid } from "@/lib/http";
const map = groups as Record<string, Record<string, string>>;
export const profileSections = {
  partners: "project.partners",
  "land-uses": "project.land_uses",
  designs: "project.designs",
  "grid-connections": "project.grid_connections",
  crops: "project.crop_plans",
  notes: "project.profile_notes",
  documents: "project.documents",
};
export const returnSections = {
  energy: "mon.energy_records",
  harvest: "mon.harvest_records",
  participation: "mon.participation_records",
  inclusion: "mon.inclusion_totals",
  income: "mon.income_records",
  land: "mon.land_records",
  practices: "mon.practice_records",
  schemes: "mon.scheme_linkages",
  progress: "mon.progress_records",
  evidence: "mon.evidence",
};
export const projectRecords = {
  baselines: "mon.baselines",
  beneficiaries: "mon.project_beneficiaries",
  obligations: "mon.obligations",
};
function table(group: string, entity: string) {
  if (!Object.hasOwn(map, group) || !Object.hasOwn(map[group], entity))
    throw new ApiError(404, "ENTITY_NOT_FOUND", "Unknown business entity");
  return map[group][entity];
}
export function requestFields(input: unknown) {
  const p = z.record(z.string(), z.json()).parse(input);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(p)) {
    const name = key.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
    if (Object.hasOwn(result, name))
      throw new ApiError(400, "DUPLICATE_FIELD", "Supply a field only once");
    result[name] = value;
  }
  return result;
}
export async function listEntity(
  actor: Actor,
  group: string,
  entity: string,
  query: Record<string, string>,
) {
  admin(actor);
  const key = table(group, entity),
    d = definition(key),
    p = pageQuery.parse(query),
    filters: Record<string, string> = {};
  for (const [name, value] of Object.entries(query)) {
    if (["q", "limit", "offset"].includes(name)) continue;
    const field = name.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
    if (!d.columns[field] || d.columns[field].type !== "uuid")
      throw new ApiError(
        400,
        "FILTER_NOT_SUPPORTED",
        "Only declared UUID reference filters are supported",
      );
    filters[field] = uuid.parse(value);
  }
  return {
    data: (await repository.list(key, p.limit, p.offset, p.q, filters)).rows,
    meta: p,
  };
}
export async function getEntity(
  actor: Actor,
  group: string,
  entity: string,
  id: string,
) {
  admin(actor);
  uuid.parse(id);
  const row = (await repository.byId(table(group, entity), id)).rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
  return { data: row };
}
export async function saveEntity(
  actor: Actor,
  group: string,
  entity: string,
  input: unknown,
  id?: string,
) {
  admin(actor);
  return resourceWrite(actor, table(group, entity), requestFields(input), id);
}
function mappedSection(map: Record<string, string>, name: string) {
  if (!Object.hasOwn(map, name))
    throw new ApiError(404, "SECTION_NOT_FOUND", "Unknown section");
  return map[name];
}
async function scope(
  actor: Actor,
  type: "profile" | "return" | "project",
  id: string,
  write: boolean,
) {
  uuid.parse(id);
  const projectId =
    type === "project"
      ? id
      : (
          await (type === "profile"
            ? repository.profileProject(id)
            : repository.returnProject(id))
        ).rows[0]?.project_id;
  if (!projectId) throw new ApiError(404, "NOT_FOUND", "Parent not found");
  await projectAccess(actor, projectId, write ? "edit" : "read");
  return projectId;
}
function target(type: "profile" | "return" | "project", section: string) {
  return {
    table: mappedSection(
      type === "profile"
        ? profileSections
        : type === "return"
          ? returnSections
          : projectRecords,
      section,
    ),
    field:
      type === "profile"
        ? "project_version_id"
        : type === "return"
          ? "submission_version_id"
          : "project_id",
  };
}
export async function listSection(
  actor: Actor,
  type: "profile" | "return" | "project",
  id: string,
  section: string,
  query: Record<string, string>,
) {
  await scope(actor, type, id, false);
  const t = target(type, section);
  return resourceList(actor, t.table, { ...query, parentId: id });
}
export async function writeSection(
  actor: Actor,
  type: "profile" | "return" | "project",
  id: string,
  section: string,
  input: unknown,
  recordId?: string,
  remove = false,
) {
  await scope(actor, type, id, true);
  const t = target(type, section);
  if (recordId) {
    uuid.parse(recordId);
    const row = (await repository.byId(t.table, recordId)).rows[0];
    if (!row || row[t.field] !== id)
      throw new ApiError(
        404,
        "NOT_FOUND",
        "Record does not belong to this parent",
      );
  }
  const data = remove ? {} : requestFields(input);
  if (data[t.field] !== undefined && data[t.field] !== id)
    throw new ApiError(
      400,
      "PARENT_MISMATCH",
      "The parent is defined by the URL",
    );
  return resourceWrite(
    actor,
    t.table,
    remove ? {} : { ...data, [t.field]: id },
    recordId,
    remove,
  );
}
export async function projectDetail(actor: Actor, id: string) {
  uuid.parse(id);
  await projectAccess(actor, id, "read");
  return {
    data: {
      ...(await repository.project(id)).rows[0],
      versions: (await projectVersions(actor, id)).data,
    },
  };
}
export async function returns(actor: Actor, query: Record<string, string>) {
  const id = uuid.parse(query.projectId);
  await projectAccess(actor, id, "read");
  return { data: (await repository.projectReturns(id)).rows };
}
export const listProjects = myProjects;
export const newProject = createProject;
export const profile = getProfile;
export const getReturn = submission;
