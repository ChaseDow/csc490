import { Controller } from "@hotwired/stimulus"

const TOTAL_BLOCKS = 128
const COLS = 8
const PROCESS_COLORS = [
  "#00d4aa", "#f0883e", "#58a6ff", "#d2a8ff", "#f778ba",
  "#7ee787", "#ffa657", "#79c0ff", "#ff7b72", "#e3b341"
]

export default class extends Controller {
  static targets = [
    "strategyButtons", "timeline", "allocTable", "stats",
    "grid", "addresses", "legend", "tooltip"
  ]

  connect() {
    this.strategy = "first-fit"
    this.blocks = new Array(TOTAL_BLOCKS).fill(null)
    this.allocations = []
    this.timelineEntries = []
    this.nextColor = 0
    this.simTime = 0
    this.processColors = {}
    this.renderGrid()
    this.renderAddresses()
    this.updateStats()
  }

  setStrategy(e) {
    const strategy = e.currentTarget.dataset.strategy
    this.strategy = strategy
    this.strategyButtonsTarget.querySelectorAll(".strat-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.strategy === strategy)
    })
  }

  getProcessColor(pid) {
    if (!this.processColors[pid]) {
      this.processColors[pid] = PROCESS_COLORS[this.nextColor % PROCESS_COLORS.length]
      this.nextColor++
    }
    return this.processColors[pid]
  }

  allocate(pid, processName, numBlocks) {
    const start = this.findFreeRegion(numBlocks)
    if (start === -1) {
      return { success: false, error: `No contiguous region of ${numBlocks} blocks available` }
    }

    const color = this.getProcessColor(pid)
    for (let i = start; i < start + numBlocks; i++) {
      this.blocks[i] = { pid, processName, color }
    }

    this.allocations.push({ pid, processName, start, numBlocks, color })
    this.simTime++

    this.addTimelineEntry("alloc", pid, processName, numBlocks, start, color)
    this.renderGrid()
    this.updateAllocTable()
    this.updateStats()
    this.updateLegend()

    // Animate new blocks
    const gridBlocks = this.gridTarget.children
    for (let i = start; i < start + numBlocks; i++) {
      gridBlocks[i].classList.add("mem-block--fadein")
      gridBlocks[i].addEventListener("animationend", () => {
        gridBlocks[i].classList.remove("mem-block--fadein")
      }, { once: true })
    }

    return { success: true, start, numBlocks }
  }

  free(pid) {
    const allocIdx = this.allocations.findIndex(a => a.pid === pid)
    if (allocIdx === -1) {
      return { success: false, error: `No allocation found for PID ${pid}` }
    }

    const alloc = this.allocations[allocIdx]
    const freedIndices = []

    for (let i = 0; i < TOTAL_BLOCKS; i++) {
      if (this.blocks[i] && this.blocks[i].pid === pid) {
        freedIndices.push(i)
      }
    }

    // Animate fadeout, then clear
    const gridBlocks = this.gridTarget.children
    freedIndices.forEach(i => {
      gridBlocks[i].classList.add("mem-block--fadeout")
      gridBlocks[i].addEventListener("animationend", () => {
        gridBlocks[i].classList.remove("mem-block--fadeout")
        this.blocks[i] = null
        this.renderBlock(i)
      }, { once: true })
    })

    this.allocations.splice(allocIdx, 1)
    this.simTime++
    this.addTimelineEntry("free", pid, alloc.processName, alloc.numBlocks, alloc.start, alloc.color)

    setTimeout(() => {
      this.updateAllocTable()
      this.updateStats()
      this.updateLegend()
    }, 450)

    return { success: true, freed: freedIndices.length }
  }

  findFreeRegion(size) {
    const gaps = []
    let gapStart = -1

    for (let i = 0; i <= TOTAL_BLOCKS; i++) {
      if (i < TOTAL_BLOCKS && this.blocks[i] === null) {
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

    if (gaps.length === 0) return -1

    switch (this.strategy) {
      case "first-fit":
        return gaps[0].start
      case "best-fit":
        gaps.sort((a, b) => a.size - b.size)
        return gaps[0].start
      case "worst-fit":
        gaps.sort((a, b) => b.size - a.size)
        return gaps[0].start
      default:
        return gaps[0].start
    }
  }

  addTimelineEntry(action, pid, processName, numBlocks, start, color) {
    const entry = { time: this.simTime, action, pid, processName, numBlocks, start, color }
    this.timelineEntries.push(entry)

    const el = document.createElement("div")
    el.className = "timeline-entry"

    const blocksPreview = Array.from({ length: Math.min(numBlocks, 8) }, () =>
      `<div class="timeline-block-preview" style="background:${color}"></div>`
    ).join("")

    el.innerHTML = `
      <span class="timeline-entry__time">T=${entry.time}</span>
      <span class="timeline-entry__action timeline-entry__action--${action}">
        ${action === "alloc" ? "ALLOC" : "FREE"}
      </span>
      <span class="timeline-entry__detail">
        P${pid} (${processName}) — ${numBlocks} blocks @ 0x${start.toString(16).toUpperCase().padStart(2, "0")}
      </span>
      <div class="timeline-entry__blocks">${blocksPreview}</div>
    `
    this.timelineTarget.appendChild(el)
    this.timelineTarget.scrollTop = this.timelineTarget.scrollHeight
  }

  updateAllocTable() {
    this.allocTableTarget.innerHTML = this.allocations.map(a => `
      <tr>
        <td>${a.pid}</td>
        <td>${a.processName}</td>
        <td>0x${a.start.toString(16).toUpperCase().padStart(2, "0")}</td>
        <td>${a.numBlocks}</td>
        <td>
          <div class="usage-bar">
            <div class="usage-bar__fill" style="width:${(a.numBlocks / TOTAL_BLOCKS) * 100}%;background:${a.color}"></div>
          </div>
        </td>
      </tr>
    `).join("")
  }

  renderGrid() {
    this.gridTarget.innerHTML = ""
    for (let i = 0; i < TOTAL_BLOCKS; i++) {
      const el = document.createElement("div")
      el.className = "mem-block"
      this.applyBlockStyle(el, i)
      el.addEventListener("mouseenter", (e) => this.showTooltip(e, i))
      el.addEventListener("mouseleave", () => this.hideTooltip())
      this.gridTarget.appendChild(el)
    }
  }

  renderBlock(index) {
    const el = this.gridTarget.children[index]
    if (!el) return
    el.className = "mem-block"
    el.style.background = ""
    el.style.borderColor = ""
    this.applyBlockStyle(el, index)
  }

  applyBlockStyle(el, index) {
    const block = this.blocks[index]
    if (block) {
      el.classList.add("mem-block--used")
      el.style.background = block.color
    }
  }

  renderAddresses() {
    const rows = TOTAL_BLOCKS / COLS
    this.addressesTarget.innerHTML = ""
    for (let r = 0; r < rows; r++) {
      const addr = r * COLS
      const label = document.createElement("div")
      label.className = "memory-addr-label"
      label.textContent = "0x" + addr.toString(16).toUpperCase().padStart(2, "0")
      this.addressesTarget.appendChild(label)
    }
  }

  showTooltip(event, index) {
    const block = this.blocks[index]
    const addr = "0x" + index.toString(16).toUpperCase().padStart(2, "0")
    const owner = block ? `<strong>P${block.pid}</strong> (${block.processName})` : "Free"
    this.tooltipTarget.innerHTML = `${addr} — ${owner}`
    this.tooltipTarget.style.display = "block"

    const rect = event.currentTarget.getBoundingClientRect()
    const parentRect = this.tooltipTarget.parentElement.getBoundingClientRect()
    this.tooltipTarget.style.left = (rect.left - parentRect.left + 20) + "px"
    this.tooltipTarget.style.top = (rect.top - parentRect.top - 10) + "px"
  }

  hideTooltip() {
    this.tooltipTarget.style.display = "none"
  }

  updateStats() {
    const used = this.blocks.filter(b => b !== null).length
    const free = TOTAL_BLOCKS - used
    this.statsTarget.innerHTML = `
      Used: <span>${used}</span> / ${TOTAL_BLOCKS} &nbsp;|&nbsp;
      Free: <span>${free}</span> &nbsp;|&nbsp;
      Strategy: <span>${this.strategy}</span>
    `
  }

  updateLegend() {
    const pids = [...new Set(this.allocations.map(a => a.pid))]
    this.legendTarget.innerHTML = pids.map(pid => {
      const alloc = this.allocations.find(a => a.pid === pid)
      return `<div class="legend-item">
        <div class="legend-swatch" style="background:${alloc.color}"></div>
        P${pid} ${alloc.processName}
      </div>`
    }).join("") + `<div class="legend-item">
      <div class="legend-swatch" style="background:#161b22;border:1px solid #1e2733"></div>
      Free
    </div>`
  }
}
