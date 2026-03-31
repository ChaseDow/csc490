import { Controller } from "@hotwired/stimulus"

const BLOCK_COUNT = 64

export default class extends Controller {
  static targets = ["grid", "usagePercent", "usedBlocks", "freeBlocks", "fragBlocks", "stats"]

  connect() {
    this.blocks = new Array(BLOCK_COUNT).fill(null)

    // Expose for terminal
    this.element._memoryController = this

    // Seed kernel blocks (first 4)
    for (let i = 0; i < 4; i++) {
      this.blocks[i] = { type: "kernel", pid: 0, label: "K" }
    }

    // Seed some process allocations
    this.seedMemory()
    this.render()
  }

  seedMemory() {
    const allocations = [
      { pid: 2, color: "#58a6ff", start: 4, size: 4 },
      { pid: 3, color: "#bc8cff", start: 10, size: 3 },
      { pid: 4, color: "#f0c040", start: 16, size: 6 },
      { pid: 5, color: "#39c5cf", start: 24, size: 4 },
    ]

    allocations.forEach(a => {
      for (let i = a.start; i < a.start + a.size; i++) {
        this.blocks[i] = { type: "process", pid: a.pid, color: a.color }
      }
    })

    // Add some fragmented blocks
    this.blocks[8] = { type: "fragmented", pid: null }
    this.blocks[14] = { type: "fragmented", pid: null }
    this.blocks[22] = { type: "fragmented", pid: null }
  }

  allocate(pid, size, color) {
    // First-fit allocation
    let start = -1
    let run = 0
    for (let i = 0; i < BLOCK_COUNT; i++) {
      if (this.blocks[i] === null) {
        if (start === -1) start = i
        run++
        if (run >= size) {
          for (let j = start; j < start + size; j++) {
            this.blocks[j] = { type: "process", pid, color }
          }
          this.render()
          return start
        }
      } else {
        start = -1
        run = 0
      }
    }
    return -1 // no space
  }

  free(pid) {
    let freed = 0
    for (let i = 0; i < BLOCK_COUNT; i++) {
      if (this.blocks[i] && this.blocks[i].pid === pid) {
        this.blocks[i] = null
        freed++
      }
    }
    this.render()
    return freed
  }

  render() {
    let used = 0, free = 0, frag = 0
    const html = this.blocks.map((block, i) => {
      if (block === null) {
        free++
        return `<div class="mem-block free" data-tooltip="Block ${i}: Free" data-index="${i}"></div>`
      }
      if (block.type === "kernel") {
        used++
        return `<div class="mem-block kernel" data-tooltip="Block ${i}: Kernel" data-index="${i}"></div>`
      }
      if (block.type === "fragmented") {
        frag++
        return `<div class="mem-block fragmented" data-tooltip="Block ${i}: Fragment" data-index="${i}"></div>`
      }
      used++
      return `<div class="mem-block process" style="background:${block.color}" data-tooltip="Block ${i}: PID ${block.pid}" data-index="${i}"></div>`
    }).join("")

    this.gridTarget.innerHTML = html
    this.usedBlocksTarget.textContent = `${used} blocks`
    this.freeBlocksTarget.textContent = `${free} blocks`
    this.fragBlocksTarget.textContent = `${frag} blocks`
    this.usagePercentTarget.textContent = `${Math.round((used + frag) / BLOCK_COUNT * 100)}%`
  }

  getStatus() {
    let used = 0, free = 0, frag = 0
    this.blocks.forEach(b => {
      if (b === null) free++
      else if (b.type === "fragmented") frag++
      else used++
    })
    return { used, free, frag, total: BLOCK_COUNT }
  }
}
