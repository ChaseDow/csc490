import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = ["tab", "content"]

  connect() {
    // Bind nav tab clicks (delegated from the app div)
    this.element.querySelectorAll(".nav-tab").forEach(tab => {
      tab.addEventListener("click", (e) => this.switchTab(e))
    })
  }

  switchTab(event) {
    const tabName = event.currentTarget.dataset.tab

    // Update nav tabs
    this.element.querySelectorAll(".nav-tab").forEach(t => t.classList.remove("active"))
    event.currentTarget.classList.add("active")

    // Update content panels
    this.element.querySelectorAll(".tab-content").forEach(c => {
      c.classList.toggle("active", c.dataset.tabContent === tabName)
    })
  }
}
