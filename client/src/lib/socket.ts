"use client";

import { io, type Socket } from "socket.io-client";
import { getAccessToken, refreshAccessToken } from "./api";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:5000";

/** Connects to the business room. The token is re-read on every (re)connect attempt. */
export function connectBusinessSocket(): Socket {
  const socket = io(SOCKET_URL, {
    transports: ["websocket"],
    auth: (cb) => cb({ token: getAccessToken() }),
  });
  socket.on("connect_error", async (err) => {
    // Access tokens expire after 15 min: refresh once and let socket.io retry.
    if (err.message === "Unauthorized" && (await refreshAccessToken())) socket.connect();
  });
  return socket;
}
