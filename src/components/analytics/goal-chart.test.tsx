import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { fmtEUR } from "@/lib/format"
import { GoalChart, type GoalChartProps } from "./goal-chart"

type Months = GoalChartProps["months"]

function month(label: string, paid: number, isCurrent = false): Months[number] {
  return { label, paid, issued: 0, isCurrent }
}

function renderChart(overrides: Partial<GoalChartProps> = {}) {
  const props: GoalChartProps = {
    months: [
      month("oct.", 3000),
      month("nov.", 6000),
      month("déc.", 1000, true),
    ],
    goalTarget: 5000,
    ...overrides,
  }
  return render(<GoalChart {...props} />)
}

describe("GoalChart", () => {
  it("should draw the goal line and one bar per month when a goal is set", () => {
    renderChart()
    expect(screen.getByTestId("goal-line")).toBeTruthy()
    expect(screen.getAllByTestId("goal-bar")).toHaveLength(3)
    expect(screen.queryByText(/Définis un objectif/)).toBeNull()
  })

  it("should show the settings link and no goal line when there is no goal", () => {
    renderChart({ goalTarget: null })
    expect(screen.queryByTestId("goal-line")).toBeNull()
    const link = screen.getByText(/Définis un objectif dans Réglages/)
    expect(link.closest("a")?.getAttribute("href")).toBe("/settings")
    expect(screen.getAllByTestId("goal-bar")).toHaveLength(3)
  })

  it("should flag only the months that reach or exceed the goal", () => {
    renderChart()
    const reached = screen
      .getAllByTestId("goal-bar")
      .map((g) => g.getAttribute("data-reached"))
    expect(reached).toEqual(["false", "true", "false"])
  })

  it("should render an empty chart without NaN when every month is zero", () => {
    const { container } = renderChart({
      months: [month("oct.", 0), month("nov.", 0)],
      goalTarget: null,
    })
    expect(container.innerHTML).not.toContain("NaN")
    expect(container.innerHTML).not.toContain("Infinity")
  })

  it("should keep the goal on the axis when all months are below it", () => {
    const { container } = renderChart({
      months: [month("oct.", 100), month("nov.", 200)],
      goalTarget: 10000,
    })
    expect(container.innerHTML).toContain(">10k<")
    expect(container.innerHTML).not.toContain("NaN")
  })

  it("should expose the exact cent amount and goal percentage in the tooltip", () => {
    const { container } = renderChart({
      months: [month("nov.", 1234.86)],
      goalTarget: 5000,
    })
    const title = container.querySelector("title")?.textContent ?? ""
    expect(title).toContain(fmtEUR(1234.86))
    expect(title).toContain("234,86")
    expect(title).toContain("24,7 %")
  })
})
