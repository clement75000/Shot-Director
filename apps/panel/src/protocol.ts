import * as z from 'zod/mini';
import type { Take } from '@shot-director/take-format';

/**
 * The CommBus protocol between this panel and the WASM module (docs/architecture.md). JSON text,
 * version 1. The module's side is wasm/src/module/comm_bridge.cpp: change both together.
 *
 * - The panel sends commands on `SD_CMD`.
 * - The module answers each command on `SD_REPLY` and pushes its state on `SD_STATUS` (on every
 *   change, every 250 ms while a take plays, every second otherwise).
 */
export const PROTOCOL_VERSION = 1;
export const EVENTS = {
  command: 'SD_CMD',
  reply: 'SD_REPLY',
  status: 'SD_STATUS',
} as const;

export type Command =
  | { readonly op: 'status' }
  | {
      readonly op: 'play';
      readonly take: Take;
      /** For takes of held shots. */
      readonly holdSec?: number;
      /** Where a fixed camera lets the aircraft go (LOD distance), metres. */
      readonly maxDistanceM?: number;
    }
  | { readonly op: 'stop' };

export type Envelope = Command & { readonly v: number; readonly id: number };

export const replySchema = z.object({
  id: z.number(),
  ok: z.boolean(),
  error: z.optional(z.string()),
});
export type Reply = z.infer<typeof replySchema>;

export const END_REASONS = [
  'finished',
  'stopped',
  'viewPicked',
  'notShown',
  'replaced',
  'error',
  'outOfRing',
] as const;
export type EndReason = (typeof END_REASONS)[number];

export const statusSchema = z.object({
  v: z.number(),
  module: z.string(),
  sim: z.object({ connected: z.boolean() }),
  aircraft: z.nullable(
    z.object({
      title: z.string(),
      /** `ATC MODEL`, the aircraft type (e.g. `A20N`); empty when unknown. */
      model: z.optional(z.string()),
      onGround: z.boolean(),
      groundSpeedKt: z.number(),
      /** 0 when the aircraft does not say. */
      wingspanM: z.number(),
      /** The module's estimate from the aircraft's size, engines and eyepoint; 0 when unknown. */
      lengthM: z.optional(z.number()),
      /** How far the nose is ahead of the reference point (estimated, like the length). */
      noseM: z.optional(z.number()),
    }),
  ),
  playing: z.nullable(
    z.object({
      takeId: z.string(),
      title: z.string(),
      elapsedSec: z.number(),
      durationSec: z.number(),
      scale: z.number(),
    }),
  ),
  last: z.nullable(
    z.object({
      /** Counts endings since the module started, so the same ending twice is told twice. */
      seq: z.number(),
      takeId: z.string(),
      reason: z.enum(END_REASONS),
      message: z.optional(z.string()),
    }),
  ),
});
export type Status = z.infer<typeof statusSchema>;

/** Parses a CommBus payload (the module sends a C string: trailing NULs are dropped). */
export function parsePayload<T>(schema: z.ZodMiniType<T>, payload: string): T | null {
  try {
    const result = schema.safeParse(JSON.parse(payload.replace(/\0+$/, '')));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
