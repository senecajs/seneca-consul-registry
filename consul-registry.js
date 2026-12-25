/* Copyright (c) 2015-2026 Jakub Milkiewicz and other contributors, MIT License */
'use strict'

const Consul = require('consul')

// The options are the ones of the `consul` client, and are passed to it
// unchanged. So the plugin has no `defaults`: they would limit the options.
module.exports = function consul_registry(options) {
  const seneca = this

  let consul

  seneca
    .message('role:registry,cmd:set', cmd_set)
    .message('role:registry,cmd:get', cmd_get)
    .message('role:registry,cmd:remove', cmd_remove)
    .message('role:registry,cmd:list', cmd_list)

  async function cmd_set(msg) {
    // TODO: shall we check size of value
    await consul.kv.set(msg.key, msg.value)
    return {}
  }

  async function cmd_get(msg) {
    const entry = await consul.kv.get({ key: msg.key, recurse: false })
    return { value: (entry || {}).Value }
  }

  async function cmd_remove(msg) {
    // The empty key is the top of the tree. It has no value to remove.
    if ('' !== msg.key || !msg.recurse) {
      await consul.kv.del({ key: msg.key })
    }

    // NOTE: Consul removes every key with the prefix. The prefix is the key
    // path, so that removing `a/b` does not remove `a/bc`.
    if (msg.recurse) {
      await consul.kv.del({ key: build_key_path(msg.key), recurse: true })
    }

    return {}
  }

  async function cmd_list(msg) {
    const key_path = build_key_path(msg.key)
    let found

    try {
      found = await consul.kv.keys({ key: key_path })
    } catch (err) {
      if (404 !== err.statusCode) {
        throw err
      }
      found = []
    }

    let keys = found.map((key) => key.substring(key_path.length))

    if (!msg.recurse) {
      keys = keys.filter((key) => !key.includes('/'))
    }

    return { keys }
  }

  seneca.prepare(async function () {
    consul = new Consul(options)
    consul._ext('onResponse', clean_error)
  })

  // Close the connections that the client keeps open. A custom agent belongs
  // to the caller.
  seneca.destroy(async function () {
    if (consul && !options.agent) {
      consul.destroy()
    }
  })

  return {
    name: 'consul_registry',
  }
}

// The response in an error of the client holds the request with its headers,
// and one of them is the ACL token. Seneca logs errors, so only keep the
// status code.
function clean_error(request, next) {
  const err = request.err
  if (err && err.response) {
    const value = err.response.statusCode
    Object.defineProperty(err, 'statusCode', { value, enumerable: true })
    delete err.response
  }
  next()
}

function build_key_path(key) {
  return '' === key || key.endsWith('/') ? key : key + '/'
}
