export function pairRel(rel: string): string;
export const RETIRE_YEARS: number;
export function retiredBefore(dataDate: string | null | undefined): string | null;
export function tileRel(slug: string, version: string, i: number): string;
export function hashId(id: string): number;
export const PICTURE_SHARDS: number;
export function shardOf(id: string): number;
export function pictureBase(base: string, rel: string): string;
export function hasPictures(p: { first_seen: string; chips?: unknown }): boolean;
