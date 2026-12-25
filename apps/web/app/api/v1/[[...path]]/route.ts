import { ApiFailure, route } from "@/lib/server/http";

/** Anything that isn't a route gets an answer in the API's own format, not a web page. */
const missing = route(async () => {
  throw new ApiFailure(404, "NOT_FOUND", "There's no such route. See /llms.txt for the list.");
});

export { missing as GET, missing as POST, missing as PUT, missing as PATCH, missing as DELETE };
