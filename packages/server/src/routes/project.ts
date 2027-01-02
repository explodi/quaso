// SPDX-License-Identifier: MIT
/** Project reads shared by the Worker and the Node server. */
import { Id, LanguageTag, s, StringsQuery, StringsQueueQuery } from "@quaso/core";
import type { ApiRoute } from "./api.ts";
import { route } from "./route.ts";

export const IdParams = s.object({ id: Id });
export const LanguageQuery = s.object({ language: LanguageTag });
export const OptionalLanguageQuery = s.object({
  language: LanguageTag.optional().describe("Only this language"),
});
export const ActivityQuery = s.object({
  cursor: s.string().optional().describe("The nextCursor of the previous page"),
  limit: s.integer({ min: 1, max: 200 }).optional(),
});

export const PROJECT_ROUTES: ApiRoute[] = [
  route({
    method: "GET",
    path: "/project",
    operationId: "getProject",
    summary: "The project, its languages and their progress",
    tag: "Project",
    access: "anyone",
    handle: ({ service, actor }) => service.getProject(actor, {}),
  }),
  route({
    method: "GET",
    path: "/files",
    operationId: "listFiles",
    summary: "Source files, or files with their progress in a language",
    tag: "Project",
    access: "anyone",
    query: OptionalLanguageQuery,
    handle: ({ service, actor, query }) => service.listFiles(actor, query),
  }),
  route({
    method: "GET",
    path: "/strings",
    operationId: "listStrings",
    summary: "Strings in a language, for the editor: filtered, searched and paged",
    tag: "Strings",
    access: "anyone",
    query: StringsQuery,
    handle: ({ service, actor, query }) => service.listStrings(actor, query),
  }),
  route({
    method: "GET",
    path: "/strings/queue",
    operationId: "getStringsQueue",
    summary: "String IDs with untranslated and outdated work first, fixed when the queue opens",
    tag: "Strings",
    access: "anyone",
    query: StringsQueueQuery,
    handle: ({ service, actor, query }) => service.getStringsQueue(actor, query),
  }),
  route({
    method: "GET",
    path: "/strings/:id",
    operationId: "getString",
    summary: "One string in a language, with its suggestions, checks and other languages",
    tag: "Strings",
    access: "anyone",
    params: IdParams,
    query: LanguageQuery,
    handle: ({ service, actor, params, query }) =>
      service.getString(actor, { id: params.id, language: query.language }),
  }),
  route({
    method: "GET",
    path: "/strings/:id/history",
    operationId: "getHistory",
    summary: "A string's history, in one language or all",
    tag: "Strings",
    access: "anyone",
    params: IdParams,
    query: OptionalLanguageQuery,
    handle: ({ service, actor, params, query }) =>
      service.getHistory(actor, { id: params.id, ...query }),
  }),
  route({
    method: "GET",
    path: "/activity",
    operationId: "getActivity",
    summary: "Recent uploads, jobs, reviews and imports",
    tag: "Project",
    access: "anyone",
    query: ActivityQuery,
    handle: ({ service, actor, query }) => service.getActivity(actor, query),
  }),
  route({
    method: "GET",
    path: "/status",
    operationId: "getStatus",
    summary: "Counts per language and per file (quaso status)",
    tag: "CLI",
    access: "read",
    query: OptionalLanguageQuery,
    handle: ({ service, actor, query }) => service.getStatus(actor, query),
  }),
];
