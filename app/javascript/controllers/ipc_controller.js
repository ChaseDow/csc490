import { Controller } from "@hotwired/stimulus"

// Resource shape:
// { id, name, type: "semaphore"|"mutex"|"msgqueue",
//   count, initialCount, heldBy: pid[], waitQueue: pid[],
//   totalWaits, totalSignals, messages: [] }
//
// RAG edges:  request    process→resource  (dashed gray)
//             assignment resource→process  (solid cyan)

export default class extends Controller {
  static targets = [
    "resourceCount", "typeButtons", "resourceNameInput",
    "initialCountInput", "countControl", "resourceList",
    "ragSvg", "deadlockBadge", "autoBtn",
    "detailPanel", "waitQueue", "opLog",
    "statTotalWaits", "statTotalSignals", "statBlocks", "statDeadlockChecks",
    "matrix",
  ]

  connect() {
    this.element._ipcController = this

    this.resources      = {}
    this.nextResId      = 0
    this.selectedNodeId = null
    this.currentType    = "semaphore"
    this.totalWaits     = 0
    this.totalSignals   = 0
    this.totalBlocks    = 0
    this.deadlockChecks = 0
    this.isDeadlocked   = false
    this.autoSimulating = false
    this.autoInterval   = null

    this._seedDemo()

    // ResizeObserver: re-render RAG whenever SVG changes size
    // (fixes the "0 dimensions when tab is hidden" problem)
    this._ro = new ResizeObserver(() => this.renderRag())
    this._ro.observe(this.ragSvgTarget)

    this.render()
  }

  disconnect() {
    this._ro?.disconnect()
    clearInterval(this.autoInterval)
  }

  // ── Cross-controller accessor ──────────────────────────────────────────────

  get pm() { return this.element._processManager }

  // ── Type selector ──────────────────────────────────────────────────────────

  setResourceType(event) {
    this.currentType = event.currentTarget.dataset.type
    // Works with either .algo-tab or .strat-btn in the HTML
    this.typeButtonsTarget.querySelectorAll("button").forEach(btn =>
      btn.classList.toggle("active", btn.dataset.type === this.currentType)
    )
    this.countControlTarget.style.display =
      this.currentType === "semaphore" ? "block" : "none"
  }

  // ── Auto-simulation ────────────────────────────────────────────────────────

  toggleAutoSim() {
    this.autoSimulating = !this.autoSimulating
    if (this.autoSimulating) {
      this.autoBtnTarget.textContent   = "Stop Auto"
      this.autoBtnTarget.style.color   = "var(--red)"
      this.autoBtnTarget.style.borderColor = "var(--red)"
      this.autoInterval = setInterval(() => this._autoStep(), 1200)
      this._logOp("create", "Auto-simulation started")
    } else {
      clearInterval(this.autoInterval)
      this.autoBtnTarget.textContent       = "Auto-Sim"
      this.autoBtnTarget.style.color       = ""
      this.autoBtnTarget.style.borderColor = ""
      this._logOp("reset", "Auto-simulation stopped")
    }
  }

  _autoStep() {
    const procs = this.pm ? this.pm.getProcesses().filter(p => p.state !== "DONE") : []
    const ress  = Object.values(this.resources)
    if (!procs.length || !ress.length) return

    // 30% chance: release a random held resource
    if (Math.random() < 0.3) {
      const holders = ress.filter(r => r.heldBy.length > 0)
      if (holders.length) {
        const res = holders[Math.floor(Math.random() * holders.length)]
        res.type === "mutex" ? this.mutexUnlock(res.id) : this.semSignal(res.id)
        return
      }
    }

    // Otherwise: pick a random non-blocked process and try to acquire a random resource
    const avail = procs.filter(p => p.state !== "BLK")
    if (!avail.length) return
    const proc = avail[Math.floor(Math.random() * avail.length)]
    const res  = ress[Math.floor(Math.random() * ress.length)]

    if (res.type === "mutex") {
      if (!res.heldBy.includes(proc.pid)) this.mutexLock(res.id, proc.pid)
    } else if (res.type === "semaphore") {
      if (!res.heldBy.includes(proc.pid)) this.semWait(res.id, proc.pid)
    }
  }

  // ── Demo scenarios ─────────────────────────────────────────────────────────

  demoDeadlock() {
    this.resetAll()
    const procs = this.pm ? this.pm.getProcesses().filter(p => p.pid !== 1) : []
    const ress  = Object.values(this.resources)
    if (procs.length < 2 || ress.length < 2) {
      this._logOp("error", "Need 2+ processes and 2+ resources for deadlock demo")
      return
    }
    const [p1, p2] = procs
    const [r1, r2] = ress

    // P1 acquires R1, P2 acquires R2 — then they each wait on the other
    if (r1.type === "mutex") { this.mutexLock(r1.id, p1.pid) }
    else                      { this.semWait(r1.id, p1.pid)  }

    if (r2.type === "mutex") { this.mutexLock(r2.id, p2.pid) }
    else                      { this.semWait(r2.id, p2.pid)  }

    // Now each waits on what the other holds → cycle
    if (r2.type === "mutex") { this.mutexLock(r2.id, p1.pid) }
    else                      { this.semWait(r2.id, p1.pid)  }

    if (r1.type === "mutex") { this.mutexLock(r1.id, p2.pid) }
    else                      { this.semWait(r1.id, p2.pid)  }

    this._logOp("block", `Demo: P${p1.pid} holds ${r1.name}, waits ${r2.name}`)
    this._logOp("block", `Demo: P${p2.pid} holds ${r2.name}, waits ${r1.name}`)
  }

  demoContention() {
    this.resetAll()
    const procs = this.pm ? this.pm.getProcesses().filter(p => p.pid !== 1) : []
    const res   = Object.values(this.resources)[0]
    if (!procs.length || !res) return
    // All processes try to acquire the first resource
    procs.slice(0, 4).forEach(p => {
      if (res.type === "mutex") this.mutexLock(res.id, p.pid)
      else                      this.semWait(res.id, p.pid)
    })
    this._logOp("create", `Demo: ${Math.min(procs.length, 4)} processes contend for '${res.name}'`)
  }

  // ── Resource creation ──────────────────────────────────────────────────────

  createResource() {
    const name = this.resourceNameInputTarget.value.trim()
    if (!name) return this._logOp("error", "Resource name required")
    if (Object.values(this.resources).find(r => r.name === name))
      return this._logOp("error", `'${name}' already exists`)

    const prefix       = this.currentType.slice(0, 3)
    const id           = `${prefix}_${this.nextResId++}`
    const initialCount = this.currentType === "semaphore"
      ? Math.max(0, parseInt(this.initialCountInputTarget.value) || 1)
      : this.currentType === "mutex" ? 1 : 0

    this.resources[id] = {
      id, name,
      type:         this.currentType,
      count:        initialCount,
      initialCount,
      heldBy:       [],
      waitQueue:    [],
      totalWaits:   0,
      totalSignals: 0,
      messages:     [],
    }

    this.resourceNameInputTarget.value = ""
    this._logOp("create", `Created ${this.currentType} '${name}' (count=${initialCount})`)
    this.render()
  }

  deleteResource(id) {
    const res = this.resources[id]
    if (!res) return
    res.waitQueue.forEach(pid => this._unblockProcess(pid))
    delete this.resources[id]
    if (this.selectedNodeId === `res:${id}`) this.selectedNodeId = null
    this._logOp("reset", `Deleted resource '${res.name}'`)
    this.render()
  }

  // ── IPC operations ─────────────────────────────────────────────────────────

  semWait(resId, pid) {
    const res = this.resources[resId]
    if (!res || res.type !== "semaphore") return false
    this.totalWaits++
    res.totalWaits++
    if (res.count > 0) {
      res.count--
      if (!res.heldBy.includes(pid)) res.heldBy.push(pid)
      this._logOp("wait", `P${pid} acquired '${res.name}' (count=${res.count})`)
    } else {
      if (!res.waitQueue.includes(pid)) {
        res.waitQueue.push(pid)
        this._blockProcess(pid, resId)
        this.totalBlocks++
        this._logOp("block", `P${pid} blocked on '${res.name}' (count=0)`)
      }
    }
    this._checkDeadlock()
    this.render()
    return true
  }

  semSignal(resId) {
    const res = this.resources[resId]
    if (!res || res.type !== "semaphore") return false
    this.totalSignals++
    res.totalSignals++
    if (res.waitQueue.length > 0) {
      const pid = res.waitQueue.shift()
      this._unblockProcess(pid)
      if (!res.heldBy.includes(pid)) res.heldBy.push(pid)
      this._logOp("signal", `P${pid} unblocked from '${res.name}'`)
    } else {
      if (res.heldBy.length > 0) res.heldBy.shift()
      res.count = Math.min(res.count + 1, res.initialCount)
      this._logOp("signal", `Signaled '${res.name}' (count=${res.count})`)
    }
    this._checkDeadlock()
    this.render()
    return true
  }

  mutexLock(resId, pid) {
    const res = this.resources[resId]
    if (!res || res.type !== "mutex") return false
    this.totalWaits++
    res.totalWaits++
    if (res.count > 0) {
      res.count = 0
      res.heldBy = [pid]
      this._logOp("lock", `P${pid} locked mutex '${res.name}'`)
    } else {
      if (!res.waitQueue.includes(pid)) {
        res.waitQueue.push(pid)
        this._blockProcess(pid, resId)
        this.totalBlocks++
        this._logOp("block", `P${pid} blocked on mutex '${res.name}' (held by P${res.heldBy[0]})`)
      }
    }
    this._checkDeadlock()
    this.render()
    return true
  }

  mutexUnlock(resId) {
    const res = this.resources[resId]
    if (!res || res.type !== "mutex") return false
    this.totalSignals++
    res.totalSignals++
    const prev = res.heldBy[0]
    if (res.waitQueue.length > 0) {
      const pid = res.waitQueue.shift()
      res.heldBy = [pid]
      this._unblockProcess(pid)
      this._logOp("unlock", `P${prev} → P${pid} acquired mutex '${res.name}'`)
    } else {
      res.heldBy = []
      res.count  = 1
      this._logOp("unlock", `P${prev} released mutex '${res.name}'`)
    }
    this._checkDeadlock()
    this.render()
    return true
  }

  mqSend(resId, pid, message) {
    const res = this.resources[resId]
    if (!res || res.type !== "msgqueue") return false
    res.messages.push({ from: pid, body: message })
    res.count = res.messages.length
    this._logOp("send", `P${pid} → '${res.name}': "${message}"`)
    if (res.waitQueue.length > 0) {
      const receiver = res.waitQueue.shift()
      res.messages.shift()
      res.count = res.messages.length
      this._unblockProcess(receiver)
      this._logOp("recv", `P${receiver} received from '${res.name}'`)
    }
    this.render()
    return true
  }

  mqReceive(resId, pid) {
    const res = this.resources[resId]
    if (!res || res.type !== "msgqueue") return false
    if (res.messages.length > 0) {
      const msg = res.messages.shift()
      res.count = res.messages.length
      this._logOp("recv", `P${pid} received from '${res.name}': "${msg.body}"`)
    } else {
      if (!res.waitQueue.includes(pid)) {
        res.waitQueue.push(pid)
        this._blockProcess(pid, resId)
        this._logOp("block", `P${pid} waiting on empty queue '${res.name}'`)
      }
    }
    this.render()
    return true
  }

  // ── Process state integration ──────────────────────────────────────────────

  _blockProcess(pid, resId) {
    if (!this.pm) return
    const proc = this.pm.processes.find(p => p.pid === pid)
    if (proc && proc.state !== "DONE") {
      proc.state      = "BLK"
      proc._blockedOn = resId
      this.pm.render()
    }
  }

  _unblockProcess(pid) {
    if (!this.pm) return
    const proc = this.pm.processes.find(p => p.pid === pid)
    if (proc && proc.state === "BLK") {
      proc.state = "WAIT"
      delete proc._blockedOn
      this.pm.render()
    }
  }

  // ── Deadlock detection (DFS cycle check) ──────────────────────────────────

  _checkDeadlock() {
    this.deadlockChecks++
    const adj = {}
    const addEdge = (a, b) => { (adj[a] = adj[a] || []).push(b) }
    Object.values(this.resources).forEach(res => {
      res.heldBy.forEach(pid    => addEdge(`res:${res.id}`, `pid:${pid}`))
      res.waitQueue.forEach(pid => addEdge(`pid:${pid}`,    `res:${res.id}`))
    })
    const visited = new Set(), stack = new Set()
    const hasCycle = n => {
      if (stack.has(n))   return true
      if (visited.has(n)) return false
      visited.add(n); stack.add(n)
      for (const nb of (adj[n] || [])) { if (hasCycle(nb)) return true }
      stack.delete(n); return false
    }
    this.isDeadlocked = Object.keys(adj).some(n => !visited.has(n) && hasCycle(n))
    this.deadlockBadgeTarget.style.display = this.isDeadlocked ? "inline-flex" : "none"
    if (this.isDeadlocked) this._logOp("block", "⚠ DEADLOCK DETECTED")
    this.statDeadlockChecksTarget.textContent = this.deadlockChecks
  }

  // ── Node selection ─────────────────────────────────────────────────────────

  selectNode(nodeId) {
    this.selectedNodeId = this.selectedNodeId === nodeId ? null : nodeId
    this.renderDetail()
    this.renderWaitQueue()
    this.renderRag()
    this.renderMatrix()
  }

  clickNode(event) { this.selectNode(event.currentTarget.dataset.nodeId) }

  selectResourceItem(event) {
    event.stopPropagation()
    this.selectNode(`res:${event.currentTarget.dataset.resourceId}`)
  }

  // ── Quick action handlers ──────────────────────────────────────────────────

  quickSignal(event) {
    event.stopPropagation()
    const res = this.resources[event.currentTarget.dataset.resourceId]
    if (!res) return
    res.type === "mutex" ? this.mutexUnlock(res.id) : this.semSignal(res.id)
  }

  quickDelete(event) {
    event.stopPropagation()
    this.deleteResource(event.currentTarget.dataset.resourceId)
  }

  // Matrix cell actions
  matrixAcquire(event) {
    const { pid, resourceId } = event.currentTarget.dataset
    const res = this.resources[resourceId]
    if (!res) return
    res.type === "mutex" ? this.mutexLock(resourceId, parseInt(pid))
                         : this.semWait(resourceId, parseInt(pid))
  }

  matrixRelease(event) {
    const { pid, resourceId } = event.currentTarget.dataset
    const res = this.resources[resourceId]
    if (!res) return
    const p = parseInt(pid)
    if (res.heldBy.includes(p)) {
      res.type === "mutex" ? this.mutexUnlock(resourceId) : this.semSignal(resourceId)
    }
  }

  quickSignalSelected() {
    if (!this.selectedNodeId?.startsWith("res:")) return
    const res = this.resources[this.selectedNodeId.slice(4)]
    if (!res) return
    res.type === "mutex" ? this.mutexUnlock(res.id) : this.semSignal(res.id)
  }

  quickDeleteSelected() {
    if (!this.selectedNodeId?.startsWith("res:")) return
    this.deleteResource(this.selectedNodeId.slice(4))
  }

  resetAll() {
    Object.values(this.resources).forEach(res => {
      res.waitQueue.forEach(pid => this._unblockProcess(pid))
      res.count = res.initialCount; res.heldBy = []; res.waitQueue = []; res.messages = []
    })
    this.totalWaits = 0; this.totalSignals = 0; this.totalBlocks = 0
    this.isDeadlocked = false
    this.deadlockBadgeTarget.style.display = "none"
    this._logOp("reset", "All IPC resources reset")
    this.render()
  }

  // ── RAG layout ─────────────────────────────────────────────────────────────

  _computePositions(W, H) {
    const processes = this.pm ? this.pm.getProcesses() : []
    const resources = Object.values(this.resources)
    const pos = {}
    const padT = 55, padB = 50

    const place = (items, x, keyFn, extraFn) => {
      const spacing = items.length > 1 ? (H - padT - padB) / (items.length - 1) : 0
      items.forEach((item, i) => {
        pos[keyFn(item)] = {
          x,
          y: items.length === 1 ? H / 2 : padT + i * spacing,
          ...extraFn(item),
        }
      })
    }

    place(processes, W * 0.22,
      p => `pid:${p.pid}`,
      p => ({ type: "process", color: p.color, pid: p.pid, name: p.name, state: p.state })
    )

    place(resources, W * 0.78,
      r => `res:${r.id}`,
      r => ({ type: "resource", color: "#8b949e", resourceId: r.id, resourceType: r.type,
               name: r.name, count: r.count, initialCount: r.initialCount })
    )

    return pos
  }

  // ── Main render ────────────────────────────────────────────────────────────

  render() {
    this.renderResourceList()
    this.renderRag()
    this.renderDetail()
    this.renderWaitQueue()
    this.renderStats()
    if (this.hasMatrixTarget) this.renderMatrix()
  }

  renderResourceList() {
    const resources = Object.values(this.resources)
    this.resourceCountTarget.textContent = resources.length

    this.resourceListTarget.innerHTML = resources.map(res => {
      const icon  = res.type === "semaphore" ? "S" : res.type === "mutex" ? "M" : "Q"
      const sel   = this.selectedNodeId === `res:${res.id}`
      const label = res.type === "semaphore" ? `${res.count}/${res.initialCount}`
                  : res.type === "mutex"     ? (res.count > 0 ? "free" : "held")
                  :                            `${res.messages.length} msg`
      return `
        <div class="ipc-resource-item${sel ? " selected" : ""}"
             data-action="click->ipc#selectResourceItem" data-resource-id="${res.id}">
          <span class="ipc-type-badge ipc-type-${res.type}">${icon}</span>
          <div class="ipc-resource-info">
            <span class="ipc-resource-name">${res.name}</span>
            <span class="ipc-resource-meta">${label} · waiting=${res.waitQueue.length}</span>
          </div>
          <div class="ipc-resource-actions">
            <button class="ipc-mini-btn" data-action="click->ipc#quickSignal"
                    data-resource-id="${res.id}"
                    title="${res.type === "mutex" ? "Unlock" : "Signal (V)"}">
              ${res.type === "mutex" ? "&#8593;" : "V"}
            </button>
            <button class="ipc-mini-btn ipc-mini-btn--danger"
                    data-action="click->ipc#quickDelete"
                    data-resource-id="${res.id}" title="Delete">&times;</button>
          </div>
        </div>`
    }).join("") || `<p class="ipc-placeholder">No resources yet.</p>`
  }

  renderRag() {
    const svg = this.ragSvgTarget
    // Use actual dimensions if available, otherwise fall back to reasonable defaults
    const W = Math.max(svg.clientWidth,  500)
    const H = Math.max(svg.clientHeight, 280)

    // Set viewBox so SVG coordinate space always matches visible area
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`)

    const pos       = this._computePositions(W, H)
    const processes = this.pm ? this.pm.getProcesses() : []
    const resources = Object.values(this.resources)

    const edges = []
    resources.forEach(res => {
      res.heldBy.forEach(pid    => edges.push({ from: `res:${res.id}`, to: `pid:${pid}`, type: "assignment" }))
      res.waitQueue.forEach(pid => edges.push({ from: `pid:${pid}`,   to: `res:${res.id}`, type: "request"    }))
    })

    // Column labels
    const procLabel = processes.length ? `<text x="${W * 0.22}" y="20" text-anchor="middle"
      fill="#484f58" font-size="9" font-family="var(--font-mono)" text-transform="uppercase"
      letter-spacing="1">PROCESSES</text>` : ""
    const resLabel  = resources.length  ? `<text x="${W * 0.78}" y="20" text-anchor="middle"
      fill="#484f58" font-size="9" font-family="var(--font-mono)"
      letter-spacing="1">RESOURCES</text>` : ""

    // Empty state hint
    const hasEdges = edges.length > 0
    const hint = !hasEdges && processes.length && resources.length ? `
      <text x="${W/2}" y="${H - 14}" text-anchor="middle" fill="#484f58" font-size="10"
            font-family="var(--font-mono)">
        Click a process or resource node, then use the action panel below
      </text>` : ""

    svg.innerHTML = `
      <defs>
        <marker id="arr-assign"   markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L0,6 L8,3 z" fill="#00d4aa"/>
        </marker>
        <marker id="arr-request"  markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L0,6 L8,3 z" fill="#8b949e"/>
        </marker>
        <marker id="arr-deadlock" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L0,6 L8,3 z" fill="#f85149"/>
        </marker>
      </defs>
      ${procLabel}${resLabel}
      ${edges.map(e    => this._svgEdge(e, pos)).join("")}
      ${processes.map(p => this._svgProcessNode(pos[`pid:${p.pid}`], p)).join("")}
      ${resources.map(r => this._svgResourceNode(pos[`res:${r.id}`], r)).join("")}
      ${hint}
    `
  }

  _svgEdge(edge, pos) {
    const from = pos[edge.from]; const to = pos[edge.to]
    if (!from || !to) return ""
    const dx = to.x - from.x, dy = to.y - from.y
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    const fOff = edge.from.startsWith("pid") ? 23 : 30
    const tOff = edge.to.startsWith("pid")   ? 25 : 32
    const x1 = from.x + (dx / len) * fOff, y1 = from.y + (dy / len) * fOff
    const x2 = to.x   - (dx / len) * tOff, y2 = to.y   - (dy / len) * tOff
    const color  = this.isDeadlocked ? "#f85149" :
                   edge.type === "assignment" ? "#00d4aa" : "#8b949e"
    const dash   = edge.type === "request" ? 'stroke-dasharray="6,4"' : ""
    const marker = this.isDeadlocked ? "arr-deadlock" :
                   edge.type === "assignment" ? "arr-assign" : "arr-request"
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}"
                  x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
                  stroke="${color}" stroke-width="2" ${dash}
                  marker-end="url(#${marker})"/>`
  }

  _svgProcessNode(pos, proc) {
    if (!pos) return ""
    const sel        = this.selectedNodeId === `pid:${proc.pid}`
    const stateColor = proc.state === "BLK" ? "#f85149" :
                       proc.state === "RUN" ? "#00d4aa" : "#f0c040"
    const ring = sel
      ? `<circle cx="${pos.x}" cy="${pos.y}" r="30" fill="none"
                 stroke="${proc.color}" stroke-width="2.5" opacity="0.6"/>`
      : ""
    // State ring on outer edge
    const stateRing = `<circle cx="${pos.x}" cy="${pos.y}" r="24" fill="none"
                               stroke="${stateColor}" stroke-width="1.5" opacity="0.4"/>`
    return `
      <g data-node-id="pid:${proc.pid}" data-action="click->ipc#clickNode"
         style="cursor:pointer" class="rag-node">
        ${ring}${stateRing}
        <circle cx="${pos.x}" cy="${pos.y}" r="22"
                fill="${proc.color}22" stroke="${proc.color}" stroke-width="2"/>
        <text x="${pos.x}" y="${pos.y + 1}" text-anchor="middle" dominant-baseline="middle"
              fill="${proc.color}" font-size="11" font-weight="700"
              font-family="var(--font-mono)">P${proc.pid}</text>
        <text x="${pos.x}" y="${pos.y + 35}" text-anchor="middle"
              fill="${proc.color}" font-size="9" font-family="var(--font-mono)"
              opacity="0.8">${proc.name}</text>
        <text x="${pos.x}" y="${pos.y + 45}" text-anchor="middle"
              fill="${stateColor}" font-size="9" font-family="var(--font-mono)"
              font-weight="700">[${proc.state}]</text>
      </g>`
  }

  _svgResourceNode(pos, res) {
    if (!pos) return ""
    const sel       = this.selectedNodeId === `res:${res.id}`
    const RW = 60, RH = 34
    const typeColor = res.type === "semaphore" ? "#bc8cff" :
                      res.type === "mutex"     ? "#58a6ff" : "#f0c040"
    const border    = sel ? "#00d4aa" : "#2a3444"
    const borderW   = sel ? 2.5 : 1.5

    // Instance dots representing resource instances
    const n     = Math.min(Math.max(res.initialCount, 1), 6)
    const inUse = res.type === "mutex" ? (res.count === 0 ? 1 : 0)
                : Math.max(0, res.initialCount - res.count)
    const dots  = Array.from({ length: n }, (_, i) => {
      const cx   = pos.x - (n - 1) * 7 + i * 14
      const fill = i < inUse ? typeColor : "#1a1e2e"
      return `<circle cx="${cx}" cy="${pos.y}" r="5.5" fill="${fill}"
                       stroke="${typeColor}" stroke-width="1.5"/>`
    }).join("")

    // Count label inside rect when count is high
    const countText = n >= 6 ? `<text x="${pos.x}" y="${pos.y + 1}"
      text-anchor="middle" dominant-baseline="middle"
      fill="${typeColor}" font-size="8" font-family="var(--font-mono)">${res.count}/${res.initialCount}</text>` : ""

    return `
      <g data-node-id="res:${res.id}" data-action="click->ipc#clickNode"
         style="cursor:pointer" class="rag-node">
        <rect x="${pos.x - RW/2}" y="${pos.y - RH/2}" width="${RW}" height="${RH}"
              rx="5" fill="#0d1117" stroke="${border}" stroke-width="${borderW}"/>
        ${n < 6 ? dots : countText}
        <text x="${pos.x}" y="${pos.y + RH/2 + 13}" text-anchor="middle"
              fill="${typeColor}" font-size="9" font-weight="700"
              font-family="var(--font-mono)">${res.name}</text>
        <text x="${pos.x}" y="${pos.y + RH/2 + 23}" text-anchor="middle"
              fill="#484f58" font-size="8" font-family="var(--font-mono)">${res.type}</text>
      </g>`
  }

  // ── Interaction matrix ──────────────────────────────────────────────────────
  // Shows a grid of process × resource with Acquire/Release buttons per cell.
  // This is the primary affordance for creating edges in the RAG.

  renderMatrix() {
    if (!this.hasMatrixTarget) return
    const procs = this.pm ? this.pm.getProcesses().filter(p => p.pid !== 1) : []
    const ress  = Object.values(this.resources)

    if (!procs.length || !ress.length) {
      this.matrixTarget.innerHTML = ""
      return
    }

    const acqLabel = r => r.type === "mutex" ? "Lock" : "Wait (P)"
    const relLabel = r => r.type === "mutex" ? "Unlock" : "Signal (V)"

    const headerCols = ress.map(r => {
      const typeColor = r.type === "semaphore" ? "#bc8cff" :
                        r.type === "mutex"     ? "#58a6ff" : "#f0c040"
      return `<th class="ipc-matrix-th">
        <span style="color:${typeColor}">${r.name}</span>
        <span class="ipc-matrix-count">${
          r.type === "semaphore" ? `${r.count}/${r.initialCount}` :
          r.type === "mutex"     ? (r.count > 0 ? "free" : "held") :
                                   `${r.messages.length}msg`
        }</span>
      </th>`
    }).join("")

    const rows = procs.map(proc => {
      const cells = ress.map(res => {
        const holds   = res.heldBy.includes(proc.pid)
        const waiting = res.waitQueue.includes(proc.pid)
        const acqDisabled = holds || waiting ? "disabled" : ""
        const relDisabled = !holds ? "disabled" : ""

        return `<td class="ipc-matrix-td">
          <button class="ipc-matrix-btn ipc-matrix-btn--acq ${holds ? "active" : ""}"
                  data-action="click->ipc#matrixAcquire"
                  data-pid="${proc.pid}" data-resource-id="${res.id}"
                  ${acqDisabled} title="${acqLabel(res)} ${res.name}">
            ${waiting ? "waiting…" : holds ? "holds" : acqLabel(res)}
          </button>
          <button class="ipc-matrix-btn ipc-matrix-btn--rel"
                  data-action="click->ipc#matrixRelease"
                  data-pid="${proc.pid}" data-resource-id="${res.id}"
                  ${relDisabled} title="${relLabel(res)} ${res.name}">
            ${relLabel(res)}
          </button>
        </td>`
      }).join("")

      const stateColor = proc.state === "BLK" ? "#f85149" :
                         proc.state === "RUN" ? "#00d4aa" : "#f0c040"
      return `
        <tr>
          <td class="ipc-matrix-proc">
            <span style="color:${proc.color}; font-weight:700">P${proc.pid}</span>
            <span class="ipc-matrix-name">${proc.name}</span>
            <span class="ipc-matrix-state" style="color:${stateColor}">${proc.state}</span>
          </td>
          ${cells}
        </tr>`
    }).join("")

    this.matrixTarget.innerHTML = `
      <table class="ipc-matrix-table">
        <thead><tr><th class="ipc-matrix-th">Process</th>${headerCols}</tr></thead>
        <tbody>${rows}</tbody>
      </table>`
  }

  renderDetail() {
    if (!this.selectedNodeId) {
      this.detailPanelTarget.innerHTML = `<p class="placeholder-text" style="padding:8px 0;font-size:11px">Click a node in the graph to view details.</p>`
      return
    }

    if (this.selectedNodeId.startsWith("pid:")) {
      const pid  = parseInt(this.selectedNodeId.slice(4))
      const proc = this.pm?.processes.find(p => p.pid === pid)
      if (!proc) return
      const holds   = Object.values(this.resources).filter(r => r.heldBy.includes(pid)).map(r => r.name).join(", ") || "none"
      const waiting = Object.values(this.resources).filter(r => r.waitQueue.includes(pid)).map(r => r.name).join(", ") || "none"
      this.detailPanelTarget.innerHTML = `
        <div class="ipc-detail-header" style="color:${proc.color}">P${proc.pid} — ${proc.name}</div>
        <div class="ipc-detail-row"><span>State</span><span class="state-badge ${proc.state.toLowerCase()}">${proc.state}</span></div>
        <div class="ipc-detail-row"><span>Holds</span><span>${holds}</span></div>
        <div class="ipc-detail-row"><span>Waiting on</span><span>${waiting}</span></div>
        <p style="font-size:10px;color:var(--text-muted);margin-top:6px">Use the matrix below to acquire/release resources.</p>`
    } else {
      const resId = this.selectedNodeId.slice(4)
      const res   = this.resources[resId]
      if (!res) return
      const heldNames = res.heldBy.map(pid => {
        const p = this.pm?.processes.find(x => x.pid === pid)
        return p ? `P${pid}` : `P${pid}`
      }).join(", ") || "none"
      const signalLabel = res.type === "mutex" ? "Unlock" : "Signal (V)"
      this.detailPanelTarget.innerHTML = `
        <div class="ipc-detail-header">${res.name}</div>
        <div class="ipc-detail-row"><span>Type</span><span>${res.type}</span></div>
        <div class="ipc-detail-row"><span>Count</span><span>${res.count} / ${res.initialCount}</span></div>
        <div class="ipc-detail-row"><span>Held by</span><span>${heldNames}</span></div>
        <div class="ipc-detail-row"><span>Waiting</span><span>${res.waitQueue.length} procs</span></div>
        <div class="ipc-detail-row"><span>Ops</span><span>${res.totalWaits}W / ${res.totalSignals}S</span></div>
        <div class="ipc-detail-actions">
          <button class="btn btn-accent btn-sm" data-action="click->ipc#quickSignalSelected">${signalLabel}</button>
          <button class="btn btn-secondary btn-sm" data-action="click->ipc#quickDeleteSelected">Delete</button>
        </div>`
    }
  }

  renderWaitQueue() {
    if (!this.selectedNodeId?.startsWith("res:")) {
      this.waitQueueTarget.innerHTML = `<p class="placeholder-text" style="padding:4px 0;font-size:10px">Select a resource node.</p>`
      return
    }
    const res = this.resources[this.selectedNodeId.slice(4)]
    if (!res || res.waitQueue.length === 0) {
      this.waitQueueTarget.innerHTML = `<p class="placeholder-text" style="padding:4px 0;font-size:10px">Queue empty.</p>`
      return
    }
    this.waitQueueTarget.innerHTML = res.waitQueue.map((pid, i) => {
      const proc = this.pm?.processes.find(p => p.pid === pid)
      return `<div class="ipc-wait-item">
        <span class="ipc-wait-pos">#${i + 1}</span>
        <span style="color:${proc?.color || "#8b949e"}">P${pid}${proc ? ` (${proc.name})` : ""}</span>
      </div>`
    }).join("")
  }

  renderStats() {
    this.statTotalWaitsTarget.textContent     = this.totalWaits
    this.statTotalSignalsTarget.textContent   = this.totalSignals
    this.statBlocksTarget.textContent         = this.totalBlocks
    this.statDeadlockChecksTarget.textContent = this.deadlockChecks
  }

  // ── Operation log ──────────────────────────────────────────────────────────

  _logOp(type, message) {
    const div   = document.createElement("div")
    div.className   = `ipc-log-entry ipc-log--${type}`
    const tick  = this.pm ? `T=${this.pm.time} ` : ""
    div.textContent = `${tick}[${type.toUpperCase()}] ${message}`
    this.opLogTarget.appendChild(div)
    this.opLogTarget.scrollTop = this.opLogTarget.scrollHeight
    while (this.opLogTarget.children.length > 100)
      this.opLogTarget.removeChild(this.opLogTarget.firstChild)
  }

  // ── Demo seed ──────────────────────────────────────────────────────────────

  _seedDemo() {
    this.resources["sem_0"] = {
      id: "sem_0", name: "db_access", type: "semaphore",
      count: 2, initialCount: 2,
      heldBy: [], waitQueue: [], totalWaits: 0, totalSignals: 0, messages: [],
    }
    this.resources["mtx_0"] = {
      id: "mtx_0", name: "file_lock", type: "mutex",
      count: 1, initialCount: 1,
      heldBy: [], waitQueue: [], totalWaits: 0, totalSignals: 0, messages: [],
    }
    this.nextResId = 1
  }

  // ── Terminal command API ───────────────────────────────────────────────────

  handleTerminalCommand(cmd, args) {
    switch (cmd) {
      case "sem":   return this._termSem(args)
      case "mutex": return this._termMutex(args)
      case "mq":    return this._termMq(args)
      default:      return { success: false, error: `Unknown IPC command: ${cmd}` }
    }
  }

  _findRes(name, type) {
    return Object.values(this.resources).find(r => r.name === name && r.type === type)
  }

  _termSem(args) {
    const [sub, name, ...rest] = args
    if (sub === "create") {
      const count = parseInt(rest[0]) || 1
      if (!name) return { success: false, error: "Usage: sem create <name> <count>" }
      if (Object.values(this.resources).find(r => r.name === name))
        return { success: false, error: `'${name}' already exists` }
      const id = `sem_${this.nextResId++}`
      this.resources[id] = { id, name, type: "semaphore", count, initialCount: count,
                              heldBy: [], waitQueue: [], totalWaits: 0, totalSignals: 0, messages: [] }
      this._logOp("create", `Created semaphore '${name}' (count=${count})`)
      this.render()
      return { success: true, output: `Created semaphore '${name}' (count=${count})` }
    } else if (sub === "wait") {
      const pid = parseInt(rest[0])
      if (!name || isNaN(pid)) return { success: false, error: "Usage: sem wait <name> <pid>" }
      const res = this._findRes(name, "semaphore")
      if (!res) return { success: false, error: `Semaphore '${name}' not found` }
      this.semWait(res.id, pid)
      return { success: true, output: `sem wait '${name}' for P${pid}` }
    } else if (sub === "signal") {
      if (!name) return { success: false, error: "Usage: sem signal <name>" }
      const res = this._findRes(name, "semaphore")
      if (!res) return { success: false, error: `Semaphore '${name}' not found` }
      this.semSignal(res.id)
      return { success: true, output: `sem signal '${name}'` }
    }
    return { success: false, error: "Usage: sem <create|wait|signal> ..." }
  }

  _termMutex(args) {
    const [sub, name, pidStr] = args
    if (sub === "create") {
      if (!name) return { success: false, error: "Usage: mutex create <name>" }
      if (Object.values(this.resources).find(r => r.name === name))
        return { success: false, error: `'${name}' already exists` }
      const id = `mtx_${this.nextResId++}`
      this.resources[id] = { id, name, type: "mutex", count: 1, initialCount: 1,
                              heldBy: [], waitQueue: [], totalWaits: 0, totalSignals: 0, messages: [] }
      this._logOp("create", `Created mutex '${name}'`)
      this.render()
      return { success: true, output: `Created mutex '${name}'` }
    } else if (sub === "lock") {
      const pid = parseInt(pidStr)
      if (!name || isNaN(pid)) return { success: false, error: "Usage: mutex lock <name> <pid>" }
      const res = this._findRes(name, "mutex")
      if (!res) return { success: false, error: `Mutex '${name}' not found` }
      this.mutexLock(res.id, pid)
      return { success: true, output: `mutex lock '${name}' by P${pid}` }
    } else if (sub === "unlock") {
      if (!name) return { success: false, error: "Usage: mutex unlock <name>" }
      const res = this._findRes(name, "mutex")
      if (!res) return { success: false, error: `Mutex '${name}' not found` }
      this.mutexUnlock(res.id)
      return { success: true, output: `mutex unlock '${name}'` }
    }
    return { success: false, error: "Usage: mutex <create|lock|unlock> ..." }
  }

  _termMq(args) {
    const [sub, name, ...rest] = args
    if (sub === "create") {
      if (!name) return { success: false, error: "Usage: mq create <name>" }
      if (Object.values(this.resources).find(r => r.name === name))
        return { success: false, error: `'${name}' already exists` }
      const id = `mq_${this.nextResId++}`
      this.resources[id] = { id, name, type: "msgqueue", count: 0, initialCount: 0,
                              heldBy: [], waitQueue: [], totalWaits: 0, totalSignals: 0, messages: [] }
      this._logOp("create", `Created message queue '${name}'`)
      this.render()
      return { success: true, output: `Created message queue '${name}'` }
    } else if (sub === "send") {
      const [pidStr, ...msgParts] = rest
      const pid = parseInt(pidStr), msg = msgParts.join(" ")
      if (!name || isNaN(pid) || !msg) return { success: false, error: "Usage: mq send <name> <pid> <message>" }
      const res = this._findRes(name, "msgqueue")
      if (!res) return { success: false, error: `Queue '${name}' not found` }
      this.mqSend(res.id, pid, msg)
      return { success: true, output: `P${pid} sent to '${name}': "${msg}"` }
    } else if (sub === "recv") {
      const pid = parseInt(rest[0])
      if (!name || isNaN(pid)) return { success: false, error: "Usage: mq recv <name> <pid>" }
      const res = this._findRes(name, "msgqueue")
      if (!res) return { success: false, error: `Queue '${name}' not found` }
      this.mqReceive(res.id, pid)
      return { success: true, output: `P${pid} receive from '${name}'` }
    }
    return { success: false, error: "Usage: mq <create|send|recv> ..." }
  }
}
