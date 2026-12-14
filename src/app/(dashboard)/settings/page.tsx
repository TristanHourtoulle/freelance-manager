"use client"

import { BillingDefaultsCard } from "@/components/settings/billing-defaults-card"
import { LabelsCard } from "@/components/settings/labels-card"
import { LinearIntegrationCard } from "@/components/settings/linear-integration-card"
import { PushNotificationsCard } from "@/components/settings/push-notifications-card"
import { MobileTopbar } from "@/components/mobile/mobile-topbar"
import { useIsMobile } from "@/hooks/use-is-mobile"

export default function SettingsPage() {
  const isMobile = useIsMobile()
  if (isMobile) return <MobileSettingsPage />
  return <DesktopSettingsPage />
}

function DesktopSettingsPage() {
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Réglages</h1>
          <div className="page-sub">
            Intégrations, facturation par défaut et étiquettes.
          </div>
        </div>
      </div>

      <div className="col gap-16">
        <LinearIntegrationCard />
        <BillingDefaultsCard />
        <LabelsCard />
        <PushNotificationsCard />
      </div>
    </div>
  )
}

function MobileSettingsPage() {
  return (
    <div className="m-screen">
      <MobileTopbar title="Réglages" back="/more" />
      <div className="m-content">
        <div className="big-header">
          <div className="big-title">Réglages</div>
          <div className="big-sub">Intégrations et paramètres</div>
        </div>
        <div className="m-stack">
          <LinearIntegrationCard />
          <BillingDefaultsCard />
          <LabelsCard />
          <PushNotificationsCard />
        </div>
      </div>
    </div>
  )
}
