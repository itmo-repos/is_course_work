import { ApiError } from '@/lib/api.mjs';
import type { Chamber } from '@/lib/types';

export type AccessChamber = Pick<Chamber, 'id' | 'code' | 'name' | 'status'>;

export type PageData<T> = { items: T[]; total: number; page: number; size: number };

export type AccessEvent = {
  id: number;
  passId: number;
  employeeId: number | null;
  chamberId: number;
  direction: 'IN' | 'OUT';
  occurredAt: string;
  comment: string | null;
  registeredBy: number | null;
};

export type Pass = {
  id: number;
  employeeId: number | null;
  issuedBy: number;
  intakeSessionId: number | null;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  validFrom: string;
  validTo: string;
  comment: string | null;
  revokedBy: number | null;
  revokedAt: string | null;
  chamberIds: number[];
};

export type IssuedPass = { pass: Pass; code: string; qrSvg: string };

export function dateInput(date: Date, seconds = false) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, seconds ? 19 : 16);
}

export function chamberLabel(chambers: AccessChamber[], id: number) {
  const chamber = chambers.find(item => item.id === id);
  return chamber ? chamber.code + ' · ' + chamber.name : '№ ' + id;
}

export function statusOf(error: unknown) {
  return error instanceof ApiError ? error.status : undefined;
}
