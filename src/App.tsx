import React, { useCallback, useEffect, useState } from 'react';
import { CrmCommandCenter } from './components/CrmCommandCenter';
import { InventoryGarage } from './components/InventoryGarage';
import { SendToWhatsAppModal } from './components/SendToWhatsAppModal';
import { SettingsArchitecture } from './components/SettingsArchitecture';
import { TopNav } from './components/TopNav';
import { VehicleModal } from './components/VehicleModal';
import { AppStoreProvider, useAppStore } from './store/useAppStore';
import type { AppRoute, Vehicle } from './types';

function resolveRouteFromPath(pathname: string): AppRoute {
  if (pathname.startsWith('/crm')) return '/crm';
  if (pathname.startsWith('/settings')) return '/settings';
  return '/inventory';
}

function AppShell() {
  const {
    vehicles,
    leads,
    settings,
    dbMode,
    catalogStatus,
    selectedVehicleId,
    selectedLeadId,
    setSelectedVehicleId,
    setSelectedLeadId,
    addVehicle,
    updateVehicle,
    setVehicleStatus,
    sendVehicleToLead,
    sendAdvisorMessage,
    addMessageToLead,
    toggleLeadControlMode,
    updateLeadStage,
    updateLeadFromAI,
    triggerFollowUpTemplate,
    createLead,
    updateSettings,
    resetDemoData,
  } = useAppStore();

  const [currentRoute, setCurrentRoute] = useState<AppRoute>(() =>
    resolveRouteFromPath(window.location.pathname)
  );
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [whatsappModalVehicle, setWhatsappModalVehicle] = useState<Vehicle | null>(null);

  const navigate = useCallback((route: AppRoute) => {
    if (window.location.pathname !== route) {
      window.history.pushState({}, '', route);
    }
    setCurrentRoute(route);
  }, []);

  useEffect(() => {
    if (window.location.pathname === '/') {
      window.history.replaceState({}, '', '/inventory');
    }
    const onPopState = () => {
      setCurrentRoute(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSaveVehicle = (data: Omit<Vehicle, 'id'> | Vehicle) => {
    if ('id' in data) {
      updateVehicle(data);
    } else {
      addVehicle(data);
    }
  };

  const handleOpenNewVehicle = () => {
    setEditingVehicle(null);
    setVehicleModalOpen(true);
  };

  const handleOpenEditVehicle = (vehicle: Vehicle) => {
    setEditingVehicle(vehicle);
    setVehicleModalOpen(true);
  };

  const handleDispatchVehicle = async (leadId: string) => {
    if (!whatsappModalVehicle) return;
    await sendVehicleToLead(whatsappModalVehicle.id, leadId);
    setWhatsappModalVehicle(null);
    navigate('/crm');
  };

  const handleCreateAndDispatch = async (name: string, phone: string) => {
    if (!whatsappModalVehicle) return;
    const newLead = createLead(name, phone, whatsappModalVehicle.id);
    await sendVehicleToLead(whatsappModalVehicle.id, newLead.id);
    setWhatsappModalVehicle(null);
    navigate('/crm');
  };

  const handleInspectVehicleInGarage = (vehicleId: string) => {
    setSelectedVehicleId(vehicleId);
    navigate('/inventory');
  };

  return (
    <div className="min-h-screen tron-grid-bg text-slate-100 flex flex-col">
      <TopNav
        currentRoute={currentRoute}
        onNavigate={navigate}
        onOpenNewVehicle={handleOpenNewVehicle}
        dbMode={dbMode}
      />

      {catalogStatus === 'loading' && currentRoute !== '/settings' ? (
        <div className="min-h-[calc(100vh-3.5rem)]" aria-busy="true" />
      ) : null}

      {catalogStatus === 'ready' && currentRoute === '/inventory' && (
        <InventoryGarage
          vehicles={vehicles}
          selectedVehicleId={selectedVehicleId}
          isModalOpen={vehicleModalOpen || Boolean(whatsappModalVehicle)}
          onSelectVehicle={setSelectedVehicleId}
          onChangeStatus={setVehicleStatus}
          onOpenEditVehicle={handleOpenEditVehicle}
          onOpenAddVehicle={handleOpenNewVehicle}
          onOpenSendToWhatsApp={setWhatsappModalVehicle}
        />
      )}

      {catalogStatus === 'ready' && currentRoute === '/crm' && (
        <CrmCommandCenter
          leads={leads}
          vehicles={vehicles}
          selectedLeadId={selectedLeadId}
          onSelectLead={setSelectedLeadId}
          onAddMessage={addMessageToLead}
          onSendAdvisorMessage={sendAdvisorMessage}
          onToggleControlMode={toggleLeadControlMode}
          onUpdateLeadStage={updateLeadStage}
          onUpdateLeadFromAI={updateLeadFromAI}
          onTriggerFollowUpTemplate={triggerFollowUpTemplate}
          onInspectVehicleInGarage={handleInspectVehicleInGarage}
        />
      )}

      {currentRoute === '/settings' && (
        <SettingsArchitecture
          settings={settings}
          onSaveSettings={updateSettings}
          onResetDemoData={resetDemoData}
        />
      )}

      <VehicleModal
        isOpen={vehicleModalOpen}
        editingVehicle={editingVehicle}
        onClose={() => setVehicleModalOpen(false)}
        onSave={handleSaveVehicle}
      />

      <SendToWhatsAppModal
        isOpen={Boolean(whatsappModalVehicle)}
        vehicle={whatsappModalVehicle}
        leads={leads}
        onClose={() => setWhatsappModalVehicle(null)}
        onDispatch={handleDispatchVehicle}
        onCreateAndDispatch={handleCreateAndDispatch}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppStoreProvider>
      <AppShell />
    </AppStoreProvider>
  );
}
