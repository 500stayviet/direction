"use client";

import { useCallback, useState } from "react";
import { toNaviAddress } from "@/lib/navi";

export function useNaviLaunch() {
  const [pendingAddress, setPendingAddress] = useState<string | null>(null);

  const launch = useCallback((address: string) => {
    const query = toNaviAddress(address);
    if (!query) return;
    setPendingAddress(query);
  }, []);

  const closeModal = useCallback(() => setPendingAddress(null), []);

  return {
    launch,
    pendingAddress,
    modalOpen: !!pendingAddress,
    closeModal,
  };
}
