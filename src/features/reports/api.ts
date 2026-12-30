import { readable } from '@/api/compatible';
import { request } from '@/api/transport';
import {
  conversionReport,
  type AttributionReportQuery,
  type ConversionReportQuery,
  type TrafficReportQuery,
} from '@/api/contracts/contracts';

const reportParams = (query: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  ).toString();
  return search ? `?${search}` : '';
};

/** The reports endpoints. */
export const reportsApi = {
  conversions: (id: string, query: ConversionReportQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/reports/conversions${reportParams(query)}`,
      conversionReport,
      signal,
    ),
  traffic: (id: string, query: TrafficReportQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/reports/traffic${reportParams(query)}`,
      readable.trafficReport,
      signal,
    ),
  attribution: (id: string, query: AttributionReportQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/reports/attribution${reportParams(query)}`,
      readable.attributionReport,
      signal,
    ),
};
