import type { SettingsDTO, SettingsUpdateBody } from "@/hooks/use-settings"

/**
 * Builds the module replacement for `@/hooks/use-settings` used by card tests.
 *
 * @param getSettings - Returns the settings the hook should expose at call time.
 * @param mutate - The spy standing in for the update mutation's `mutate`.
 * @returns The `useSettings` / `useUpdateSettings` pair to return from `vi.mock`.
 */
export function createUseSettingsMock(
  getSettings: () => SettingsDTO,
  mutate: (body: SettingsUpdateBody) => void,
) {
  return {
    useSettings: () => ({ data: getSettings(), isPending: false }),
    useUpdateSettings: () => ({ mutate, isPending: false }),
  }
}

/**
 * Builds a full settings payload for component tests.
 *
 * @param overrides - Fields to override on top of the default fixture.
 * @returns A complete `SettingsDTO`.
 */
export function makeSettings(
  overrides: Partial<SettingsDTO> = {},
): SettingsDTO {
  return {
    defaultCurrency: "EUR",
    defaultPaymentDays: 45,
    defaultRate: 620,
    workingDaysPerWeek: 4,
    lateFeeFixedAmount: 40,
    lateFeeAnnualRate: 0.1,
    monthlyRevenueGoal: null,
    hasLinearToken: false,
    linearTokenPreview: null,
    linearLastSyncedAt: null,
    ...overrides,
  }
}
