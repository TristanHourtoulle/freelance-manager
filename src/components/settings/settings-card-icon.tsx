import { Icon, type IconName } from "@/components/ui/icon"

export interface SettingsCardIconProps {
  name: IconName
  /** Accent colours when true (default), muted colours when false. */
  active?: boolean
}

/** The 40×40 icon badge shown at the top-left of every Settings card. */
export function SettingsCardIcon({
  name,
  active = true,
}: SettingsCardIconProps) {
  return (
    <div
      style={{
        width: 40,
        height: 40,
        borderRadius: 9,
        background: active ? "var(--accent-soft)" : "var(--bg-3)",
        display: "grid",
        placeItems: "center",
        color: active ? "var(--accent)" : "var(--text-2)",
      }}
    >
      <Icon name={name} size={18} />
    </div>
  )
}
