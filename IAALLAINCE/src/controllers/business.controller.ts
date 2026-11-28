import type { RequestContext } from "@/http/handler";
import * as entities from "@/services/entities";
import * as profiles from "@/services/project-workflow";
import * as monitoring from "@/services/monitoring";
import * as reporting from "@/services/reporting";
import * as governance from "@/services/admin-workflow";
export const listEntity = (c: RequestContext) =>
  entities.listEntity(c.actor!, c.params.group, c.params.entity, c.query);
export const getEntity = (c: RequestContext) =>
  entities.getEntity(c.actor!, c.params.group, c.params.entity, c.params.id);
export const createEntity = (c: RequestContext) =>
  entities
    .saveEntity(c.actor!, c.params.group, c.params.entity, c.input)
    .then((data) => ({ data }));
export const updateEntity = (c: RequestContext) =>
  entities
    .saveEntity(c.actor!, c.params.group, c.params.entity, c.input, c.params.id)
    .then((data) => ({ data }));
export const projects = (c: RequestContext) => entities.listProjects(c.actor!);
export const createProject = (c: RequestContext) =>
  entities.newProject(c.actor!, c.input).then((data) => ({ data }));
export const project = (c: RequestContext) =>
  entities.projectDetail(c.actor!, c.params.id);
export const profile = (c: RequestContext) =>
  entities.profile(c.actor!, c.params.id).then((data) => ({ data }));
export const updateProfile = (c: RequestContext) =>
  profiles
    .updateProfile(c.actor!, c.params.id, entities.requestFields(c.input))
    .then((data) => ({ data }));
export const returns = (c: RequestContext) =>
  entities.returns(c.actor!, c.query);
export const createReturn = (c: RequestContext) =>
  monitoring.createDraft(c.actor!, c.input).then((data) => ({ data }));
export const getReturn = (c: RequestContext) =>
  entities.getReturn(c.actor!, c.params.id);
export const saveReturnValue = (c: RequestContext) =>
  monitoring
    .saveValue(c.actor!, c.params.id, c.input)
    .then((data) => ({ data }));
export const validateReturn = (c: RequestContext) =>
  monitoring.validateRevision(c.actor!, c.params.id).then((data) => ({ data }));
export const returnHistory = (c: RequestContext) =>
  reporting.history(c.actor!, c.params.id);
export const returnCorrection = (c: RequestContext) =>
  monitoring
    .correction(c.actor!, c.params.id, c.input)
    .then((data) => ({ data }));
export const returnRelease = (c: RequestContext) =>
  reporting.release(c.actor!, c.params.id, c.input).then((data) => ({ data }));
export const returnTransition =
  (action: "submit" | "approve" | "return" | "reject") => (c: RequestContext) =>
    monitoring
      .transition(c.actor!, c.params.id, {
        ...((c.input as object) ?? {}),
        action,
      })
      .then((data) => ({ data }));
export const profileTransition =
  (action: "submit" | "approve" | "return" | "reject" | "publish" | "revoke") =>
  (c: RequestContext) =>
    profiles
      .profileTransition(c.actor!, c.params.id, {
        ...((c.input as object) ?? {}),
        action,
      })
      .then((data) => ({ data }));
export const datasetTransition =
  (action: "submit" | "approve" | "reject" | "publish" | "retire") =>
  (c: RequestContext) =>
    governance
      .datasetTransition(c.actor!, c.params.id, {
        ...((c.input as object) ?? {}),
        action,
      })
      .then((data) => ({ data }));
export const sectionList =
  (type: "profile" | "return" | "project") => (c: RequestContext) =>
    entities.listSection(
      c.actor!,
      type,
      c.params.id,
      c.params.section,
      c.query,
    );
export const sectionWrite =
  (type: "profile" | "return" | "project", remove = false) =>
  (c: RequestContext) =>
    entities
      .writeSection(
        c.actor!,
        type,
        c.params.id,
        c.params.section,
        c.input,
        c.params.recordId,
        remove,
      )
      .then((data) => ({ data }));
export const entity =
  (
    group: string,
    name: string,
    action: "listEntity" | "getEntity" | "createEntity" | "updateEntity",
  ) =>
  (c: RequestContext) =>
    ({ listEntity, getEntity, createEntity, updateEntity })[action]({
      ...c,
      params: { ...c.params, group, entity: name },
    });
export const datasetVersions = (c: RequestContext) =>
  entities.listEntity(c.actor!, "data", "versions", {
    ...c.query,
    datasetId: c.params.id,
  });
export const createDatasetVersion = (c: RequestContext) =>
  entities
    .saveEntity(c.actor!, "data", "versions", {
      ...entities.requestFields(c.input),
      dataset_id: c.params.id,
    })
    .then((data) => ({ data }));
export const definitionTransition =
  (kind: string, action: "approve" | "retire") => (c: RequestContext) =>
    governance
      .approveDefinition(c.actor!, kind, c.params.id, {
        ...((c.input as object) ?? {}),
        action,
      })
      .then((data) => ({ data }));
