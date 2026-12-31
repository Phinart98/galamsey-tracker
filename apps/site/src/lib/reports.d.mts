export interface Where { kind: 'river' | 'forest' | 'district' | 'region'; name: string; region: string | null }
export interface Told { date: string; where: Where; counts?: number[]; outlet?: string; title?: string }
export function isReport(title: string): boolean;
export function isGalamsey(text: string): boolean;
export function whereFinder(districts: Record<string, string>): (title: string, summary: string) => Where | null;
export function districtFinder(districts: Record<string, string>): (text: string) => string | null;
export function countsIn(title: string): number[];
export function sameEvent(a: Told, b: Told): boolean;
export function placeText(where: Where): string;
export function districtCore(district: string): string;
export function regionsNamed(text: string): string[];
export function officialArrested(title: string): boolean;
export function namesSomeone(title: string): boolean;
export function notMeasured(where: Where, shares: Record<string, number>, regionOf: Record<string, string>, ha?: number): boolean;
export function saysPlace(title: string, where: Where): boolean;
