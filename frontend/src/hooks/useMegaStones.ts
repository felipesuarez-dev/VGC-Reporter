import { useQuery } from "@tanstack/react-query";
import { ipc } from "../lib/ipc";
import { queryKeys } from "../lib/queryKeys";

export function useMegaStones() {
  return useQuery({
    queryKey: queryKeys.megaStones,
    queryFn: () => ipc.listMegaStones(),
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: Infinity,
  });
}
