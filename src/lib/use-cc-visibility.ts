import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCCVisibility } from "@/lib/service-visibility.functions";
import { useCity } from "@/lib/city-scope";
import { ccServiceVisible } from "@/lib/cc-visibility";
export function useCCVisibility() {
  const fetch = useServerFn(getCCVisibility);
  const { cityId } = useCity();
  const query = useQuery({ queryKey: ["services", "cc-visibility"], queryFn: () => fetch() });
  const isVisible = useCallback((key: string) => ccServiceVisible(query.data, key, cityId), [query.data, cityId]);
  return { ...query, isVisible };
}
