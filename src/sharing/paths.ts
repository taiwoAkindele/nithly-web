/** Where a record shared with this account opens. Opaque IDs only. */
export const receivedPath = (shareId: string, entryId: string) =>
  `/people/shared-with-me/${shareId}/${entryId}`;
