export type WhatsAppDispatchBody = {
  leadId: string;
  phone: string;
  text: string;
  imageUrl?: string;
  vehicleId?: string;
  sender?: 'ai' | 'agent';
};

export type StoredWhatsAppMessage = {
  id: string;
  sender: 'ai' | 'agent';
  text: string;
  timestamp: string;
  attachedVehicleId?: string;
  attachedImageUrl?: string;
};

export type WhatsAppDispatchResult =
  | { ok: true; delivered: boolean; message: StoredWhatsAppMessage }
  | { ok: false; status: number; code?: string; error: string };

export async function dispatchWhatsAppMessage(body: WhatsAppDispatchBody): Promise<WhatsAppDispatchResult> {
  try {
    const res = await fetch('/api/whatsapp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as {
      error?: string;
      code?: string;
      delivered?: boolean;
      message?: StoredWhatsAppMessage;
    } | null;
    if (!res.ok || !data?.message) {
      return {
        ok: false,
        status: res.status,
        code: data?.code,
        error: data?.error || 'No se pudo enviar el mensaje de WhatsApp.',
      };
    }
    return { ok: true, delivered: Boolean(data.delivered), message: data.message };
  } catch {
    return { ok: false, status: 0, error: 'No hay conexión con el servidor de WhatsApp.' };
  }
}
