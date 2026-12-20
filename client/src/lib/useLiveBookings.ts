"use client";

import { useEffect, useRef } from "react";
import { connectBusinessSocket } from "./socket";
import type { Booking } from "./types";

/** Calls the handlers when the server pushes booking events for this business. */
export function useLiveBookings(handlers: { onNew?: (b: Booking) => void; onUpdated?: (b: Booking) => void }) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const socket = connectBusinessSocket();
    socket.on("booking:new", (b: Booking) => ref.current.onNew?.(b));
    socket.on("booking:updated", (b: Booking) => ref.current.onUpdated?.(b));
    return () => {
      socket.disconnect();
    };
  }, []);
}
