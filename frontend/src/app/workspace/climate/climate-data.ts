import type { Chamber } from '@/lib/types';

export type Reading = {
  id: number;
  measuredAt: string;
  temperature: number;
  humidity: number;
};

export type ClimateSettings = {
  status: Chamber['status'];
  climateControlled: boolean;
  minTemperature: number | null;
  maxTemperature: number | null;
  minHumidity: number | null;
  maxHumidity: number | null;
};

export type ChamberClimate = ClimateSettings & Pick<Chamber, 'id' | 'code' | 'name'> & {
  latestReading: Reading | null;
};

export const chamberPath = '/engineer/chambers';
