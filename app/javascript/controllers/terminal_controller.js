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

  get fs() {
    return this.element._filesystemController
  }

  get ipc() {
    return this.element._ipcController
  }

  switchTab(event) {
    const tabName = event.currentTarget.dataset.tab
    this.element.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"))
    event.currentTarget.classList.add("active")
    this.element.querySelectorAll("[data-tab-panel]").forEach(p => {
      p.classList.toggle("active", p.dataset.tabPanel === tabName)
    })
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
      case "ls":
        this.cmdLs(args)
        break
      case "cd":
        this.cmdCd(args)
        break
      case "cat":
        this.cmdCat(args)
        break
      case "mkdir":
        this.cmdMkdir(args)
        break
      case "touch":
        this.cmdTouch(args)
        break
      case "rm":
        this.cmdRm(args)
        break
      case "pwd":
        this.cmdPwd()
        break
      case "sem":
        this.cmdIpc("sem", args)
        break
      case "mutex":
        this.cmdIpc("mutex", args)
        break
      case "mq":
        this.cmdIpc("mq", args)
        break
      case "ipc":
        this.cmdIpcStatus()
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
      "  ls [path]         List directory contents",
      "  cd [path]         Change directory",
      "  cat <file>        Show file contents",
      "  mkdir <name>      Create directory",
      "  touch <name>      Create empty file",
      "  rm <name>         Remove file or empty directory",
      "  pwd               Print working directory",
      "  ipc               Show IPC resource status",
      "  sem create <n> <c>    Create semaphore with count c",
      "  sem wait <n> <pid>    Semaphore wait / P()",
      "  sem signal <n>        Semaphore signal / V()",
      "  mutex create <n>      Create mutex",
      "  mutex lock <n> <pid>  Acquire mutex",
      "  mutex unlock <n>      Release mutex",
      "  mq create <n>         Create message queue",
      "  mq send <n> <p> <msg> Send message",
      "  mq recv <n> <pid>     Receive message",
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

    let pid, size
    if (args.length >= 2) {
      pid = parseInt(args[0])
      size = parseInt(args[1])
    } else if (args.length === 1) {
      size = parseInt(args[0])
      if (!this.pm || this.pm.processes.length === 0) {
        return this.appendLine("No processes — run 'spawn' first", "error")
      }
      const latest = this.pm.processes[this.pm.processes.length - 1]
      pid = latest.pid
    } else {
      return this.appendLine("Usage: alloc <pid> <blocks> or alloc <blocks>", "error")
    }

    if (isNaN(pid) || isNaN(size)) return this.appendLine("Usage: alloc <pid> <blocks>", "error")
    if (size <= 0 || size > 60) return this.appendLine("Block count must be 1-60", "error")

    const proc = this.pm ? this.pm.processes.find(p => p.pid === pid) : null
    const color = PROCESS_COLORS[(pid - 1) % PROCESS_COLORS.length]
    const name = proc ? proc.name : `P${pid}`
    const start = this.mem.allocate(pid, size, color, name)
    if (start >= 0) {
      const addr = "0x" + start.toString(16).toUpperCase().padStart(2, "0")
      this.appendLine(`Allocated ${size} blocks for PID ${pid} (${name}) at ${addr}`, "output")
    } else {
      this.appendLine(`Failed to allocate ${size} blocks for PID ${pid}`, "error")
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
    this.appendLine(`Strategy: ${this.mem.strategy}`, "output")
    this.appendLine(`Utilization: ${Math.round((s.used + s.frag) / s.total * 100)}%`, "output")
  }

  cmdUptime() {
    if (!this.pm) return this.appendLine("Process manager not available", "error")
    this.appendLine(`System uptime: ${this.pm.time} ticks`, "output")
  }

  // ── File system commands ──

  cmdLs(args) {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    const result = this.fs.ls(args[0])
    if (result.success) this.appendLine(result.output, "output")
    else this.appendLine(result.error, "error")
  }

  cmdCd(args) {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    const result = this.fs.cd(args[0] || "/")
    if (!result.success) this.appendLine(result.error, "error")
  }

  cmdCat(args) {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    if (!args[0]) return this.appendLine("cat: missing operand", "error")
    const result = this.fs.cat(args[0])
    if (result.success) this.appendLine(result.output, "output")
    else this.appendLine(result.error, "error")
  }

  cmdMkdir(args) {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    if (!args[0]) return this.appendLine("mkdir: missing operand", "error")
    const result = this.fs.mkdir(args[0])
    if (result.success) this.appendLine(result.output, "output")
    else this.appendLine(result.error, "error")
  }

  cmdTouch(args) {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    if (!args[0]) return this.appendLine("touch: missing operand", "error")
    const result = this.fs.touch(args[0])
    if (result.success) this.appendLine(result.output, "output")
    else this.appendLine(result.error, "error")
  }

  cmdRm(args) {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    if (!args[0]) return this.appendLine("rm: missing operand", "error")
    const result = this.fs.rm(args[0])
    if (result.success) this.appendLine(result.output, "output")
    else this.appendLine(result.error, "error")
  }

  cmdPwd() {
    if (!this.fs) return this.appendLine("Filesystem not available", "error")
    this.appendLine(this.fs.currentPath, "output")
  }

  // ── IPC commands ──

  cmdIpc(cmd, args) {
    if (!this.ipc) return this.appendLine("IPC controller not available", "error")
    const result = this.ipc.handleTerminalCommand(cmd, args)
    if (result.success) this.appendLine(result.output, "output")
    else this.appendLine(result.error, "error")
  }

  cmdIpcStatus() {
    if (!this.ipc) return this.appendLine("IPC controller not available", "error")
    const resources = Object.values(this.ipc.resources)
    if (resources.length === 0) return this.appendLine("No IPC resources created", "output")
    this.appendLine("NAME          TYPE        COUNT  HELD  WAITING", "output")
    this.appendLine("------------  ----------  -----  ----  -------", "output")
    resources.forEach(r => {
      const name = r.name.padEnd(12)
      const type = r.type.padEnd(10)
      this.appendLine(
        `${name}  ${type}  ${String(r.count).padStart(5)}  ${String(r.heldBy.length).padStart(4)}  ${r.waitQueue.length}`,
        "output"
      )
    })
  }

  appendLine(text, className) {
    const div = document.createElement("div")
    div.className = `terminal-line ${className}`
    div.textContent = text
    this.outputTarget.appendChild(div)
    this.outputTarget.scrollTop = this.outputTarget.scrollHeight
  }
}
