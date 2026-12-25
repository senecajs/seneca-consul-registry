/* Copyright (c) 2026 Richard Rodger and other contributors, MIT License */
'use strict'

const Http = require('node:http')

// An in-memory stand-in for the KV endpoints of a Consul agent, as far as the
// plugin uses them. The replies are the ones of Consul 2.1.
//
// The tests in registry.test.js run against this server, and against a real
// agent when SENECA_TEST_CONSUL_PORT is set, so that the two stay the same.
module.exports = function make_stand_in() {
  const store = new Map()
  const requests = []
  let index = 0

  const server = Http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const key = decodeURIComponent(url.pathname.replace(/^\/v1\/kv\//, ''))
    const recurse = url.searchParams.has('recurse')
    const matching = () =>
      [...store.keys()].filter((name) => name.startsWith(key)).sort()

    const chunks = []
    for await (const chunk of req) {
      chunks.push(chunk)
    }

    requests.push({ method: req.method, url: req.url, headers: req.headers })

    const reply = (code, body) => {
      const text = undefined !== body && 200 !== code
      res.writeHead(code, {
        'Content-Type': text ? 'text/plain; charset=utf-8' : 'application/json',
      })
      res.end(text ? body : JSON.stringify(body))
    }

    if (!url.pathname.startsWith('/v1/kv/')) {
      return reply(404, 'Invalid URL path')
    }

    if ('GET' === req.method && url.searchParams.has('keys')) {
      const keys = matching()
      return keys.length || '' === key ? reply(200, keys) : reply(404)
    }

    if ('' === key && !recurse) {
      return reply(400, 'Missing key name')
    }

    if ('GET' === req.method) {
      const names = recurse ? matching() : store.has(key) ? [key] : []
      return names.length
        ? reply(
            200,
            names.map((name) => store.get(name)),
          )
        : reply(404)
    }

    if ('PUT' === req.method) {
      const value = Buffer.concat(chunks)
      index++
      store.set(key, {
        LockIndex: 0,
        Key: key,
        Flags: 0,
        Value: value.length ? value.toString('base64') : null,
        CreateIndex: store.has(key) ? store.get(key).CreateIndex : index,
        ModifyIndex: index,
      })
      return reply(200, true)
    }

    if ('DELETE' === req.method) {
      for (const name of recurse ? matching() : [key]) {
        store.delete(name)
      }
      return reply(200, true)
    }

    reply(405, 'method ' + req.method + ' not allowed')
  })

  return {
    server,
    requests,
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      return { host: '127.0.0.1', port: server.address().port }
    },
    async stop() {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}
