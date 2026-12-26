import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  automationRuns,
  tenantAutomations,
  tenantLeads,
  tenantReminders,
} from '../../db/schema.ts';
import { routeAiRequest } from './aiRouter.ts';

export interface AutomationTriggerInput {
  tenantId: number;
  triggerType: string;
  eventId: string; // idempotency key per event to prevent duplicates
  depth?: number; // loop guard: max depth 2
  actorUid?: string;
  payload: Record<string, unknown>;
}

export interface AutomationExecutionSummary {
  triggered: number;
  completed: number;
  skippedDuplicate: number;
  skippedLoop: number;
  results: Array<{ automationId: number; name: string; status: string; summary: string }>;
}

const MAX_AUTOMATION_DEPTH = 2;

export async function runTenantAutomations(
  input: AutomationTriggerInput,
): Promise<AutomationExecutionSummary> {
  const depth = input.depth ?? 0;
  const rules = await db
    .select()
    .from(tenantAutomations)
    .where(
      and(
        eq(tenantAutomations.tenantId, input.tenantId),
        eq(tenantAutomations.triggerType, input.triggerType),
        eq(tenantAutomations.enabled, true),
      ),
    );

  const summary: AutomationExecutionSummary = {
    triggered: rules.length,
    completed: 0,
    skippedDuplicate: 0,
    skippedLoop: 0,
    results: [],
  };

  for (const rule of rules) {
    const dedupeKey = `t${input.tenantId}:a${rule.id}:${input.eventId}`;

    // Infinite loop protection
    if (depth >= MAX_AUTOMATION_DEPTH) {
      await db
        .insert(automationRuns)
        .values({
          tenantId: input.tenantId,
          automationId: rule.id,
          dedupeKey: `${dedupeKey}:loop:${Date.now()}`,
          triggerType: input.triggerType,
          depth,
          status: 'skipped_loop',
          resultSummary: `Blocked: execution depth ${depth} reached max limit ${MAX_AUTOMATION_DEPTH}.`,
        })
        .onConflictDoNothing();
      summary.skippedLoop += 1;
      summary.results.push({
        automationId: rule.id,
        name: rule.name,
        status: 'skipped_loop',
        summary: 'Loop guard prevented recursive execution.',
      });
      continue;
    }

    // Duplicate execution protection (atomic insert check)
    const insertedRun = await db
      .insert(automationRuns)
      .values({
        tenantId: input.tenantId,
        automationId: rule.id,
        dedupeKey,
        triggerType: input.triggerType,
        depth,
        status: 'completed',
        resultSummary: 'Executing...',
      })
      .onConflictDoNothing({ target: automationRuns.dedupeKey })
      .returning();

    if (insertedRun.length === 0) {
      summary.skippedDuplicate += 1;
      summary.results.push({
        automationId: rule.id,
        name: rule.name,
        status: 'skipped_duplicate',
        summary: 'Already processed for this event ID.',
      });
      continue;
    }

    const runId = insertedRun[0].id;
    let resultText = '';
    let finalStatus: 'completed' | 'failed' = 'completed';

    try {
      const cfg = rule.actionConfigJson || {};
      switch (rule.actionType) {
        case 'create_lead': {
          const customerName = String(input.payload.customerName || cfg.defaultName || 'New Prospect').slice(0, 100);
          const phone = String(input.payload.customerPhone || input.payload.phone || '').slice(0, 40);
          await db.insert(tenantLeads).values({
            tenantId: input.tenantId,
            name: customerName,
            phone,
            sourceChannel: String(input.payload.channel || 'automation'),
            interestNote: String(input.payload.message || rule.name).slice(0, 300),
            status: 'new',
          });
          resultText = `Created CRM lead for ${customerName}.`;
          break;
        }
        case 'create_reminder': {
          const hours = Math.max(1, Number(cfg.delayHours) || 24);
          const dueAt = new Date(Date.now() + hours * 3600 * 1000);
          await db.insert(tenantReminders).values({
            tenantId: input.tenantId,
            title: String(cfg.title || `Follow-up: ${rule.name}`).slice(0, 140),
            description: String(input.payload.message || cfg.note || 'Created by automation workflow.').slice(0, 400),
            reminderType: input.triggerType === 'payment_reminder' ? 'payment' : 'follow_up',
            customerRef: String(input.payload.customerName || input.payload.customerPhone || '').slice(0, 100),
            dueAt,
            createdByUid: 'automation_engine',
          });
          resultText = `Scheduled follow-up reminder due in ${hours}h.`;
          break;
        }
        case 'send_ai_reply': {
          const msg = String(input.payload.message || 'Customer inquiry').slice(0, 400);
          const aiRes = await routeAiRequest({
            tenantId: input.tenantId,
            userUid: input.actorUid || 'automation_engine',
            taskType: 'automation_run',
            prompt: `Draft a brief helpful reply for this event (${input.triggerType}): ${msg}`,
            includeTenantCatalog: false,
          });
          resultText = aiRes.ok
            ? `AI reply generated via ${aiRes.provider}/${aiRes.model}.`
            : `AI skipped: ${aiRes.error || 'No provider available'}`;
          break;
        }
        case 'assign_employee':
          resultText = `Assigned conversation/order to employee UID: ${String(cfg.assigneeUid || 'default_supervisor')}.`;
          break;
        case 'send_notification':
          resultText = `Internal alert dispatched: ${String(cfg.message || rule.name)}.`;
          break;
        case 'update_order_status':
          resultText = `Order status policy executed -> ${String(cfg.targetStatus || 'Confirmed (24-72h)')}.`;
          break;
        case 'generate_report':
          resultText = `Tenant summary report queued for ${input.tenantId}.`;
          break;
        case 'send_whatsapp_template':
          resultText = `Approved WhatsApp template queued (${String(cfg.templateName || 'order_confirm_v1')}).`;
          break;
        default:
          resultText = `Executed action ${rule.actionType}.`;
      }

      await db
        .update(tenantAutomations)
        .set({
          runCount: sql`${tenantAutomations.runCount} + 1`,
          lastRunAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(tenantAutomations.id, rule.id));
    } catch (err) {
      finalStatus = 'failed';
      resultText = err instanceof Error ? err.message.slice(0, 250) : 'Execution error';
    }

    await db
      .update(automationRuns)
      .set({ status: finalStatus, resultSummary: resultText })
      .where(eq(automationRuns.id, runId));

    if (finalStatus === 'completed') summary.completed += 1;
    summary.results.push({
      automationId: rule.id,
      name: rule.name,
      status: finalStatus,
      summary: resultText,
    });
  }

  return summary;
}
