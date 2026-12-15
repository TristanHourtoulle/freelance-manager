import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import type { DashboardDTO } from "@/hooks/use-dashboard"
import { RevenueGoalCard } from "./revenue-goal-card"

type Goal = DashboardDTO["goal"]

const BASE_GOAL: Goal = {
  target: 4000,
  collected: 2500,
  percent: 62.5,
  projected: 4200,
  daysElapsed: 18,
  daysInMonth: 30,
}

function setup(overrides: Partial<Goal> = {}) {
  return render(<RevenueGoalCard goal={{ ...BASE_GOAL, ...overrides }} />)
}

function barWidth(container: HTMLElement): string {
  const fill = container.querySelector<HTMLElement>(".top-bar-fill")
  return fill?.style.width ?? ""
}

describe("RevenueGoalCard", () => {
  it("should show collected, target and percent when a goal is in progress", () => {
    const { container } = setup()
    expect(screen.getByText("Objectif du mois")).toBeInTheDocument()
    expect(screen.getByText(/2\s500\s€/)).toBeInTheDocument()
    expect(screen.getByText(/sur 4\s000\s€/)).toBeInTheDocument()
    expect(screen.getByText("62,5 %")).toBeInTheDocument()
    expect(barWidth(container)).toBe("62.5%")
    expect(screen.queryByText("Objectif atteint")).not.toBeInTheDocument()
  })

  it("should show an empty bar when nothing is collected", () => {
    const { container } = setup({
      collected: 0,
      percent: 0,
      projected: 0,
    })
    expect(screen.getByText("0 %")).toBeInTheDocument()
    expect(barWidth(container)).toBe("0%")
  })

  it("should cap the bar at 100% but show the real percent when exceeded", () => {
    const { container } = setup({ collected: 4800, percent: 120 })
    expect(screen.getByText("120 %")).toBeInTheDocument()
    expect(barWidth(container)).toBe("100%")
    expect(screen.getByText("Objectif atteint")).toBeInTheDocument()
  })

  it("should show the gap in warn color when the projection is under the target", () => {
    setup({ projected: 3500 })
    expect(screen.getByText(/Projection fin de mois/)).toBeInTheDocument()
    const gap = screen.getByText(/sous l'objectif/)
    expect(gap).toHaveTextContent(/500\s€ sous l'objectif/)
    expect(gap).toHaveStyle({ color: "var(--warn)" })
  })

  it("should say above the goal when the projection reaches the target", () => {
    setup({ projected: 4000 })
    expect(screen.getByText("au-dessus de l'objectif")).toBeInTheDocument()
    expect(screen.queryByText(/sous l'objectif/)).not.toBeInTheDocument()
  })

  it("should compute the gap to the cent without float drift", () => {
    setup({
      target: 1000.3,
      collected: 1234.86,
      percent: 123.4,
      projected: 1000.1,
    })
    expect(screen.getByText(/0,20\s€ sous l'objectif/)).toBeInTheDocument()
    expect(screen.getByText(/1\s234,86\s€/)).toBeInTheDocument()
  })

  it("should invite to set a goal and link to settings when there is none", () => {
    setup({ target: null, percent: null, projected: null, collected: 1234.86 })
    expect(
      screen.getByText("Définis un objectif mensuel pour suivre ta progression."),
    ).toBeInTheDocument()
    expect(screen.getByText(/1\s234,86\s€/)).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Définir un objectif" }),
    ).toHaveAttribute("href", "/settings")
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument()
  })
})
