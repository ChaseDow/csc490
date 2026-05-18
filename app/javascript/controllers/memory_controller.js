import { Controller } from "@hotwired/stimulus"

const BLOCK_COUNT = 64
const KERNEL_BLOCKS = 4
const COLS = 8
const DISK_BLOCK_COUNT = 32

export default class extends Controller {
  static targets = [
    "grid", "usagePercent", "usedBlocks", "freeBlocks", "fragBlocks", "stats",
    "strategyButtons", "timeline", "allocTable", "addresses", "tooltip",
    "diskGrid", "diskUsagePercent", "diskUsedBlocks", "diskFreeBlocks", "swapTable"
  ]

  connect() {
    this.strategy = "first-fit"
    this.blocks = Array.from({ length: BLOCK_COUNT }, (_, i) => ({
      id: i,
      state: i < KERNEL_BLOCKS ? "kernel" : "free",
      processId: i < KERNEL_BLOCKS ? 0 : null,
      processName: i < KERNEL_BLOCKS ? "kernel" : null,
      color: null
    }))
    this.disk = Array.from({ length: DISK_BLOCK_COUNT }, (_, i) => ({
      id: i, state: "free", processId: null, processName: null, color: null
    }))
    this.swapped = []
    this.allocations = []
    this.timelineEntries = []
    this.simTime = 0

    this.element._memoryController = this

    this.render()
    this.renderAddresses()
    this.renderDisk()
  }

  // ── Strategy ──

  setStrategy(e) {
    const strategy = e.currentTarget.dataset.strategy
    this.strategy = strategy
    if (this.hasStrategyButtonsTarget) {
      this.strategyButtonsTarget.querySelectorAll(".algo-tab").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.strategy === strategy)
      })
    }
  }

  // ── Allocation (with strategy) ──

  allocate(pid, size, color, processName) {
    if (size <= 0 || size > BLOCK_COUNT - KERNEL_BLOCKS) return -1

    // If this pid was swapped to disk, swap it back in (size/color preserved).
    const swappedIdx = this.swapped.findIndex(s => s.pid === pid)
    if (swappedIdx >= 0) {
      const s = this.swapped[swappedIdx]
      size = s.size
      color = s.color
      processName = s.processName
    }

    let start = this._findRegion(size)

    while (start < 0) {
      const victim = this._pickEvictionVictim(pid)
      if (!victim) break
      if (!this._swapOut(victim.pid)) break
      start = this._findRegion(size)
    }

    if (start >= 0) {
      // Contiguous allocation succeeded
      this._fill(start, size, pid, color, processName)
      this.allocations.push({ pid, processName: processName || `P${pid}`, start, size, color })
      this.simTime++
      const wasSwapped = swappedIdx >= 0
      this._addTimelineEntry(wasSwapped ? "swap-in" : "alloc", pid, processName || `P${pid}`, size, start, color, this._lastFitInfo)
      this._animateBlocks(start, size, "mem-alloc-in")
      if (wasSwapped) this._removeFromSwap(pid)
      this.render()
      this.renderAllocTable()
      this.renderDisk()
      return start
    }

    // Fallback: split across free regions
    const regions = this._freeRegions()
    const totalFree = regions.reduce((s, r) => s + r.length, 0)
    if (totalFree < size) return -1

    regions.sort((a, b) => b.length - a.length)
    let remaining = size
    let firstStart = -1
    const usedRegions = []

    for (const region of regions) {
      if (remaining <= 0) break
      const take = Math.min(remaining, region.length)
      this._fill(region.start, take, pid, color, processName)
      if (firstStart === -1) firstStart = region.start
      usedRegions.push({ start: region.start, end: region.start + take - 1 })
      remaining -= take
    }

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

    this.allocations.push({ pid, processName: processName || `P${pid}`, start: firstStart, size, color })
    this.simTime++
    const wasSwapped = swappedIdx >= 0
    this._addTimelineEntry(wasSwapped ? "swap-in" : "alloc", pid, processName || `P${pid}`, size, firstStart, color)
    if (wasSwapped) this._removeFromSwap(pid)
    this.render()
    this.renderAllocTable()
    this.renderDisk()
    return firstStart
  }

  // ── Swap (secondary memory) ──

  _pickEvictionVictim(excludePid) {
    // Largest current allocation that isn't the one we're allocating for.
    const candidates = this.allocations.filter(a => a.pid !== excludePid && a.pid !== 0)
    if (candidates.length === 0) return null
    return [...candidates].sort((a, b) => b.size - a.size)[0]
  }

  _diskFreeCount() {
    return this.disk.reduce((n, b) => n + (b.state === "free" ? 1 : 0), 0)
  }

  _swapOut(pid) {
    const alloc = this.allocations.find(a => a.pid === pid)
    if (!alloc) return false
    if (this._diskFreeCount() < alloc.size) return false

    // Place onto first free disk blocks (contiguous not required for disk view).
    let placed = 0
    for (let i = 0; i < DISK_BLOCK_COUNT && placed < alloc.size; i++) {
      if (this.disk[i].state === "free") {
        this.disk[i].state = "process"
        this.disk[i].processId = alloc.pid
        this.disk[i].processName = alloc.processName
        this.disk[i].color = alloc.color
        placed++
      }
    }

    this.swapped.push({
      pid: alloc.pid,
      processName: alloc.processName,
      size: alloc.size,
      color: alloc.color
    })

    // Clear RAM blocks belonging to this pid.
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].processId === pid) {
        this.blocks[i].state = "free"
        this.blocks[i].processId = null
        this.blocks[i].processName = null
        this.blocks[i].color = null
      }
    }
    this._cleanOrphanedFragments()
    const idx = this.allocations.findIndex(a => a.pid === pid)
    if (idx >= 0) this.allocations.splice(idx, 1)

    this.simTime++
    this._addTimelineEntry("swap-out", alloc.pid, alloc.processName, alloc.size, 0, alloc.color)
    return true
  }

  _removeFromSwap(pid) {
    const idx = this.swapped.findIndex(s => s.pid === pid)
    if (idx >= 0) this.swapped.splice(idx, 1)
    for (let i = 0; i < DISK_BLOCK_COUNT; i++) {
      if (this.disk[i].processId === pid) {
        this.disk[i].state = "free"
        this.disk[i].processId = null
        this.disk[i].processName = null
        this.disk[i].color = null
      }
    }
  }

  isSwapped(pid) {
    return this.swapped.some(s => s.pid === pid)
  }

  _findRegion(size) {
    const gaps = []
    let gapStart = -1

    for (let i = KERNEL_BLOCKS; i <= BLOCK_COUNT; i++) {
      if (i < BLOCK_COUNT && this.blocks[i].state === "free") {
        if (gapStart === -1) gapStart = i
      } else {
        if (gapStart !== -1) {
          const gapSize = i - gapStart
          if (gapSize >= size) {
            gaps.push({ start: gapStart, size: gapSize })
          }
          gapStart = -1
        }
      }
    }

    if (gaps.length === 0) {
      this._lastFitInfo = null
      return -1
    }

    let chosen
    switch (this.strategy) {
      case "best-fit":
        chosen = [...gaps].sort((a, b) => a.size - b.size)[0]
        break
      case "worst-fit":
        chosen = [...gaps].sort((a, b) => b.size - a.size)[0]
        break
      case "first-fit":
      default:
        chosen = gaps[0]
    }
    this._lastFitInfo = {
      strategy: this.strategy,
      gapSize: chosen.size,
      gapCount: gaps.length
    }
    return chosen.start
  }

  free(pid) {
    if (pid === 0) return 0

    // If the process is swapped out, freeing means clearing its disk blocks.
    if (this.isSwapped(pid)) {
      const s = this.swapped.find(x => x.pid === pid)
      this._removeFromSwap(pid)
      this.simTime++
      this._addTimelineEntry("free", pid, s.processName, s.size, 0, s.color)
      this.renderDisk()
      return s.size
    }

    const allocIdx = this.allocations.findIndex(a => a.pid === pid)
    const alloc = allocIdx >= 0 ? this.allocations[allocIdx] : null

    const freedIndices = []
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].processId === pid) {
        freedIndices.push(i)
      }
    }

    // Animate fadeout, but mark state free synchronously so subsequent
    // allocations see the holes immediately.
    this._animateBlocksFree(freedIndices)
    freedIndices.forEach(i => {
      this.blocks[i].state = "free"
      this.blocks[i].processId = null
      this.blocks[i].processName = null
      this.blocks[i].color = null
    })
    this._cleanOrphanedFragments()

    if (allocIdx >= 0) {
      this.simTime++
      this._addTimelineEntry("free", pid, alloc.processName, alloc.size, alloc.start, alloc.color)
      this.allocations.splice(allocIdx, 1)
    }

    this.render()
    this.renderAllocTable()

    return freedIndices.length
  }

  // ── Internals ──

  _fill(start, count, pid, color, processName) {
    for (let i = start; i < start + count; i++) {
      this.blocks[i].state = "process"
      this.blocks[i].processId = pid
      this.blocks[i].processName = processName || `P${pid}`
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
    // Single-pass scan: a "fragmented" block is only meaningful if there is
    // a live process block both before and after it. Build prefix/suffix
    // "hasProcess" arrays once instead of slicing per block.
    const before = new Array(BLOCK_COUNT).fill(false)
    const after = new Array(BLOCK_COUNT).fill(false)
    let seen = false
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      before[i] = seen
      if (this.blocks[i].state === "process") seen = true
    }
    seen = false
    for (let i = BLOCK_COUNT - 1; i >= KERNEL_BLOCKS; i--) {
      after[i] = seen
      if (this.blocks[i].state === "process") seen = true
    }
    for (let i = KERNEL_BLOCKS; i < BLOCK_COUNT; i++) {
      if (this.blocks[i].state !== "fragmented") continue
      if (!before[i] || !after[i]) {
        this.blocks[i].state = "free"
        this.blocks[i].processId = null
        this.blocks[i].color = null
      }
    }
  }

  _animateBlocks(start, count, className) {
    requestAnimationFrame(() => {
      const els = this.gridTarget.children
      for (let i = start; i < start + count && i < els.length; i++) {
        els[i].classList.add(className)
        els[i].addEventListener("animationend", () => els[i].classList.remove(className), { once: true })
      }
    })
  }

  _animateBlocksFree(indices) {
    requestAnimationFrame(() => {
      const els = this.gridTarget.children
      indices.forEach(i => {
        if (els[i]) {
          els[i].classList.add("mem-free-out")
          els[i].addEventListener("animationend", () => els[i].classList.remove("mem-free-out"), { once: true })
        }
      })
    })
  }

  // ── Timeline ──

  resetTimeline() {
    this.simTime = 0
    if (this.hasTimelineTarget) this.timelineTarget.innerHTML = ""
  }

  _addTimelineEntry(action, pid, processName, numBlocks, start, color, fitInfo) {
    if (!this.hasTimelineTarget) return
    const entry = document.createElement("div")
    entry.className = "timeline-entry"

    const previews = Array.from({ length: Math.min(numBlocks, 8) }, () =>
      `<span class="timeline-block-dot" style="background:${color || '#6e7a8a'}"></span>`
    ).join("")

    const addr = "0x" + start.toString(16).toUpperCase().padStart(2, "0")

    let fitNote = ""
    if (action === "alloc" && fitInfo) {
      fitNote = ` <span class="tl-fit">[${fitInfo.strategy}: chose ${fitInfo.gapSize}-blk hole of ${fitInfo.gapCount}]</span>`
    }

    entry.innerHTML = `
      <span class="tl-time">T=${this.simTime}</span>
      <span class="tl-action tl-action--${action}">${action === "alloc" ? "ALLOC" : "FREE"}</span>
      <span class="tl-detail">P${pid} (${processName}) &mdash; ${numBlocks} blks @ ${addr}${fitNote}</span>
      <span class="tl-blocks">${previews}</span>
    `
    this.timelineTarget.appendChild(entry)
    this.timelineTarget.scrollTop = this.timelineTarget.scrollHeight
  }

  // ── Alloc Table ──

  renderAllocTable() {
    if (!this.hasAllocTableTarget) return
    this.allocTableTarget.innerHTML = this.allocations.map(a => {
      const addr = "0x" + a.start.toString(16).toUpperCase().padStart(2, "0")
      const pct = ((a.size / BLOCK_COUNT) * 100).toFixed(0)
      return `<tr>
        <td style="color:${a.color || 'var(--text-primary)'}">${a.pid}</td>
        <td>${a.processName}</td>
        <td>${addr}</td>
        <td>${a.size}</td>
        <td><div class="usage-bar"><div class="usage-bar-fill" style="width:${pct}%;background:${a.color || 'var(--accent)'}"></div></div></td>
      </tr>`
    }).join("")
  }

  // ── Hex Addresses ──

  renderAddresses() {
    if (!this.hasAddressesTarget) return
    const rows = BLOCK_COUNT / COLS
    this.addressesTarget.innerHTML = ""
    for (let r = 0; r < rows; r++) {
      const addr = r * COLS
      const el = document.createElement("div")
      el.className = "mem-addr-label"
      el.textContent = "0x" + addr.toString(16).toUpperCase().padStart(2, "0")
      this.addressesTarget.appendChild(el)
    }
  }

  // ── Tooltip ──

  showTooltip(event) {
    if (!this.hasTooltipTarget) return
    const el = event.currentTarget
    const idx = parseInt(el.dataset.index)
    const block = this.blocks[idx]
    const addr = "0x" + idx.toString(16).toUpperCase().padStart(2, "0")

    let owner
    if (block.state === "free") owner = "Free"
    else if (block.state === "kernel") owner = "Kernel"
    else if (block.state === "fragmented") owner = "Fragment"
    else owner = `<strong>P${block.processId}</strong> (${block.processName || "?"})`

    this.tooltipTarget.innerHTML = `${addr} &mdash; ${owner}`
    this.tooltipTarget.style.display = "block"

    const rect = el.getBoundingClientRect()
    const parentRect = this.tooltipTarget.parentElement.getBoundingClientRect()
    this.tooltipTarget.style.left = (rect.left - parentRect.left + rect.width + 6) + "px"
    this.tooltipTarget.style.top = (rect.top - parentRect.top - 4) + "px"
  }

  hideTooltip() {
    if (this.hasTooltipTarget) this.tooltipTarget.style.display = "none"
  }

  // ── Status / Render ──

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
      return `<div class="${cls}" ${style} data-index="${b.id}"
                   data-action="mouseenter->memory#showTooltip mouseleave->memory#hideTooltip"></div>`
    }).join("")

    this.usedBlocksTarget.textContent = `${s.used + s.kernel} blocks`
    this.freeBlocksTarget.textContent = `${s.free} blocks`
    this.fragBlocksTarget.textContent = `${s.frag} blocks`
    this.usagePercentTarget.textContent = `${Math.round((s.used + s.kernel + s.frag) / BLOCK_COUNT * 100)}%`
  }

  renderDisk() {
    if (!this.hasDiskGridTarget) return
    this.diskGridTarget.innerHTML = this.disk.map(b => {
      const cls = `mem-block ${b.state === "process" ? "process" : "free"}`
      const style = b.state === "process" ? `style="background:${b.color}"` : ""
      const title = b.state === "process" ? `P${b.processId} (${b.processName})` : "Free"
      return `<div class="${cls}" ${style} title="${title}"></div>`
    }).join("")

    const used = this.disk.filter(b => b.state === "process").length
    if (this.hasDiskUsedBlocksTarget) this.diskUsedBlocksTarget.textContent = `${used} blocks`
    if (this.hasDiskFreeBlocksTarget) this.diskFreeBlocksTarget.textContent = `${DISK_BLOCK_COUNT - used} blocks`
    if (this.hasDiskUsagePercentTarget) this.diskUsagePercentTarget.textContent = `${Math.round(used / DISK_BLOCK_COUNT * 100)}%`

    if (this.hasSwapTableTarget) {
      this.swapTableTarget.innerHTML = this.swapped.map(s =>
        `<tr>
          <td style="color:${s.color || 'var(--text-primary)'}">${s.pid}</td>
          <td>${s.processName}</td>
          <td>${s.size}</td>
        </tr>`
      ).join("")
    }
  }
}
