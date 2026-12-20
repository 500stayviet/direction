"use client";

import { createContext, useContext, type RefObject } from "react";

export type AgendaPosition = {
  userId: string;
  key: string;
  top: number;
  pageY: number;
  historyOpen: boolean;
  query: string;
};

export const AgendaReturnContext = createContext<RefObject<AgendaPosition | null> | null>(null);
export const useAgendaReturn = () => useContext(AgendaReturnContext);
