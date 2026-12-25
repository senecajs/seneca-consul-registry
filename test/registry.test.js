/* Copyright (c) 2015-2026 Jakub Milkiewicz and other contributors, MIT License */
'use strict'

const { describe, test, before, beforeEach, after } = require('node:test')
const Assert = require('node:assert/strict')
const Http = require('node:http')
const Util = require('node:util')

const Consul = require('consul')
const Seneca = require('seneca')

const ConsulRegistry = require('..')
const make_stand_in = require('./consul-stand-in')

// These tests run against a stand-in in this process, or against a real
// Consul agent when SENECA_TEST_CONSUL_PORT (and optionally
// SENECA_TEST_CONSUL_HOST) is set. They remove all keys that start with `k`.
const { SENECA_TEST_CONSUL_HOST, SENECA_TEST_CONSUL_PORT } = process.env

describe('registry', function () {
  let stand_in
  let consul_options
  let si

  before(async function () {
    if (SENECA_TEST_CONSUL_PORT) {
      consul_options = {
        host: SENECA_TEST_CONSUL_HOST || '127.0.0.1',
        port: SENECA_TEST_CONSUL_PORT,
      }
    } else {
      stand_in = make_stand_in()
      const { host, port } = await stand_in.start()
      consul_options = { host, port: String(port) }
    }

    si = await make_seneca(consul_options)
  })

  beforeEach(async function () {
    const consul = new Consul(consul_options)
    await consul.kv.del({ key: 'k', recurse: true })
    consul.destroy()
  })

  after(async function () {
    await si.close()
    if (stand_in) {
      await stand_in.stop()
    }
  })

  test('getset', async function () {
    let out = await si.post('role:registry,cmd:set,key:k1,value:v1')
    Assert.deepEqual(out, {})
    out = await si.post('role:registry,cmd:get,key:k1')
    Assert.equal(out.value, 'v1')

    out = await si.post('role:registry,cmd:set,key:k1,value:v2')
    out = await si.post('role:registry,cmd:get,key:k1')
    Assert.equal(out.value, 'v2')

    out = await si.post('role:registry,cmd:get,key:k123')
    Assert.deepEqual(out, { value: undefined })
  })

  test('values', async function () {
    // Text is stored as it is.
    for (const value of ['1', 'true', '{"a":1}', 'a b\nc', '\u00e9\u20ac']) {
      await si.post('role:registry,cmd:set,key:k1', { value })
      const out = await si.post('role:registry,cmd:get,key:k1')
      Assert.equal(out.value, value)
    }

    // Consul has no value for an empty text.
    await si.post('role:registry,cmd:set,key:k1', { value: '' })
    const out = await si.post('role:registry,cmd:get,key:k1')
    Assert.equal(out.value, null)

    // The client only sends text.
    await Assert.rejects(
      si.post('role:registry,cmd:set,key:k1', { value: 1 }),
      /consul: kv.set: encode \(text\/plain\) failed/,
    )
  })

  test('keys', async function () {
    for (const key of ['k a', 'k?x=1', 'k%2F', 'k\u00e9/m#1', 'k1//m']) {
      await si.post('role:registry,cmd:set', { key, value: 'v:' + key })
      const out = await si.post('role:registry,cmd:get', { key })
      Assert.equal(out.value, 'v:' + key)
    }
  })

  test('remove', async function () {
    await si.post('role:registry,cmd:set,key:k1,value:v1')
    let out = await si.post('role:registry,cmd:remove,key:k1')
    Assert.deepEqual(out, {})
    out = await si.post('role:registry,cmd:get,key:k1')
    Assert.ok(null == out.value)

    await si.post('role:registry,cmd:set,key:k1/m1,value:v2')
    await si.post('role:registry,cmd:set,key:k1/m2,value:v3')
    await si.post('role:registry,cmd:remove,key:k1/m1')

    out = await si.post('role:registry,cmd:get,key:k1/m1')
    Assert.ok(null == out.value)

    out = await si.post('role:registry,cmd:get,key:k1/m2')
    Assert.equal(out.value, 'v3')

    await si.post('role:registry,cmd:set,key:k3/x/y,value:v4')
    await si.post('role:registry,cmd:remove,key:k3/x,recurse:true')

    out = await si.post('role:registry,cmd:get,key:k3/x/y')
    Assert.ok(null == out.value)

    out = await si.post('role:registry,cmd:get,key:k3/x')
    Assert.ok(null == out.value)

    // Removing an unknown key is not an error.
    await si.post('role:registry,cmd:remove,key:k4/x')
    await si.post('role:registry,cmd:remove,key:k4/x,recurse:true')
  })

  test('remove-recurse', async function () {
    const set_all = async () => {
      for (const key of ['k1', 'k1/x', 'k1/x/y', 'k10', 'k1x/y', 'k2/x']) {
        await si.post('role:registry,cmd:set', { key, value: 'v' })
      }
    }
    const list_all = async () => {
      const out = await si.post('role:registry,cmd:list,recurse:true,key:""')
      return out.keys.filter((key) => key.startsWith('k'))
    }

    // Only the key and its sub keys, not every key with the same start.
    await set_all()
    await si.post('role:registry,cmd:remove,key:k1,recurse:true')
    Assert.deepEqual(await list_all(), ['k10', 'k1x/y', 'k2/x'])

    // A trailing slash is the branch without the value of the key.
    await set_all()
    await si.post('role:registry,cmd:remove,key:k1/,recurse:true')
    Assert.deepEqual(await list_all(), ['k1', 'k10', 'k1x/y', 'k2/x'])

    // Without recurse the sub keys remain.
    await set_all()
    await si.post('role:registry,cmd:remove,key:k1,recurse:false')
    Assert.deepEqual(await list_all(), [
      'k1/x',
      'k1/x/y',
      'k10',
      'k1x/y',
      'k2/x',
    ])
  })

  test('list', async function () {
    await si.post('role:registry,cmd:set,key:k1,value:v1')

    let out = await si.post('role:registry,cmd:list,key:k1')
    Assert.deepEqual(out.keys, [])

    await si.post('role:registry,cmd:set,key:k1/m1,value:v2')
    await si.post('role:registry,cmd:set,key:k1/m2,value:v3')
    await si.post('role:registry,cmd:set,key:k1/m3/z,value:z3')
    await si.post('role:registry,cmd:set,key:k1/k1,value:k1')

    out = await si.post('role:registry,cmd:list,key:k1')
    Assert.deepEqual(out.keys, ['k1', 'm1', 'm2'])

    out = await si.post('role:registry,cmd:list,key:k1/')
    Assert.deepEqual(out.keys, ['k1', 'm1', 'm2'])

    await si.post('role:registry,cmd:set,key:k3,value:v4')
    await si.post('role:registry,cmd:set,key:k3/x,value:v5')
    await si.post('role:registry,cmd:set,key:k3/x/y,value:v6')
    await si.post('role:registry,cmd:set,key:k3/x/z,value:v7')

    out = await si.post('role:registry,cmd:list,key:k3,recurse:true')
    Assert.deepEqual(out.keys, ['x', 'x/y', 'x/z'])

    // An unknown key has no sub keys.
    out = await si.post('role:registry,cmd:list,key:k9')
    Assert.deepEqual(out.keys, [])

    // The empty key is the top of the tree.
    out = await si.post('role:registry,cmd:list,key:""')
    Assert.deepEqual(
      out.keys.filter((key) => key.startsWith('k')),
      ['k1', 'k3'],
    )
  })

  test('missing-key', async function () {
    await si.post('role:registry,cmd:set,key:k1,value:v1')

    await Assert.rejects(si.post('role:registry,cmd:set,value:v1'), {
      message: 'consul: kv.set: key required',
    })
    await Assert.rejects(si.post('role:registry,cmd:get'), {
      message: 'consul: kv.get: Missing key name',
      statusCode: 400,
    })
    await Assert.rejects(si.post('role:registry,cmd:remove'), {
      message: 'Missing key name',
      statusCode: 400,
    })
    await Assert.rejects(si.post('role:registry,cmd:list'), TypeError)

    // This does not remove everything.
    await Assert.rejects(si.post('role:registry,cmd:remove,recurse:true'), {
      message: 'Missing key name',
      statusCode: 400,
    })
    const out = await si.post('role:registry,cmd:get,key:k1')
    Assert.equal(out.value, 'v1')
  })
})

// These tests never use a real agent.
describe('stand-in', function () {
  test('remove-all', async function (t) {
    const stand_in = make_stand_in()
    const si = await make_seneca(await stand_in.start())
    t.after(() => stand_in.stop())

    await si.post('role:registry,cmd:set,key:a,value:v1')
    await si.post('role:registry,cmd:set,key:b/c,value:v2')

    await Assert.rejects(si.post('role:registry,cmd:remove,key:""'), {
      message: 'Missing key name',
    })
    let out = await si.post('role:registry,cmd:list,key:"",recurse:true')
    Assert.deepEqual(out.keys, ['a', 'b/c'])

    await si.post('role:registry,cmd:remove,key:"",recurse:true')
    out = await si.post('role:registry,cmd:list,key:"",recurse:true')
    Assert.deepEqual(out.keys, [])
    await si.close()
  })

  // The options are the ones of the client.
  test('client-options', async function (t) {
    const stand_in = make_stand_in()
    const { host, port } = await stand_in.start()
    t.after(() => stand_in.stop())

    const agent = new Http.Agent({ keepAlive: true })
    const si = await make_seneca({
      host,
      port,
      agent,
      timeout: 5000,
      headers: { 'x-test': 'yes' },
      defaults: { token: 'token0', dc: 'dc0' },
    })

    await si.post('role:registry,cmd:set,key:k1,value:v1')
    const [request] = stand_in.requests
    Assert.equal(request.method, 'PUT')
    Assert.equal(request.url, '/v1/kv/k1?dc=dc0')
    Assert.equal(request.headers['x-test'], 'yes')
    Assert.equal(request.headers['x-consul-token'], 'token0')
    Assert.equal(sockets(agent), 1)

    // The caller closes a custom agent.
    await si.close()
    Assert.equal(sockets(agent), 1)
    agent.destroy()
  })

  test('close', async function (t) {
    const stand_in = make_stand_in()
    t.after(() => stand_in.stop())
    const si = await make_seneca(await stand_in.start())

    await si.post('role:registry,cmd:set,key:k1,value:v1')
    const connections = () =>
      new Promise((resolve) =>
        stand_in.server.getConnections((err, count) => resolve(count)),
      )
    Assert.equal(await connections(), 1)

    await si.close()
    for (let i = 0; i < 100 && 0 < (await connections()); i++) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    Assert.equal(await connections(), 0)
  })
})

describe('errors', function () {
  test('denied', async function (t) {
    const server = Http.createServer((req, res) => {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Permission denied')
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const si = await make_seneca({
      port: server.address().port,
      defaults: { token: 'token0' },
    })
    t.after(async () => {
      await si.close()
      server.closeAllConnections()
      server.close()
    })
    const log = []
    si.on('log', (entry) => log.push(entry))

    for (const msg of [
      'cmd:set,key:k1,value:v1',
      'cmd:get,key:k1',
      'cmd:remove,key:k1',
      'cmd:list,key:k1',
    ]) {
      await Assert.rejects(si.post('role:registry,' + msg), (err) => {
        Assert.match(err.message, /Permission denied$/)
        Assert.equal(err.statusCode, 403)
        return true
      })
    }

    // Seneca logs the errors, but not the token of the request.
    const text = Util.inspect(log, { depth: 20, maxStringLength: null })
    Assert.match(text, /Permission denied/)
    Assert.ok(!text.includes('token0'))
  })

  test('no-agent', async function () {
    // Get a port on which nothing listens.
    const server = Http.createServer()
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    await new Promise((resolve) => server.close(resolve))

    // The plugin loads without an agent.
    const si = await make_seneca({ port })
    await Assert.rejects(si.post('role:registry,cmd:get,key:k1'), {
      code: 'ECONNREFUSED',
    })
    await si.close()
  })
})

async function make_seneca(options) {
  const si = Seneca({ legacy: false }).test().quiet()
  si.use(ConsulRegistry, options)
  await si.ready()
  return si
}

function sockets(agent) {
  return Object.values({ ...agent.freeSockets }).flat().length
}
