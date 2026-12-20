"use client";

import { useQuery } from "@tanstack/react-query";
import { citiesApi } from "@/lib/api";

/** City autocomplete suggestions for the search form. */
export function useCitySearch(query: string, enabled = true) {
  return useQuery({
    queryKey: ["cities", query],
    queryFn: () => citiesApi.search(query),
    enabled: enabled,
    staleTime: 5 * 60_000,

  });
}
