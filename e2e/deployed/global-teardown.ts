import { formPage, responsePage } from '../../src/api/contracts/contracts';
import { deployedTarget, readDeployedState, runPrefix, runRespondent, signedIn } from './target';

/**
 * Removes what this run made, through the product's own endpoints: the person who answered its form
 * is erased, with their contact, as their own request would be; any response left on its forms is
 * deleted; then the forms are archived. Records of other runs, and anything else in the workspace,
 * are left alone.
 */
const globalTeardown = async () => {
  const target = deployedTarget();
  const { runId, orgId } = readDeployedState();
  const prefix = runPrefix(runId);
  const api = await signedIn(target, target.owner);
  const email = runRespondent(runId);
  const erased = await api.post(`/api/v1/organizations/${orgId}/personal-data/delete`, {
    data: { email, confirm: email },
  });
  if (!erased.ok()) {
    throw new Error(`Erasing the run's respondent failed (${erased.status()}).`);
  }
  const forms = formPage.parse(
    await (
      await api.get(
        `/api/v1/organizations/${orgId}/forms?q=${encodeURIComponent(prefix)}&pageSize=100`,
      )
    ).json(),
  );
  for (const form of forms.items.filter(({ name }) => name.startsWith(prefix))) {
    const base = `/api/v1/organizations/${orgId}/forms/${form.id}`;
    for (const filter of ['status=accepted', 'status=spam']) {
      for (;;) {
        const page = responsePage.parse(
          await (await api.get(`${base}/submissions?pageSize=100&${filter}`)).json(),
        );
        if (page.items.length === 0) break;
        for (const { id } of page.items) {
          const deleted = await api.delete(`${base}/submissions/${id}`);
          if (!deleted.ok()) {
            throw new Error(`Deleting a run response failed (${deleted.status()}).`);
          }
        }
      }
    }
    await api.post(`${base}/archive`, { data: {} });
  }
  await api.post('/api/v1/session/logout', { data: {} });
  await api.dispose();
};

export default globalTeardown;
