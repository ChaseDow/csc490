import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = [
    "algorithmTabs", "ganttChart", "ganttTimeline",
    "throughput", "avgWait", "cpuUtil", "ctxSwitches",
    "runButton", "speedSlider", "quantumControl", "quantumValue"
  ]

  connect() {
    this.algorithm = "rr"
    this.history = []       // Array of { pid, name, color } per time unit
    this.running = false
    this.interval = null
    this.quantum = 2
    this.rrIndex = 0
    this.rrTicks = 0        // how many ticks the current RR process has run
    this.contextSwitches = 0
    this.completed = 0
    this.totalWait = 0
    this.lastPid = null
    this.hasDispatched = false
    // pid → first tick the process actually ran on CPU; used for wait time
    this.firstRunTick = new Map()
  }

  get pm() {
    return this.element._processManager
  }

  selectAlgorithm(event) {
    this.algorithmTabsTarget.querySelectorAll(".algo-tab").forEach(t => t.classList.remove("active"))
    event.currentTarget.classList.add("active")
    this.algorithm = event.currentTarget.dataset.algorithm
    // Show quantum control only for Round Robin
    if (this.hasQuantumControlTarget) {
      this.quantumControlTarget.style.display = this.algorithm === "rr" ? "flex" : "none"
    }
    this.reset()
  }

  setQuantum(event) {
    this.quantum = parseInt(event.currentTarget.value) || 2
    if (this.hasQuantumValueTarget) {
      this.quantumValueTarget.textContent = this.quantum
    }
  }

  step() {
    if (!this.pm) return

    this.pm.incrementTime()
    const procs = this.pm.getSchedulable()

    if (procs.length === 0) {
      this.history.push({ pid: null, name: "idle", color: null })
      // Idle counts as leaving the previous process, so the next dispatch
      // (if any) will register as a context switch.
      if (this.hasDispatched && this.lastPid !== null) {
        this.contextSwitches++
      }
      this.lastPid = null
      this.renderGantt()
      this.renderStats()
      // All processes finished — stop auto-run
      if (this.running) {
        this.stopRun()
      }
      return
    }

    let chosen = null

    switch (this.algorithm) {
      case "fcfs":
        chosen = procs.reduce((a, b) => a.arrivalTime <= b.arrivalTime ? a : b)
        break
      case "sjf":
        chosen = procs.reduce((a, b) => a.burst <= b.burst ? a : b)
        break
      case "priority":
        chosen = procs.reduce((a, b) => a.priority <= b.priority ? a : b)
        break
      case "rr":
      default:
        this.rrIndex = this.rrIndex % procs.length
        chosen = procs[this.rrIndex]
        this.rrTicks++
        // Preempt after quantum ticks on the same process
        if (this.rrTicks >= this.quantum) {
          this.rrTicks = 0
          this.rrIndex = (this.rrIndex + 1) % procs.length
        }
        break
    }

    // Track context switches (any change of who's on CPU, including
    // resumption after an idle tick).
    if (this.hasDispatched && this.lastPid !== chosen.pid) {
      this.contextSwitches++
    }
    this.hasDispatched = true
    this.lastPid = chosen.pid

    // Track first dispatch tick for wait-time computation
    if (!this.firstRunTick.has(chosen.pid)) {
      this.firstRunTick.set(chosen.pid, this.pm.time)
    }

    // Update process states
    procs.forEach(p => {
      if (p.pid === chosen.pid) {
        p.state = "RUN"
        p.cpu = Math.min(99.9, p.cpu + (Math.random() * 5 + 2))
      } else {
        p.state = "WAIT"
        p.cpu = Math.max(0, p.cpu - 0.5)
      }
    })

    // Reduce burst
    chosen.burst--
    if (chosen.burst <= 0) {
      this.completed++
      const firstRun = this.firstRunTick.get(chosen.pid) ?? this.pm.time
      this.totalWait += Math.max(0, firstRun - (chosen.arrivalTime || 0))
      this.firstRunTick.delete(chosen.pid)
      this.pm.killProcess(chosen.pid)
      // Process finished — next process should start a fresh RR quantum.
      this.rrTicks = 0
    }

    this.history.push({ pid: chosen.pid, name: chosen.name, color: chosen.color })

    this.pm.render()
    this.renderGantt()
    this.renderStats()
  }

  toggleRun() {
    if (this.running) {
      this.stopRun()
    } else {
      this.running = true
      this.runButtonTarget.textContent = "Pause"
      const speed = 1100 - (this.speedSliderTarget.value * 100)
      this.interval = setInterval(() => this.step(), speed)
    }
  }

  stopRun() {
    this.running = false
    this.runButtonTarget.textContent = "Run"
    if (this.interval) {
      clearInterval(this.interval)
      this.interval = null
    }
  }

  setSpeed() {
    if (this.running) {
      this.stopRun()
      this.toggleRun()
    }
  }

  reset() {
    this.stopRun()
    this.history = []
    this.contextSwitches = 0
    this.completed = 0
    this.totalWait = 0
    this.lastPid = null
    this.hasDispatched = false
    this.rrIndex = 0
    this.rrTicks = 0
    this.firstRunTick = new Map()
    this.renderGantt()
    this.renderStats()
  }

  renderGantt() {
    // Show last 20 blocks
    const visible = this.history.slice(-20)
    const startIdx = Math.max(0, this.history.length - 20)

    this.ganttChartTarget.innerHTML = visible.map((entry, i) => {
      if (entry.pid === null) {
        return `<div class="gantt-block idle">--</div>`
      }
      return `<div class="gantt-block" style="background:${entry.color}" title="T=${startIdx + i} PID ${entry.pid} (${entry.name})">P${entry.pid}</div>`
    }).join("")

    this.ganttTimelineTarget.innerHTML = visible.map((_, i) => {
      return `<span class="gantt-time">${startIdx + i}</span>`
    }).join("")
  }

  renderStats() {
    const total = this.history.length || 1
    const busyTicks = this.history.filter(h => h.pid !== null).length

    this.throughputTarget.textContent = (this.completed / total).toFixed(3)
    this.avgWaitTarget.textContent = this.completed > 0
      ? (this.totalWait / this.completed).toFixed(1)
      : "0.0"
    this.cpuUtilTarget.textContent = Math.round(busyTicks / total * 100) + "%"
    this.ctxSwitchesTarget.textContent = this.contextSwitches
  }
}
