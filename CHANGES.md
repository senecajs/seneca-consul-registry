# Changes

## 0.3.0 2026-12-25

First entry of this change log, and the first release as
`@seneca/consul-registry`. Earlier versions are on npm as
`seneca-consul-registry` (last 0.2.0) and in the git history.

* Seneca 4: the peer dependency is `seneca` `^4.0.0`. Seneca 3 users stay
  on `seneca-consul-registry@0.2.0`.
* Renamed from `seneca-consul-registry` to `@seneca/consul-registry`. The
  plugin name stays `consul_registry`.
* Node.js 24 or later (`engines.node` `>=24`).
* The `consul` client is version 2 instead of 0.31. The plugin options are
  still the options of the client, which no longer has `promisify`. The
  client now keeps its connections open between calls, and `seneca.close()`
  closes them.
* The errors of the client still have a `statusCode` and no `response`. The
  new client adds the HTTP response, which holds the request with the ACL
  token, and Seneca logs errors, so the plugin removes it.
* The action patterns and their replies are unchanged.
* Fixed: `cmd:remove` with `recurse:true` removed every key that starts
  with the text of `key`, so that removing `k1` also removed `k10`. It now
  removes the key and its sub keys, as documented.
* Fixed: `cmd:remove` with `recurse:true` and no `key` removed every key in
  Consul. It is now an error, as it is without `recurse`. An empty string as
  `key` still removes everything.
* `lodash` is no longer a dependency.
* The README describes what the plugin does: values are strings, and are
  not converted to JSON. It lists the options and the differences from
  `@seneca/registry`.
* The package contains `LICENSE`, `README.md`, `CHANGES.md` and
  `consul-registry.js`. Before, `files` had names that do not exist.
* Tests run on the Node.js test runner (`node --test`) with `seneca.post`,
  instead of mocha and seneca-chain. They use a stand-in for the key-value
  API of Consul, or a real agent if `SENECA_TEST_CONSUL_PORT` is set. CI
  runs both.
* `package-lock.json` is removed, and an `.nvmrc` selects Node.js 24.
