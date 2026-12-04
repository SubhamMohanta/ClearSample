"use client";

import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { type AssistantChat, useAssistantChat } from "./use-assistant-chat";

type AiAssistantContextValue = {
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  chat: AssistantChat;
  /**
   * Called with the signed-in user's id (or "guest") wherever the assistant
   * is shown. When the account changes, the conversation is cleared, so one
   * person's private request data never stays on screen for the next.
   */
  claimConversation: (ownerKey: string) => void;
};

const AiAssistantContext = createContext<AiAssistantContextValue | null>(null);

/**
 * Holds the assistant's open state and conversation for the whole app. It is
 * rendered once by AppProviders, above the route-group layouts, so the
 * conversation survives moving between the public catalogue and a workspace.
 * The trigger and drawer themselves are rendered by those layouts.
 */
export function AiAssistantProvider({ children }: { children: ReactNode }) {
  const chat = useAssistantChat();
  const [isOpen, setIsOpen] = useState(false);
  const ownerRef = useRef<string | null>(null);
  const { stop, reset } = chat;

  const setOpen = useCallback(
    (open: boolean) => {
      // Closing the drawer cancels an answer that is still streaming.
      if (!open) stop();
      setIsOpen(open);
    },
    [stop],
  );

  const claimConversation = useCallback(
    (ownerKey: string) => {
      if (ownerRef.current !== null && ownerRef.current !== ownerKey) {
        reset();
        setIsOpen(false);
      }
      ownerRef.current = ownerKey;
    },
    [reset],
  );

  const value = useMemo(
    () => ({ isOpen, setOpen, chat, claimConversation }),
    [isOpen, setOpen, chat, claimConversation],
  );
  return <AiAssistantContext.Provider value={value}>{children}</AiAssistantContext.Provider>;
}

export function useAiAssistant(): AiAssistantContextValue {
  const value = useContext(AiAssistantContext);
  if (!value) throw new Error("useAiAssistant must be used inside <AiAssistantProvider>.");
  return value;
}
