import { Controller } from "@hotwired/stimulus"

const PROCESS_NAMES = [
  "init", "bash", "nginx", "node", "python", "redis",
  "postgres", "cron", "sshd", "systemd", "docker", "vim",
  "gcc", "make", "curl", "wget", "grep", "awk", "sed", "top"
]

const PROCESS_COLORS = [
  "#00d4aa", "#f0883e", "#58a6ff", "#d2a8ff", "#f778ba",
  "#7ee787", "#ffa657", "#79c0ff", "#ff7b72", "#e3b341"
]

export default class extends Controller {
  static targets = [
    "algoButtons", "quantum", "processList", "gantt",
    "stats", "running", "readyQueue", "completed"
  ]

  connect() {
    this.algorithm = "fcfs"
    this.processes = []
    this.completedProcs = []
    this.nextPid = 1
    this.ganttData = []
    this.currentTime = 0
    this.isRunning = false
  }

  setAlgorithm(e) {
    const algo = e.currentTarget.dataset.algo
    this.algorithm = algo
    this.algoButtonsTarget.querySelectorAll(".strat-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.algo === algo)
    })
  }

  spawnProcess() {
    const pid = this.nextPid++
    const name = PROCESS_NAMES[Math.floor(Math.random() * PROCESS_NAMES.length)]
    const burst = Math.floor(Math.random() * 6) + 1
    const priority = Math.floor(Math.random() * 5) + 1
    const color = PROCESS_COLORS[(pid - 1) % PROCESS_COLORS.length]
    const arrival = this.currentTime

    const proc = { pid, name, burst, burstRemaining: burst, priority, color, arrival, status: "ready" }
    this.processes.push(proc)
    this.renderProcessList()
    this.renderQueues()

    if (!this.isRunning) this.runScheduler()

    return proc
  }

  killProcess(pid) {
    const idx = this.processes.findIndex(p => p.pid === pid)
    if (idx === -1) return { success: false, error: `No process with PID ${pid}` }
    const proc = this.processes.splice(idx, 1)[0]
    proc.status = "killed"
    this.completedProcs.push(proc)
    this.renderProcessList()
    this.renderQueues()
    return { success: true, output: `Killed process ${proc.name} (PID ${pid})` }
  }

  listProcesses() {
    if (this.processes.length === 0 && this.completedProcs.length === 0) return "No processes"
    const header = "PID  NAME        BURST  PRI  STATUS"
    const lines = [...this.processes, ...this.completedProcs].map(p =>
      `${String(p.pid).padEnd(5)}${p.name.padEnd(12)}${String(p.burst).padEnd(7)}${String(p.priority).padEnd(5)}${p.status}`
    )
    return header + "\n" + lines.join("\n")
  }

  async runScheduler() {
    this.isRunning = true
    const readyQueue = this.getReadyQueue()

    while (readyQueue.length > 0) {
      const proc = readyQueue.shift()
      proc.status = "running"
      this.renderQueues()
      this.renderProcessList()

      const quantum = this.algorithm === "rr" ? parseInt(this.quantumTarget.value) || 2 : proc.burstRemaining
      const runTime = Math.min(quantum, proc.burstRemaining)

      for (let t = 0; t < runTime; t++) {
        this.ganttData.push({ pid: proc.pid, name: proc.name, color: proc.color, time: this.currentTime })
        this.currentTime++
        this.renderGantt()
        await this.sleep(400)
      }

      proc.burstRemaining -= runTime

      if (proc.burstRemaining <= 0) {
        proc.status = "completed"
        const idx = this.processes.indexOf(proc)
        if (idx !== -1) this.processes.splice(idx, 1)
        proc.completionTime = this.currentTime
        proc.turnaround = proc.completionTime - proc.arrival
        proc.waiting = proc.turnaround - proc.burst
        this.completedProcs.push(proc)
      } else {
        proc.status = "ready"
      }

      this.renderProcessList()
      this.renderQueues()
      this.renderStats()

      // Rebuild ready queue with any new processes
      const newReady = this.getReadyQueue()
      readyQueue.length = 0
      readyQueue.push(...newReady)
    }

    this.isRunning = false
  }

  getReadyQueue() {
    const ready = this.processes.filter(p => p.status === "ready" || p.status === "running")
    switch (this.algorithm) {
      case "sjf":
        ready.sort((a, b) => a.burstRemaining - b.burstRemaining)
        break
      case "priority":
        ready.sort((a, b) => a.priority - b.priority)
        break
      default:
        break
    }
    return [...ready]
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  renderProcessList() {
    this.processListTarget.innerHTML = this.processes.map(p => `
      <div class="process-card" style="--proc-color:${p.color}">
        <span class="process-card__name">P${p.pid} ${p.name}</span>
        <span class="process-card__info">B:${p.burstRemaining}/${p.burst} Pri:${p.priority}</span>
      </div>
    `).join("")
  }

  renderQueues() {
    const running = this.processes.find(p => p.status === "running")
    this.runningTarget.innerHTML = running
      ? `<div class="queue-item" style="--proc-color:${running.color}">P${running.pid} ${running.name}</div>`
      : '<div style="color:#6e7a8a;font-size:11px;padding:4px">idle</div>'

    const ready = this.processes.filter(p => p.status === "ready")
    this.readyQueueTarget.innerHTML = ready.length
      ? ready.map(p => `<div class="queue-item" style="--proc-color:${p.color}">P${p.pid} ${p.name} (B:${p.burstRemaining})</div>`).join("")
      : '<div style="color:#6e7a8a;font-size:11px;padding:4px">empty</div>'

    this.completedTarget.innerHTML = this.completedProcs.length
      ? this.completedProcs.map(p => `<div class="queue-item" style="--proc-color:${p.color}">P${p.pid} ${p.name} — ${p.status}</div>`).join("")
      : '<div style="color:#6e7a8a;font-size:11px;padding:4px">none</div>'
  }

  renderGantt() {
    if (this.ganttData.length === 0) { this.ganttTarget.innerHTML = ""; return }

    const maxTime = this.currentTime
    const pids = [...new Set(this.ganttData.map(g => g.pid))]
    const procMap = {}
    this.ganttData.forEach(g => { procMap[g.pid] = g })

    let html = '<div class="gantt-chart">'
    for (const pid of pids) {
      const info = procMap[pid]
      html += `<div class="gantt-row">
        <div class="gantt-row__label">P${pid}</div>
        <div class="gantt-row__blocks">`

      for (let t = 0; t < maxTime; t++) {
        const entry = this.ganttData.find(g => g.pid === pid && g.time === t)
        if (entry) {
          html += `<div class="gantt-block" style="background:${entry.color}" title="T${t}: P${pid} ${entry.name}">${t}</div>`
        } else {
          html += `<div class="gantt-block gantt-block--idle">&nbsp;</div>`
        }
      }

      html += `</div></div>`
    }

    // Time axis
    html += '<div class="gantt-time-axis">'
    for (let t = 0; t < maxTime; t++) {
      html += `<span>${t}</span>`
    }
    html += '</div></div>'

    this.ganttTarget.innerHTML = html
  }

  renderStats() {
    if (this.completedProcs.length === 0) {
      this.statsTarget.innerHTML = ""
      return
    }

    const completed = this.completedProcs.filter(p => p.status === "completed")
    if (completed.length === 0) { this.statsTarget.innerHTML = ""; return }

    const avgTurnaround = (completed.reduce((s, p) => s + (p.turnaround || 0), 0) / completed.length).toFixed(1)
    const avgWaiting = (completed.reduce((s, p) => s + (p.waiting || 0), 0) / completed.length).toFixed(1)

    this.statsTarget.innerHTML = `
      Avg Turnaround: <span>${avgTurnaround}</span> &nbsp;|&nbsp;
      Avg Waiting: <span>${avgWaiting}</span> &nbsp;|&nbsp;
      Completed: <span>${completed.length}</span> &nbsp;|&nbsp;
      Algorithm: <span>${this.algorithm.toUpperCase()}</span>
    `
  }
}
