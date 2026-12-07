/** Synthetic sample data for the style reference. Never use real credentials. */
export type SampleItem = {
  id: string;
  name: string;
  username: string;
  password: string;
  vault: string;
  updated: string;
};

export const sampleItems = [
  {
    id: '1',
    name: 'Email',
    username: 'alex@example.com',
    password: 'sample-Tq7#vLm2!pR',
    vault: 'Personal',
    updated: '2 days ago',
  },
  {
    id: '2',
    name: 'Home Wi-Fi',
    username: 'HomeNetwork-5G',
    password: 'sample-maple-river-42',
    vault: 'Personal',
    updated: 'Last week',
  },
  {
    id: '3',
    name: 'Streaming account',
    username: 'alex.demo',
    password: 'sample-Zx9!kP4@wQ',
    vault: 'Family',
    updated: '3 weeks ago',
  },
  {
    id: '4',
    name: 'Test API key',
    username: 'project-staging',
    password: 'sample_sk_test_0000000000',
    vault: 'Work',
    updated: 'Yesterday',
  },
] as const satisfies readonly SampleItem[];
