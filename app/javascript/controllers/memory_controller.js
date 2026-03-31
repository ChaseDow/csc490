import { Controller } from "@hotwired/stimulus"

const BLOCK_COUNT = 64
const KERNEL_BLOCKS = 4

export default class extends Controller {
  static targets = ["grid", "usagePercent", "usedBlocks", "freeBlocks", "fragBlocks", "stats"]

  connect() {
    // Each block: { id, state: 'free'|'kernel'|'process'|'fragmented', processId, color }
    this.blocks = Array.from({ length: BLOCK_COUNT }, (_, i) => ({
      id: i,
      state: i < KERNEL_BLOCKS ? "kernel" : "free",
      processId: i < KERNEL_BLOCKS ? 0 : null,
      color: null
    }))

    // Expose for other controllers
    this.element._memoryController = this

    this.render()
  }

  // First-fit allocation. If no single contiguous region fits,
  // split across the two largest free regions and mark the gap as fragmented.
  // Returns starting index of the first chunk, or -1 if truly no space.
  allocate(pid, size, color) {
    // Protect kernel blocks
    if (size <= 0 || size > BLOCK_COUNT - KERNEL_BLOCKS) return -1

    // --- Pass 1: try contiguous first-fit ---
    let run = 0
    let start = -1
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].state === "free") {
        if (start === -1) start = i
        run++
        if (run >= size) {
          this._fill(start, size, pid, color)
          this.render()
          return start
        }
      } else {
        start = -1
        run = 0
      }
    }

    // --- Pass 2: split across free regions ---
    const regions = this._freeRegions()
    const totalFree = regions.reduce((s, r) => s + r.length, 0)
    if (totalFree < size) return -1  // not enough memory at all

    // Sort regions largest-first so we pack into fewest chunks
    regions.sort((a, b) => b.length - a.length)

    let remaining = size
    let firstStart = -1
    const usedRegions = []

    for (const region of regions) {
      if (remaining <= 0) break
      const take = Math.min(remaining, region.length)
      this._fill(region.start, take, pid, color)
      if (firstStart === -1) firstStart = region.start
      usedRegions.push({ start: region.start, end: region.start + take - 1 })
      remaining -= take
    }

    // Mark gaps between allocated chunks as fragmented
    if (usedRegions.length > 1) {
      usedRegions.sort((a, b) => a.start - b.start)
      for (let r = 0; r < usedRegions.length - 1; r++) {
        const gapStart = usedRegions[r].end + 1
        const gapEnd = usedRegions[r + 1].start - 1
        for (let i = gapStart; i <= gapEnd; i++) {
          if (this.blocks[i].state === "free") {
            this.blocks[i].state = "fragmented"
            this.blocks[i].processId = null
            this.blocks[i].color = null
          }
        }
      }
    }

    this.render()
    return firstStart
  }

  free(pid) {
    if (pid === 0) return 0  // never free kernel
    let freed = 0
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].processId === pid) {
        this.blocks[i].state = "free"
        this.blocks[i].processId = null
        this.blocks[i].color = null
        freed++
      }
    }
    // Don't compact — leave gaps. But clear fragmented markers that are
    // now adjacent only to free blocks (orphaned fragments).
    this._cleanOrphanedFragments()
    this.render()
    return freed
  }

  // --- internals ---

  _fill(start, count, pid, color) {
    for (let i = start; i < start + count; i++) {
      this.blocks[i].state = "process"
      this.blocks[i].processId = pid
      this.blocks[i].color = color
    }
  }

  _freeRegions() {
    const regions = []
    let start = -1
    let len = 0
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].state === "free") {
        if (start === -1) start = i
        len++
      } else {
        if (start !== -1) {
          regions.push({ start, length: len })
          start = -1
          len = 0
        }
      }
    }
    if (start !== -1) regions.push({ start, length: len })
    return regions
  }

  _cleanOrphanedFragments() {
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].state !== "fragmented") continue
      // A fragment is orphaned if it's no longer between two process regions
      const hasProcessBefore = this.blocks.slice(KERNEL_BLOCKS, i).some(b => b.state === "process")
      const hasProcessAfter = this.blocks.slice(i + 1).some(b => b.state === "process")
      if (!hasProcessBefore || !hasProcessAfter) {
        this.blocks[i].state = "free"
        this.blocks[i].processId = null
        this.blocks[i].color = null
      }
    }
  }

  getStatus() {
    let used = 0, free = 0, frag = 0, kernel = 0
    this.blocks.forEach(b => {
      if (b.state === "free") free++
      else if (b.state === "fragmented") frag++
      else if (b.state === "kernel") kernel++
      else used++
    })
    return { used, free, frag, kernel, total: BLOCK_COUNT }
  }

  render() {
    const s = this.getStatus()

    this.gridTarget.innerHTML = this.blocks.map(b => {
      const cls = `mem-block ${b.state}`
      const style = b.state === "process" ? `style="background:${b.color}"` : ""
      let tip = `Block ${b.id}: `
      if (b.state === "free") tip += "Free"
      else if (b.state === "kernel") tip += "Kernel"
      else if (b.state === "fragmented") tip += "Fragment"
      else tip += `PID ${b.processId}`

      return `<div class="${cls}" ${style} data-tooltip="${tip}" data-index="${b.id}"></div>`
    }).join("")

    this.usedBlocksTarget.textContent = `${s.used + s.kernel} blocks`
    this.freeBlocksTarget.textContent = `${s.free} blocks`
    this.fragBlocksTarget.textContent = `${s.frag} blocks`
    this.usagePercentTarget.textContent = `${Math.round((s.used + s.kernel + s.frag) / BLOCK_COUNT * 100)}%`
  }
}
