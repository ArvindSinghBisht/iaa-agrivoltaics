import type { RequestContext } from "@/http/handler";
import { response } from "@/lib/http";
import * as accounts from "@/services/accounts";
import * as administration from "@/services/administration";
import { sessionHours } from "@/config/authentication";
export async function login(c: RequestContext) {
  const result = await accounts.login(c.input);
  const res = response({ data: result });
  res.headers.set(
    "Set-Cookie",
    accounts.sessionCookie(result.accessToken, sessionHours() * 3600),
  );
  return res;
}
export async function logout(c: RequestContext) {
  const result = await accounts.logout(c.request);
  const res = response({ data: result });
  res.headers.set("Set-Cookie", accounts.sessionCookie("", 0));
  return res;
}
export async function refresh(c: RequestContext) {
  const result = await accounts.refresh(c.actor!, c.request);
  const res = response({ data: result });
  res.headers.set(
    "Set-Cookie",
    accounts.sessionCookie(result.accessToken, sessionHours() * 3600),
  );
  return res;
}
export const profile = (c: RequestContext) => accounts.currentUser(c.actor!);
export async function password(c: RequestContext) {
  const result = await accounts.changePassword(c.actor!, c.input);
  const res = response({ data: result });
  res.headers.set("Set-Cookie", accounts.sessionCookie("", 0));
  return res;
}
export const sessions = (c: RequestContext) => accounts.listSessions(c.actor!);
export const revoke = (c: RequestContext) =>
  accounts.revokeSession(c.actor!, c.params.id).then((data) => ({ data }));
export const list = (c: RequestContext) => administration.users(c.actor!);
export const create = (c: RequestContext) =>
  accounts.createAccount(c.actor!, c.input).then((data) => ({ data }));
export const get = (c: RequestContext) =>
  accounts.getAccount(c.actor!, c.params.id);
export const update = (c: RequestContext) =>
  accounts
    .updateAccount(c.actor!, c.params.id, c.input)
    .then((data) => ({ data }));
export const roles = (c: RequestContext) =>
  accounts.setRoles(c.actor!, c.params.id, c.input).then((data) => ({ data }));
export const reset = (c: RequestContext) =>
  accounts
    .resetPassword(c.actor!, c.params.id, c.input)
    .then((data) => ({ data }));
