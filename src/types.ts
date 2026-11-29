export type VehicleStatus = 'EN STOCK' | 'APARTADO' | 'VENDIDO';

export type VehicleCategory = 'Deportivo' | 'Sedán' | 'SUV' | 'Pickup';

export interface Vehicle {
  id: string;
  brand: string;
  model: string;
  year: number;
  version: string;
  vin: string;
  category: VehicleCategory;
  status: VehicleStatus;
  priceMXN: number;
  horsepower: number;
  torqueNm: number;
  engineLabel: string;
  mileageKm: number;
  fuelEconomyKmL: number;
  transmission: string;
  drivetrain: string;
  color: string;
  imageUrl: string;
}

export type FunnelStage =
  | 'Nuevo Lead'
  | 'Cotizado'
  | 'Prueba de Manejo'
  | 'Escalado a Asesor';

export type BotControlMode = 'AI' | 'HUMAN';

export interface ChatMessage {
  id: string;
  sender: 'customer' | 'ai' | 'agent' | 'system';
  text: string;
  timestamp: string;
  attachedVehicleId?: string;
  attachedImageUrl?: string;
  visionSummary?: string;
}

export interface ExecutiveSummary {
  searchedVehicle: string;
  detectedBudgetMXN: string;
  tradeInVehicle: string;
  escalationReason?: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  initials: string;
  stage: FunnelStage;
  interestVehicleId?: string;
  interestLabel: string;
  controlMode: BotControlMode;
  lastCustomerMessageAt: string;
  unreadCount: number;
  summary: ExecutiveSummary;
  messages: ChatMessage[];
}

export interface ProductionSettings {
  supabaseUrl: string;
  supabaseAnonKey: string;
  whatsappPhoneId: string;
  autoSyncEnabled: boolean;
  lastSavedAt?: string;
}

export interface VisionAnalysisResult {
  identifiedBrand: string;
  identifiedModel: string;
  estimatedYear: string;
  bodyType: string;
  aestheticCondition: string;
  detectedDamage: string;
  tradeInViability: string;
  matchedVehicles: Array<{
    id: string;
    label: string;
    priceMXN: number;
    reason: string;
  }>;
  whatsappReply: string;
}

export type AppRoute = '/inventory' | '/crm' | '/settings';
