import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = ["input", "output", "clock"]
  static outlets = ["memory", "filesystem", "scheduler"]

  connect() {
    this.history = []
    this.historyIndex = -1
    this.startClock()
  }

  startClock() {
    const start = Date.now()
    this.clockInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000)
      const h = String(Math.floor(elapsed / 3600)).padStart(2, "0")
      const m = String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0")
      const s = String(elapsed % 60).padStart(2, "0")
      if (this.hasClockTarget) this.clockTarget.textContent = `${h}:${m}:${s}`
    }, 1000)
  }

  disconnect() {
    clearInterval(this.clockInterval)
  }

  handleKey(e) {
    if (e.key === "Enter") {
      const cmd = this.inputTarget.value.trim()
      this.inputTarget.value = ""
      if (cmd) {
        this.history.push(cmd)
        this.historyIndex = this.history.length
        this.printLine(cmd, "cmd")
        this.execute(cmd)
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      if (this.historyIndex > 0) {
        this.historyIndex--
        this.inputTarget.value = this.history[this.historyIndex]
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault()
      if (this.historyIndex < this.history.length - 1) {
        this.historyIndex++
        this.inputTarget.value = this.history[this.historyIndex]
      } else {
        this.historyIndex = this.history.length
        this.inputTarget.value = ""
      }
    }
  }

  execute(input) {
    const parts = input.split(/\s+/)
    const cmd = parts[0]
    const args = parts.slice(1)

    switch (cmd) {
      case "help":
        this.printLine(
          "Available commands:\n" +
          "  help              — show this message\n" +
          "  clear             — clear terminal\n" +
          "  ls [path]         — list directory contents\n" +
          "  cd [path]         — change directory\n" +
          "  cat <file>        — show file contents\n" +
          "  mkdir <name>      — create directory\n" +
          "  touch <name>      — create empty file\n" +
          "  rm <name>         — remove file or empty dir\n" +
          "  pwd               — print working directory\n" +
          "  spawn             — spawn a new process\n" +
          "  kill <pid>        — kill a process\n" +
          "  ps                — list processes\n" +
          "  alloc <n>         — allocate n memory blocks\n" +
          "  free <pid>        — free memory for PID",
          "output"
        )
        break

      case "clear":
        this.clear()
        break

      case "pwd":
        if (this.hasFilesystemOutlet) {
          this.printLine(this.filesystemOutlet.currentPath, "output")
        }
        break

      case "ls": {
        if (!this.hasFilesystemOutlet) break
        const result = this.filesystemOutlet.ls(args[0])
        if (result.success) this.printLine(result.output, "output")
        else this.printLine(result.error, "error")
        break
      }

      case "cd": {
        if (!this.hasFilesystemOutlet) break
        const result = this.filesystemOutlet.cd(args[0] || "/")
        if (!result.success) this.printLine(result.error, "error")
        break
      }

      case "cat": {
        if (!this.hasFilesystemOutlet) break
        if (!args[0]) { this.printLine("cat: missing operand", "error"); break }
        const result = this.filesystemOutlet.cat(args[0])
        if (result.success) this.printLine(result.output, "output")
        else this.printLine(result.error, "error")
        break
      }

      case "mkdir": {
        if (!this.hasFilesystemOutlet) break
        if (!args[0]) { this.printLine("mkdir: missing operand", "error"); break }
        const result = this.filesystemOutlet.mkdir(args[0])
        if (result.success) this.printLine(result.output, "output")
        else this.printLine(result.error, "error")
        break
      }

      case "touch": {
        if (!this.hasFilesystemOutlet) break
        if (!args[0]) { this.printLine("touch: missing operand", "error"); break }
        const result = this.filesystemOutlet.touch(args[0])
        if (result.success) this.printLine(result.output, "output")
        else this.printLine(result.error, "error")
        break
      }

      case "rm": {
        if (!this.hasFilesystemOutlet) break
        if (!args[0]) { this.printLine("rm: missing operand", "error"); break }
        const result = this.filesystemOutlet.rm(args[0])
        if (result.success) this.printLine(result.output, "output")
        else this.printLine(result.error, "error")
        break
      }

      case "spawn": {
        if (!this.hasSchedulerOutlet) break
        const proc = this.schedulerOutlet.spawnProcess()
        this.printLine(`Spawned ${proc.name} (PID ${proc.pid}, burst=${proc.burst}, priority=${proc.priority})`, "output")
        break
      }

      case "kill": {
        if (!this.hasSchedulerOutlet) break
        if (!args[0]) { this.printLine("kill: missing PID", "error"); break }
        const result = this.schedulerOutlet.killProcess(parseInt(args[0]))
        if (result.success) this.printLine(result.output, "output")
        else this.printLine(result.error, "error")
        break
      }

      case "ps": {
        if (!this.hasSchedulerOutlet) break
        const output = this.schedulerOutlet.listProcesses()
        this.printLine(output, "output")
        break
      }

      case "alloc": {
        if (!this.hasMemoryOutlet || !this.hasSchedulerOutlet) break
        const n = parseInt(args[0])
        if (!n || n <= 0) { this.printLine("alloc: specify a positive number of blocks", "error"); break }
        const procs = this.schedulerOutlet.processes
        if (procs.length === 0) { this.printLine("alloc: no processes spawned — run 'spawn' first", "error"); break }
        const latest = procs[procs.length - 1]
        const result = this.memoryOutlet.allocate(latest.pid, latest.name, n)
        if (result.success) {
          this.printLine(`Allocated ${n} blocks for ${latest.name} (PID ${latest.pid}) at 0x${result.start.toString(16).toUpperCase().padStart(2, "0")}`, "output")
          this.switchTab(null, "memory")
        } else {
          this.printLine(`alloc: ${result.error}`, "error")
        }
        break
      }

      case "free": {
        if (!this.hasMemoryOutlet) break
        const pid = parseInt(args[0])
        if (!pid) { this.printLine("free: specify a PID", "error"); break }
        const result = this.memoryOutlet.free(pid)
        if (result.success) {
          this.printLine(`Freed ${result.freed} blocks for PID ${pid}`, "output")
          this.switchTab(null, "memory")
        } else {
          this.printLine(`free: ${result.error}`, "error")
        }
        break
      }

      default:
        this.printLine(`${cmd}: command not found. Type 'help' for available commands.`, "error")
    }
  }

  printLine(text, type = "output") {
    const line = document.createElement("div")
    line.className = `terminal__line terminal__line--${type}`
    line.textContent = text
    this.outputTarget.appendChild(line)
    this.outputTarget.scrollTop = this.outputTarget.scrollHeight
  }

  clear() {
    this.outputTarget.innerHTML = ""
  }

  switchTab(e, tabName) {
    const tab = tabName || (e && e.currentTarget.dataset.tab)
    if (!tab) return

    // Update tab buttons
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tab === tab)
    })

    // Update panels
    document.querySelectorAll(".tab-panel").forEach(panel => {
      panel.classList.toggle("active", panel.dataset.tabPanel === tab)
    })
  }
}
