import { createContext, useContext } from "react";
export const LuckyWriteContext = createContext(false);
export const useLuckyWrite = () => useContext(LuckyWriteContext);
