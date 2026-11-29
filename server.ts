import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type Part,
} from '@google/genai';
import healthHandler from './api/health';
import sendWhatsAppHandler from './api/whatsapp/send';
import whatsappWebhookHandler from './api/webhook/whatsapp';
import followupCronHandler from './api/cron/followup';
import type { ChatMessage, FunnelStage, Lead, Vehicle } from './src/types';
import { calculateMonthlyPayment, formatMXN } from './src/utils/finance';
import { searchAvailableVehicles } from './src/utils/inventorySearch';

dotenv.config();
dotenv.config({ path: '.env.local' });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no configurada en el entorno del servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  throw lastError;
}

function formatGeminiErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'Se alcanzó el límite temporal de solicitudes de la API de Gemini (429). Verifica tu cuota o clave en Settings > Secrets.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return 'Clave de Gemini API inválida o sin permisos. Verifica GEMINI_API_KEY en Settings > Secrets.';
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return 'El modelo de Gemini está experimentando alta demanda temporal (503). Intenta de nuevo en unos segundos.';
  }
  return raw;
}

const searchInventoryDeclaration: FunctionDeclaration = {
  name: 'search_inventory',
  description:
    'Busca vehículos reales y disponibles en el inventario actual de la agencia (excluyendo automáticamente unidades VENDIDAS). Úsalo siempre antes de citar modelos, precios, mensualidades o disponibilidad.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Palabras clave opcionales como marca, modelo, color o motor (ej. "BMW", "Raptor", "híbrida").',
      },
      category: {
        type: Type.STRING,
        description: 'Categoría opcional: Deportivo, Sedán, SUV, Pickup, o todos.',
      },
      maxPriceMXN: {
        type: Type.NUMBER,
        description: 'Presupuesto máximo en pesos mexicanos (MXN) si el cliente lo menciona.',
      },
      includeReserved: {
        type: Type.BOOLEAN,
        description: 'Si es true incluye autos APARTADOS para informar su estado. Por defecto false.',
      },
    },
  },
};

const escalateToHumanDeclaration: FunctionDeclaration = {
  name: 'escalate_to_human',
  description:
    'Transfiere la conversación a CONTROL HUMANO de inmediato cuando el prospecto solicita financiamiento complejo (arrendamiento/leasing, tasa personalizada, crédito empresarial), agendar prueba de manejo presencial, negociación de toma a cuenta formal o hablar directamente con un asesor humano.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Motivo claro y breve del pase a asesor humano.',
      },
      targetStage: {
        type: Type.STRING,
        description: 'Etapa recomendada: "Prueba de Manejo" o "Escalado a Asesor".',
      },
      searchedVehicle: {
        type: Type.STRING,
        description: 'Vehículo específico que busca el prospecto.',
      },
      detectedBudgetMXN: {
        type: Type.STRING,
        description: 'Presupuesto o esquema financiero detectado.',
      },
      tradeInVehicle: {
        type: Type.STRING,
        description: 'Auto a cuenta mencionado por el prospecto, si aplica.',
      },
    },
    required: ['reason', 'targetStage'],
  },
};

const updateLeadSummaryDeclaration: FunctionDeclaration = {
  name: 'update_lead_summary',
  description:
    'Actualiza los datos detectados del resumen ejecutivo del lead sin escalar a humano (auto buscado, presupuesto, auto a cuenta o etapa Cotizado).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      searchedVehicle: {
        type: Type.STRING,
        description: 'Modelo o segmento de interés detectado.',
      },
      detectedBudgetMXN: {
        type: Type.STRING,
        description: 'Presupuesto mencionado en MXN.',
      },
      tradeInVehicle: {
        type: Type.STRING,
        description: 'Vehículo que el cliente quiere dejar a cuenta.',
      },
      matchedVehicleId: {
        type: Type.STRING,
        description: 'ID del vehículo del inventario más relevante.',
      },
      stage: {
        type: Type.STRING,
        description: 'Etapa recomendada: "Nuevo Lead" o "Cotizado".',
      },
    },
  },
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const mountVercel =
    (handler: (req: VercelRequest, res: VercelResponse) => Promise<unknown> | unknown) =>
    (req: express.Request, res: express.Response) => {
      Promise.resolve(handler(req as unknown as VercelRequest, res as unknown as VercelResponse)).catch((err) => {
        console.error(err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Error interno del servidor.' });
        }
      });
    };

  app.all('/api/health', mountVercel(healthHandler));
  app.all('/api/whatsapp/send', mountVercel(sendWhatsAppHandler));
  app.all('/api/webhook/whatsapp', mountVercel(whatsappWebhookHandler));
  app.all('/api/cron/followup', mountVercel(followupCronHandler));

  app.post('/api/crm/chat', async (req, res) => {
    try {
      const { lead, messageText, vehicles } = req.body as {
        lead: Lead;
        messageText: string;
        vehicles: Vehicle[];
      };

      if (!lead || !messageText || !Array.isArray(vehicles)) {
        return res.status(400).json({ error: 'Payload incompleto para el chat CRM.' });
      }

      if (lead.controlMode === 'HUMAN') {
        return res.json({
          skipped: true,
          reason: 'El lead está en Control Humano; el piloto automático IA no responde.',
        });
      }

      const ai = getGeminiClient();

      const liveInventorySnapshot = vehicles.map((v) => ({
        id: v.id,
        brand: v.brand,
        model: v.model,
        year: v.year,
        version: v.version,
        category: v.category,
        status: v.status,
        priceMXN: v.priceMXN,
        estimatedMonthlyMXN: calculateMonthlyPayment(v.priceMXN),
        horsepower: v.horsepower,
        mileageKm: v.mileageKm,
      }));

      const systemInstruction = [
        'Eres el Concierge Automotriz IA de Apex Drive atendiendo por WhatsApp en México.',
        'REGLAS ESTRICTAS:',
        '1. NUNCA inventes autos, precios, años ni disponibilidad. Llama siempre a `search_inventory` para consultar el inventario en tiempo real.',
        '2. Cualquier unidad con status "VENDIDO" NO está disponible y NUNCA debe ofrecerse como disponible para compra.',
        '3. Si el cliente pide financiamiento complejo (arrendamiento puro/leasing, crédito empresarial, corrida personalizada), quiere agendar una PRUEBA DE MANEJO, o pide hablar con un ASESOR HUMANO, debes llamar obligatoriamente a `escalate_to_human` y redactar un mensaje cálido de despedida indicando que un asesor especialista ya tomó su caso.',
        '4. Si detectas presupuesto, auto deseado o auto a cuenta en una consulta normal, llama a `update_lead_summary` para mantener actualizado el CRM.',
        '5. Responde en español natural, directo, estilo WhatsApp profesional (sin menús numéricos de "Presiona 1", máximo 2-3 párrafos cortos). Incluye precios en MXN y mensualidad estimada (20% enganche a 48 meses) cuando cotices una unidad.',
        `Contexto del cliente actual: Nombre=${lead.name}, Etapa=${lead.stage}, Interés previo=${lead.interestLabel}.`,
        `Resumen instantáneo de estado de inventario (referencia rápida, confirma siempre con search_inventory): ${JSON.stringify(liveInventorySnapshot)}`,
      ].join('\n');

      const historyContents: Content[] = lead.messages
        .filter((m) => m.sender === 'customer' || m.sender === 'ai' || m.sender === 'agent')
        .slice(-10)
        .map((m) => ({
          role: m.sender === 'customer' ? 'user' : 'model',
          parts: [{ text: m.text }],
        }));

      historyContents.push({
        role: 'user',
        parts: [{ text: messageText }],
      });

      const tools = [
        {
          functionDeclarations: [
            searchInventoryDeclaration,
            escalateToHumanDeclaration,
            updateLeadSummaryDeclaration,
          ],
        },
      ];

      let escalated = false;
      let escalationPayload: {
        reason?: string;
        targetStage?: FunnelStage;
        searchedVehicle?: string;
        detectedBudgetMXN?: string;
        tradeInVehicle?: string;
      } = {};
      let summaryPatch: {
        searchedVehicle?: string;
        detectedBudgetMXN?: string;
        tradeInVehicle?: string;
        matchedVehicleId?: string;
        stage?: FunnelStage;
      } = {};
      let attachedVehicleId: string | undefined;

      let contents: Content[] = [...historyContents];
      let finalReply = '';

      // Up to 4 tool-call turns
      for (let step = 0; step < 4; step++) {
        const response = await withGeminiRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              tools,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );

        const candidateContent = response.candidates?.[0]?.content;
        const functionCalls = response.functionCalls;

        if (!functionCalls || functionCalls.length === 0) {
          finalReply = (response.text ?? '').trim();
          break;
        }

        if (candidateContent) {
          contents.push(candidateContent);
        }

        const toolResponseParts: Part[] = [];

        for (const call of functionCalls) {
          const args = (call.args ?? {}) as Record<string, unknown>;
          if (call.name === 'search_inventory') {
            const matched = searchAvailableVehicles(vehicles, {
              query: typeof args.query === 'string' ? args.query : undefined,
              category: typeof args.category === 'string' ? args.category : undefined,
              maxPriceMXN: typeof args.maxPriceMXN === 'number' ? args.maxPriceMXN : undefined,
              includeReserved: Boolean(args.includeReserved),
            });
            if (matched.length === 1) {
              attachedVehicleId = matched[0].id;
            }
            const formattedResults = matched.map((v) => ({
              id: v.id,
              brand: v.brand,
              model: v.model,
              year: v.year,
              version: v.version,
              category: v.category,
              status: v.status,
              priceMXN: formatMXN(v.priceMXN),
              rawPriceMXN: v.priceMXN,
              monthlyEstimateMXN: formatMXN(calculateMonthlyPayment(v.priceMXN)),
              horsepower: v.horsepower,
              torqueNm: v.torqueNm,
              engine: v.engineLabel,
              mileageKm: v.mileageKm,
              fuelEconomyKmL: v.fuelEconomyKmL,
              vin: v.vin,
            }));
            toolResponseParts.push({
              functionResponse: {
                id: call.id,
                name: 'search_inventory',
                response: {
                  availableCount: formattedResults.length,
                  vehicles: formattedResults,
                  note:
                    formattedResults.length === 0
                      ? 'No hay unidades disponibles con esos criterios exactos (las unidades VENDIDAS han sido excluidas).'
                      : 'Solo estas unidades están disponibles.',
                },
              },
            });
          } else if (call.name === 'escalate_to_human') {
            escalated = true;
            const rawStage = typeof args.targetStage === 'string' ? args.targetStage : '';
            const normalizedStage: FunnelStage =
              rawStage === 'Prueba de Manejo' ? 'Prueba de Manejo' : 'Escalado a Asesor';
            escalationPayload = {
              reason:
                typeof args.reason === 'string'
                  ? args.reason
                  : 'Solicitud de asesoría especializada o prueba de manejo.',
              targetStage: normalizedStage,
              searchedVehicle:
                typeof args.searchedVehicle === 'string' ? args.searchedVehicle : undefined,
              detectedBudgetMXN:
                typeof args.detectedBudgetMXN === 'string' ? args.detectedBudgetMXN : undefined,
              tradeInVehicle:
                typeof args.tradeInVehicle === 'string' ? args.tradeInVehicle : undefined,
            };
            toolResponseParts.push({
              functionResponse: {
                id: call.id,
                name: 'escalate_to_human',
                response: {
                  ok: true,
                  controlMode: 'HUMAN',
                  stage: normalizedStage,
                },
              },
            });
          } else if (call.name === 'update_lead_summary') {
            const rawStage = typeof args.stage === 'string' ? args.stage : undefined;
            summaryPatch = {
              searchedVehicle:
                typeof args.searchedVehicle === 'string' ? args.searchedVehicle : undefined,
              detectedBudgetMXN:
                typeof args.detectedBudgetMXN === 'string' ? args.detectedBudgetMXN : undefined,
              tradeInVehicle:
                typeof args.tradeInVehicle === 'string' ? args.tradeInVehicle : undefined,
              matchedVehicleId:
                typeof args.matchedVehicleId === 'string' ? args.matchedVehicleId : undefined,
              stage:
                rawStage === 'Cotizado' || rawStage === 'Nuevo Lead' ? rawStage : undefined,
            };
            if (summaryPatch.matchedVehicleId) {
              attachedVehicleId = summaryPatch.matchedVehicleId;
            }
            toolResponseParts.push({
              functionResponse: {
                id: call.id,
                name: 'update_lead_summary',
                response: { ok: true },
              },
            });
          }
        }

        contents.push({
          role: 'user',
          parts: toolResponseParts,
        });
      }

      if (!finalReply) {
        finalReply = escalated
          ? 'He transferido tu solicitud a uno de nuestros asesores especialistas. En breve se pondrá en contacto contigo por este mismo chat para dar seguimiento personalizado.'
          : 'Gracias por escribirnos. ¿En qué modelo o categoría de nuestro inventario te gustaría enfocarte?';
      }

      const matchedVehicle = attachedVehicleId
        ? vehicles.find((v) => v.id === attachedVehicleId)
        : undefined;

      return res.json({
        reply: finalReply,
        escalated,
        attachedVehicleId,
        matchedVehicleLabel: matchedVehicle
          ? `${matchedVehicle.brand} ${matchedVehicle.model} ${matchedVehicle.year}`
          : undefined,
        newControlMode: escalated ? 'HUMAN' : 'AI',
        newStage: escalated
          ? escalationPayload.targetStage ?? 'Escalado a Asesor'
          : summaryPatch.stage,
        summaryUpdate: {
          searchedVehicle: escalationPayload.searchedVehicle ?? summaryPatch.searchedVehicle,
          detectedBudgetMXN:
            escalationPayload.detectedBudgetMXN ?? summaryPatch.detectedBudgetMXN,
          tradeInVehicle: escalationPayload.tradeInVehicle ?? summaryPatch.tradeInVehicle,
          escalationReason: escalated ? escalationPayload.reason : undefined,
        },
      });
    } catch (err) {
      const message = formatGeminiErrorMessage(err, 'Error al procesar chat con Gemini.');
      console.error('[api/crm/chat]', err);
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/crm/analyze-vision', async (req, res) => {
    try {
      const { imageBase64, mimeType, userNote, vehicles } = req.body as {
        imageBase64: string;
        mimeType: string;
        userNote?: string;
        vehicles: Vehicle[];
      };

      if (!imageBase64 || !mimeType || !Array.isArray(vehicles)) {
        return res.status(400).json({ error: 'Se requiere imagen y catálogo activo.' });
      }

      const ai = getGeminiClient();
      const availableVehicles = vehicles
        .filter((v) => v.status !== 'VENDIDO')
        .map((v) => ({
          id: v.id,
          label: `${v.brand} ${v.model} ${v.year} (${v.version})`,
          category: v.category,
          status: v.status,
          priceMXN: v.priceMXN,
          horsepower: v.horsepower,
          color: v.color,
        }));

      const prompt = [
        'Analiza esta fotografía de un vehículo enviada por un cliente en WhatsApp.',
        userNote ? `Nota del cliente: "${userNote}"` : '',
        '1. Identifica marca, modelo probable, rango de año aproximado y tipo de carrocería.',
        '2. Evalúa el estado estético visible (pintura, fascia, rines, golpes o rayones evidentes, o si está en excelente estado).',
        '3. Determina si parece viable para toma a cuenta o si es un auto de referencia visto en calle.',
        `4. Busca las mejores coincidencias reales dentro del siguiente inventario DISPONIBLE (no inventes autos ni ofrezcas ninguno fuera de esta lista): ${JSON.stringify(availableVehicles)}`,
        '5. Redacta `whatsappReply` en español natural de WhatsApp: resume lo que detectaste en la foto y sugiere 1 o 2 opciones reales de nuestro inventario con su precio en MXN.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              identifiedBrand: { type: Type.STRING },
              identifiedModel: { type: Type.STRING },
              estimatedYear: { type: Type.STRING },
              bodyType: { type: Type.STRING },
              aestheticCondition: { type: Type.STRING },
              detectedDamage: { type: Type.STRING },
              tradeInViability: { type: Type.STRING },
              matchedVehicles: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    label: { type: Type.STRING },
                    priceMXN: { type: Type.NUMBER },
                    reason: { type: Type.STRING },
                  },
                  required: ['id', 'label', 'priceMXN', 'reason'],
                },
              },
              whatsappReply: { type: Type.STRING },
            },
            required: [
              'identifiedBrand',
              'identifiedModel',
              'estimatedYear',
              'bodyType',
              'aestheticCondition',
              'detectedDamage',
              'tradeInViability',
              'matchedVehicles',
              'whatsappReply',
            ],
          },
        },
      }));

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson);
      return res.json(parsed);
    } catch (err) {
      const message = formatGeminiErrorMessage(
        err,
        'Error al analizar la imagen con Gemini Vision.'
      );
      console.error('[api/crm/analyze-vision]', err);
      return res.status(500).json({ error: message });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Drive server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
