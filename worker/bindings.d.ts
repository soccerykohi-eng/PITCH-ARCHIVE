// Import only the bindings used by the server. Loading the whole Workers
// global scope would override DOM fetch types in browser components.
type D1Database = import("@cloudflare/workers-types").D1Database;
type KVNamespace = import("@cloudflare/workers-types").KVNamespace;

declare module "cloudflare:workers" {
  export const env: import("./index").Env;
}
