import { request } from '@/api/transport';
import { conversionReport, type ConversionReportQuery } from '@/api/contracts/contracts';

const reportParams = (query: ConversionReportQuery) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  ).toString();

/** The reports endpoints. */
export const reportsApi = {
  conversions: (id: string, query: ConversionReportQuery, signal: AbortSignal) => {
    const search = reportParams(query);
    return request(
      `/organizations/${id}/reports/conversions${search ? `?${search}` : ''}`,
      conversionReport,
      signal,
    );
  },
};
