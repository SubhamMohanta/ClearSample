"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AssistantTurn,
  applyStreamEvent,
  buildHistory,
  createAssistantTurn,
  MESSAGE_LIMIT,
  NETWORK_ERROR,
  readErrorResponse,
  type Turn,
} from "./conversation";
import { readEventStream } from "./sse-parser";

export const ASSISTANT_STREAM_URL = "/api/v1/ai/chat/stream";

let turnCounter = 0;
const nextId = (prefix: string) => {
  turnCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${turnCounter}`;
};

export type AssistantChat = {
  turns: Turn[];
  isStreaming: boolean;
  /** The latest progress message, for the polite live region. */
  announcement: string;
  send: (prompt: string) => void;
  stop: () => void;
  reset: () => void;
  retry: (assistantTurnId: string) => void;
};

/**
 * One conversation with the assistant over POST /api/v1/ai/chat/stream.
 *
 * Each question is sent with the previous completed exchanges as history.
 * The answer streams in through fetch + ReadableStream; `stop` aborts the
 * request (the server cancels the run when the connection closes).
 */
export function useAssistantChat(): AssistantChat {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const turnsRef = useRef<Turn[]>(turns);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  // Leaving the app mid-answer cancels the request.
  useEffect(() => () => controllerRef.current?.abort(), []);

  const send = useCallback((prompt: string) => {
    const text = prompt.trim().slice(0, MESSAGE_LIMIT);
    if (!text || controllerRef.current) return;

    const history = buildHistory(turnsRef.current);
    const assistantTurn = createAssistantTurn(nextId("assistant"), text);
    setTurns((previous) => [...previous, { id: nextId("user"), role: "user", text }, assistantTurn]);
    setAnnouncement("Checking guardrails...");

    const controller = new AbortController();
    controllerRef.current = controller;
    const update = (change: (turn: AssistantTurn) => AssistantTurn) =>
      setTurns((previous) =>
        previous.map((turn) => (turn.id === assistantTurn.id && turn.role === "assistant" ? change(turn) : turn)),
      );

    void (async () => {
      try {
        const response = await fetch(ASSISTANT_STREAM_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify({ message: text, history }),
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        const isStream = response.headers.get("content-type")?.includes("text/event-stream");
        if (!response.ok || !isStream || !response.body) {
          const error = await readErrorResponse(response);
          update((turn) => ({ ...turn, state: "error", statusMessage: undefined, error }));
          setAnnouncement(error.message);
          return;
        }

        await readEventStream(response.body, (event) => {
          update((turn) => applyStreamEvent(turn, event));
          if (event.event === "status") setAnnouncement(event.data.message);
          else if (event.event === "done") setAnnouncement("Answer ready.");
          else if (event.event === "error") setAnnouncement(event.data.message);
        });
        // The stream ended without "done" or "error": the connection dropped.
        update((turn) =>
          turn.state === "streaming" ? { ...turn, state: "error", statusMessage: undefined, error: NETWORK_ERROR } : turn,
        );
      } catch {
        if (controller.signal.aborted) {
          update((turn) => (turn.state === "streaming" ? { ...turn, state: "stopped", statusMessage: undefined } : turn));
          setAnnouncement("Stopped.");
        } else {
          update((turn) => ({ ...turn, state: "error", statusMessage: undefined, error: NETWORK_ERROR }));
          setAnnouncement(NETWORK_ERROR.message);
        }
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    })();
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setTurns([]);
    setAnnouncement("Started a new chat.");
  }, []);

  const retry = useCallback(
    (assistantTurnId: string) => {
      const current = turnsRef.current;
      const index = current.findIndex((turn) => turn.id === assistantTurnId);
      const failed = current[index];
      if (!failed || failed.role !== "assistant" || controllerRef.current) return;
      // Drop the failed exchange, then ask the same question again.
      const withoutFailed = current.filter(
        (turn, position) => position !== index && !(position === index - 1 && turn.role === "user"),
      );
      turnsRef.current = withoutFailed;
      setTurns(withoutFailed);
      send(failed.prompt);
    },
    [send],
  );

  const isStreaming = turns.some((turn) => turn.role === "assistant" && turn.state === "streaming");
  return useMemo(
    () => ({ turns, isStreaming, announcement, send, stop, reset, retry }),
    [turns, isStreaming, announcement, send, stop, reset, retry],
  );
}
