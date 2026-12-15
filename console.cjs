const dgram = require('node:dgram')
const net = require('node:net')
const os = require('node:os')
const {spawn,execFileSync} = require('node:child_process')
const {createHash,randomBytes} = require('node:crypto')
const iconv = require('iconv-lite')
const {broadcast} = require('./sharing.cjs')
const port = 48173
const interval = 2000
const ttl = interval * 3
const version = 1
const maxLine = 1024 * 1024
const maxCommand = 32768
const maxClients = 5
const nonce = () => randomBytes(16).toString('hex')
const validId = s => typeof s === 'string' && /^[a-f0-9]{32}$/.test(s)
const vpn = addr => net.isIPv4(addr) && addr.startsWith('26.')
const ipv4 = addr => typeof addr === 'string' ? addr.replace(/^::ffff:/, '') : ''
const areaFor = name => createHash('sha256')
  .update(JSON.stringify(['sherex-console/1', String(name).normalize('NFC').trim().toLowerCase()])).digest('hex')
const cleanText = (value, max) => typeof value === 'string' && value.length > 0 &&
  value.length <= max && !/[\x00-\x1f\x7f]/.test(value)
const splitText = (text, size = 16384) => {
  const parts = []
  for (let i = 0; i < text.length;) {
    let end = Math.min(i + size, text.length)
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--
    if (end === i) end = Math.min(i + size, text.length)
    parts.push(text.slice(i, end))
    i = end
  }
  return parts
}
function readLines(socket, onLine, onInvalid) {
  let buf = ''
  socket.setEncoding('utf8')
  socket.on('error', () => {})
  socket.on('data', chunk => {
    buf += chunk
    if (buf.length > maxLine) {
      onInvalid?.()
      socket.destroy()
      return
    }
    let index
    while ((index = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, index)
      buf = buf.slice(index + 1)
      if (!line) continue
      onLine(line)
      if (socket.destroyed) return
    }
  })
}
function say(socket, value) {
  if (!socket || socket.destroyed) return false
  try { return socket.write(JSON.stringify(value) + '\n') } catch { return false }
}
function parse(line) {
  try {
    const value = JSON.parse(line)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch { return null }
}
function listen(target, event, config) {
  return new Promise((resolve, reject) => {
    const ok = () => { cleanup(); resolve() }
    const bad = () => { cleanup(); reject(Error('listen failed')) }
    const cleanup = () => { target.off(event, ok); target.off('error', bad) }
    target.once(event, ok)
    target.once('error', bad)
    try { config() } catch (err) { cleanup(); reject(err) }
  })
}
let cmdCodePage
function cmdEncoding() {
  if (cmdCodePage) return cmdCodePage
  let output = ''
  try {
    output = execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'chcp'], {
      windowsHide: true, timeout: 3000, encoding: 'utf8'
    })
  } catch {}
  const match = output.match(/\d+/)
  const encoding = match ? 'cp' + match[0] : 'cp437'
  cmdCodePage = iconv.encodingExists(encoding) ? encoding : 'cp437'
  return cmdCodePage
}
function killTree(child) {
  if (!child || child.killed) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {windowsHide: true, stdio: 'ignore'}).unref()
    } catch {}
  }
  try { child.kill() } catch {}
}
function publicSession(session) {
  return {ref: session.ref, id: session.id, host: session.host, port: session.port, user: session.user, hostName: session.hostName}
}
function publicClient(client) {
  return {user: client.user, hostName: client.hostName, ip: client.ip, connectedAt: client.connectedAt}
}
async function open({address, netmask, name, user, hostName, approve, emit = () => {}}) {
  if (!vpn(address)) throw Error('Adaptador Radmin inválido.')
  if (!cleanText(user, 64) || !cleanText(hostName, 64)) throw Error('Identidade inválida.')
  const area = areaFor(name)
  const target = broadcast(address, netmask)
  const udp = dgram.createSocket('udp4')
  const sessions = new Map()
  const clients = new Map()
  const pendingSockets = new Set()
  let server = null
  let host = null
  let client = null
  let timer = null
  let closed = false
  let warning = ''

  const hostPacket = (info, end = false) => ({
    app: 'sherex-console', v: version, area, id: info.id, user: info.user, hostName: info.hostName, port,
    ...(end ? {end: true} : {})
  })
  function announce(packet) {
    if (closed || !packet) return
    udp.send(Buffer.from(JSON.stringify(packet)), port, target, err => {
      if (err) warning = 'Não foi possível anunciar a sessão na VPN.'
    })
  }
  function expire() {
    const now = Date.now()
    for (const [key, session] of sessions) if (session.expires <= now) sessions.delete(key)
  }
  function accept(buf, remote) {
    if (closed || remote.port !== port || buf.length > 1400) return
    const from = ipv4(remote.address)
    if (!vpn(from) || from === address) return
    const message = parse(buf.toString('utf8'))
    if (!message || message.app !== 'sherex-console' || message.v !== version ||
      message.area !== area || !validId(message.id)) return
    const ref = from + '/' + message.id
    if (message.end === true) { sessions.delete(ref); return }
    if (message.port !== port || !cleanText(message.user, 64) || !cleanText(message.hostName, 64)) return
    if (!sessions.has(ref) && sessions.size >= 250) return
    sessions.set(ref, {
      ref, id: message.id, host: from, port, user: message.user, hostName: message.hostName,
      expires: Date.now() + ttl
    })
  }
  function hostView() {
    return {
      id: host.id, user: host.user, hostName: host.hostName, openedAt: host.openedAt,
      clients: [...clients.values()].map(publicClient)
    }
  }
  function closeHost() {
    if (!host) return
    const info = host
    host = null
    announce(hostPacket(info, true))
    for (const current of [...clients.values()]) {
      say(current.socket, {type: 'closed', reason: 'O anfitrião fechou a sessão.'})
      current.socket.destroy()
    }
    clients.clear()
    for (const socket of [...pendingSockets]) socket.destroy()
    pendingSockets.clear()
    if (server) { try { server.close() } catch {} server = null }
  }
  function stopProcess(current) {
    const child = current.child
    if (!child) return
    current.cleanup?.()
    current.child = null
    current.running = null
    killTree(child)
  }
  function removeClient(current) {
    if (clients.get(current.socket) !== current) return
    clients.delete(current.socket)
    stopProcess(current)
    emit({type: 'client-disconnected', client: publicClient(current)})
  }
  function handleCommand(socket, current, message) {
    if (message.type === 'exec') {
      const id = typeof message.id === 'string' && message.id.length <= 64 ? message.id : null
      const shell = message.shell === 'cmd' ? 'cmd' : message.shell === 'powershell' ? 'powershell' : null
      const command = typeof message.command === 'string' ? message.command.trim() : ''
      if (!id || !shell || !command || command.length > maxCommand) {
        say(socket, {type: 'error', id: id || '', error: 'Pedido inválido.'})
        return
      }
      if (current.child) {
        say(socket, {type: 'error', id, error: 'Já está um comando em execução.'})
        return
      }
      const exe = shell === 'cmd' ? (process.env.ComSpec || 'cmd.exe') : 'powershell.exe'
      const args = shell === 'cmd'
        ? ['/d', '/s', '/c', command]
        : ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
          '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' + command]
      let child
      try {
        child = spawn(exe, args, {
          cwd: process.env.USERPROFILE || os.homedir(), windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'], env: {...process.env, PYTHONIOENCODING: 'utf-8'},
          windowsVerbatimArguments: shell === 'cmd'
        })
      } catch {
        say(socket, {type: 'error', id, error: 'Não foi possível iniciar a consola.'})
        return
      }
      current.child = child
      current.running = id
      let drain = null
      const sendChunk = (value, stream) => {
        if (!say(socket, value)) stream.pause()
      }
      for (const [streamName, stream] of [['stdout', child.stdout], ['stderr', child.stderr]]) {
        stream.on('error', () => {})
        if (shell === 'cmd') {
          const decoder = iconv.getDecoder(cmdEncoding())
          stream.on('data', buffer => {
            const data = decoder.write(buffer)
            if (data) for (const part of splitText(data)) sendChunk({type: 'out', id, stream: streamName, data: part}, stream)
          })
          stream.on('end', () => {
            const data = decoder.end()
            if (data) for (const part of splitText(data)) sendChunk({type: 'out', id, stream: streamName, data: part}, stream)
          })
        } else {
          stream.setEncoding('utf8')
          stream.on('data', data => {
            for (const part of splitText(data)) sendChunk({type: 'out', id, stream: streamName, data: part}, stream)
          })
        }
      }
      drain = () => {
        if (current.child !== child) return
        child.stdout?.resume()
        child.stderr?.resume()
      }
      socket.on('drain', drain)
      const cleanup = () => {
        socket.off('drain', drain)
        if (current.cleanup === cleanup) current.cleanup = null
        if (current.child === child) { current.child = null; current.running = null }
      }
      current.cleanup = cleanup
      child.on('error', () => {
        if (current.child !== child) return
        cleanup()
        say(socket, {type: 'error', id, error: 'Não foi possível iniciar o comando.'})
        say(socket, {type: 'exit', id, code: null})
      })
      child.on('close', (code, signal) => {
        if (current.child !== child) return
        cleanup()
        say(socket, {type: 'exit', id, code: typeof code === 'number' ? code : null, signal: signal || null})
      })
      return
    }
    if (message.type === 'cancel') {
      if (!current.child || (message.id && message.id !== current.running)) return
      const id = current.running
      const child = current.child
      current.cleanup?.()
      current.child = null
      current.running = null
      killTree(child)
      say(socket, {type: 'exit', id, code: null, cancelled: true})
      return
    }
    if (message.type === 'ping') say(socket, {type: 'pong'})
  }
  function onConnection(socket) {
    const remote = ipv4(socket.remoteAddress)
    if (closed || !host || !vpn(remote) || remote === address) { socket.destroy(); return }
    if (clients.size + pendingSockets.size >= maxClients) { socket.destroy(); return }
    pendingSockets.add(socket)
    socket.on('error', () => {})
    socket.setTimeout(30000, () => socket.destroy(Error('Tempo esgotado.')))
    let requested = false
    let settled = false
    let current = null
    let buffer = ''
    const request = {id: nonce(), user: '', hostName: '', ip: remote, sessionId: host.id}
    const dropPending = () => pendingSockets.delete(socket)
    socket.once('close', () => {
      dropPending()
      if (requested && !settled) emit({type: 'request-cancelled', id: request.id})
      if (current) removeClient(current)
    })
    const onHello = chunk => {
      buffer += chunk
      if (buffer.length > maxLine) { socket.destroy(); return }
      const index = buffer.indexOf('\n')
      if (index === -1) return
      socket.off('data', onHello)
      const message = parse(buffer.slice(0, index))
      if (!message || message.type !== 'join' || message.v !== version || message.area !== area ||
        message.id !== host?.id || !validId(message.id) || !cleanText(message.user, 64) ||
        !cleanText(message.hostName, 64)) { socket.destroy(); return }
      request.user = message.user
      request.hostName = message.hostName
      requested = true
      socket.setTimeout(120000, () => socket.destroy(Error('Tempo esgotado.')))
      let decided = false
      const decide = allow => {
        if (decided) return
        decided = true
        dropPending()
        if (closed || !host || socket.destroyed) { socket.destroy(); return }
        if (!allow) {
          settled = true
          say(socket, {type: 'denied', reason: 'O pedido foi recusado.'})
          socket.end()
          return
        }
        settled = true
        socket.setTimeout(0)
        current = {
          socket, user: request.user, hostName: request.hostName, ip: remote,
          connectedAt: Date.now(), running: null, child: null
        }
        clients.set(socket, current)
        say(socket, {type: 'approved', sessionId: host.id, user, hostName})
        emit({type: 'client-connected', client: publicClient(current)})
        let commands = ''
        socket.setEncoding('utf8')
        socket.on('data', chunk => {
          commands += chunk
          if (commands.length > maxLine) { socket.destroy(); return }
          let at
          while ((at = commands.indexOf('\n')) !== -1) {
            const line = commands.slice(0, at)
            commands = commands.slice(at + 1)
            if (!line) continue
            const command = parse(line)
            if (command) handleCommand(socket, current, command)
          }
        })
        socket.once('close', () => removeClient(current))
      }
      Promise.resolve().then(() => approve({...request})).then(value => decide(value === true), () => decide(false))
    }
    socket.on('data', onHello)
  }
  function startHost() {
    if (closed) throw Error('Consola indisponível.')
    if (host) return Promise.resolve(hostView())
    const info = {id: nonce(), user, hostName, openedAt: Date.now()}
    const candidate = net.createServer(onConnection)
    candidate.maxConnections = maxClients
    candidate.on('error', () => { warning = 'Ligação TCP da consola indisponível.' })
    server = candidate
    return listen(candidate, 'listening', () => candidate.listen(port, address)).then(() => {
      if (closed || server !== candidate) { try { candidate.close() } catch {} throw Error('Consola indisponível.') }
      host = info
      announce(hostPacket(info))
      return hostView()
    }).catch(() => {
      if (server === candidate) server = null
      try { candidate.close() } catch {}
      throw Error('Não foi possível abrir a porta ' + port + ' (TCP) no Radmin. Fecha outras instâncias da Pearl.')
    })
  }
  function handleReply(message) {
    if (!client) return
    if (message.type === 'out') {
      if (typeof message.id !== 'string' || typeof message.data !== 'string' || message.data.length > maxLine) return
      emit({type: 'output', id: message.id, stream: message.stream === 'stderr' ? 'stderr' : 'stdout', data: message.data})
    } else if (message.type === 'exit') {
      if (client.running === message.id) client.running = null
      emit({type: 'exit', id: message.id, code: typeof message.code === 'number' ? message.code : null, cancelled: message.cancelled === true})
    } else if (message.type === 'error') {
      if (client.running === message.id) client.running = null
      emit({type: 'error', id: message.id, error: typeof message.error === 'string' ? message.error : 'Erro na consola remota.'})
    } else if (message.type === 'closed') {
      emit({type: 'left', session: publicSession(client.session), approved: true, reason: 'O anfitrião fechou a sessão.'})
      client.socket.destroy()
    }
  }
  function join(ref) {
    if (closed) throw Error('Consola indisponível.')
    if (client) throw Error(client.approved ? 'Já estás ligado a uma sessão.' : 'Já estás à espera de aprovação.')
    expire()
    const session = sessions.get(ref)
    if (!session) throw Error('A sessão já não está disponível.')
    const socket = net.connect({host: session.host, port: session.port, localAddress: address})
    const current = {socket, session, approved: false, running: null, remote: null}
    client = current
    let buffer = ''
    let handshake = true
    emit({type: 'join-pending', session: publicSession(session)})
    socket.on('error', () => {})
    socket.setTimeout(15000, () => socket.destroy(Error('O anfitrião não respondeu.')))
    socket.on('connect', () => {
      socket.setTimeout(120000, () => socket.destroy(Error('O anfitrião não respondeu.')))
      say(socket, {type: 'join', v: version, area, id: session.id, user, hostName, nonce: nonce()})
    })
    readLines(socket, line => {
      const message = parse(line)
      if (!message || client !== current) return
      if (handshake) {
        if (message.type === 'pending') return
        if (message.type === 'denied') {
          emit({type: 'denied', session: publicSession(session), reason: typeof message.reason === 'string' ? message.reason : ''})
          socket.destroy()
          return
        }
        if (message.type === 'approved') {
          handshake = false
          current.approved = true
          current.remote = {user: cleanText(message.user, 64) ? message.user : session.user, hostName: cleanText(message.hostName, 64) ? message.hostName : session.hostName}
          socket.setTimeout(0)
          emit({type: 'joined', session: publicSession(session), user: current.remote.user, hostName: current.remote.hostName})
          return
        }
        socket.destroy()
        return
      }
      handleReply(message)
    }, () => socket.destroy())
    socket.once('close', () => {
      if (client !== current) return
      const approved = current.approved
      client = null
      emit({type: 'left', session: publicSession(session), approved, reason: approved ? 'A sessão terminou.' : 'A ligação foi recusada ou interrompida.'})
    })
    return {pending: true, session: publicSession(session)}
  }
  function leave() {
    if (!client) return
    const socket = client.socket
    say(socket, {type: 'leave'})
    socket.destroy()
  }
  function exec(shell, command) {
    if (!client || !client.approved) throw Error('Não estás ligado a uma sessão.')
    if (client.running) throw Error('Aguarda que o comando termine.')
    if (shell !== 'powershell' && shell !== 'cmd') throw Error('Escolhe PowerShell ou CMD.')
    if (typeof command !== 'string' || !command.trim()) throw Error('Escreve um comando.')
    if (command.length > maxCommand) throw Error('O comando é demasiado longo.')
    const id = nonce()
    if (!say(client.socket, {type: 'exec', id, shell, command})) throw Error('A sessão terminou.')
    client.running = id
    return {id}
  }
  function cancel() {
    if (!client || !client.approved || !client.running) return false
    say(client.socket, {type: 'cancel', id: client.running})
    return true
  }
  function state() {
    expire()
    return {
      sessions: [...sessions.values()].map(publicSession),
      host: host ? hostView() : null,
      client: client ? {
        status: client.approved ? 'joined' : 'pending',
        session: publicSession(client.session),
        running: client.running,
        remote: client.remote
      } : null,
      warning
    }
  }
  function close() {
    if (closed) return
    closeHost()
    closed = true
    clearInterval(timer)
    if (client) { const socket = client.socket; client = null; try { socket.destroy() } catch {} }
    for (const socket of [...pendingSockets]) socket.destroy()
    pendingSockets.clear()
    try { udp.close() } catch {}
  }
  try {
    await listen(udp, 'listening', () => udp.bind(port, address))
    udp.setBroadcast(true)
    udp.on('message', accept)
    udp.on('error', () => { warning = 'Não foi possível receber sessões na VPN.' })
    timer = setInterval(() => {
      expire()
      if (host && !closed) announce(hostPacket(host))
    }, interval)
  } catch {
    try { udp.close() } catch {}
    throw Error('Não foi possível abrir a porta ' + port + ' (UDP) no Radmin. Fecha outras instâncias da Pearl.')
  }
  return {
    address, port, startHost, closeHost, join, leave, exec, cancel, state, close,
    view: state,
    get host() { return host ? hostView() : null },
    get client() { return client ? state().client : null }
  }
}
module.exports = {open, port, interval, ttl, version, areaFor, validId, splitText}
