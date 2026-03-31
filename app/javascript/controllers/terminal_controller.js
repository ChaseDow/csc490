import { Controller } from "@hotwired/stimulus"

const PROCESS_COLORS = [
  "#00d4aa", "#58a6ff", "#bc8cff", "#f0c040",
  "#39c5cf", "#f85149", "#ff7b72", "#7ee787",
  "#d2a8ff", "#ffa657"
]

export default class extends Controller {
  static targets = ["panel", "body", "output", "input", "toggleBtn"]

  connect() {
    this.commandHistory = []
    this.historyIndex = -1
    this.collapsed = false
  }

  get pm() {
    return this.element._processManager
  }

  get mem() {
    return this.element._memoryController
  }

  toggle() {
    this.collapsed = !this.collapsed
    this.panelTarget.classList.toggle("collapsed", this.collapsed)
    this.toggleBtnTarget.textContent = this.collapsed ? "^" : "_"
  }

  handleKey(event) {
    if (event.key === "Enter") {
      const cmd = this.inputTarget.value.trim()
      if (cmd) {
        this.commandHistory.push(cmd)
        this.historyIndex = this.commandHistory.length
        this.executeCommand(cmd)
        this.inputTarget.value = ""
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      if (this.historyIndex > 0) {
        this.historyIndex--
        this.inputTarget.value = this.commandHistory[this.historyIndex]
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      if (this.historyIndex < this.commandHistory.length - 1) {
        this.historyIndex++
        this.inputTarget.value = this.commandHistory[this.historyIndex]
      } else {
        this.historyIndex = this.commandHistory.length
        this.inputTarget.value = ""
      }
    }
  }

  executeCommand(input) {
    this.appendLine(`$ ${input}`, "cmd")

    const parts = input.split(/\s+/)
    const cmd = parts[0].toLowerCase()
    const args = parts.slice(1)

    switch (cmd) {
      case "help":
        this.cmdHelp()
        break
      case "spawn":
        this.cmdSpawn(args)
        break
      case "kill":
        this.cmdKill(args)
        break
      case "ps":
        this.cmdPs()
        break
      case "alloc":
        this.cmdAlloc(args)
        break
      case "free":
        this.cmdFree(args)
        break
      case "memmap":
        this.cmdMemmap()
        break
      case "clear":
        this.outputTarget.innerHTML = ""
        break
      case "uptime":
        this.cmdUptime()
        break
      default:
        this.appendLine(`command not found: ${cmd}. Type 'help' for available commands.`, "error")
    }
  }

  cmdHelp() {
    const lines = [
      "Available commands:",
      "  help              Show this help message",
      "  spawn [name]      Spawn a new process",
      "  kill <pid>        Kill a process by PID",
      "  ps                List all processes",
      "  alloc <pid> <n>   Allocate n memory blocks for PID",
      "  free <pid>        Free memory for PID",
      "  memmap            Show memory map summary",
      "  uptime            Show system uptime",
      "  clear             Clear terminal output",
    ]
    lines.forEach(l => this.appendLine(l, "output"))
  }

  cmdSpawn(args) {
    if (!this.pm) return this.appendLine("Process manager not available", "error")
    this.pm.spawnProcess()
    const proc = this.pm.processes[this.pm.processes.length - 1]
    this.appendLine(`Spawned process: PID ${proc.pid} (${proc.name})`, "output")
  }

  cmdKill(args) {
    if (!this.pm) return this.appendLine("Process manager not available", "error")
    const pid = parseInt(args[0])
    if (isNaN(pid)) return this.appendLine("Usage: kill <pid>", "error")
    if (pid === 1) return this.appendLine("Cannot kill kernel process (PID 1)", "error")
    const proc = this.pm.processes.find(p => p.pid === pid)
    if (!proc) return this.appendLine(`No process with PID ${pid}`, "error")
    this.pm.killProcess(pid)
    if (this.mem) this.mem.free(pid)
    this.appendLine(`Killed process PID ${pid}`, "output")
  }

  cmdPs() {
    if (!this.pm) return this.appendLine("Process manager not available", "error")
    this.appendLine("PID  NAME        STATE  CPU%", "output")
    this.appendLine("---  ----------  -----  ----", "output")
    this.pm.processes.forEach(p => {
      const name = p.name.padEnd(10)
      const state = p.state.padEnd(5)
      this.appendLine(`${String(p.pid).padStart(3)}  ${name}  ${state}  ${p.cpu.toFixed(1)}`, "output")
    })
  }

  cmdAlloc(args) {
    if (!this.mem) return this.appendLine("Memory controller not available", "error")
    const pid = parseInt(args[0])
    const size = parseInt(args[1])
    if (isNaN(pid) || isNaN(size)) return this.appendLine("Usage: alloc <pid> <blocks>", "error")
    if (size <= 0 || size > 64) return this.appendLine("Block count must be 1-64", "error")

    const color = PROCESS_COLORS[(pid - 1) % PROCESS_COLORS.length]
    const start = this.mem.allocate(pid, size, color)
    if (start >= 0) {
      this.appendLine(`Allocated ${size} blocks for PID ${pid} starting at block ${start}`, "output")
    } else {
      this.appendLine(`Failed to allocate ${size} contiguous blocks for PID ${pid}`, "error")
    }
  }

  cmdFree(args) {
    if (!this.mem) return this.appendLine("Memory controller not available", "error")
    const pid = parseInt(args[0])
    if (isNaN(pid)) return this.appendLine("Usage: free <pid>", "error")
    const freed = this.mem.free(pid)
    this.appendLine(`Freed ${freed} blocks for PID ${pid}`, "output")
  }

  cmdMemmap() {
    if (!this.mem) return this.appendLine("Memory controller not available", "error")
    const s = this.mem.getStatus()
    this.appendLine(`Memory: ${s.total} total, ${s.used} used, ${s.free} free, ${s.frag} fragmented`, "output")
    this.appendLine(`Utilization: ${Math.round((s.used + s.frag) / s.total * 100)}%`, "output")
  }

  cmdUptime() {
    if (!this.pm) return this.appendLine("Process manager not available", "error")
    this.appendLine(`System uptime: ${this.pm.time} ticks`, "output")
  }

  appendLine(text, className) {
    const div = document.createElement("div")
    div.className = `terminal-line ${className}`
    div.textContent = text
    this.outputTarget.appendChild(div)
    this.outputTarget.scrollTop = this.outputTarget.scrollHeight
  }
}
