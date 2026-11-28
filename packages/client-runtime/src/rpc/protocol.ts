import { WsRpcGroup } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { RpcClient } from "effect/rpc";

export const makeWsRpcProtocolClient = RpcClient.make(WsRpcGroup);
type RpcClientFactory = typeof makeWsRpcProtocolClient;
export type WsRpcProtocolClient =
  RpcClientFactory extends Effect.Effect<infer Client, any, any> ? Client : never;

// Pings go out every 5 seconds, and a server busy for a few seconds stops
// answering them. Allow 15 seconds without any frame before dropping the socket.
export const PING_TIMEOUT = "15 seconds";
// Catgirl Code: phones ping every 25 seconds instead, so an idle radio can sleep (the server
// also pings every 20), and allow 35 seconds without a frame.
export const RELAXED_PING_INTERVAL = "25 seconds";
export const RELAXED_PING_TIMEOUT = "35 seconds";
