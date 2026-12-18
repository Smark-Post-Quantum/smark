// Signs one message off the main thread: SLH-DSA-SHAKE-128s takes a few seconds
// in JavaScript, and the API must keep answering meanwhile.
import { parentPort, workerData } from "node:worker_threads";
import * as slh from "./slhdsa.mjs";

const { alg, msg, sk, context } = workerData;
const sig = slh.sign(slh.PARAMS[alg], Buffer.from(msg, "hex"), Buffer.from(sk, "hex"), Buffer.from(context, "hex"));
parentPort.postMessage(sig.toString("hex"));
