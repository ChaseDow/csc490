import { Controller } from "@hotwired/stimulus"

// Process colors for memory/gantt visualization
const PROCESS_COLORS = [
  "#00d4aa", "#58a6ff", "#bc8cff", "#f0c040",
  "#39c5cf", "#f85149", "#ff7b72", "#7ee787",
  "#d2a8ff", "#ffa657"
]

const PROCESS_NAMES = [
  "init", "bash", "sshd", "nginx", "node",
  "python", "cron", "redis", "postgres", "vim",
  "gcc", "make", "curl", "grep", "awk"
]

const STATES = ["RUN", "WAIT", "BLK"]

export default class extends Controller {
  static targets = ["processTableBody", "processCount", "clock"]

  connect() {
    this.processes = []
    this.selectedPid = null
    this.nextPid = 1
    this.time = 0

    // Expose for other controllers
    this.element._processManager = this

    // Seed initial processes
    this.seedProcesses()
    this.render()
  }

  seedProcesses() {
    const seeds = [
      { name: "kernel", state: "RUN", cpu: 2.1, burst: 99, priority: 0 },
      { name: "init", state: "RUN", cpu: 0.5, burst: 8, priority: 1 },
      { name: "bash", state: "WAIT", cpu: 0.0, burst: 4, priority: 5 },
      { name: "sshd", state: "RUN", cpu: 1.3, burst: 6, priority: 3 },
      { name: "nginx", state: "BLK", cpu: 0.0, burst: 10, priority: 2 },
    ]
    seeds.forEach(s => {
      this.processes.push({
        pid: this.nextPid++,
        name: s.name,
        state: s.state,
        cpu: s.cpu,
        burst: s.burst,
        priority: s.priority,
        color: PROCESS_COLORS[(this.nextPid - 2) % PROCESS_COLORS.length],
        arrivalTime: 0
      })
    })
  }

  spawnProcess() {
    const name = PROCESS_NAMES[Math.floor(Math.random() * PROCESS_NAMES.length)]
    const proc = {
      pid: this.nextPid++,
      name: name,
      state: "NEW",
      cpu: 0.0,
      burst: Math.floor(Math.random() * 10) + 2,
      priority: Math.floor(Math.random() * 10),
      color: PROCESS_COLORS[(this.nextPid - 2) % PROCESS_COLORS.length],
      arrivalTime: this.time
    }
    this.processes.push(proc)

    // After a brief moment, set state to WAIT
    setTimeout(() => {
      proc.state = "WAIT"
      this.render()
    }, 500)

    this.render()
    this.dispatch("spawned", { detail: { process: proc } })
  }

  killProcess(pid) {
    this.processes = this.processes.filter(p => p.pid !== pid)
    if (this.selectedPid === pid) this.selectedPid = null
    this.render()
    this.dispatch("killed", { detail: { pid } })
  }

  selectProcess(event) {
    const row = event.currentTarget
    const pid = parseInt(row.dataset.pid)
    this.selectedPid = this.selectedPid === pid ? null : pid
    this.render()
  }

  getProcesses() {
    return this.processes
  }

  getSchedulable() {
    return this.processes.filter(p => p.pid !== 1 && (p.state === "RUN" || p.state === "WAIT" || p.state === "NEW"))
  }

  incrementTime() {
    this.time++
    this.clockTarget.textContent = `T=${this.time}`
  }

  render() {
    this.processCountTarget.textContent = this.processes.length

    this.processTableBodyTarget.innerHTML = this.processes.map(p => {
      const stateClass = p.state.toLowerCase()
      const selected = p.pid === this.selectedPid ? "selected" : ""
      return `
        <tr class="${selected}" data-pid="${p.pid}" data-action="click->process-manager#selectProcess">
          <td style="color:${p.color}">${p.pid}</td>
          <td>${p.name}</td>
          <td><span class="state-badge ${stateClass}">${p.state}</span></td>
          <td>${p.cpu.toFixed(1)}</td>
        </tr>
      `
    }).join("")
  }
}
