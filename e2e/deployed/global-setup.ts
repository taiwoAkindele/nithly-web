import { randomUUID } from 'node:crypto';
import { deployedTarget, verifyTarget, writeDeployedState } from './target';

/** Checks the target before any test runs, and gives this run its ID. Starts nothing. */
const globalSetup = async () => {
  const target = deployedTarget();
  const website = await verifyTarget(target);
  writeDeployedState({
    runId: randomUUID().slice(0, 8),
    orgId: target.workspaceId,
    ...website,
  });
};

export default globalSetup;
