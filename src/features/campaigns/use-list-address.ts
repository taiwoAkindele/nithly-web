import { useLocation, useNavigation, useRevalidator, useSearchParams } from 'react-router';

/** A list whose search, filters, sorting and page live in its address. */
export const useListAddress = () => {
  const navigation = useNavigation();
  const location = useLocation();
  const revalidator = useRevalidator();
  const [searchParams, setSearchParams] = useSearchParams();
  const here =
    navigation.state === 'loading' && navigation.location?.pathname === location.pathname
      ? navigation.location
      : null;
  /** Changes parts of the address; an empty value removes one. */
  const update = (changes: Record<string, string>, replace = false, resetPage = true) => {
    const pending = here ? new URLSearchParams(here.search) : searchParams;
    const params = new URLSearchParams(pending);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (resetPage) params.delete('page');
    if (params.toString() !== pending.toString()) {
      void setSearchParams(params, { preventScrollReset: true, replace });
    }
  };
  return {
    busy: revalidator.state === 'loading' || here !== null,
    update,
    retry: () => void revalidator.revalidate(),
  };
};
