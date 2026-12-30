// What a form's Analytics tab loads: the conversion report, for one form.
import { ApiFailure, requireAuthentication } from '@/api/transport';
import type { AttributionModel } from './acquisition';
import { reportsApi } from './api';
import { periodProblem, periodQueryFor, readPeriod } from './report-period';

export const loadFormAnalytics = async (
  orgId: string,
  formId: string,
  search: URLSearchParams,
  signal: AbortSignal,
) => {
  const period = readPeriod(search);
  const model: AttributionModel = search.get('model') === 'first' ? 'first' : 'converting';
  const view = { ...period, model };
  const invalid =
    period.period === 'custom' &&
    Boolean(period.from && period.to) &&
    periodProblem(period.from, period.to) !== null;
  const nothing = { report: null, attribution: null, invalid, error: null };
  // Dates still to choose, or to correct: there is nothing to ask for yet.
  if (invalid || (period.period === 'custom' && !(period.from && period.to))) {
    return { view, ...nothing };
  }
  const query = { ...periodQueryFor(period), formId };
  try {
    const [report, attribution] = await requireAuthentication(
      Promise.all([
        reportsApi.conversions(orgId, query, signal),
        reportsApi.attribution(orgId, { ...query, model }, signal),
      ]),
    );
    return { view, report, attribution, invalid, error: null };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure)) throw error;
    // A server from before this tab doesn't know how to count one form.
    if (error.status === 422) {
      return { view, ...nothing, error: 'Analytics for one form aren’t available yet.' };
    }
    if (error.status < 500) throw error;
    return { view, ...nothing, error: error.message };
  }
};
export type FormAnalyticsView = Awaited<ReturnType<typeof loadFormAnalytics>>;
