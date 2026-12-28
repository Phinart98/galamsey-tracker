export interface Names { districts: Record<string, string>; repeated: string[] }
export function standsAlone(text: string, name: string): number;
export function townFinder<T extends { name: string; district: string | null }>(towns: T[], names: Names, skip?: Set<string>): (lead: string, body?: string) => T | null;
