import { describe, expect, it } from 'vitest';
import { restorableDestination } from './return-to';

describe('restorableDestination', () => {
  it('keeps only the path for pages without task references', () => {
    expect(restorableDestination('/documents/doc-1', '?q=passport&draft=1')).toBe(
      '/documents/doc-1',
    );
    expect(restorableDestination('/people/shared-with-me/share-1/entry-1', '?x=1')).toBe(
      '/people/shared-with-me/share-1/entry-1',
    );
  });

  it('keeps a chosen person, a chosen record, or a whole update reference for sharing', () => {
    expect(restorableDestination('/people/share', '?contact=c-1&note=private')).toBe(
      '/people/share?contact=c-1',
    );
    expect(restorableDestination('/people/share', '?record=doc-1')).toBe(
      '/people/share?record=doc-1',
    );
    expect(restorableDestination('/people/share', '?update=s-1&entry=e-1&confirm=yes')).toBe(
      '/people/share?update=s-1&entry=e-1',
    );
  });

  it('drops incomplete, repeated or malformed references', () => {
    expect(restorableDestination('/people/share', '?update=s-1')).toBe('/people/share');
    expect(restorableDestination('/people/share', '?contact=a&contact=b')).toBe('/people/share');
    expect(restorableDestination('/people/share', '?contact=' + encodeURIComponent('a b'))).toBe(
      '/people/share',
    );
    expect(restorableDestination('/people/share', '?contact=' + 'x'.repeat(129))).toBe(
      '/people/share',
    );
    expect(restorableDestination('/people/share', '?contact=')).toBe('/people/share');
  });
});
