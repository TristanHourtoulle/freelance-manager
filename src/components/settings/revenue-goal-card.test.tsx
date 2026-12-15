import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { RevenueGoalCard } from "./revenue-goal-card"

const { mutate, state } = vi.hoisted(() => ({
  mutate: vi.fn(),
  state: { goal: 2500 as number | null },
}))

vi.mock("@/hooks/use-settings", () => ({
  useSettings: () => ({
    data: {
      defaultCurrency: "EUR",
      defaultPaymentDays: 45,
      defaultRate: 620,
      workingDaysPerWeek: 4,
      lateFeeFixedAmount: 40,
      lateFeeAnnualRate: 0.1,
      monthlyRevenueGoal: state.goal,
      hasLinearToken: false,
      linearTokenPreview: null,
      linearLastSyncedAt: null,
    },
    isPending: false,
  }),
  useUpdateSettings: () => ({ mutate, isPending: false }),
}))

const LABEL = "Objectif mensuel (€)"

function renderCard(goal: number | null) {
  state.goal = goal
  mutate.mockClear()
  render(<RevenueGoalCard />)
  return {
    field: screen.getByLabelText(LABEL),
    save: screen.getByRole("button", { name: /Enregistrer/ }),
  }
}

describe("RevenueGoalCard", () => {
  beforeEach(() => {
    state.goal = 2500
  })

  it("should hydrate the field from the persisted goal", async () => {
    const { field } = renderCard(2500)
    await waitFor(() => expect(field).toHaveValue("2500"))
  })

  it("should keep the save button disabled until the value changes", async () => {
    const { field, save } = renderCard(2500)
    await waitFor(() => expect(field).toHaveValue("2500"))
    expect(save).toBeDisabled()
  })

  it("should send null when the field is cleared", async () => {
    const { field, save } = renderCard(2500)
    await waitFor(() => expect(field).toHaveValue("2500"))

    fireEvent.change(field, { target: { value: "" } })
    fireEvent.click(save)

    expect(mutate).toHaveBeenCalledWith({ monthlyRevenueGoal: null })
  })

  it("should send the amount when a valid value with a comma is typed", async () => {
    const { field, save } = renderCard(null)
    await waitFor(() => expect(field).toHaveValue(""))

    fireEvent.change(field, { target: { value: "1 500,50" } })
    fireEvent.click(save)

    expect(mutate).toHaveBeenCalledWith({ monthlyRevenueGoal: 1500.5 })
  })

  it("should disable the button and show an error when the value is invalid", async () => {
    const { field, save } = renderCard(null)
    await waitFor(() => expect(field).toHaveValue(""))

    fireEvent.change(field, { target: { value: "1500.555" } })

    expect(save).toBeDisabled()
    expect(screen.getByRole("alert")).toBeInTheDocument()
    fireEvent.click(save)
    expect(mutate).not.toHaveBeenCalled()
  })

  it("should not allow saving when clearing an already empty goal", async () => {
    const { field, save } = renderCard(null)
    await waitFor(() => expect(field).toHaveValue(""))
    fireEvent.change(field, { target: { value: "  " } })
    expect(save).toBeDisabled()
  })
})
