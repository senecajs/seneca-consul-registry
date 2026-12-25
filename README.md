![Seneca](http://senecajs.org/files/assets/seneca-logo.png)
> A [Seneca.js][] plugin

# @seneca/consul-registry

This plugin module provides a simple access to key/value store of [Consul](https://www.consul.io/).
This module is a Seneca plugin. For a gentle introduction to Seneca
itself, see the [senecajs.org](http://senecajs.org) site.

| ![Voxgig](https://www.voxgig.com/res/img/vgt01r.png) | This open source module is sponsored and supported by [Voxgig](https://www.voxgig.com). |
|---|---|

### Seneca compatibility

Supports Seneca **4.x** (peer dependency `seneca` `^4.0.0`) on Node.js
24 or later. For Seneca 3 use `seneca-consul-registry` 0.2.0.

[Annotated Source Code](http://jmilkiewicz.github.io/seneca-consul-registry/doc/registry.html).

## Install

```sh
npm install seneca@^4 @seneca/consul-registry
```

Versions up to 0.2.0 were published as `seneca-consul-registry`; from
version 0.3.0 the package is `@seneca/consul-registry`.

## Quick Example

Get and set a key. This needs a Consul agent, for example the
development agent that `consul agent -dev` starts:

```js
const Seneca = require('seneca')

async function main() {
  const seneca = Seneca().use('@seneca/consul-registry', {
    host: '127.0.0.1',
    port: 8500,
  })
  await seneca.ready()

  await seneca.post('role:registry,cmd:set,key:color,value:red')
  const out = await seneca.post('role:registry,cmd:get,key:color')
  console.log(out.value) // red

  await seneca.close()
}

main()
```

## Options

The options are passed to the [consul][] client unchanged. The most used
ones are:

   * `host`: string, default: `127.0.0.1`; address of the agent
   * `port`: number or string, default: `8500`; HTTP(S) port of the agent
   * `secure`: boolean, default: `false`; use HTTPS (the TLS options of
     Node.js, such as `ca`, are options too)
   * `defaults`: object; options for every call, such as the ACL token
     (`{ token: '...' }`) or the data center (`{ dc: '...' }`)

`seneca.close()` closes the connections to the agent. If you give your own
`agent` (a Node.js `http.Agent`), close it yourself.

[consul]: https://www.npmjs.com/package/consul

## More Examples

See [test/](test/) for usage examples.

## Motivation

A key-value registry for Seneca microservices using [Consul](https://www.consul.io/) as the backend.

## Support

If you're using this module and need help, you can:

- Post a [github issue][]
- Tweet to [@senecajs][]

## API

### Action Patterns

#### `role:registry, cmd:set`

Set the value of a key.

Parameters:

   * key:   string; key name
   * value: string; key value; serialize other types yourself

Response: `{}`


#### `role:registry, cmd:get`

Get the value of a key.

Parameters:

   * key:   string; key name

Response:

   * value: string; key value; `undefined` if the key does not exist, `null` if the value is empty


#### `role:registry, cmd:list`

List the sub keys of a key, under the tree structure, with _/_ as branch separator.

Parameters:

   * key:     string; key name of the branch to query; the empty string is the top of the tree
   * recurse:  boolean, optional, default: false; if true, list all sub keys, if false, list only child keys that have a value

Response:

   * keys: array[string]; keys in alphabetical order, relative to `key`


#### `role:registry, cmd:remove`

Remove the value of a key, and optionally all sub keys.

Parameters:

   * key:     string; key name to remove
   * recurse:  boolean, optional, default: false; if true, remove value and all sub keys, if false, remove only value

Response: `{}`

With `recurse:true`, the empty string as `key` removes every key in the
store of the agent.

### Differences from @seneca/registry

[@seneca/registry](https://github.com/senecajs/seneca-registry) has the
same patterns with a store in memory, for unit tests. It differs in these
points:

   * it keeps values of any type, this plugin only strings
   * its `cmd:list` also has the branches that have no value of their own
   * its `cmd:list` with `recurse:true` is in breadth first order
   * it uses the top of the tree if there is no `key`, here that is an error

## Contributing

The [Senecajs org][] encourages open participation. If you feel you can help in any way, be it with documentation, examples, extra testing, or new features please get in touch.

### Running tests

```sh
npm run test
```

The tests use a stand-in for the Consul key-value API. To run them against
a real agent, set its port and, if it is not local, its host. This removes
all keys in the agent that start with `k`:

```sh
SENECA_TEST_CONSUL_HOST=127.0.0.1 SENECA_TEST_CONSUL_PORT=8500 npm run test
```

## Background

Uses [Consul](https://www.consul.io/) for distributed key-value storage.

[Annotated Source Code](http://jmilkiewicz.github.io/seneca-consul-registry/doc/registry.html).
