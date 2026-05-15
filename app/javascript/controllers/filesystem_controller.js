import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = [
    "pathBar", "tree", "contents", "preview", "previewCode",
    "contentHeader", "inodeInfo"
  ]

  connect() {
    this.currentPath = "/"
    this.historyStack = ["/"]
    this.historyIndex = 0
    this.selectedItem = null
    this.nextInode = 2000

    this.fs = {
      "/":                              { type: "dir", children: ["bin", "home", "var", "proc", "etc"], inode: 1000, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 5 },
      "/bin":                           { type: "dir", children: ["bash", "ls", "cat"], inode: 1001, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 2 },
      "/bin/bash":                      { type: "file", size: 1200000, content: "#!/bin/bash\n# Bourne Again SHell\n# Version 5.1.16\n\nset -e\n\nmain() {\n  parse_args \"$@\"\n  init_shell\n  run_loop\n}\n\nparse_args() {\n  while getopts \"ilrsvx\" opt; do\n    case $opt in\n      i) INTERACTIVE=1 ;;\n      l) LOGIN=1 ;;\n      *) ;;\n    esac\n  done\n}\n\nmain \"$@\"", inode: 1002, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 1, blocks: 2344 },
      "/bin/ls":                        { type: "file", size: 142000, content: "#!/bin/bash\n# list directory contents\n# Usage: ls [OPTION]... [FILE]...\n\nformat_entry() {\n  local name=$1\n  local type=$2\n  if [ \"$type\" = \"dir\" ]; then\n    printf \"\\033[1;34m%s/\\033[0m\\n\" \"$name\"\n  else\n    printf \"%s\\n\" \"$name\"\n  fi\n}", inode: 1003, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 1, blocks: 278 },
      "/bin/cat":                       { type: "file", size: 52400, content: "#!/bin/bash\n# concatenate files and print on stdout\n\nwhile IFS= read -r line; do\n  printf '%s\\n' \"$line\"\ndone < \"${1:-/dev/stdin}\"", inode: 1004, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 1, blocks: 103 },
      "/home":                          { type: "dir", children: ["user"], inode: 1010, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 3 },
      "/home/user":                     { type: "dir", children: ["documents", "downloads"], inode: 1011, permissions: "rwx------", uid: 1000, gid: 1000, links: 4 },
      "/home/user/documents":           { type: "dir", children: ["notes.txt", "readme.md", "project.c"], inode: 1012, permissions: "rwxr-xr-x", uid: 1000, gid: 1000, links: 2 },
      "/home/user/documents/notes.txt": { type: "file", size: 2148, content: "OS Simulator Notes\n==================\n\nMemory Management:\n- First-Fit: allocates first available block\n- Best-Fit: finds smallest sufficient block\n- Worst-Fit: finds largest available block\n\nProcess Scheduling:\n- FCFS: First Come First Served\n- SJF: Shortest Job First\n- Round Robin: time quantum based\n- Priority: based on priority number\n\nFile Systems:\n- Inodes store metadata\n- Data blocks store content\n- Directory entries map names to inodes", inode: 1042, permissions: "rw-r--r--", uid: 1000, gid: 1000, links: 1, blocks: 5 },
      "/home/user/documents/readme.md": { type: "file", size: 890, content: "# OS Simulator\n\nA web-based operating system simulator built with Rails and Stimulus.\n\n## Features\n- Process scheduling (FCFS, SJF, RR, Priority)\n- Memory management (First-Fit, Best-Fit, Worst-Fit)\n- Virtual file system with inode support\n- Interactive terminal\n\n## Usage\nUse the terminal to interact with the simulator.\nType `help` for available commands.", inode: 1043, permissions: "rw-r--r--", uid: 1000, gid: 1000, links: 1, blocks: 2 },
      "/home/user/documents/project.c": { type: "file", size: 1560, content: "#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n\ntypedef struct {\n    int pid;\n    char name[32];\n    int priority;\n    int burst_time;\n    int arrival_time;\n} Process;\n\nvoid schedule_fcfs(Process procs[], int n) {\n    int time = 0;\n    for (int i = 0; i < n; i++) {\n        if (time < procs[i].arrival_time)\n            time = procs[i].arrival_time;\n        printf(\"T=%d: Running %s (PID %d)\\n\",\n               time, procs[i].name, procs[i].pid);\n        time += procs[i].burst_time;\n    }\n}\n\nint main() {\n    Process procs[] = {\n        {1, \"init\", 0, 3, 0},\n        {2, \"shell\", 1, 5, 1},\n        {3, \"daemon\", 2, 2, 2}\n    };\n    schedule_fcfs(procs, 3);\n    return 0;\n}", inode: 1044, permissions: "rw-r--r--", uid: 1000, gid: 1000, links: 1, blocks: 4 },
      "/home/user/downloads":           { type: "dir", children: [], inode: 1013, permissions: "rwxr-xr-x", uid: 1000, gid: 1000, links: 2 },
      "/var":                           { type: "dir", children: ["log", "tmp"], inode: 1020, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 4 },
      "/var/log":                       { type: "dir", children: ["syslog", "kern.log"], inode: 1021, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 2 },
      "/var/log/syslog":                { type: "file", size: 48200, content: "Apr  9 00:00:01 os-sim systemd[1]: Started OS Simulator.\nApr  9 00:00:02 os-sim kernel: [    0.000000] Linux version 6.1.0-sim\nApr  9 00:00:02 os-sim kernel: [    0.001234] Memory: 64 blocks available\nApr  9 00:00:03 os-sim init[1]: Switching to runlevel 3\nApr  9 00:00:04 os-sim scheduler[42]: Round Robin algorithm loaded\nApr  9 00:00:05 os-sim fs[88]: Virtual filesystem mounted at /", inode: 1022, permissions: "rw-r-----", uid: 0, gid: 4, links: 1, blocks: 95 },
      "/var/log/kern.log":              { type: "file", size: 12400, content: "[    0.000000] Booting OS Simulator kernel...\n[    0.001000] Memory subsystem initialized: 64 blocks\n[    0.002000] Scheduler subsystem initialized\n[    0.003000] Filesystem subsystem initialized\n[    0.004000] All subsystems ready", inode: 1023, permissions: "rw-r-----", uid: 0, gid: 4, links: 1, blocks: 25 },
      "/var/tmp":                       { type: "dir", children: [], inode: 1024, permissions: "rwxrwxrwt", uid: 0, gid: 0, links: 2 },
      "/proc":                          { type: "dir", children: ["cpuinfo", "meminfo"], inode: 1030, permissions: "r-xr-xr-x", uid: 0, gid: 0, links: 2 },
      "/proc/cpuinfo":                  { type: "file", size: 320, content: "processor\t: 0\nvendor_id\t: OSSimulator\nmodel name\t: Virtual CPU @ 1.0GHz\ncpu MHz\t\t: 1000.000\ncache size\t: 256 KB\ncpu cores\t: 1", inode: 1031, permissions: "r--r--r--", uid: 0, gid: 0, links: 1, blocks: 1 },
      "/proc/meminfo":                  { type: "file", size: 280, content: "MemTotal:          64 blocks\nMemFree:           64 blocks\nMemAvailable:      64 blocks\nBuffers:            0 blocks\nCached:             0 blocks", inode: 1032, permissions: "r--r--r--", uid: 0, gid: 0, links: 1, blocks: 1 },
      "/etc":                           { type: "dir", children: ["passwd", "hostname", "os-release"], inode: 1040, permissions: "rwxr-xr-x", uid: 0, gid: 0, links: 2 },
      "/etc/passwd":                    { type: "file", size: 420, content: "root:x:0:0:root:/root:/bin/bash\ndaemon:x:1:1:daemon:/usr/sbin:/usr/sbin/nologin\nuser:x:1000:1000:User:/home/user:/bin/bash", inode: 1041, permissions: "rw-r--r--", uid: 0, gid: 0, links: 1, blocks: 1 },
      "/etc/hostname":                  { type: "file", size: 7, content: "os-sim", inode: 1045, permissions: "rw-r--r--", uid: 0, gid: 0, links: 1, blocks: 1 },
      "/etc/os-release":                { type: "file", size: 180, content: "NAME=\"OS Simulator\"\nVERSION=\"1.0\"\nID=ossim\nPRETTY_NAME=\"OS Simulator 1.0\"\nHOME_URL=\"http://localhost:3000\"", inode: 1046, permissions: "rw-r--r--", uid: 0, gid: 0, links: 1, blocks: 1 },
    }

    // Expose for terminal
    this.element._filesystemController = this

    this.renderTree()
    this.navigateTo("/")
  }

  // ── Navigation ──

  navigateTo(path) {
    const node = this.fs[path]
    if (!node) return
    this.currentPath = path
    if (this.hasPathBarTarget) this.pathBarTarget.textContent = path

    if (node.type === "dir") {
      if (this.hasContentHeaderTarget) this.contentHeaderTarget.textContent = `Contents of ${path}`
      this.showContents(path)
      this.highlightTree(path)
    }
  }

  pushHistory(path) {
    if (this.historyStack[this.historyIndex] === path) return
    this.historyStack = this.historyStack.slice(0, this.historyIndex + 1)
    this.historyStack.push(path)
    this.historyIndex = this.historyStack.length - 1
  }

  goBack() {
    if (this.historyIndex > 0) {
      this.historyIndex--
      this.navigateTo(this.historyStack[this.historyIndex])
    }
  }

  goForward() {
    if (this.historyIndex < this.historyStack.length - 1) {
      this.historyIndex++
      this.navigateTo(this.historyStack[this.historyIndex])
    }
  }

  goUp() {
    if (this.currentPath === "/") return
    const parts = this.currentPath.split("/").filter(Boolean)
    parts.pop()
    const parent = "/" + parts.join("/")
    this.pushHistory(parent || "/")
    this.navigateTo(parent || "/")
  }

  // ── Terminal command methods ──

  cd(path) {
    const resolved = this.resolvePath(path)
    const node = this.fs[resolved]
    if (!node) return { success: false, error: `cd: ${path}: No such file or directory` }
    if (node.type !== "dir") return { success: false, error: `cd: ${path}: Not a directory` }
    this.pushHistory(resolved)
    this.navigateTo(resolved)
    return { success: true }
  }

  ls(path) {
    const resolved = path ? this.resolvePath(path) : this.currentPath
    const node = this.fs[resolved]
    if (!node) return { success: false, error: `ls: ${path || resolved}: No such file or directory` }
    if (node.type !== "dir") return { success: true, output: resolved.split("/").pop() }
    const entries = (node.children || []).map(name => {
      const childPath = resolved === "/" ? `/${name}` : `${resolved}/${name}`
      const child = this.fs[childPath]
      return child && child.type === "dir" ? name + "/" : name
    })
    return { success: true, output: entries.join("  ") || "(empty)" }
  }

  cat(path) {
    const resolved = this.resolvePath(path)
    const node = this.fs[resolved]
    if (!node) return { success: false, error: `cat: ${path}: No such file or directory` }
    if (node.type === "dir") return { success: false, error: `cat: ${path}: Is a directory` }
    this.showFilePreview(resolved)
    return { success: true, output: node.content }
  }

  mkdir(name) {
    if (!name || name.includes("/")) return { success: false, error: "mkdir: invalid directory name" }
    const parentNode = this.fs[this.currentPath]
    if (parentNode.children.includes(name)) return { success: false, error: `mkdir: ${name}: File exists` }

    const newPath = this.currentPath === "/" ? `/${name}` : `${this.currentPath}/${name}`
    this.fs[newPath] = { type: "dir", children: [], inode: this.nextInode++, permissions: "rwxr-xr-x", uid: 1000, gid: 1000, links: 2 }
    parentNode.children.push(name)

    this.renderTree()
    this.navigateTo(this.currentPath)
    return { success: true, output: `Directory '${name}' created` }
  }

  touch(name) {
    if (!name || name.includes("/")) return { success: false, error: "touch: invalid file name" }
    const parentNode = this.fs[this.currentPath]
    if (parentNode.children.includes(name)) return { success: true, output: `'${name}' already exists` }

    const newPath = this.currentPath === "/" ? `/${name}` : `${this.currentPath}/${name}`
    this.fs[newPath] = { type: "file", size: 0, content: "", inode: this.nextInode++, permissions: "rw-r--r--", uid: 1000, gid: 1000, links: 1, blocks: 0 }
    parentNode.children.push(name)

    this.renderTree()
    this.navigateTo(this.currentPath)
    return { success: true, output: `File '${name}' created` }
  }

  rm(name) {
    if (!name) return { success: false, error: "rm: missing operand" }
    const resolved = this.resolvePath(name)
    const node = this.fs[resolved]
    if (!node) return { success: false, error: `rm: ${name}: No such file or directory` }
    if (node.type === "dir" && node.children.length > 0) {
      return { success: false, error: `rm: ${name}: Directory not empty` }
    }

    const parts = resolved.split("/").filter(Boolean)
    const childName = parts.pop()
    const parentPath = "/" + parts.join("/")
    const parent = this.fs[parentPath] || this.fs["/"]
    parent.children = parent.children.filter(c => c !== childName)
    delete this.fs[resolved]

    this.renderTree()
    this.navigateTo(this.currentPath)
    return { success: true, output: `Removed '${name}'` }
  }

  resolvePath(path) {
    if (!path) return this.currentPath
    if (path.startsWith("/")) return this.normalizePath(path)
    if (path === "..") {
      const parts = this.currentPath.split("/").filter(Boolean)
      parts.pop()
      return "/" + parts.join("/")
    }
    if (path === ".") return this.currentPath
    const base = this.currentPath === "/" ? "" : this.currentPath
    return this.normalizePath(`${base}/${path}`)
  }

  normalizePath(path) {
    const parts = path.split("/").filter(Boolean)
    const resolved = []
    for (const p of parts) {
      if (p === "..") resolved.pop()
      else if (p !== ".") resolved.push(p)
    }
    return "/" + resolved.join("/")
  }

  // ── Rendering ──

  showContents(dirPath) {
    if (this.hasPreviewTarget) this.previewTarget.style.display = "none"
    if (this.hasContentsTarget) this.contentsTarget.style.display = ""

    const node = this.fs[dirPath]
    if (!node || !node.children || !this.hasContentsTarget) return

    this.contentsTarget.innerHTML = node.children.map(name => {
      const childPath = dirPath === "/" ? `/${name}` : `${dirPath}/${name}`
      const child = this.fs[childPath]
      if (!child) return ""
      const isDir = child.type === "dir"
      const icon = isDir ? "\u{1F4C1}" : this._fileIcon(name)
      return `<div class="fs-card" data-path="${childPath}" data-action="click->filesystem#clickCard dblclick->filesystem#dblClickCard">
        <div class="fs-card-icon">${icon}</div>
        <div class="fs-card-name">${name}</div>
      </div>`
    }).join("")
  }

  _fileIcon(name) {
    const ext = name.split(".").pop().toLowerCase()
    const icons = { txt: "\u{1F4C4}", md: "\u{1F4DD}", c: "\u{1F4BB}", log: "\u{1F4CB}", js: "\u{1F4DC}" }
    return icons[ext] || "\u{1F4C4}"
  }

  clickCard(e) {
    const card = e.currentTarget
    const path = card.dataset.path
    if (this.hasContentsTarget) {
      this.contentsTarget.querySelectorAll(".fs-card").forEach(c => c.classList.remove("active"))
    }
    card.classList.add("active")
    this.selectedItem = path
    this.showInodeInfo(path)
  }

  dblClickCard(e) {
    const path = e.currentTarget.dataset.path
    const node = this.fs[path]
    if (!node) return
    if (node.type === "dir") {
      this.pushHistory(path)
      this.navigateTo(path)
    } else {
      this.showFilePreview(path)
    }
  }

  showFilePreview(path) {
    const node = this.fs[path]
    if (!node || node.type !== "file") return

    if (this.hasContentsTarget) this.contentsTarget.style.display = "none"
    if (this.hasPreviewTarget) this.previewTarget.style.display = ""
    if (this.hasContentHeaderTarget) this.contentHeaderTarget.textContent = `Preview: ${path}`

    if (this.hasPreviewCodeTarget) {
      const lines = (node.content || "").split("\n")
      this.previewCodeTarget.innerHTML = lines.map((line, i) => {
        const escaped = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        return `<span class="line-num">${String(i + 1).padStart(3)}</span>${escaped}`
      }).join("\n")
    }

    this.selectedItem = path
    this.showInodeInfo(path)
  }

  showInodeInfo(path) {
    if (!this.hasInodeInfoTarget) return
    const node = this.fs[path]
    if (!node) {
      this.inodeInfoTarget.innerHTML = '<p class="placeholder-text">Select a file or directory.</p>'
      return
    }

    const size = node.size || 0
    const blocks = node.blocks || (node.type === "dir" ? Math.max((node.children || []).length, 1) : Math.ceil(size / 512))
    const name = path === "/" ? "/" : path.split("/").pop()
    const dataBlocks = Array.from({ length: Math.min(blocks, 8) }, (_, i) => node.inode * 4 + i)

    this.inodeInfoTarget.innerHTML = `
      <div class="inode-row"><span class="inode-label">Name</span><span class="inode-value inode-accent">${name}</span></div>
      <div class="inode-row"><span class="inode-label">Inode</span><span class="inode-value">${node.inode}</span></div>
      <div class="inode-row"><span class="inode-label">Type</span><span class="inode-value">${node.type === "dir" ? "directory" : "regular file"}</span></div>
      <div class="inode-row"><span class="inode-label">Size</span><span class="inode-value">${this._formatSize(size)}</span></div>
      <div class="inode-row"><span class="inode-label">Blocks</span><span class="inode-value">${blocks}</span></div>
      <div class="inode-row"><span class="inode-label">Hard Links</span><span class="inode-value">${node.links || 1}</span></div>
      <div class="inode-row"><span class="inode-label">Permissions</span><span class="inode-value inode-accent">${node.permissions || "rw-r--r--"}</span></div>
      <div class="inode-row"><span class="inode-label">UID / GID</span><span class="inode-value">${node.uid ?? 0} / ${node.gid ?? 0}</span></div>
      <div class="inode-row"><span class="inode-label">Data Blocks</span><span class="inode-value inode-small">[${dataBlocks.join(", ")}]</span></div>
    `
  }

  _formatSize(bytes) {
    if (bytes < 1024) return bytes + " B"
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
    return (bytes / (1024 * 1024)).toFixed(1) + " MB"
  }

  // ── Tree ──

  renderTree() {
    if (!this.hasTreeTarget) return
    this.treeTarget.innerHTML = this._buildTreeHTML("/", "/")
  }

  _buildTreeHTML(path, name) {
    const node = this.fs[path]
    if (!node || node.type !== "dir") return ""

    const isRoot = path === "/"
    const children = (node.children || [])
      .filter(c => {
        const childPath = isRoot ? `/${c}` : `${path}/${c}`
        return this.fs[childPath] && this.fs[childPath].type === "dir"
      })
      .map(c => {
        const childPath = isRoot ? `/${c}` : `${path}/${c}`
        return this._buildTreeHTML(childPath, c)
      }).join("")

    const hasChildren = children.length > 0
    const toggle = hasChildren ? "\u25B6" : "\u00A0"

    return `<div class="tree-node">
      <div class="tree-row" data-path="${path}" data-action="click->filesystem#clickTree">
        <span class="tree-toggle">${toggle}</span>
        <span class="tree-icon">\u{1F4C1}</span>
        <span class="tree-name">${name}</span>
      </div>
      ${hasChildren ? `<div class="tree-children">${children}</div>` : ""}
    </div>`
  }

  clickTree(e) {
    const row = e.currentTarget
    const path = row.dataset.path
    const treeNode = row.closest(".tree-node")
    const children = treeNode.querySelector(".tree-children")

    if (children) {
      children.classList.toggle("expanded")
      const toggle = row.querySelector(".tree-toggle")
      toggle.textContent = children.classList.contains("expanded") ? "\u25BC" : "\u25B6"
    }

    this.pushHistory(path)
    this.navigateTo(path)
  }

  highlightTree(path) {
    if (!this.hasTreeTarget) return
    this.treeTarget.querySelectorAll(".tree-row").forEach(row => {
      row.classList.toggle("active", row.dataset.path === path)
    })

    // Collapse every branch first so we don't leak open siblings from earlier navs.
    this.treeTarget.querySelectorAll(".tree-children.expanded").forEach(c => {
      c.classList.remove("expanded")
    })
    this.treeTarget.querySelectorAll(".tree-toggle").forEach(t => {
      if (t.textContent === "\u25BC") t.textContent = "\u25B6"
    })

    // Re-expand only the ancestors of the active path.
    const parts = path.split("/").filter(Boolean)
    let current = ""
    for (const part of parts) {
      current += "/" + part
      const row = this.treeTarget.querySelector(`[data-path="${current}"]`)
      if (row) {
        const children = row.closest(".tree-node")?.querySelector(".tree-children")
        if (children && !children.classList.contains("expanded")) {
          children.classList.add("expanded")
          const toggle = row.querySelector(".tree-toggle")
          if (toggle && toggle.textContent === "\u25B6") toggle.textContent = "\u25BC"
        }
      }
    }
  }

  // ── New File / Dir buttons ──

  newFile() {
    const name = prompt("Enter file name:")
    if (name) {
      const result = this.touch(name)
      if (!result.success) alert(result.error)
    }
  }

  newDir() {
    const name = prompt("Enter directory name:")
    if (name) {
      const result = this.mkdir(name)
      if (!result.success) alert(result.error)
    }
  }
}
